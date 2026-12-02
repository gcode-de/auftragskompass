import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import { AccessError, requireAdministrator } from './access.js';

// ER-01..ER-03: a reminder is due when
// - an event is still an inquiry and no mail to it was sent or planned within
//   `inquiryDays` of its arrival (website inquiry, else the event's creation),
// - an offer is still "sent" (neither accepted nor withdrawn nor revised)
//   `offerDays` after it was mailed or marked sent, on an event still open.
// Reminders are derived on read; only the operator's decision is stored.
// Incoming mail is not fetched yet (no IMAP), so a customer's reply cannot
// close an offer reminder by itself.
export type ReminderKind = 'inquiry' | 'offer';
export type ReminderState = 'open' | 'done' | 'dismissed';
export type Reminder = {
  kind: ReminderKind;
  subjectId: string;
  eventId: string;
  eventName: string;
  eventDate: string | null;
  documentNumber: string | null;
  since: string;
  dueAt: string;
  state: ReminderState;
};
export type ReminderSettings = {
  inquiryDays: number;
  offerDays: number;
  version: number;
};
export class ReminderError extends Error {}

export function reminderRepository(pool: Pool, tenantId: string) {
  const db = drizzle(pool);
  async function settings(): Promise<ReminderSettings> {
    const { rows } = await db.execute<ReminderSettings>(sql`
      SELECT inquiry_days AS "inquiryDays", offer_days AS "offerDays", version
        FROM reminder_settings WHERE tenant_id = ${tenantId}`);
    return rows[0] ?? { inquiryDays: 2, offerDays: 7, version: 0 };
  }
  return {
    settings,
    async list(
      state: ReminderState = 'open',
      now: Date = new Date(),
    ): Promise<Reminder[]> {
      const { inquiryDays, offerDays } = await settings();
      const { rows } = await db.execute<Reminder>(sql`
        WITH due AS (
          SELECT 'inquiry' AS kind, e.id AS subject_id, e.id AS event_id,
                 e.name AS event_name, e.event_date, NULL::text AS document_number,
                 arrival.at AS since,
                 arrival.at + make_interval(days => ${inquiryDays}) AS due_at
            FROM events e
            CROSS JOIN LATERAL (
              SELECT coalesce(
                (SELECT min(w.received_at) FROM website_inquiries w
                  WHERE w.tenant_id = e.tenant_id AND w.event_id = e.id),
                (SELECT min(a.occurred_at) FROM event_activities a
                  WHERE a.tenant_id = e.tenant_id AND a.event_id = e.id)
              ) AS at
            ) arrival
           WHERE e.tenant_id = ${tenantId}
             AND e.deleted_at IS NULL
             AND e.status = 'inquiry'
             AND arrival.at IS NOT NULL
             AND NOT EXISTS (
               SELECT 1 FROM mail_messages m
                WHERE m.tenant_id = e.tenant_id AND m.event_id = e.id
                  AND m.direction = 'out'
                  AND m.send_state IN ('scheduled', 'sending', 'sent'))
          UNION ALL
          SELECT 'offer', d.id, e.id, e.name, e.event_date, d.number,
                 coalesce(d.mail_sent_at, d.status_changed_at),
                 coalesce(d.mail_sent_at, d.status_changed_at)
                   + make_interval(days => ${offerDays})
            FROM documents d
            JOIN events e ON e.tenant_id = d.tenant_id AND e.id = d.event_id
           WHERE d.tenant_id = ${tenantId}
             AND d.kind = 'offer'
             AND d.offer_status = 'sent'
             AND e.deleted_at IS NULL
             AND e.status IN ('inquiry', 'option')
             AND NOT EXISTS (
               SELECT 1 FROM documents n
                WHERE n.tenant_id = d.tenant_id
                  AND n.predecessor_document_id = d.id)
        )
        SELECT due.kind, due.subject_id AS "subjectId", due.event_id AS "eventId",
               due.event_name AS "eventName", due.event_date::text AS "eventDate",
               due.document_number AS "documentNumber",
               to_json(due.since)#>>'{}' AS since,
               to_json(due.due_at)#>>'{}' AS "dueAt",
               coalesce(r.state, 'open') AS state
          FROM due
          LEFT JOIN reminder_resolutions r
            ON r.tenant_id = ${tenantId} AND r.kind = due.kind
           AND r.subject_id = due.subject_id
         WHERE due.due_at <= ${now.toISOString()}::timestamptz
           AND coalesce(r.state, 'open') = ${state}
         ORDER BY due.due_at, due.subject_id`);
      return rows;
    },
    // Reopening deletes the decision; a subject must exist in this tenant.
    async resolve(
      actorId: string,
      kind: ReminderKind,
      subjectId: string,
      state: ReminderState,
    ) {
      const { rows } = await db.execute(
        kind === 'inquiry'
          ? sql`SELECT 1 FROM events WHERE tenant_id = ${tenantId}
                  AND id = ${subjectId} AND deleted_at IS NULL`
          : sql`SELECT 1 FROM documents WHERE tenant_id = ${tenantId}
                  AND id = ${subjectId} AND kind = 'offer'`,
      );
      if (!rows.length) throw new ReminderError('not_found');
      if (state === 'open')
        await db.execute(sql`
          DELETE FROM reminder_resolutions WHERE tenant_id = ${tenantId}
             AND kind = ${kind} AND subject_id = ${subjectId}`);
      else
        await db.execute(sql`
          INSERT INTO reminder_resolutions
                 (tenant_id, kind, subject_id, state, resolved_by)
          VALUES (${tenantId}, ${kind}, ${subjectId}, ${state}, ${actorId})
          ON CONFLICT (tenant_id, kind, subject_id)
          DO UPDATE SET state = EXCLUDED.state, resolved_at = now(),
                        resolved_by = EXCLUDED.resolved_by`);
    },
    // Optimistic version: 0 means "never saved", the defaults are in force.
    async saveSettings(
      actorId: string,
      input: ReminderSettings,
    ): Promise<ReminderSettings> {
      return db.transaction(async (tx) => {
        await requireAdministrator(tx, tenantId, actorId);
        const { rows } = await tx.execute<ReminderSettings>(sql`
          INSERT INTO reminder_settings (tenant_id, inquiry_days, offer_days)
          SELECT ${tenantId}, ${input.inquiryDays}, ${input.offerDays}
           WHERE ${input.version} = 0
          ON CONFLICT (tenant_id) DO NOTHING
          RETURNING inquiry_days AS "inquiryDays", offer_days AS "offerDays",
                    version`);
        if (rows[0]) return rows[0];
        const { rows: updated } = await tx.execute<ReminderSettings>(sql`
          UPDATE reminder_settings
             SET inquiry_days = ${input.inquiryDays},
                 offer_days = ${input.offerDays}, version = version + 1
           WHERE tenant_id = ${tenantId} AND version = ${input.version}
          RETURNING inquiry_days AS "inquiryDays", offer_days AS "offerDays",
                    version`);
        if (!updated[0]) throw new ReminderError('conflict');
        return updated[0];
      });
    },
  };
}

