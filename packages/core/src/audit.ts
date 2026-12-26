import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { desc, eq } from 'drizzle-orm';
import { auditEvents } from './schema.js';
export type AuditAction =
  | 'login.succeeded'
  | 'login.denied'
  | 'login.failed'
  | 'logout'
  | 'password.changed'
  | 'feed.created'
  | 'feed.rotated'
  | 'feed.revoked'
  | 'password.reset'
  | 'password.change_denied'
  | 'master_data.created'
  | 'master_data.updated'
  | 'resource.created'
  | 'resource.updated'
  | 'product.created'
  | 'product.updated'
  | 'product.deleted'
  | 'contact.created'
  | 'contact.updated'
  | 'contact.deleted'
  | 'location.created'
  | 'location.updated'
  | 'event.created'
  | 'event.updated'
  | 'event.removed'
  | 'event.restored'
  | 'reservation.created'
  | 'reservation.updated'
  | 'reservation.expired'
  | 'import.created'
  | 'import.updated'
  | 'import.reviewed'
  | 'document_template.created'
  | 'document_template.updated'
  | 'document_number.updated'
  | 'document_layout.updated'
  | 'document.created'
  | 'document.updated'
  | 'document.finalized'
  // DOC-ACCEPT-FIX-01: correcting a stored acceptance is an explicit act of its
  // own, so it is never mistaken for a second acceptance (`document.accepted`).
  | 'document.acceptance_corrected'
  // MAIL-021-A: the first durable mail row and the explicit send order are the
  // two events an operator must be able to trace later.
  | 'mail.message_created'
  | 'mail.message_edited'
  | 'mail.message_moved'
  | 'mail.message_assigned'
  | 'mail.message_done'
  | 'mail.send_rescheduled'
  | 'mail.send_scheduled'
  // MAIL-021-B: an accepted message and the deliberate repetition of an unclear
  // attempt are separate, traceable events.
  | 'mail.sent'
  | 'mail.send_retry'
  // MAIL-DOC-01: the deliberate order that carries a finalized document.
  | 'mail.document_send_scheduled'
  // MAIL-ACCOUNT-01: creating or changing a sending account is operator-
  // traceable; the audit row never carries any secret.
  | 'mail.account_saved'
  | 'mail.template_saved'
  | 'mail.signature_saved'
  | 'event_note.created'
  | 'event_note.removed'
  | 'mail.send_cancelled'
  | 'event_note.updated'
  | 'resource_category.created'
  | 'resource_category.updated'
  | 'resource_category.deleted'
  | 'resource_settings.updated'
  | 'inquiry_form.created'
  | 'inquiry_form.updated'
  | 'inquiry_form.published'
  | 'inquiry_form.archived'
  | 'inquiry_form.restored'
  | 'mail.salutation_saved'
  | 'event_state.created'
  | 'event_state.updated'
  | 'event_state.deleted'
  | 'event_field.created'
  | 'event_field.updated'
  | 'event_field.deleted'
  | 'event.fields_updated'
  | 'portal.created'
  | 'portal.revoked'
  | 'portal.document_released'
  | 'portal.document_withdrawn'
  | 'portal.upload_received'
  | 'portal.booking_requested'
  | 'portal.booking_withdrawn'
  | 'portal.booking_confirmed'
  | 'portal.settings_updated'
  | 'photo.released'
  | 'payment.cancelled'
  | 'document.reactivated'
  | 'photo.settings_updated'
  | 'photo.retention_updated'
  | 'photo.extended'
  | 'feature.settings_updated'
  | 'availability.settings_updated'
  | 'availability.widget_settings_updated'
  | 'availability.widget_key_rotated'
  | 'availability.widget_key_revoked';
export async function appendAudit(
  db: Pick<NodePgDatabase, 'insert'>,
  tenantId: string,
  action: AuditAction,
  actorId: string | null = null,
  recordId: string | null = null,
) {
  await db.insert(auditEvents).values({ tenantId, actorId, action, recordId });
}
export function auditRepository(pool: Pool, tenantId: string) {
  return {
    async list() {
      const rows = await drizzle(pool)
        .select({
          id: auditEvents.id,
          recordId: auditEvents.recordId,
          actorId: auditEvents.actorId,
          action: auditEvents.action,
          occurredAt: auditEvents.occurredAt,
        })
        .from(auditEvents)
        .where(eq(auditEvents.tenantId, tenantId))
        .orderBy(desc(auditEvents.id))
        .limit(100);
      return rows.map((row) => ({
        ...row,
        id: row.id.toString(),
        occurredAt: row.occurredAt.toISOString(),
      }));
    },
  };
}
export function registerAuditRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  app.get(
    '/api/v1/audit',
    {
      schema: {
        response: {
          200: {
            type: 'array',
            items: {
              type: 'object',
              required: ['id', 'recordId', 'actorId', 'action', 'occurredAt'],
              additionalProperties: false,
              properties: {
                id: { type: 'string' },
                recordId: {
                  anyOf: [{ type: 'string', format: 'uuid' }, { type: 'null' }],
                },
                actorId: {
                  anyOf: [{ type: 'string', format: 'uuid' }, { type: 'null' }],
                },
                action: { type: 'string' },
                occurredAt: { type: 'string', format: 'date-time' },
              },
            },
          },
        },
      },
    },
    async () => auditRepository(pool, tenantId).list(),
  );
}
