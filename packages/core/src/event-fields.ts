// FIELDS-01: tenant-defined event fields, like Bookitup's "Eigene Felder". A
// field has a label, a kind and - for a choice - its options. The values live
// in `events.custom_fields`, one jsonb object keyed by field id. A value is
// saved on its own (last write wins per field), so filling in a field never
// races the versioned event form. Deleting a field drops its values or moves
// them into another field of the same kind; the kind itself never changes.
import type { Pool } from 'pg';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { sql } from 'drizzle-orm';
import { Temporal } from '@js-temporal/polyfill';
import { database, type Connection } from './database.js';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { appendAudit } from './audit.js';

export const eventFieldKinds = [
  'text',
  'textarea',
  'number',
  'date',
  'select',
  'checkbox',
] as const;
export type EventFieldKind = (typeof eventFieldKinds)[number];
export type EventFieldInput = {
  label: string;
  options: string[];
  position: number;
};
export type EventField = EventFieldInput & {
  id: string;
  kind: EventFieldKind;
  version: number;
  valueCount: number;
};
export type EventFieldValue = string | number | boolean;
// FIELDS-02: the two built-in fields a tenant may rename or hide.
export const builtinFieldDefaults = {
  package: 'Fotobox-Paket',
  source: 'Anfragequelle',
} as const;
export type BuiltinFieldKey = keyof typeof builtinFieldDefaults;
export type BuiltinField = {
  key: BuiltinFieldKey;
  label: string;
  hidden: boolean;
  version: number;
};
export class EventFieldError extends Error {}

const textLimits: Partial<Record<EventFieldKind, number>> = {
  text: 500,
  textarea: 4000,
};

function cleanDefinition(kind: EventFieldKind, input: EventFieldInput) {
  const label = input.label.trim(),
    options = input.options.map((option) => option.trim());
  if (!label || label.length > 80) throw new EventFieldError('invalid_fields');
  if (kind === 'select') {
    if (
      !options.length ||
      options.length > 50 ||
      options.some((option) => !option || option.length > 60) ||
      new Set(options.map((option) => option.toLowerCase())).size !==
        options.length
    )
      throw new EventFieldError('invalid_options');
  } else if (options.length) throw new EventFieldError('invalid_options');
  return { label, options, position: input.position };
}

/** The stored form of a value, or null to clear it. */
export function eventFieldValue(
  field: { kind: EventFieldKind; options: readonly string[] },
  value: unknown,
): EventFieldValue | null {
  if (value === null || value === '') return null;
  switch (field.kind) {
    case 'text':
    case 'textarea': {
      if (typeof value !== 'string') break;
      const text = value.trim();
      if (text.length > textLimits[field.kind]!) break;
      return text || null;
    }
    case 'number':
      if (typeof value === 'number' && Number.isFinite(value))
        if (Math.abs(value) < 1e12) return value;
      break;
    case 'date':
      if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value))
        try {
          return Temporal.PlainDate.from(value, {
            overflow: 'reject',
          }).toString();
        } catch {
          break;
        }
      break;
    case 'select':
      if (typeof value === 'string' && field.options.includes(value))
        return value;
      break;
    case 'checkbox':
      if (typeof value === 'boolean') return value;
      break;
  }
  throw new EventFieldError('invalid_value');
}

type Row = {
  id: string;
  label: string;
  kind: EventFieldKind;
  options: string[];
  position: number;
  version: number;
  value_count: number;
};
function toField(row: Row): EventField {
  return {
    id: row.id,
    label: row.label,
    kind: row.kind,
    options: row.options,
    position: row.position,
    version: row.version,
    valueCount: row.value_count,
  };
}

type ReviewedSql = {
  execute: (query: ReturnType<typeof sql>) => Promise<unknown>;
};
function reviewed(connection: Connection): ReviewedSql {
  return database(connection) as unknown as ReviewedSql;
}

