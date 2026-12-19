import { sql, type SQL } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import {
  normalizeTaskAction,
  TaskActionError,
  taskActionSchema,
  type TaskAction,
} from './task-actions.js';
import { syncWorkflowTasks } from './workflows.js';

// TASKS-01: tasks for one operator, with or without an event. Tasks of a
// deleted event leave every list; the record keeps them for a restore.
export type TaskStatus = 'open' | 'done' | 'dismissed';
// DESIGN-58 (Nr. 23): where a task came from. The pointer stays fixed once
// the task exists; a source always belongs to the task's event.
export type TaskSource = { kind: 'note' | 'mail'; id: string };
export type TaskInput = {
  title: string;
  description: string;
  eventId: string | null;
  dueDate: string;
  dueTime: string | null;
  action: TaskAction | null;
  source?: TaskSource | null;
};
export type TaskUpdate = TaskInput & { status: TaskStatus; version: number };
export type Task = TaskInput & {
  id: string;
  eventName: string | null;
  eventDate: string | null;
  eventTypeName: string | null;
  workflowName: string | null;
  pinned: boolean;
  contactPhone: string | null;
  // TASKS-04: the round of a repeating step and the system's own closing.
  occurrence: number;
  repeatMax: number | null;
  lapsed: boolean;
  status: TaskStatus;
  resolvedAt: string | null;
  version: number;
  source: TaskSource | null;
};
export class TaskError extends Error {}