export function registerReminderRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  const repo = reminderRepository(pool, tenantId);
  const kind = { type: 'string', enum: ['inquiry', 'offer'] };
  const state = { type: 'string', enum: ['open', 'done', 'dismissed'] };
  const settingsSchema = {
    type: 'object',
    required: ['inquiryDays', 'offerDays', 'version'],
    additionalProperties: false,
    properties: {
      inquiryDays: { type: 'integer', minimum: 1, maximum: 60 },
      offerDays: { type: 'integer', minimum: 1, maximum: 90 },
      version: { type: 'integer', minimum: 0 },
    },
  };
  const nullableText = { type: ['string', 'null'] };
  function failure(error: unknown, reply: FastifyReply) {
    if (error instanceof AccessError)
      return reply.code(403).send({ error: 'forbidden' });
    if (error instanceof ReminderError)
      return reply
        .code(error.message === 'not_found' ? 404 : 409)
        .send({ error: error.message });
    throw error;
  }
  app.get<{ Querystring: { state?: ReminderState } }>(
    '/api/v1/reminders',
    {
      schema: {
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: { state },
        },
        response: {
          200: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: [
                'kind',
                'subjectId',
                'eventId',
                'eventName',
                'eventDate',
                'documentNumber',
                'since',
                'dueAt',
                'state',
              ],
              properties: {
                kind,
                subjectId: { type: 'string' },
                eventId: { type: 'string' },
                eventName: { type: 'string' },
                eventDate: nullableText,
                documentNumber: nullableText,
                since: { type: 'string' },
                dueAt: { type: 'string' },
                state,
              },
            },
          },
        },
      },
    },
    (request) => repo.list(request.query.state),
  );
  app.put<{
    Params: { kind: ReminderKind; subjectId: string };
    Body: { state: ReminderState };
  }>(
    '/api/v1/reminders/:kind/:subjectId',
    {
      schema: {
        params: {
          type: 'object',
          required: ['kind', 'subjectId'],
          properties: { kind, subjectId: { type: 'string', format: 'uuid' } },
        },
        body: {
          type: 'object',
          required: ['state'],
          additionalProperties: false,
          properties: { state },
        },
      },
    },
    async (request, reply) => {
      try {
        await repo.resolve(
          request.authSession!.userId,
          request.params.kind,
          request.params.subjectId,
          request.body.state,
        );
        return reply.code(204).send();
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.get(
    '/api/v1/reminder-settings',
    { schema: { response: { 200: settingsSchema } } },
    () => repo.settings(),
  );
  app.put<{ Body: ReminderSettings }>(
    '/api/v1/reminder-settings',
    {
      schema: { body: settingsSchema, response: { 200: settingsSchema } },
    },
    async (request, reply) => {
      try {
        return await repo.saveSettings(
          request.authSession!.userId,
          request.body,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}