export function eventFieldRepository(pool: Connection, tenantId: string) {
  const db = database(pool);
  async function rows(connection: Connection = pool) {
    const result = (await reviewed(connection).execute(sql`
      SELECT f.id, f.label, f.kind, f.options, f.position, f.version,
             (SELECT count(*)::int FROM events e
               WHERE e.tenant_id = f.tenant_id AND e.deleted_at IS NULL
                 AND e.custom_fields ? f.id::text) AS value_count
        FROM event_fields f
       WHERE f.tenant_id = ${tenantId}
       ORDER BY f.position, lower(f.label), f.id`)) as unknown as {
      rows: Row[];
    };
    return result.rows.map(toField);
  }
  function translate(error: unknown): never {
    const code = (error as { cause?: { code?: string }; code?: string })?.cause
      ?.code;
    if (code === '23505') throw new EventFieldError('label_exists');
    throw error;
  }
  async function eventValues(connection: Connection, eventId: string) {
    const result = (await reviewed(connection).execute(sql`
      SELECT custom_fields FROM events
       WHERE tenant_id = ${tenantId} AND id = ${eventId}
         AND deleted_at IS NULL`)) as unknown as {
      rows: { custom_fields: Record<string, EventFieldValue> }[];
    };
    const row = result.rows[0];
    if (!row) throw new EventFieldError('not_found');
    return row.custom_fields;
  }
  async function builtins(connection: Connection = pool) {
    const result = (await reviewed(connection).execute(sql`
      SELECT key, label, hidden, version FROM event_builtin_fields
       WHERE tenant_id = ${tenantId}`)) as unknown as { rows: BuiltinField[] };
    // Version 0 = never changed; the first save creates the row.
    return (Object.keys(builtinFieldDefaults) as BuiltinFieldKey[]).map(
      (key) =>
        result.rows.find((row) => row.key === key) ?? {
          key,
          label: builtinFieldDefaults[key],
          hidden: false,
          version: 0,
        },
    );
  }
  return {
    list: () => rows(),
    builtins: () => builtins(),
    async updateBuiltin(
      actorId: string,
      key: BuiltinFieldKey,
      input: { label: string; hidden: boolean; version: number },
    ) {
      const label = input.label.trim();
      if (!label || label.length > 80)
        throw new EventFieldError('invalid_fields');
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const current = (await builtins(tx)).find((row) => row.key === key)!;
        if (current.version !== input.version)
          throw new EventFieldError('conflict');
        await reviewed(tx).execute(sql`
          INSERT INTO event_builtin_fields (tenant_id, key, label, hidden)
          VALUES (${tenantId}, ${key}, ${label}, ${input.hidden})
          ON CONFLICT (tenant_id, key) DO UPDATE
             SET label = EXCLUDED.label, hidden = EXCLUDED.hidden,
                 version = event_builtin_fields.version + 1`);
        await appendAudit(tx, tenantId, 'event_field.updated', actorId);
        return (await builtins(tx)).find((row) => row.key === key)!;
      });
    },
    async create(
      actorId: string,
      input: EventFieldInput & { kind: EventFieldKind },
    ) {
      const values = cleanDefinition(input.kind, input);
      return db
        .transaction(async (tx) => {
          await lockTenant(tx, tenantId);
          await requireAdministrator(tx, tenantId, actorId);
          const result = (await tx.execute(sql`
            INSERT INTO event_fields (tenant_id, label, kind, options, position)
            VALUES (${tenantId}, ${values.label}, ${input.kind},
                    ${JSON.stringify(values.options)}::jsonb, ${values.position})
            RETURNING id`)) as unknown as { rows: { id: string }[] };
          const id = result.rows[0]!.id;
          await appendAudit(tx, tenantId, 'event_field.created', actorId, id);
          return (await rows(tx)).find((field) => field.id === id)!;
        })
        .catch(translate);
    },
    async update(
      actorId: string,
      id: string,
      input: EventFieldInput & { version: number },
    ) {
      return db
        .transaction(async (tx) => {
          await lockTenant(tx, tenantId);
          await requireAdministrator(tx, tenantId, actorId);
          const field = (await rows(tx)).find((entry) => entry.id === id);
          if (!field) throw new EventFieldError('not_found');
          if (field.version !== input.version)
            throw new EventFieldError('conflict');
          const values = cleanDefinition(field.kind, input);
          await tx.execute(sql`
            UPDATE event_fields
               SET label = ${values.label},
                   options = ${JSON.stringify(values.options)}::jsonb,
                   position = ${values.position}, version = version + 1
             WHERE tenant_id = ${tenantId} AND id = ${id}`);
          await appendAudit(tx, tenantId, 'event_field.updated', actorId, id);
          return (await rows(tx)).find((entry) => entry.id === id)!;
        })
        .catch(translate);
    },
    /**
     * Without a target the values are dropped. A target of the same kind takes
     * each value over unless the event already has one there.
     */
    async remove(
      actorId: string,
      id: string,
      version: number,
      targetId: string | null,
    ) {
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const fields = await rows(tx),
          field = fields.find((entry) => entry.id === id);
        if (!field) throw new EventFieldError('not_found');
        if (field.version !== version) throw new EventFieldError('conflict');
        if (targetId !== null) {
          const target = fields.find((entry) => entry.id === targetId);
          if (!target || target.id === id || target.kind !== field.kind)
            throw new EventFieldError('invalid_target');
          await tx.execute(sql`
            UPDATE events
               SET custom_fields = custom_fields
                 || jsonb_build_object(${targetId}::text, custom_fields -> ${id}::text)
             WHERE tenant_id = ${tenantId}
               AND custom_fields ? ${id}::text
               AND NOT custom_fields ? ${targetId}::text`);
        }
        await tx.execute(sql`
          UPDATE events SET custom_fields = custom_fields - ${id}::text
           WHERE tenant_id = ${tenantId} AND custom_fields ? ${id}::text`);
        await tx.execute(sql`
          DELETE FROM event_fields WHERE tenant_id = ${tenantId} AND id = ${id}`);
        await appendAudit(tx, tenantId, 'event_field.deleted', actorId, id);
      });
    },
    async eventFields(eventId: string) {
      const [fields, values] = await Promise.all([
        rows(),
        eventValues(pool, eventId),
      ]);
      return { fields, values };
    },
    async setValue(
      actorId: string,
      eventId: string,
      fieldId: string,
      value: unknown,
    ) {
      return db.transaction(async (tx) => {
        await requireAdministrator(tx, tenantId, actorId);
        const field = (await rows(tx)).find((entry) => entry.id === fieldId);
        if (!field) throw new EventFieldError('not_found');
        await eventValues(tx, eventId);
        const stored = eventFieldValue(field, value);
        await tx.execute(
          stored === null
            ? sql`UPDATE events SET custom_fields = custom_fields - ${fieldId}::text
                   WHERE tenant_id = ${tenantId} AND id = ${eventId}`
            : sql`UPDATE events
                     SET custom_fields = custom_fields
                       || jsonb_build_object(${fieldId}::text, ${JSON.stringify(stored)}::jsonb)
                   WHERE tenant_id = ${tenantId} AND id = ${eventId}`,
        );
        await appendAudit(
          tx,
          tenantId,
          'event.fields_updated',
          actorId,
          eventId,
        );
        return { values: await eventValues(tx, eventId) };
      });
    },
  };
}

