import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Pool } from 'pg';

// DESIGN-59 (Nr. 24): the agreed logistics of one event. Pickup, delivery
// and return each stay one row; every detail is optional until agreed and
// the checklist decides "erledigt" (an empty checklist keeps the manual
// flag). The rows only record agreements - they never move a reservation.
export type LogisticsKind = 'pickup' | 'delivery' | 'return';
export type LogisticsItem = { id: string; label: string; done: boolean };
// The operator sends items without an id; the server assigns one.
export type LogisticsItemInput = { id?: string; label: string; done: boolean };
export type LogisticsConflict = {
  reservationId: string;
  resourceName: string;
  startsAt: string;
  endsAt: string;
};
export type LogisticsRow = {
  id: string;
  kind: LogisticsKind;
  windowStart: string | null;
  windowEnd: string | null;
  location: string;
  contactId: string | null;
  contactName: string | null;
  checklist: LogisticsItem[];
  done: boolean;
  version: number;
  // Active reservations of the event that overlap the agreed window.
  conflicts: LogisticsConflict[];
};
export type LogisticsInput = {
  windowStart?: string | null;
  windowEnd?: string | null;
  location?: string;
  contactId?: string | null;
  checklist?: LogisticsItemInput[];
  done?: boolean;
  version?: number;
};
export class LogisticsError extends Error {}

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const kinds = ['pickup', 'delivery', 'return'] as const;

function normalizeChecklist(input: LogisticsItemInput[] | undefined) {
  if (input == null) return null;
  if (input.length > 50) throw new LogisticsError('invalid_checklist');
  return input.map((item) => {
    const label = String(item?.label ?? '').trim();
    if (!label || label.length > 120)
      throw new LogisticsError('invalid_checklist');
    return {
      id: item?.id && uuid.test(item.id) ? item.id : randomUUID(),
      label,
      done: item?.done === true,
    };
  });
}

export function logisticsRepository(pool: Pool, tenantId: string) {
  const db = drizzle(pool);
  async function requireEvent(eventId: string) {
    const { rows } = await db.execute(sql`
      SELECT 1 FROM events WHERE tenant_id = ${tenantId} AND id = ${eventId}
         AND deleted_at IS NULL`);
    if (!rows.length) throw new LogisticsError('event_not_found');
  }
  async function findRow(eventId: string, kind: LogisticsKind) {
    const { rows } = await db.execute<{
      id: string;
      version: number;
      checklist: LogisticsItem[];
      done: boolean;
    }>(sql`
      SELECT id, version, checklist, done FROM event_logistics
       WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
         AND kind = ${kind}`);
    return rows[0] ?? null;
  }
  async function selectRows(eventId: string) {
    const { rows } = await db.execute<LogisticsRow>(sql`
      SELECT l.id, l.kind,
             to_char(l.window_start AT TIME ZONE 'UTC',
               'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "windowStart",
             to_char(l.window_end AT TIME ZONE 'UTC',
               'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "windowEnd",
             l.location, l.contact_id AS "contactId", c.name AS "contactName",
             l.checklist, l.done, l.version,
             coalesce((
               SELECT jsonb_agg(
                 jsonb_build_object(
                   'reservationId', r.id,
                   'resourceName', res.name,
                   'startsAt', to_char(r.starts_at AT TIME ZONE 'UTC',
                     'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                   'endsAt', to_char(r.ends_at AT TIME ZONE 'UTC',
                     'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
                 ) ORDER BY r.starts_at)
               FROM reservations r
               JOIN resource_units u
                 ON u.tenant_id = r.tenant_id AND u.id = r.unit_id
               JOIN resources res
                 ON res.tenant_id = u.tenant_id AND res.id = u.resource_id
              WHERE r.tenant_id = l.tenant_id AND r.event_id = l.event_id
                AND reservation_is_active(r.state, r.expires_at, now())
                AND l.window_start IS NOT NULL AND l.window_end IS NOT NULL
                AND r.starts_at < l.window_end AND r.ends_at > l.window_start
             ), '[]'::jsonb) AS conflicts
        FROM event_logistics l
        LEFT JOIN contacts c
          ON c.tenant_id = l.tenant_id AND c.id = l.contact_id
       WHERE l.tenant_id = ${tenantId} AND l.event_id = ${eventId}
       ORDER BY l.window_start NULLS LAST, l.kind, l.id`);
    return rows;
  }
  return {
    async list(eventId: string) {
      await requireEvent(eventId);
      return selectRows(eventId);
    },
    async save(
      eventId: string,
      kind: LogisticsKind,
      input: LogisticsInput,
    ): Promise<LogisticsRow> {
      await requireEvent(eventId);
      const start = input.windowStart ?? null,
        end = input.windowEnd ?? null;
      // A window needs both ends and an order; one alone is not an agreement.
      if ((start == null) !== (end == null) || (start && end && start >= end))
        throw new LogisticsError('invalid_window');
      if (input.contactId) {
        const { rows } = await db.execute(sql`
          SELECT 1 FROM contacts WHERE tenant_id = ${tenantId}
             AND id = ${input.contactId}`);
        if (!rows.length) throw new LogisticsError('contact_not_found');
      }
      const existing = await findRow(eventId, kind);
      const items =
        normalizeChecklist(input.checklist) ?? existing?.checklist ?? [];
      // The checklist decides "erledigt"; only an empty one stays manual.
      const done = items.length
        ? items.every((item) => item.done)
        : (input.done ?? existing?.done ?? false);
      if (!existing) {
        try {
          await db.execute(sql`
            INSERT INTO event_logistics (tenant_id, event_id, kind,
              window_start, window_end, location, contact_id, checklist, done)
            VALUES (${tenantId}, ${eventId}, ${kind}, ${start}, ${end},
              ${input.location?.trim() ?? ''}, ${input.contactId ?? null},
              ${JSON.stringify(items)}::jsonb, ${done})`);
        } catch (error) {
          // Two operators agreeing on the same kind at once: one wins.
          if ((error as { code?: string }).code === '23505')
            throw new LogisticsError('conflict');
          throw error;
        }
      } else {
        const { rowCount } = await db.execute(sql`
          UPDATE event_logistics
             SET window_start = ${start}, window_end = ${end},
                 location = ${input.location?.trim() ?? ''},
                 contact_id = ${input.contactId ?? null},
                 checklist = ${JSON.stringify(items)}::jsonb,
                 done = ${done}, updated_at = now(), version = version + 1
           WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
             AND kind = ${kind}
             AND (${input.version ?? null}::integer IS NULL
                  OR version = ${input.version ?? null}::integer)`);
        if (!rowCount) throw new LogisticsError('conflict');
      }
      return (await selectRows(eventId)).find((row) => row.kind === kind)!;
    },
  };
}

