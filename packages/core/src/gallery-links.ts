// PORTAL-06a: the shareable photo link. It is a second row in portal_links
// (scope 'gallery'), published like the customer link but with content that
// holds only the date, the logo and the photos (see galleryContent).
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { database, type Connection } from './database.js';
import { appendAudit } from './audit.js';
import { newPortalToken } from './portal-crypto.js';

type ReviewedSql = {
  execute: (query: ReturnType<typeof sql>) => Promise<{ rows: unknown[] }>;
};
const run = (connection: Connection, statement: ReturnType<typeof sql>) =>
  (database(connection) as unknown as ReviewedSql).execute(statement);

/** A gallery link stays valid a year; the photos' own deletion ends what it
 * shows long before that. */
const galleryDays = 365;

/** PORTAL-06a: gives the event a shareable photo link unless it has one.
 * PORTAL-06b: a link that was blocked on purpose is not replaced here; only
 * one that never existed or has expired. */
export async function ensureGalleryLink(
  connection: Connection,
  tenantId: string,
  eventId: string,
  actorId: string | null,
  at: Date,
): Promise<void> {
  await run(
    connection,
    sql`UPDATE portal_links SET revoked_at = ${at}
         WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
           AND scope = 'gallery' AND revoked_at IS NULL AND expires_at <= ${at}`,
  );
  const id = randomUUID();
  const created = await run(
    connection,
    sql`INSERT INTO portal_links
          (tenant_id, id, event_id, scope, token, created_at, created_by, expires_at)
        SELECT ${tenantId}, ${id}, ${eventId}, 'gallery', ${newPortalToken()}, ${at},
               ${actorId}, ${new Date(at.getTime() + galleryDays * 86_400_000)}
         WHERE NOT EXISTS (SELECT 1 FROM portal_links
                            WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
                              AND scope = 'gallery' AND expires_at > ${at})
        ON CONFLICT (tenant_id, event_id, scope) WHERE revoked_at IS NULL DO NOTHING
        RETURNING id`,
  );
  if (created.rows.length)
    await appendAudit(
      database(connection),
      tenantId,
      'portal.created',
      actorId,
      id,
    );
}

/** PORTAL-06b: blocks the event's gallery link; returns whether one was. */
export async function revokeGalleryLink(
  connection: Connection,
  tenantId: string,
  eventId: string,
  actorId: string | null,
  at: Date,
): Promise<boolean> {
  const revoked = await run(
    connection,
    sql`UPDATE portal_links SET revoked_at = ${at}
         WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
           AND scope = 'gallery' AND revoked_at IS NULL
     RETURNING id`,
  );
  for (const row of revoked.rows as { id: string }[])
    await appendAudit(
      database(connection),
      tenantId,
      'portal.revoked',
      actorId,
      row.id,
    );
  return revoked.rows.length > 0;
}

/** PORTAL-06b: blocks the gallery link and issues a new one. */
export async function renewGalleryLink(
  connection: Connection,
  tenantId: string,
  eventId: string,
  actorId: string | null,
  at: Date,
): Promise<void> {
  await revokeGalleryLink(connection, tenantId, eventId, actorId, at);
  const id = randomUUID();
  await run(
    connection,
    sql`INSERT INTO portal_links
          (tenant_id, id, event_id, scope, token, created_at, created_by, expires_at)
        VALUES (${tenantId}, ${id}, ${eventId}, 'gallery', ${newPortalToken()}, ${at},
                ${actorId}, ${new Date(at.getTime() + galleryDays * 86_400_000)})`,
  );
  await appendAudit(
    database(connection),
    tenantId,
    'portal.created',
    actorId,
    id,
  );
}

/** PORTAL-06b: the customer asked in the portal for a new guest link. */
export async function receiveGalleryRenewal(
  connection: Connection,
  tenantId: string,
  entry: { linkId: string; receivedAt: string },
): Promise<boolean> {
  return database(connection).transaction(async (tx) => {
    const { rows } = await run(
      tx,
      sql`SELECT event_id FROM portal_links
           WHERE tenant_id = ${tenantId} AND id = ${entry.linkId}
             AND scope = 'portal' AND revoked_at IS NULL`,
    );
    const [link] = rows as { event_id: string }[];
    if (!link) return false;
    // Only a link that still exists is renewed; a blocked one stays blocked.
    const { rows: active } = await run(
      tx,
      sql`SELECT 1 FROM portal_links
           WHERE tenant_id = ${tenantId} AND event_id = ${link.event_id}
             AND scope = 'gallery' AND revoked_at IS NULL`,
    );
    if (!active.length) return false;
    await renewGalleryLink(
      tx,
      tenantId,
      link.event_id,
      null,
      new Date(entry.receivedAt),
    );
    return true;
  });
}

/** The public address of a gallery link. */
export function galleryUrl(gatewayOrigin: string, token: string): string {
  return gatewayOrigin.replace(/\/+$/, '') + '/galerie/' + token;
}
