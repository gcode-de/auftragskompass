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

/** PORTAL-06a: gives the event a shareable photo link unless it has one. */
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
        VALUES (${tenantId}, ${id}, ${eventId}, 'gallery', ${newPortalToken()}, ${at},
                ${actorId}, ${new Date(at.getTime() + galleryDays * 86_400_000)})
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

/** The public address of a gallery link. */
export function galleryUrl(gatewayOrigin: string, token: string): string {
  return gatewayOrigin.replace(/\/+$/, '') + '/galerie/' + token;
}
