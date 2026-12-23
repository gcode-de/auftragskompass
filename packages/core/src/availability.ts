// C029.1: the public availability projection (Lastenheft 6.21, WK-03 to
// WK-06). It counts the free photo boxes per day from the configured box
// categories, the active reservations (their periods already carry the
// configured buffer days) and the operator's status rules. The output holds
// counts and levels only - never names, places or booking details (WK-06).
// The local core stays authoritative for reservations (WK-18); this module
// only derives what may travel outward.
import { Temporal } from '@js-temporal/polyfill';
import type { Pool } from 'pg';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { sql } from 'drizzle-orm';
import { database, type Connection } from './database.js';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { appendAudit } from './audit.js';
import { bufferedPeriod, eventBasePeriod } from './reservation-rules.js';

export const availabilityRules = [
  'inquiry',
  'option',
  'booked',
  'unavailable',
  'cancelled',
  'blocked',
] as const;
export type AvailabilityRule = (typeof availabilityRules)[number];
export type AvailabilitySettings = {
  /** Which statuses reduce the public availability (WK-04). */
  reducingStatuses: AvailabilityRule[];
  /** Resource categories whose stock counts as public photo boxes (WK-03). */
  boxCategories: string[];
  /** How many days ahead the projection reaches (1..365). */
  horizonDays: number;
};
/** Defaults: confirmed states and blocks reduce; inquiries and cancellations
 * keep the calendar open, because an inquiry should still reach the business. */
export const availabilitySettingsDrafts: AvailabilitySettings = {
  reducingStatuses: ['option', 'booked', 'unavailable', 'blocked'],
  boxCategories: ['Fotobox'],
  horizonDays: 365,
};
export type AvailabilityLevel =
  'available' | 'one_left' | 'on_request' | 'booked';
export type AvailabilityDay = {
  date: string;
  freeUnits: number;
  level: AvailabilityLevel;
};
export type AvailabilitySnapshot = {
  generatedAt: string;
  timeZone: string;
  horizonDays: number;
  days: AvailabilityDay[];
};
export type AvailabilityResourceRow = {
  id: string;
  category: string;
  quantity: number;
  blocked: boolean;
};
export type AvailabilityReservationRow = {
  resourceId: string;
  unitId: string;
  state: 'hold' | 'booked' | 'blocked' | 'released' | 'expired';
  /** The event's base status code, or null without an event. */
  eventStatus: string | null;
  startsAt: string;
  endsAt: string;
};
/** AVAIL-04: an event that takes place but has no resource assigned yet. */
export type AvailabilityUnassignedRow = {
  eventStatus: string;
  startsAt: string;
  endsAt: string;
};

const ACTIVE = new Set(['hold', 'booked', 'blocked']);
const CONFIRMED_STATE = new Set(['booked', 'blocked']);
const CONFIRMED_STATUS = new Set(['booked', 'unavailable']);

export function projectAvailability(input: {
  timeZone: string;
  /** First projected day, YYYY-MM-DD in the tenant timezone. */
  from: string;
  resources: AvailabilityResourceRow[];
  reservations: AvailabilityReservationRow[];
  unassigned?: AvailabilityUnassignedRow[];
  settings: AvailabilitySettings;
  now?: Date;
}): AvailabilitySnapshot {
  const { timeZone, from, resources, reservations, settings } = input;
  const unassigned = input.unassigned ?? [];
  const reducing = new Set<string>(settings.reducingStatuses);
  const categories = new Set(settings.boxCategories);
  const boxes = resources.filter((resource) =>
    categories.has(resource.category),
  );
  const boxIds = new Set(boxes.map((box) => box.id));
  // Accessories never decide about the photo boxes.
  const active = reservations.filter(
    (row) => ACTIVE.has(row.state) && boxIds.has(row.resourceId),
  );
  const start = Temporal.PlainDate.from(from);
  const days: AvailabilityDay[] = [];
  for (let index = 0; index < settings.horizonDays; index++) {
    const date = start.add({ days: index });
    // Day boundaries in the tenant timezone; the stored periods already
    // include the buffer days (bufferedPeriod runs when planning).
    const dayStart = date.toZonedDateTime(timeZone).epochMilliseconds;
    const dayEnd = date
      .add({ days: 1 })
      .toZonedDateTime(timeZone).epochMilliseconds;
    const covers = (row: { startsAt: string; endsAt: string }) =>
      Date.parse(row.startsAt) < dayEnd && Date.parse(row.endsAt) > dayStart;
    const occupants = active.filter((row) => {
      if (!covers(row)) return false;
      if (row.state === 'blocked') return reducing.has('blocked');
      // An eventless hold or block still reduces: safety before data bugs.
      return row.eventStatus === null || reducing.has(row.eventStatus);
    });
    let freeUnits = 0;
    for (const box of boxes) {
      const capacity =
        box.blocked && reducing.has('blocked') ? 0 : box.quantity;
      const occupied = new Set(
        occupants
          .filter((row) => row.resourceId === box.id)
          .map((row) => row.unitId),
      ).size;
      freeUnits += Math.max(0, capacity - occupied);
    }
    // AVAIL-04: each event without a resource will still take one box.
    const waiting = unassigned.filter(
      (row) => reducing.has(row.eventStatus) && covers(row),
    );
    freeUnits = Math.max(0, freeUnits - waiting.length);
    // A day with only soft occupants (options, holds) stays open for
    // inquiries; any confirmed occupant makes it ausgebucht (WK-05).
    const confirmed =
      occupants.some(
        (row) =>
          CONFIRMED_STATE.has(row.state) ||
          (row.eventStatus !== null && CONFIRMED_STATUS.has(row.eventStatus)),
      ) || waiting.some((row) => CONFIRMED_STATUS.has(row.eventStatus));
    days.push({
      date: date.toString(),
      freeUnits,
      level:
        freeUnits >= 2
          ? 'available'
          : freeUnits === 1
            ? 'one_left'
            : confirmed
              ? 'booked'
              : 'on_request',
    });
  }
  return {
    generatedAt: (input.now ?? new Date()).toISOString(),
    timeZone,
    horizonDays: settings.horizonDays,
    days,
  };
}