const kindSchema = { type: 'string', enum: [...kinds] };
const itemSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['label', 'done'],
  properties: {
    id: { type: 'string', format: 'uuid' },
    label: { type: 'string', minLength: 1, maxLength: 120 },
    done: { type: 'boolean' },
  },
};
const rowSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'id',
    'kind',
    'windowStart',
    'windowEnd',
    'location',
    'contactId',
    'contactName',
    'checklist',
    'done',
    'version',
    'conflicts',
  ],
  properties: {
    id: { type: 'string', format: 'uuid' },
    kind: kindSchema,
    windowStart: { type: ['string', 'null'], format: 'date-time' },
    windowEnd: { type: ['string', 'null'], format: 'date-time' },
    location: { type: 'string' },
    contactId: { type: ['string', 'null'], format: 'uuid' },
    contactName: { type: ['string', 'null'] },
    checklist: { type: 'array', items: itemSchema },
    done: { type: 'boolean' },
    version: { type: 'integer', minimum: 1 },
    conflicts: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['reservationId', 'resourceName', 'startsAt', 'endsAt'],
        properties: {
          reservationId: { type: 'string', format: 'uuid' },
          resourceName: { type: 'string' },
          startsAt: { type: 'string', format: 'date-time' },
          endsAt: { type: 'string', format: 'date-time' },
        },
      },
    },
  },
};
const eventParams = {
  type: 'object',
  required: ['eventId', 'kind'],
  properties: { eventId: { type: 'string', format: 'uuid' }, kind: kindSchema },
};

export function registerLogisticsRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  const repo = logisticsRepository(pool, tenantId);
  function failure(error: unknown, reply: FastifyReply) {
    if (error instanceof LogisticsError)
      return reply
        .code(
          error.message === 'conflict'
            ? 409
            : error.message === 'event_not_found' ||
                error.message === 'contact_not_found'
              ? 404
              : 400,
        )
        .send({ error: error.message });
    throw error;
  }
  app.get<{ Params: { eventId: string } }>(
    '/api/v1/events/:eventId/logistics',
    {
      schema: {
        params: {
          type: 'object',
          required: ['eventId'],
          properties: { eventId: { type: 'string', format: 'uuid' } },
        },
        response: { 200: { type: 'array', items: rowSchema } },
      },
    },
    async (request, reply) => {
      try {
        return await repo.list(request.params.eventId);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.put<{
    Params: { eventId: string; kind: LogisticsKind };
    Body: LogisticsInput;
  }>(
    '/api/v1/events/:eventId/logistics/:kind',
    {
      schema: {
        params: eventParams,
        body: {
          type: 'object',
          additionalProperties: false,
          properties: {
            windowStart: { type: ['string', 'null'], format: 'date-time' },
            windowEnd: { type: ['string', 'null'], format: 'date-time' },
            location: { type: 'string', maxLength: 200 },
            contactId: { type: ['string', 'null'], format: 'uuid' },
            checklist: { type: 'array', maxItems: 50, items: itemSchema },
            done: { type: 'boolean' },
            version: { type: 'integer', minimum: 1 },
          },
        },
        response: { 200: rowSchema },
      },
    },
    async (request, reply) => {
      try {
        return await repo.save(
          request.params.eventId,
          request.params.kind,
          request.body,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}