export function taskRepository(pool: Pool, tenantId: string) {
  const db = drizzle(pool);
  async function select(where: SQL) {
    const { rows } = await db.execute<Task>(sql`
      SELECT t.id, t.event_id AS "eventId", e.name AS "eventName",
             e.event_date::text AS "eventDate", m.name AS "eventTypeName",
             t.title, t.description, t.due_date::text AS "dueDate",
             to_char(t.due_time, 'HH24:MI') AS "dueTime", t.status,
             to_json(t.resolved_at)#>>'{}' AS "resolvedAt", t.version,
             w.name AS "workflowName", t.due_pinned AS pinned, t.action,
             t.source,
             t.occurrence, s.repeat_max AS "repeatMax",
             t.resolved_reason IS NOT NULL AS lapsed,
             (SELECT coalesce(nullif(c.mobile, ''), nullif(c.phone, ''))
                FROM event_contacts ec
                JOIN contacts c
                  ON c.tenant_id = ec.tenant_id AND c.id = ec.contact_id
               WHERE ec.tenant_id = t.tenant_id AND ec.event_id = t.event_id
                 AND ec.role = 'primary') AS "contactPhone"
        FROM tasks t
        LEFT JOIN workflows w ON w.tenant_id = t.tenant_id AND w.id = t.workflow_id
        LEFT JOIN workflow_steps s
          ON s.tenant_id = t.tenant_id AND s.id = t.step_id
        LEFT JOIN events e ON e.tenant_id = t.tenant_id AND e.id = t.event_id
        LEFT JOIN master_data m
          ON m.tenant_id = e.tenant_id AND m.id = e.event_type_id
       WHERE t.tenant_id = ${tenantId}
         AND (t.event_id IS NULL OR e.deleted_at IS NULL)
         AND ${where}
       ORDER BY t.due_date, t.due_time NULLS FIRST, t.title, t.id`);
    return rows;
  }
  async function requireEvent(eventId: string | null) {
    if (!eventId) return;
    const { rows } = await db.execute(sql`
      SELECT 1 FROM events WHERE tenant_id = ${tenantId} AND id = ${eventId}
         AND deleted_at IS NULL`);
    if (!rows.length) throw new TaskError('event_not_found');
  }
  return {
    async timeZone() {
      const { rows } = await db.execute<{ timezone: string }>(sql`
        SELECT timezone FROM tenants WHERE id = ${tenantId}`);
      return rows[0]!.timezone;
    },
    async list(filter: {
      status: TaskStatus | 'all';
      eventId?: string | undefined;
    }) {
      await syncWorkflowTasks(db, tenantId);
      return select(sql`
        (${filter.status} = 'all' OR t.status = ${filter.status})
        AND (${filter.eventId ?? null}::uuid IS NULL
             OR t.event_id = ${filter.eventId ?? null}::uuid)`);
    },
    async create(actorId: string, input: TaskInput) {
      await requireEvent(input.eventId);
      // DESIGN-58: a source always belongs to the task's event.
      if (input.source && !input.eventId)
        throw new TaskError('source_needs_event');
      const action = actionJson(input),
        source = sourceJson(input.source);
      const { rows } = await db.execute<{ id: string }>(sql`
        INSERT INTO tasks (tenant_id, event_id, title, description, due_date,
                           due_time, created_by, action, source)
        VALUES (${tenantId}, ${input.eventId}, ${input.title.trim()},
                ${input.description}, ${input.dueDate}, ${input.dueTime},
                ${actorId}, ${action}::jsonb, ${source}::jsonb)
        RETURNING id`);
      return (await select(sql`t.id = ${rows[0]!.id}`))[0]!;
    },
    async update(actorId: string, id: string, input: TaskUpdate) {
      await requireEvent(input.eventId);
      const action = actionJson(input);
      const { rows } = await db.execute<{ id: string }>(sql`
        UPDATE tasks
           SET event_id = ${input.eventId}, title = ${input.title.trim()},
               action = ${action}::jsonb,
               description = ${input.description}, due_date = ${input.dueDate},
               due_time = ${input.dueTime}, status = ${input.status},
               -- A workflow task keeps a date the operator set by hand.
               due_pinned = due_pinned OR (step_id IS NOT NULL AND
                 (due_date, due_time) IS DISTINCT FROM
                 (${input.dueDate}::date, ${input.dueTime}::time)),
               resolved_at = CASE WHEN ${input.status} = 'open' THEN NULL
                                  WHEN status = ${input.status} THEN resolved_at
                                  ELSE now() END,
               resolved_by = CASE WHEN ${input.status} = 'open' THEN NULL
                                  WHEN status = ${input.status} THEN resolved_by
                                  ELSE ${actorId}::uuid END,
               resolved_reason = CASE WHEN status = ${input.status}
                                      THEN resolved_reason END,
               version = version + 1
         WHERE tenant_id = ${tenantId} AND id = ${id}
           AND version = ${input.version}
           -- DESIGN-58: a sourced task keeps the event its source lives in.
           AND (source IS NULL OR event_id = ${input.eventId}::uuid)
        RETURNING id`);
      if (!rows[0]) {
        const exists = await db.execute<{
          sourced: boolean;
          event_id: string | null;
        }>(sql`
          SELECT source IS NOT NULL AS sourced, event_id
            FROM tasks WHERE tenant_id = ${tenantId} AND id = ${id}`);
        if (!exists.rows.length) throw new TaskError('not_found');
        throw new TaskError(
          exists.rows[0]!.sourced &&
            String(exists.rows[0]!.event_id) !== String(input.eventId)
            ? 'source_event_fixed'
            : 'conflict',
        );
      }
      return (await select(sql`t.id = ${id}`))[0]!;
    },
    // TASKS-03: the editor a task opened was saved or sent. Only an open task
    // whose action says so is closed; a repeat changes nothing.
    async actionDone(actorId: string, id: string) {
      const { rows } = await db.execute<{ done: boolean }>(sql`
        WITH closed AS (
          UPDATE tasks
             SET status = 'done', resolved_at = now(),
                 resolved_by = ${actorId}, version = version + 1
           WHERE tenant_id = ${tenantId} AND id = ${id} AND status = 'open'
             AND (action->>'completes')::boolean
          RETURNING id)
        SELECT EXISTS (SELECT 1 FROM closed) AS done
          FROM tasks WHERE tenant_id = ${tenantId} AND id = ${id}`);
      if (!rows.length) throw new TaskError('not_found');
      return rows[0]!.done;
    },
  };
}

function actionJson(input: TaskInput) {
  try {
    const action = normalizeTaskAction(input.action, {
      hasEvent: input.eventId !== null,
    });
    return action && JSON.stringify(action);
  } catch (error) {
    if (error instanceof TaskActionError) throw new TaskError(error.message);
    throw error;
  }
}

// DESIGN-58: the source is a shape-checked pointer, never a copied text.
const sourceIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function sourceJson(source: TaskSource | null | undefined) {
  if (source == null) return null;
  if (
    (source.kind !== 'note' && source.kind !== 'mail') ||
    !sourceIdPattern.test(source.id)
  )
    throw new TaskError('invalid_source');
  return JSON.stringify({ kind: source.kind, id: source.id });
}

