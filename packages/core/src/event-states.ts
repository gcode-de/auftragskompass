// STATUS-01: tenant event statuses. Each one rests on one of the five base
// statuses, which keep steering reservations, deadlines and filters. The five
// seeded rows are ordinary rows: they can be renamed like any other. A status
// can be deleted unless it is the last one of its base - an event always needs
// a status, and the base decides what the status does.
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { database, type Connection } from './database.js';
import { eventStates, events } from './schema.js';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { appendAudit } from './audit.js';
import { eventStatuses } from './master-data.js';

export type BaseStatus = (typeof eventStatuses)[number]['code'];
export type EventStateInput = {
  name: string;
  emoji: string;
  position: number;
};
export class EventStateError extends Error {}

const baseOrder = new Map<string, number>(
  eventStatuses.map((status, index) => [status.code, index]),
);
function byBase<T extends { baseStatus: string }>(rows: T[]) {
  return [...rows].sort(
    (a, b) => baseOrder.get(a.baseStatus)! - baseOrder.get(b.baseStatus)!,
  );
}
function clean(input: EventStateInput): EventStateInput {
  const name = input.name.trim(),
    emoji = input.emoji.trim();
  if (!name || name.length > 60 || [...emoji].length > 4)
    throw new EventStateError('invalid_fields');
  return { name, emoji, position: input.position };
}

export function eventStateRepository(pool: Connection, tenantId: string) {
  const db = database(pool);
  const scope = eq(eventStates.tenantId, tenantId);
  async function list(connection: Connection = pool) {
    const rows = await database(connection)
      .select({
        id: eventStates.id,
        baseStatus: eventStates.baseStatus,
        name: eventStates.name,
        emoji: eventStates.emoji,
        position: eventStates.position,
        version: eventStates.version,
        eventCount: sql<number>`(SELECT count(*)::int FROM events e
          WHERE e.tenant_id = ${eventStates.tenantId}
            AND e.state_id = ${eventStates.id} AND e.deleted_at IS NULL)`,
      })
      .from(eventStates)
      .where(scope)
      .orderBy(asc(eventStates.position), asc(eventStates.name));
    return byBase(rows);
  }
  function translate(error: unknown): never {
    const code = (error as { cause?: { code?: string }; code?: string })?.cause
      ?.code;
    if (code === '23505') throw new EventStateError('name_exists');
    throw error;
  }
  return {
    list: () => list(),
    /** The label of each base: the first status of it by position. */
    async labels() {
      const rows = await list();
      return eventStatuses.map(({ code, label }) => ({
        code,
        label: rows.find((row) => row.baseStatus === code)?.name ?? label,
      }));
    },
    async create(
      actorId: string,
      input: EventStateInput & { baseStatus: BaseStatus },
    ) {
      const values = clean(input);
      return db
        .transaction(async (tx) => {
          await lockTenant(tx, tenantId);
          await requireAdministrator(tx, tenantId, actorId);
          const id = randomUUID();
          await tx
            .insert(eventStates)
            .values({ ...values, tenantId, id, baseStatus: input.baseStatus });
          await appendAudit(tx, tenantId, 'event_state.created', actorId, id);
          return (await list(tx)).find((row) => row.id === id)!;
        })
        .catch(translate);
    },
    async update(
      actorId: string,
      id: string,
      input: EventStateInput & { version: number },
    ) {
      const values = clean(input);
      return db
        .transaction(async (tx) => {
          await lockTenant(tx, tenantId);
          await requireAdministrator(tx, tenantId, actorId);
          const [row] = await tx
            .update(eventStates)
            .set({ ...values, version: input.version + 1 })
            .where(
              and(
                scope,
                eq(eventStates.id, id),
                eq(eventStates.version, input.version),
              ),
            )
            .returning({ id: eventStates.id });
          if (!row) {
            const [exists] = await tx
              .select({ id: eventStates.id })
              .from(eventStates)
              .where(and(scope, eq(eventStates.id, id)));
            throw new EventStateError(exists ? 'conflict' : 'not_found');
          }
          await appendAudit(tx, tenantId, 'event_state.updated', actorId, id);
          return (await list(tx)).find((entry) => entry.id === id)!;
        })
        .catch(translate);
    },
    /**
     * Events with the deleted status move to `replacementId` (same base) or,
     * without one, to the first status of their base.
     */
    async remove(
      actorId: string,
      id: string,
      version: number,
      replacementId: string | null,
    ) {
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const rows = await list(tx),
          row = rows.find((entry) => entry.id === id);
        if (!row) throw new EventStateError('not_found');
        if (row.version !== version) throw new EventStateError('conflict');
        const siblings = rows.filter(
          (entry) => entry.baseStatus === row.baseStatus && entry.id !== id,
        );
        if (!siblings.length) throw new EventStateError('last_of_base');
        if (
          replacementId !== null &&
          !siblings.some((entry) => entry.id === replacementId)
        )
          throw new EventStateError('invalid_replacement');
        await tx
          .update(events)
          .set({ stateId: replacementId })
          .where(and(eq(events.tenantId, tenantId), eq(events.stateId, id)));
        await tx.delete(eventStates).where(and(scope, eq(eventStates.id, id)));
        await appendAudit(tx, tenantId, 'event_state.deleted', actorId, id);
      });
    },
  };
}