type ReviewedSql = {
  execute: (query: ReturnType<typeof sql>) => Promise<unknown>;
};
async function query<T>(
  connection: Connection,
  statement: ReturnType<typeof sql>,
) {
  const result = (await (
    database(connection) as unknown as ReviewedSql
  ).execute(statement)) as { rows: T[] };
  return result.rows;
}

export class AvailabilitySettingsError extends Error {}

export async function availabilitySettings(
  connection: Connection,
  tenantId: string,
): Promise<AvailabilitySettings & { version: number }> {
  const [row] = await query<{
    reducing_statuses: AvailabilityRule[];
    box_categories: string[];
    horizon_days: number;
    version: number;
  }>(
    connection,
    sql`SELECT reducing_statuses, box_categories, horizon_days, version
          FROM availability_settings WHERE tenant_id = ${tenantId}`,
  );
  if (!row) return { ...availabilitySettingsDrafts, version: 0 };
  return {
    reducingStatuses: row.reducing_statuses,
    boxCategories: row.box_categories,
    horizonDays: row.horizon_days,
    version: row.version,
  };
}

const settingsSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['reducingStatuses', 'boxCategories', 'horizonDays'],
  properties: {
    reducingStatuses: {
      type: 'array',
      items: { type: 'string', enum: [...availabilityRules] },
      uniqueItems: true,
      maxItems: availabilityRules.length,
    },
    boxCategories: {
      type: 'array',
      items: { type: 'string', minLength: 1, maxLength: 120 },
      maxItems: 20,
    },
    horizonDays: { type: 'integer', minimum: 1, maximum: 365 },
  },
};