const status = { type: 'string', enum: ['open', 'done', 'dismissed'] };
const nullableText = { type: ['string', 'null'] };
// DESIGN-58: the source pointer of a task; optional on create, fixed after.
const taskSourceSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['kind', 'id'],
  properties: {
    kind: { type: 'string', enum: ['note', 'mail'] },
    id: { type: 'string', format: 'uuid' },
  },
};
const inputProperties = {
  title: { type: 'string', minLength: 1, maxLength: 200, pattern: '\\S' },
  description: { type: 'string', maxLength: 4000 },
  eventId: { type: ['string', 'null'], format: 'uuid' },
  dueDate: { type: 'string', format: 'date' },
  dueTime: {
    type: ['string', 'null'],
    pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$',
  },
  action: taskActionSchema,
};
const inputRequired = [
  'title',
  'description',
  'eventId',
  'dueDate',
  'dueTime',
  'action',
];
const taskSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    ...inputRequired,
    'id',
    'eventName',
    'eventDate',
    'eventTypeName',
    'workflowName',
    'pinned',
    'contactPhone',
    'occurrence',
    'repeatMax',
    'lapsed',
    'status',
    'resolvedAt',
    'version',
    'source',
  ],
  properties: {
    ...inputProperties,
    title: { type: 'string' },
    description: { type: 'string' },
    eventId: nullableText,
    dueDate: { type: 'string' },
    dueTime: nullableText,
    id: { type: 'string' },
    eventName: nullableText,
    eventDate: nullableText,
    eventTypeName: nullableText,
    workflowName: nullableText,
    pinned: { type: 'boolean' },
    contactPhone: nullableText,
    occurrence: { type: 'integer' },
    repeatMax: { type: ['integer', 'null'] },
    lapsed: { type: 'boolean' },
    status,
    resolvedAt: nullableText,
    version: { type: 'integer' },
    source: { ...taskSourceSchema, type: ['object', 'null'] },
  },
};

export function registerTaskRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  const repo = taskRepository(pool, tenantId);
  function failure(error: unknown, reply: FastifyReply) {
    if (error instanceof TaskError)
      return reply
        .code(
          error.message === 'conflict'
            ? 409
            : error.message === 'not_found' ||
                error.message === 'event_not_found'
              ? 404
              : 400,
        )
        .send({ error: error.message });
    throw error;
  }
  app.get<{ Querystring: { status?: TaskStatus | 'all'; eventId?: string } }>(
    '/api/v1/tasks',
    {
      schema: {
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: {
            status: { type: 'string', enum: [...status.enum, 'all'] },
            eventId: { type: 'string', format: 'uuid' },
          },
        },
        response: { 200: { type: 'array', items: taskSchema } },
      },
    },
    async (request, reply) => {
      const [tasks, timeZone] = await Promise.all([
        repo.list({
          status: request.query.status ?? 'open',
          eventId: request.query.eventId,
        }),
        repo.timeZone(),
      ]);
      reply.header('x-tenant-time-zone', timeZone);
      return tasks;
    },
  );
  app.post<{ Body: TaskInput }>(
    '/api/v1/tasks',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: inputRequired,
          // DESIGN-58: the source is optional on create and fixed after.
          properties: { ...inputProperties, source: taskSourceSchema },
        },
        response: { 201: taskSchema },
      },
    },
    async (request, reply) => {
      try {
        const task = await repo.create(
          request.authSession!.userId,
          request.body,
        );
        return reply.code(201).send(task);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.put<{ Params: { id: string }; Body: TaskUpdate }>(
    '/api/v1/tasks/:id',
    {
      schema: {
        params: {
          type: 'object',
          required: ['id'],
          properties: { id: { type: 'string', format: 'uuid' } },
        },
        body: {
          type: 'object',
          additionalProperties: false,
          required: [...inputRequired, 'status', 'version'],
          properties: {
            ...inputProperties,
            status,
            version: { type: 'integer', minimum: 1 },
          },
        },
        response: { 200: taskSchema },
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
  app.post<{ Params: { id: string } }>(
    '/api/v1/tasks/:id/action-done',
    {
      schema: {
        params: {
          type: 'object',
          required: ['id'],
          properties: { id: { type: 'string', format: 'uuid' } },
        },
      },
    },
    async (request, reply) => {
      try {
        await repo.actionDone(request.authSession!.userId, request.params.id);
        return reply.code(204).send();
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}