export function registerEventFieldRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  const repo = eventFieldRepository(pool, tenantId);
  const editable = {
    label: { type: 'string', minLength: 1, maxLength: 80 },
    options: {
      type: 'array',
      maxItems: 50,
      items: { type: 'string', maxLength: 60 },
    },
    position: { type: 'integer', minimum: 0, maximum: 9999 },
  };
  const kind = { type: 'string', enum: [...eventFieldKinds] };
  const version = { type: 'integer', minimum: 1 };
  const uuid = { type: 'string', format: 'uuid' };
  const field = {
    type: 'object',
    additionalProperties: false,
    required: [
      'id',
      'label',
      'kind',
      'options',
      'position',
      'version',
      'valueCount',
    ],
    properties: {
      ...editable,
      id: uuid,
      kind,
      version,
      valueCount: { type: 'integer', minimum: 0 },
    },
  };
  const value = {
    anyOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }],
  };
  const values = { type: 'object', additionalProperties: value };
  const idParams = {
    type: 'object',
    required: ['id'],
    properties: { id: uuid },
  };
  function failure(error: unknown, reply: FastifyReply) {
    if (error instanceof AccessError)
      return reply.code(403).send({ error: 'forbidden' });
    if (error instanceof EventFieldError)
      return reply
        .code(
          error.message === 'not_found'
            ? 404
            : error.message === 'conflict' || error.message === 'label_exists'
              ? 409
              : 400,
        )
        .send({ error: error.message });
    throw error;
  }
  const builtin = {
    type: 'object',
    additionalProperties: false,
    required: ['key', 'label', 'hidden', 'version'],
    properties: {
      key: { type: 'string', enum: Object.keys(builtinFieldDefaults) },
      label: editable.label,
      hidden: { type: 'boolean' },
      version: { type: 'integer', minimum: 0 },
    },
  };
  app.get(
    '/api/v1/event-builtin-fields',
    { schema: { response: { 200: { type: 'array', items: builtin } } } },
    () => repo.builtins(),
  );
  app.put<{
    Params: { key: BuiltinFieldKey };
    Body: { label: string; hidden: boolean; version: number };
  }>(
    '/api/v1/event-builtin-fields/:key',
    {
      schema: {
        params: {
          type: 'object',
          required: ['key'],
          properties: {
            key: { type: 'string', enum: Object.keys(builtinFieldDefaults) },
          },
        },
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['label', 'hidden', 'version'],
          properties: {
            label: editable.label,
            hidden: { type: 'boolean' },
            version: { type: 'integer', minimum: 0 },
          },
        },
        response: { 200: builtin },
      },
    },
    async (request, reply) => {
      try {
        return await repo.updateBuiltin(
          request.authSession!.userId,
          request.params.key,
          request.body,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.get(
    '/api/v1/event-fields',
    { schema: { response: { 200: { type: 'array', items: field } } } },
    () => repo.list(),
  );
  app.post<{ Body: EventFieldInput & { kind: EventFieldKind } }>(
    '/api/v1/event-fields',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['label', 'kind', 'options', 'position'],
          properties: { ...editable, kind },
        },
        response: { 201: field },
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
    Body: EventFieldInput & { version: number };
  }>(
    '/api/v1/event-fields/:id',
    {
      schema: {
        params: idParams,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['label', 'options', 'position', 'version'],
          properties: { ...editable, version },
        },
        response: { 200: field },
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
    Querystring: { version: number; targetId?: string };
  }>(
    '/api/v1/event-fields/:id',
    {
      schema: {
        params: idParams,
        querystring: {
          type: 'object',
          additionalProperties: false,
          required: ['version'],
          properties: { version, targetId: uuid },
        },
      },
    },
    async (request, reply) => {
      try {
        await repo.remove(
          request.authSession!.userId,
          request.params.id,
          request.query.version,
          request.query.targetId ?? null,
        );
        return reply.code(204).send();
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.get<{ Params: { id: string } }>(
    '/api/v1/events/:id/fields',
    {
      schema: {
        params: idParams,
        response: {
          200: {
            type: 'object',
            additionalProperties: false,
            required: ['fields', 'values'],
            properties: { fields: { type: 'array', items: field }, values },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        return await repo.eventFields(request.params.id);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.patch<{
    Params: { id: string };
    Body: { fieldId: string; value: EventFieldValue | null };
  }>(
    '/api/v1/events/:id/fields',
    {
      schema: {
        params: idParams,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['fieldId', 'value'],
          // No type on purpose: AJV would coerce "12" into a number or
          // "true" into a boolean. The field's kind judges the value.
          properties: { fieldId: uuid, value: {} },
        },
        response: {
          200: {
            type: 'object',
            additionalProperties: false,
            required: ['values'],
            properties: { values },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        return await repo.setValue(
          request.authSession!.userId,
          request.params.id,
          request.body.fieldId,
          request.body.value,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}
