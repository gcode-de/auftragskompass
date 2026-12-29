import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { sql } from 'drizzle-orm';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { database, type Connection } from './database.js';

// PORTAL-08: a customer confirms, sends files or keeps the photos longer. The
// operator learns of it through Telegram and on the start page, not only by
// opening the event.
export type PortalNoticeKind =
  | 'booking_confirmed'
  | 'booking_review'
  | 'withdrawal'
  | 'files'
  | 'photos_extended'
  | 'layout_approved'
  | 'layout_changes';
export type PortalNotice = {
  id: string;
  eventId: string;
  eventName: string;
  eventDate: string | null;
  kind: PortalNoticeKind;
  amount: number;
  detail: string;
  createdAt: string;
};

/** Files of one sending are collected for this long before the message. */
const collectSeconds = 60;

export async function addPortalNotice(
  connection: Connection,
  tenantId: string,
  eventId: string,
  kind: PortalNoticeKind,
  detail = '',
) {
  await database(connection).execute(
    sql`INSERT INTO portal_notices
          (tenant_id, id, event_id, kind, detail, available_at)
        VALUES (${tenantId}, ${randomUUID()}, ${eventId}, ${kind},
                ${detail.slice(0, 300)},
                now() + make_interval(secs => ${kind === 'files' ? collectSeconds : 0}))
        ON CONFLICT (tenant_id, event_id)
          WHERE kind = 'files' AND seen_at IS NULL AND delivered_at IS NULL
        DO UPDATE SET amount = portal_notices.amount + 1, created_at = now()`,
  );
}

const reasons: Record<string, string> = {
  document_changed: 'Das angebotene Dokument wurde inzwischen geändert.',
  resource_conflict: 'Eine Ressource ist zu dieser Zeit schon belegt.',
  unit_unavailable: 'Eine Ressource ist nicht verfügbar.',
  import_review_required: 'Ein Import wartet noch auf Prüfung.',
  reservations_need_review: 'Die Reservierungen müssen geprüft werden.',
};

/** The Telegram message: what happened, for which event, and its link. */
export function portalNoticeMessage(
  notice: Pick<
    PortalNotice,
    'eventId' | 'eventName' | 'eventDate' | 'kind' | 'amount' | 'detail'
  >,
  origin: string,
): string {
  const what: Record<PortalNoticeKind, string> = {
    booking_confirmed: `✅ Buchung online bestätigt${notice.detail ? ': ' + notice.detail : ''}`,
    booking_review: `⚠️ Buchung online bestätigt, aber nicht automatisch gebucht. ${reasons[notice.detail] ?? 'Bitte prüfen und von Hand buchen.'}`,
    withdrawal: `⚠️ Der Kunde widerruft den Vertrag: ${notice.detail}`,
    files:
      notice.amount === 1
        ? '📎 Neue Datei oder Nachricht im Kundenportal'
        : `📎 ${notice.amount} neue Dateien im Kundenportal`,
    photos_extended: '🖼 Fotos vom Kunden um 30 Tage verlängert',
    layout_approved: `🎨 Drucklayout freigegeben${notice.detail ? ': ' + notice.detail : ''}`,
    layout_changes: `✏️ Änderungswunsch zum Drucklayout${notice.detail ? ': ' + notice.detail : ''}`,
  };
  const day = notice.eventDate
    ? new Intl.DateTimeFormat('de-DE', {
        dateStyle: 'medium',
        timeZone: 'UTC',
      }).format(new Date(notice.eventDate + 'T12:00:00Z'))
    : '';
  return [
    what[notice.kind],
    [notice.eventName, day].filter(Boolean).join(' · '),
    origin ? `${origin.replace(/\/+$/, '')}/#event-${notice.eventId}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function registerPortalNoticeRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  app.get('/api/v1/portal-notices', async () => {
    const { rows } = await pool.query<{
      id: string;
      event_id: string;
      name: string;
      event_date: string | null;
      kind: PortalNoticeKind;
      amount: number;
      detail: string;
      created_at: Date;
    }>(
      `SELECT n.id, n.event_id, e.name, e.event_date::text AS event_date,
              n.kind, n.amount, n.detail, n.created_at
         FROM portal_notices n
         JOIN events e ON e.tenant_id = n.tenant_id AND e.id = n.event_id
                      AND e.deleted_at IS NULL
        WHERE n.tenant_id = $1 AND n.seen_at IS NULL
        ORDER BY (n.kind IN ('booking_review', 'withdrawal')) DESC, n.created_at DESC, n.id
        LIMIT 50`,
      [tenantId],
    );
    return rows.map((row): PortalNotice => ({
      id: row.id,
      eventId: row.event_id,
      eventName: row.name,
      eventDate: row.event_date,
      kind: row.kind,
      amount: row.amount,
      detail: row.detail,
      createdAt: new Date(row.created_at).toISOString(),
    }));
  });
  app.put<{ Params: { id: string }; Body: { seen: boolean } }>(
    '/api/v1/portal-notices/:id',
    {
      schema: {
        params: {
          type: 'object',
          additionalProperties: false,
          required: ['id'],
          properties: { id: { type: 'string', format: 'uuid' } },
        },
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['seen'],
          properties: { seen: { type: 'boolean' } },
        },
      },
    },
    async (request, reply) => {
      try {
        const found = await database(pool).transaction(async (tx) => {
          await lockTenant(tx, tenantId);
          await requireAdministrator(tx, tenantId, request.authSession!.userId);
          // Undoing beside a newer open "files" notice would collide with it;
          // that newer one already stands on the page.
          const changed = await tx.execute(
            sql`UPDATE portal_notices n
                   SET seen_at = ${request.body.seen ? sql`now()` : sql`NULL`}
                 WHERE n.tenant_id = ${tenantId} AND n.id = ${request.params.id}
                   AND (${request.body.seen} OR n.kind <> 'files'
                        OR n.delivered_at IS NOT NULL
                        OR NOT EXISTS (
                          SELECT 1 FROM portal_notices o
                           WHERE o.tenant_id = n.tenant_id
                             AND o.event_id = n.event_id AND o.id <> n.id
                             AND o.kind = 'files' AND o.seen_at IS NULL
                             AND o.delivered_at IS NULL))`,
          );
          return Boolean(changed.rowCount);
        });
        return found
          ? reply.code(204).send()
          : reply.code(404).send({ error: 'not_found' });
      } catch (error) {
        if (error instanceof AccessError)
          return reply.code(403).send({ error: 'forbidden' });
        throw error;
      }
    },
  );
}
