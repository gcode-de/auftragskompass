import { randomUUID, createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { Transaction } from './access.js';
import { appendAudit } from './audit.js';
import { bufferedPeriod, eventBasePeriod } from './reservation-rules.js';

// RES-AUTO-01: a confirmed position reserves its resource. A product linked
// to resources (resource record, "Verknüpfte Produkte") asks for its quantity
// of each; the event gets the first free units over its period. Nothing here
// ever refuses the document: a shortage becomes an open task on the event.
// Callers hold the tenant lock, so two confirmations never pick one unit.

export const autoReserveModes = ['off', 'acceptance', 'booked'] as const;
export type AutoReserveMode = (typeof autoReserveModes)[number];
export type AutoReserveSettings = {
  autoReserve: AutoReserveMode;
  offerHold: boolean;
};
/** Why a document reserves now: a finalized offer (hold), the customer's yes
 * (accepted offer, final confirmation or invoice) or the event turning booked. */
export type AutoReserveTrigger = 'offer' | 'binding' | 'booked';

export async function autoReserveSettings(
  tx: Transaction,
  tenantId: string,
): Promise<AutoReserveSettings> {
  const { rows } = await tx.execute<{
    auto_reserve: AutoReserveMode;
    offer_hold: boolean;
  }>(sql`SELECT auto_reserve, offer_hold FROM resource_settings
          WHERE tenant_id = ${tenantId}`);
  return {
    autoReserve: rows[0]?.auto_reserve ?? 'acceptance',
    offerHold: rows[0]?.offer_hold ?? false,
  };
}

type Demand = {
  resource_id: string;
  name: string;
  quantity: number;
  before_days: number;
  after_days: number;
};
async function demandOf(tx: Transaction, tenantId: string, documentId: string) {
  // Optional positions carry no choice of the customer yet; they never count.
  const { rows } = await tx.execute<Demand>(sql`
    SELECT r.id AS resource_id, r.name, r.before_days, r.after_days,
           sum(l.quantity)::int AS quantity
      FROM document_lines l
      JOIN resource_products rp
        ON rp.tenant_id = l.tenant_id AND rp.product_id = l.product_id
      JOIN resources r ON r.tenant_id = rp.tenant_id AND r.id = rp.resource_id
     WHERE l.tenant_id = ${tenantId} AND l.document_id = ${documentId}
       AND l.product_id IS NOT NULL AND NOT l.is_optional
     GROUP BY r.id, r.name, r.before_days, r.after_days, r.position
     ORDER BY r.position, lower(r.name)`);
  return rows;
}

type Live = {
  id: string;
  unit_id: string;
  resource_id: string;
  ordinal: number;
  source: string | null;
};
async function liveOf(tx: Transaction, tenantId: string, eventId: string) {
  const { rows } = await tx.execute<Live>(sql`
    SELECT v.id, v.unit_id, u.resource_id, u.ordinal,
           v.source_document_id AS source
      FROM reservations v
      JOIN resource_units u ON u.tenant_id = v.tenant_id AND u.id = v.unit_id
     WHERE v.tenant_id = ${tenantId} AND v.event_id = ${eventId}
       AND v.state IN ('hold', 'booked') AND v.ends_at > statement_timestamp()
       AND reservation_is_active(v.state, v.expires_at, statement_timestamp())`);
  return rows;
}

async function release(
  tx: Transaction,
  tenantId: string,
  actorId: string,
  ids: string[],
) {
  for (const id of ids) {
    await tx.execute(sql`UPDATE reservations SET state = 'released'
                          WHERE tenant_id = ${tenantId} AND id = ${id}`);
    await appendAudit(tx, tenantId, 'reservation.updated', actorId, id);
  }
}

async function shortageTask(
  tx: Transaction,
  tenantId: string,
  actorId: string,
  eventId: string,
  timeZone: string,
  title: string,
  description: string,
) {
  // One open task per shortage: a revision or a repeat adds no second one.
  await tx.execute(sql`
    INSERT INTO tasks (tenant_id, event_id, title, description, due_date,
                       created_by)
    SELECT ${tenantId}, ${eventId}, ${title}, ${description},
           (statement_timestamp() AT TIME ZONE ${timeZone})::date, ${actorId}
     WHERE NOT EXISTS (
       SELECT 1 FROM tasks
        WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
          AND status = 'open' AND title = ${title})`);
}

/**
 * Reserves what the document's positions ask for and the event does not yet
 * hold. Returns the names still missing (empty when all were reserved).
 */
export async function reserveFromDocument(
  tx: Transaction,
  tenantId: string,
  actorId: string,
  documentId: string,
  trigger: AutoReserveTrigger,
): Promise<string[]> {
  const settings = await autoReserveSettings(tx, tenantId);
  const wanted =
    trigger === 'offer'
      ? settings.autoReserve !== 'off' && settings.offerHold
      : trigger === 'binding'
        ? settings.autoReserve === 'acceptance'
        : settings.autoReserve === 'booked';
  if (!wanted) return [];
  const { rows: events } = await tx.execute<{
    id: string;
    status: string;
    starts_at: Date | string | null;
    ends_at: Date | string | null;
    event_date: string | null;
    time_zone: string;
  }>(sql`
    SELECT e.id, e.status, e.starts_at, e.ends_at,
           to_char(e.event_date, 'YYYY-MM-DD') AS event_date, e.time_zone
      FROM documents d
      JOIN events e ON e.tenant_id = d.tenant_id AND e.id = d.event_id
     WHERE d.tenant_id = ${tenantId} AND d.id = ${documentId}
       AND e.deleted_at IS NULL`);
  const event = events[0];
  if (!event || ['cancelled', 'unavailable'].includes(event.status)) return [];
  const demand = await demandOf(tx, tenantId, documentId);
  if (!demand.length) return [];
  const [baseStart, baseEnd] = eventBasePeriod({
    startsAt: event.starts_at ? new Date(event.starts_at) : null,
    endsAt: event.ends_at ? new Date(event.ends_at) : null,
    eventDate: event.event_date,
    timeZone: event.time_zone,
  });
  if (!baseStart || !baseEnd) {
    await shortageTask(
      tx,
      tenantId,
      actorId,
      event.id,
      event.time_zone,
      'Ressourcen reservieren: Eventdatum fehlt',
      `Ohne Eventdatum ließ sich nichts automatisch reservieren: ${demand
        .map((row) => `${row.quantity} × ${row.name}`)
        .join(', ')}. Datum eintragen und im Bereich „Ressourcen“ zuweisen.`,
    );
    return demand.map((row) => row.name);
  }
  const state = event.status === 'booked' ? 'booked' : 'hold';
  const live = await liveOf(tx, tenantId, event.id);
  const missing: string[] = [];
  for (const row of demand) {
    let need =
      row.quantity -
      live.filter((entry) => entry.resource_id === row.resource_id).length;
    if (need <= 0) continue;
    const period = bufferedPeriod(
      baseStart,
      baseEnd,
      event.time_zone,
      row.before_days,
      row.after_days,
    );
    // A unit is free when nothing active - hold, booking or block of anyone -
    // overlaps the buffered period; the first free ones by number win.
    const { rows: free } = await tx.execute<{ id: string }>(sql`
      SELECT u.id
        FROM resource_units u
        JOIN resources r ON r.tenant_id = u.tenant_id AND r.id = u.resource_id
       WHERE u.tenant_id = ${tenantId} AND u.resource_id = ${row.resource_id}
         AND u.enabled AND r.state = 'active' AND NOT r.blocked
         AND NOT EXISTS (
           SELECT 1 FROM reservations v
            WHERE v.tenant_id = u.tenant_id AND v.unit_id = u.id
              AND v.state IN ('hold', 'booked', 'blocked')
              AND reservation_is_active(v.state, v.expires_at, statement_timestamp())
              AND v.starts_at < ${period.endsAt} AND v.ends_at > ${period.startsAt})
       ORDER BY u.ordinal
       LIMIT ${need}`);
    for (const unit of free) {
      const id = randomUUID();
      await tx.execute(sql`
        INSERT INTO reservations (tenant_id, id, request_id, request_hash,
          event_id, unit_id, state, period_source, base_start, base_end,
          time_zone, before_days, after_days, starts_at, ends_at, expires_at,
          source_document_id)
        VALUES (${tenantId}, ${id}, ${id},
          ${createHash('sha256').update(id).digest('hex')}, ${event.id},
          ${unit.id}, ${state}, 'event', ${baseStart}, ${baseEnd},
          ${event.time_zone}, ${row.before_days}, ${row.after_days},
          ${period.startsAt}, ${period.endsAt}, NULL, ${documentId})`);
      await appendAudit(tx, tenantId, 'reservation.created', actorId, id);
      need -= 1;
    }
    if (need > 0) missing.push(need + ' × ' + row.name);
  }
  if (missing.length)
    await shortageTask(
      tx,
      tenantId,
      actorId,
      event.id,
      event.time_zone,
      ('Ressource fehlt: ' + missing.join(', ')).slice(0, 200),
      'Für den Eventzeitraum war keine Einheit mehr frei. Im Bereich „Ressourcen“ eine andere Einheit zuweisen oder den Termin klären.',
    );
  return missing;
}

/**
 * After a revision or a withdrawal: releases what this document reserved
 * beyond its positions now (`all` releases everything it reserved).
 */
export async function releaseFromDocument(
  tx: Transaction,
  tenantId: string,
  actorId: string,
  documentId: string,
  all = false,
) {
  const { rows: owned } = await tx.execute<Live>(sql`
    SELECT v.id, v.unit_id, u.resource_id, u.ordinal,
           v.source_document_id AS source
      FROM reservations v
      JOIN resource_units u ON u.tenant_id = v.tenant_id AND u.id = v.unit_id
     WHERE v.tenant_id = ${tenantId} AND v.source_document_id = ${documentId}
       AND v.state IN ('hold', 'booked') AND v.ends_at > statement_timestamp()
       AND reservation_is_active(v.state, v.expires_at, statement_timestamp())
     ORDER BY u.ordinal DESC`);
  if (!owned.length) return;
  const demand = all ? [] : await demandOf(tx, tenantId, documentId);
  const extra: string[] = [];
  for (const resourceId of new Set(owned.map((row) => row.resource_id))) {
    const mine = owned.filter((row) => row.resource_id === resourceId),
      keep =
        demand.find((row) => row.resource_id === resourceId)?.quantity ?? 0;
    // The highest numbers go first, so the first units stay with the event.
    extra.push(
      ...mine.slice(0, Math.max(0, mine.length - keep)).map((row) => row.id),
    );
  }
  await release(tx, tenantId, actorId, extra);
}

/** A same-number revision: drop what is no longer asked, add what is new. */
export async function syncDocumentReservations(
  tx: Transaction,
  tenantId: string,
  actorId: string,
  documentId: string,
) {
  await releaseFromDocument(tx, tenantId, actorId, documentId);
  const { rows } = await tx.execute<{
    kind: string;
    offer_status: string | null;
  }>(sql`
    SELECT kind, offer_status FROM documents
     WHERE tenant_id = ${tenantId} AND id = ${documentId}`);
  const document = rows[0];
  if (!document) return;
  if (document.kind === 'offer' && document.offer_status !== 'accepted') {
    if (document.offer_status !== 'withdrawn')
      await reserveFromDocument(tx, tenantId, actorId, documentId, 'offer');
    return;
  }
  if (['offer', 'order_confirmation', 'invoice'].includes(document.kind))
    await reserveFromDocument(tx, tenantId, actorId, documentId, 'binding');
}

/** The event turned booked: every binding document of it reserves now. */
export async function reserveForBookedEvent(
  tx: Transaction,
  tenantId: string,
  actorId: string,
  eventId: string,
) {
  const { rows } = await tx.execute<{ id: string }>(sql`
    SELECT id FROM documents
     WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
       AND state = 'final'
       AND ((kind = 'offer' AND offer_status = 'accepted')
            OR kind IN ('order_confirmation', 'invoice'))
     ORDER BY finalized_at`);
  for (const row of rows)
    await reserveFromDocument(tx, tenantId, actorId, row.id, 'booked');
}

// DESIGN-65 (Nr. 30): "Beispiel prüfen" in the offer draft simulates what the
// real reservation would do for this document - read-only, with the very same
// demand, buffered-period and free-unit rules as reserveFromDocument above.
// A simulation never writes a reservation, a task or an audit entry; the
// tenant lock stays with the real path only.

export type ReservationSimulation = {
  reason: 'ok' | 'event_date_missing' | 'event_inactive';
  /** The event's base period; each row carries its own buffered period. */
  period: { startsAt: string; endsAt: string } | null;
  rows: {
    resourceId: string;
    name: string;
    needed: number;
    free: number;
    missing: number;
    startsAt: string;
    endsAt: string;
  }[];
  /** Optional positions with a resource link: named, never counted. */
  optional: { productId: string; name: string; quantity: number }[];
  /** Product positions no resource is linked to: an open decision. */
  unlinked: { productId: string; name: string }[];
};

export async function reservationSimulation(
  pool: Pool,
  tenantId: string,
  documentId: string,
): Promise<ReservationSimulation | null> {
  const db = drizzle(pool);
  // One transaction keeps the snapshot consistent; it only ever reads.
  return db.transaction(async (tx) => {
    const { rows: found } = await tx.execute<{
      event_id: string | null;
      status: string | null;
      starts_at: Date | string | null;
      ends_at: Date | string | null;
      event_date: string | null;
      time_zone: string;
    }>(sql`
      SELECT e.id AS event_id, e.status, e.starts_at, e.ends_at,
             to_char(e.event_date, 'YYYY-MM-DD') AS event_date, e.time_zone
        FROM documents d
        LEFT JOIN events e ON e.tenant_id = d.tenant_id AND e.id = d.event_id
                          AND e.deleted_at IS NULL
       WHERE d.tenant_id = ${tenantId} AND d.id = ${documentId}`);
    const event = found[0];
    if (!event) return null;
    const idle: ReservationSimulation = {
      reason: 'event_inactive',
      period: null,
      rows: [],
      optional: [],
      unlinked: [],
    };
    // A document without a live event reserves nothing in the real path
    // either, so the simulation names it instead of guessing a period.
    if (
      !event.event_id ||
      ['cancelled', 'unavailable'].includes(event.status ?? '')
    )
      return idle;
    const [baseStart, baseEnd] = eventBasePeriod({
      startsAt: event.starts_at ? new Date(event.starts_at) : null,
      endsAt: event.ends_at ? new Date(event.ends_at) : null,
      eventDate: event.event_date,
      timeZone: event.time_zone,
    });
    if (!baseStart || !baseEnd)
      return { ...idle, reason: 'event_date_missing' };
    const demand = await demandOf(tx, tenantId, documentId);
    const live = await liveOf(tx, tenantId, event.event_id);
    const rows: ReservationSimulation['rows'] = [];
    for (const row of demand) {
      // The real rule: units the event already holds for the resource do not
      // count again; the first free units by number win.
      const needed = Math.max(
        0,
        row.quantity -
          live.filter((entry) => entry.resource_id === row.resource_id).length,
      );
      const period = bufferedPeriod(
        baseStart,
        baseEnd,
        event.time_zone,
        row.before_days,
        row.after_days,
      );
      // A unit is free when nothing active - hold, booking or block of anyone -
      // overlaps the buffered period, exactly as in reserveFromDocument.
      const { rows: freeRows } = await tx.execute<{ free: number }>(sql`
        SELECT count(*)::int AS free
          FROM resource_units u
          JOIN resources r ON r.tenant_id = u.tenant_id AND r.id = u.resource_id
         WHERE u.tenant_id = ${tenantId} AND u.resource_id = ${row.resource_id}
           AND u.enabled AND r.state = 'active' AND NOT r.blocked
           AND NOT EXISTS (
             SELECT 1 FROM reservations v
              WHERE v.tenant_id = u.tenant_id AND v.unit_id = u.id
                AND v.state IN ('hold', 'booked', 'blocked')
                AND reservation_is_active(v.state, v.expires_at, statement_timestamp())
                AND v.starts_at < ${period.endsAt} AND v.ends_at > ${period.startsAt})`);
      const free = freeRows[0]?.free ?? 0;
      rows.push({
        resourceId: row.resource_id,
        name: row.name,
        needed,
        free,
        missing: Math.max(0, needed - free),
        startsAt: period.startsAt.toISOString(),
        endsAt: period.endsAt.toISOString(),
      });
    }
    const { rows: optional } = await tx.execute<{
      product_id: string;
      name: string;
      quantity: number;
    }>(sql`
      SELECT p.id AS product_id, p.name, sum(l.quantity)::int AS quantity
        FROM document_lines l
        JOIN products p ON p.tenant_id = l.tenant_id AND p.id = l.product_id
        JOIN resource_products rp
          ON rp.tenant_id = l.tenant_id AND rp.product_id = l.product_id
       WHERE l.tenant_id = ${tenantId} AND l.document_id = ${documentId}
         AND l.is_optional
       GROUP BY p.id, p.name
       ORDER BY lower(p.name)`);
    const { rows: unlinked } = await tx.execute<{
      product_id: string;
      name: string;
    }>(sql`
      SELECT p.id AS product_id, p.name
        FROM document_lines l
        JOIN products p ON p.tenant_id = l.tenant_id AND p.id = l.product_id
       WHERE l.tenant_id = ${tenantId} AND l.document_id = ${documentId}
         AND NOT EXISTS (
           SELECT 1 FROM resource_products rp
            WHERE rp.tenant_id = l.tenant_id AND rp.product_id = l.product_id)
       GROUP BY p.id, p.name
       ORDER BY lower(p.name)`);
    return {
      reason: 'ok',
      period: { startsAt: baseStart, endsAt: baseEnd },
      rows,
      optional: optional.map((row) => ({
        productId: row.product_id,
        name: row.name,
        quantity: row.quantity,
      })),
      unlinked: unlinked.map((row) => ({
        productId: row.product_id,
        name: row.name,
      })),
    };
  });
}

export function registerReservationSimulationRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  const uuid = { type: 'string', format: 'uuid' },
    dateTime = { type: 'string', format: 'date-time' },
    period = {
      type: 'object',
      additionalProperties: false,
      required: ['startsAt', 'endsAt'],
      properties: { startsAt: dateTime, endsAt: dateTime },
    };
  app.get<{ Params: { id: string } }>(
    '/api/v1/documents/:id/reservation-simulation',
    {
      schema: {
        params: {
          type: 'object',
          additionalProperties: false,
          required: ['id'],
          properties: { id: uuid },
        },
        response: {
          200: {
            type: 'object',
            additionalProperties: false,
            required: ['reason', 'period', 'rows', 'optional', 'unlinked'],
            properties: {
              reason: {
                type: 'string',
                enum: ['ok', 'event_date_missing', 'event_inactive'] as const,
              },
              period: { anyOf: [{ type: 'null' }, period] },
              rows: {
                type: 'array',
                items: {
                  type: 'object',
                  additionalProperties: false,
                  required: [
                    'resourceId',
                    'name',
                    'needed',
                    'free',
                    'missing',
                    'startsAt',
                    'endsAt',
                  ],
                  properties: {
                    resourceId: uuid,
                    name: { type: 'string' },
                    needed: { type: 'integer', minimum: 0 },
                    free: { type: 'integer', minimum: 0 },
                    missing: { type: 'integer', minimum: 0 },
                    startsAt: dateTime,
                    endsAt: dateTime,
                  },
                },
              },
              optional: {
                type: 'array',
                items: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['productId', 'name', 'quantity'],
                  properties: {
                    productId: uuid,
                    name: { type: 'string' },
                    quantity: { type: 'integer', minimum: 1 },
                  },
                },
              },
              unlinked: {
                type: 'array',
                items: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['productId', 'name'],
                  properties: { productId: uuid, name: { type: 'string' } },
                },
              },
            },
          },
          404: {
            type: 'object',
            additionalProperties: false,
            required: ['error'],
            properties: { error: { type: 'string' } },
          },
        },
      },
    },
    async (request, reply) => {
      const simulation = await reservationSimulation(
        pool,
        tenantId,
        request.params.id,
      );
      if (!simulation) return reply.code(404).send({ error: 'not_found' });
      return simulation;
    },
  );
}
