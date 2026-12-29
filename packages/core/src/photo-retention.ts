import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { appendAudit } from './audit.js';
import { addPortalNotice } from './portal-notices.js';
import { sql } from 'drizzle-orm';
import { database } from './database.js';
import {
  photoDeliveryView,
  photoKey,
  photoTimeline,
  photoVariants,
  queuePhotoMail,
  type PhotoMailKind,
  type PhotoTimeline,
} from './photo-deliveries.js';
import type { StorageAdapter } from './storage.js';

// PORTAL-05a: released photos do not stay in the portal forever. After the
// event's period a warning goes out, then a final warning, and 7 days later
// the sealed copies are deleted; the operator's NAS folder stays as it is.
// A warning that cannot be sent holds the schedule: nothing is deleted
// without the customer having been told.
type Due = PhotoTimeline & { tenant_id: string; event_id: string };

async function warn(
  pool: Pool,
  row: Due,
  kind: Exclude<PhotoMailKind, 'release'>,
  portalOrigin: string,
  deadline: Date,
  at: Date,
) {
  const state = await queuePhotoMail(
    pool,
    row.tenant_id,
    row.event_id,
    portalOrigin,
    kind,
    {
      // An extension restarts the final warning, so it gets its own key.
      key: `photo-${kind}:${row.event_id}:${new Date(row.released_at!).getTime()}${row.extended_at && kind === 'final' ? ':extended' : ''}`,
      deadline,
    },
  );
  await pool.query(
    `UPDATE photo_deliveries
        SET retention_mail_state = $3,
            warned_at = CASE WHEN $3 = 'queued' AND $4 = 'warning' THEN $5::timestamptz ELSE warned_at END,
            final_warned_at = CASE WHEN $3 = 'queued' AND $4 = 'final' THEN $5::timestamptz ELSE final_warned_at END
      WHERE tenant_id = $1 AND event_id = $2`,
    [row.tenant_id, row.event_id, state, kind, at],
  );
}

async function remove(pool: Pool, store: StorageAdapter, row: Due, at: Date) {
  const ids = [row.tenant_id, row.event_id];
  const { rows: files } = await pool.query<{ id: string }>(
    `SELECT id FROM photo_delivery_files WHERE tenant_id = $1 AND event_id = $2`,
    ids,
  );
  // Files first: a failure leaves the photos listed and retried, never a
  // listed photo without its file.
  for (const file of files)
    for (const variant of photoVariants)
      await store.remove(photoKey(file.id, variant));
  await database(pool).transaction(async (tx) => {
    await tx.execute(
      sql`DELETE FROM photo_delivery_files
           WHERE tenant_id = ${row.tenant_id} AND event_id = ${row.event_id}`,
    );
    await tx.execute(
      sql`UPDATE photo_deliveries SET deleted_at = ${at}
           WHERE tenant_id = ${row.tenant_id} AND event_id = ${row.event_id}`,
    );
  });
}

export async function runPhotoRetentionPass(
  pool: Pool,
  options: { store: StorageAdapter; portalOrigin?: string; now?: Date },
): Promise<number> {
  const now = (options.now ?? new Date()).getTime();
  const { rows } = await pool.query<Due>(
    `SELECT tenant_id, event_id, released_at, retention_days, extended_at,
            warned_at, final_warned_at, deleted_at
       FROM photo_deliveries
      WHERE released_at IS NOT NULL AND deleted_at IS NULL AND state <> 'scanning'
      ORDER BY released_at, event_id`,
  );
  let changed = 0;
  for (const row of rows) {
    const timeline = photoTimeline(row)!;
    if (!row.warned_at) {
      if (now < timeline.end.getTime()) continue;
      await warn(
        pool,
        row,
        'warning',
        options.portalOrigin ?? '',
        new Date(now + 14 * 24 * 60 * 60 * 1000),
        new Date(now),
      );
    } else if (!row.final_warned_at) {
      if (now < timeline.finalDue.getTime()) continue;
      await warn(
        pool,
        row,
        'final',
        options.portalOrigin ?? '',
        new Date(now + 7 * 24 * 60 * 60 * 1000),
        new Date(now),
      );
    } else {
      if (now < timeline.deletes.getTime()) continue;
      await remove(pool, options.store, row, new Date(now));
    }
    changed += 1;
  }
  return changed;
}

/**
 * PORTAL-05b: the customer clicked "verlängern" in the portal. Once per
 * release, after the first warning and before the deletion: the final
 * warning then comes 30 days after the period's end, also when it was
 * already sent. Returns whether the extension applied.
 */
export async function receivePhotoExtension(
  pool: Pool,
  tenantId: string,
  actorId: string | null,
  entry: { linkId: string; receivedAt: string },
): Promise<boolean> {
  return database(pool).transaction(async (tx) => {
    const updated = await tx.execute(
      sql`UPDATE photo_deliveries d
             SET extended_at = ${new Date(entry.receivedAt)}, final_warned_at = NULL,
                 retention_mail_state = NULL
            FROM portal_links l
           WHERE l.tenant_id = ${tenantId} AND l.id = ${entry.linkId}
             AND l.scope = 'portal'
             AND d.tenant_id = l.tenant_id AND d.event_id = l.event_id
             AND d.warned_at IS NOT NULL AND d.extended_at IS NULL
             AND d.deleted_at IS NULL
       RETURNING d.event_id`,
    );
    const [row] = updated.rows as { event_id: string }[];
    if (!row) return false;
    await appendAudit(tx, tenantId, 'photo.extended', actorId, row.event_id);
    await addPortalNotice(tx, tenantId, row.event_id, 'photos_extended');
    return true;
  });
}

/** PUT /api/v1/events/:id/photos/retention: the event's period in days. */
export function registerPhotoRetentionRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  app.put<{ Params: { id: string }; Body: { retentionDays: number } }>(
    '/api/v1/events/:id/photos/retention',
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
          required: ['retentionDays'],
          properties: {
            retentionDays: { type: 'integer', minimum: 1, maximum: 365 },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        return await database(pool).transaction(async (tx) => {
          await lockTenant(tx, tenantId);
          await requireAdministrator(tx, tenantId, request.authSession!.userId);
          const updated = await tx.execute(
            sql`UPDATE photo_deliveries SET retention_days = ${request.body.retentionDays}
                 WHERE tenant_id = ${tenantId} AND event_id = ${request.params.id}
                   AND deleted_at IS NULL
                 RETURNING event_id`,
          );
          if (!updated.rows.length)
            return reply.code(404).send({ error: 'not_found' });
          await appendAudit(
            tx,
            tenantId,
            'photo.retention_updated',
            request.authSession!.userId,
            request.params.id,
          );
          return {
            delivery: await photoDeliveryView(tx, tenantId, request.params.id),
          };
        });
      } catch (error) {
        if (error instanceof AccessError)
          return reply.code(403).send({ error: 'forbidden' });
        throw error;
      }
    },
  );
}