export function registerAvailabilityRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
  options: { now?: () => Date } = {},
) {
  const now = options.now ?? (() => new Date());
  const settingsResponse = {
    ...settingsSchema,
    required: [...settingsSchema.required, 'version'],
    properties: {
      ...settingsSchema.properties,
      version: { type: 'integer', minimum: 0 },
    },
  };
  app.get('/api/v1/settings/availability', async (request, reply) => {
    if (!request.authSession)
      return reply.code(401).send({ error: 'unauthorized' });
    try {
      return await database(pool).transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, request.authSession!.userId);
        return availabilitySettings(tx, tenantId);
      });
    } catch (error) {
      return failure(error, reply);
    }
  });
  app.put<{ Body: AvailabilitySettings & { version: number } }>(
    '/api/v1/settings/availability',
    {
      schema: {
        body: {
          ...settingsSchema,
          required: [...settingsSchema.required, 'version'],
          properties: {
            ...settingsSchema.properties,
            version: { type: 'integer', minimum: 0 },
          },
        },
        response: { 200: settingsResponse },
      },
    },
    async (request, reply) => {
      try {
        return await database(pool).transaction(async (tx) => {
          await lockTenant(tx, tenantId);
          await requireAdministrator(tx, tenantId, request.authSession!.userId);
          const current = await availabilitySettings(tx, tenantId);
          if (current.version !== request.body.version)
            throw new AvailabilitySettingsError('conflict');
          const body = request.body;
          await query(
            tx,
            sql`INSERT INTO availability_settings
                  (tenant_id, reducing_statuses, box_categories, horizon_days, version, updated_at)
                VALUES (${tenantId}, ${JSON.stringify(body.reducingStatuses)}::jsonb,
                        ${JSON.stringify(body.boxCategories)}::jsonb,
                        ${body.horizonDays}, 1, ${now()})
                ON CONFLICT (tenant_id) DO UPDATE
                  SET reducing_statuses = EXCLUDED.reducing_statuses,
                      box_categories = EXCLUDED.box_categories,
                      horizon_days = EXCLUDED.horizon_days,
                      version = availability_settings.version + 1,
                      updated_at = EXCLUDED.updated_at`,
          );
          await appendAudit(
            tx,
            tenantId,
            'availability.settings_updated',
            request.authSession!.userId,
            null,
          );
          return availabilitySettings(tx, tenantId);
        });
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}

function failure(error: unknown, reply: FastifyReply) {
  if (error instanceof AccessError)
    return reply.code(403).send({ error: 'forbidden' });
  if (error instanceof AvailabilitySettingsError)
    return reply.code(409).send({ error: 'conflict' });
  throw error;
}

/** Loads the tenant's settings, resources and active reservations and derives
 * the anonymized snapshot (C030 hands it to the gateway later). */
export async function availabilitySnapshot(
  pool: Pool,
  tenantId: string,
  options: { now?: () => Date } = {},
): Promise<AvailabilitySnapshot> {
  const now = options.now ?? (() => new Date());
  return database(pool).transaction(async (tx) => {
    const [tenant] = await query<{ timezone: string }>(
      tx,
      sql`SELECT timezone FROM tenants WHERE id = ${tenantId}`,
    );
    if (!tenant) throw new AvailabilitySettingsError('tenant_missing');
    const settings = await availabilitySettings(tx, tenantId);
    // AVAIL-04: an archived or inactive box cannot be rented out any more.
    const resources = await query<
      AvailabilityResourceRow & { beforeDays: number; afterDays: number }
    >(
      tx,
      sql`SELECT id, category, quantity, blocked,
                 before_days AS "beforeDays", after_days AS "afterDays"
            FROM resources
           WHERE tenant_id = ${tenantId} AND state = 'active'`,
    );
    const reservations = await query<{
      resourceId: string;
      unitId: string;
      state: AvailabilityReservationRow['state'];
      eventStatus: string | null;
      startsAt: Date | string;
      endsAt: Date | string;
    }>(
      tx,
      sql`SELECT ru.resource_id AS "resourceId", res.unit_id AS "unitId",
                 res.state, e.status AS "eventStatus",
                 res.starts_at AS "startsAt", res.ends_at AS "endsAt"
              FROM reservations res
              JOIN resource_units ru ON ru.id = res.unit_id
              LEFT JOIN events e ON e.id = res.event_id
             WHERE res.tenant_id = ${tenantId}
               AND res.state IN ('hold', 'booked', 'blocked')`,
    );
    // Unavailable and cancelled events release their boxes (RE-10), so without
    // a reservation they never take one, whatever the status rules say. The
    // same goes for an option whose hold expired or was released.
    const waiting = await query<{
      status: string;
      eventDate: string;
      startsAt: Date | string | null;
      endsAt: Date | string | null;
      timeZone: string;
    }>(
      tx,
      sql`SELECT e.status, e.event_date::text AS "eventDate",
                 e.starts_at AS "startsAt", e.ends_at AS "endsAt",
                 e.time_zone AS "timeZone"
            FROM events e
           WHERE e.tenant_id = ${tenantId} AND e.deleted_at IS NULL
             AND e.status IN ('inquiry', 'option', 'booked')
             AND e.event_date >= ${now().toISOString()}::timestamptz::date - 400
             AND NOT EXISTS (
               SELECT 1 FROM reservations r
                WHERE r.tenant_id = e.tenant_id AND r.event_id = e.id
                  AND (e.status <> 'booked'
                       OR r.state IN ('hold', 'booked', 'blocked')))`,
    );
    // Which box it will be is open, so the longest buffer applies.
    const boxes = resources.filter((row) =>
        settings.boxCategories.includes(row.category),
      ),
      beforeDays = Math.max(0, ...boxes.map((row) => row.beforeDays)),
      afterDays = Math.max(0, ...boxes.map((row) => row.afterDays));
    const date = (value: Date | string | null) => value && new Date(value);
    const unassigned = waiting.map((row) => {
      const [start, end] = eventBasePeriod({
        eventDate: row.eventDate,
        startsAt: date(row.startsAt) || null,
        endsAt: date(row.endsAt) || null,
        timeZone: row.timeZone,
      });
      const period = bufferedPeriod(
        start,
        end,
        row.timeZone,
        beforeDays,
        afterDays,
      );
      return {
        eventStatus: row.status,
        startsAt: period.startsAt.toISOString(),
        endsAt: period.endsAt.toISOString(),
      };
    });
    return projectAvailability({
      unassigned,
      timeZone: tenant.timezone,
      from: Temporal.Instant.from(now().toISOString())
        .toZonedDateTimeISO(tenant.timezone)
        .toPlainDate()
        .toString(),
      resources,
      reservations: reservations.map((row) => ({
        ...row,
        startsAt: new Date(row.startsAt).toISOString(),
        endsAt: new Date(row.endsAt).toISOString(),
      })),
      settings: {
        reducingStatuses: settings.reducingStatuses,
        boxCategories: settings.boxCategories,
        horizonDays: settings.horizonDays,
      },
      now: now(),
    });
  });
}