export function registerEventStateRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  const repo = eventStateRepository(pool, tenantId);
  const editable = {
    name: { type: 'string', minLength: 1, maxLength: 60 },
    emoji: { type: 'string', maxLength: 16 },
    position: { type: 'integer', minimum: 0, maximum: 9999 },
  };
  const base = {
    type: 'string',
    enum: eventStatuses.map((status) => status.code),
  };
  const version = { type: 'integer', minimum: 1 };
  const row = {
    type: 'object',
    additionalProperties: false,
    required: [
      'id',
      'baseStatus',
      'name',
      'emoji',
      'position',
      'version',
      'eventCount',
    ],
    properties: {
      ...editable,
      id: { type: 'string', format: 'uuid' },
      baseStatus: base,
      version,
      eventCount: { type: 'integer', minimum: 0 },
    },
  };
  const idParams = {
    type: 'object',
    required: ['id'],
    properties: { id: { type: 'string', format: 'uuid' } },
  };
  function failure(error: unknown, reply: FastifyReply) {
    if (error instanceof AccessError)
      return reply.code(403).send({ error: 'forbidden' });
    if (error instanceof EventStateError)
      return reply
        .code(
          error.message === 'not_found'
            ? 404
            : error.message === 'invalid_fields' ||
                error.message === 'invalid_replacement'
              ? 400
              : 409,
        )
        .send({ error: error.message });
    throw error;
  }
  app.get(
    '/api/v1/event-states',
    { schema: { response: { 200: { type: 'array', items: row } } } },
    () => repo.list(),
  );
  app.post<{ Body: EventStateInput & { baseStatus: BaseStatus } }>(
    '/api/v1/event-states',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['baseStatus', 'name', 'emoji', 'position'],
          properties: { ...editable, baseStatus: base },
        },
        response: { 201: row },
      },
    },
    async (request, reply) => {
      try {
        return reply
          .code(201)
          .send(await repo.create(request.authSession!.userId, request.body));
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.put<{
    Params: { id: string };
    Body: EventStateInput & { version: number };
  }>(
    '/api/v1/event-states/:id',
    {
      schema: {
        params: idParams,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['name', 'emoji', 'position', 'version'],
          properties: { ...editable, version },
        },
        response: { 200: row },
      },
    },
    async (request, reply) => {
      try {
        return await repo.update(
          request.authSession!.userId,
          request.params.id,
          request.body,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.delete<{
    Params: { id: string };
    Querystring: { version: number; replacementId?: string };
  }>(
    '/api/v1/event-states/:id',
    {
      schema: {
        params: idParams,
        querystring: {
          type: 'object',
          additionalProperties: false,
          required: ['version'],
          properties: {
            version,
            replacementId: { type: 'string', format: 'uuid' },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        await repo.remove(
          request.authSession!.userId,
          request.params.id,
          request.query.version,
          request.query.replacementId ?? null,
        );
        return reply.code(204).send();
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}

const shown = (state: { name: string; emoji: string }) =>
  state.emoji ? state.emoji + ' ' + state.name : state.name;

/**
 * STATUS-02: SQL for the name an event's status shows - its own status, else
 * the first of its base by position - for queries outside the event file.
 * `alias` is the events table alias of the surrounding query.
 */
export function eventStateLabelSql(alias: string) {
  if (!/^[a-z_]+$/.test(alias)) throw new Error('invalid alias');
  return sql.raw(`(SELECT CASE WHEN s.emoji <> '' THEN s.emoji || ' ' || s.name ELSE s.name END
      FROM event_states s
     WHERE s.tenant_id = ${alias}.tenant_id
       AND (s.id = ${alias}.state_id OR (${alias}.state_id IS NULL AND s.base_status = ${alias}.status))
     ORDER BY s.position, s.name LIMIT 1)`);
}

/** STATUS-02: each base named by its first status; the fixed name without one. */
export async function baseStateNames(
  db: Pick<NodePgDatabase, 'select'>,
  tenantId: string,
): Promise<Map<string, string>> {
  const rows = await db
    .select({
      base: eventStates.baseStatus,
      name: eventStates.name,
      emoji: eventStates.emoji,
    })
    .from(eventStates)
    .where(eq(eventStates.tenantId, tenantId))
    .orderBy(asc(eventStates.position), asc(eventStates.name));
  const names = new Map<string, string>(
    eventStatuses.map(({ code, label }) => [code, label]),
  );
  const named = new Set<string>();
  for (const row of rows)
    if (!named.has(row.base)) {
      named.add(row.base);
      names.set(row.base, shown(row));
    }
  return names;
}
