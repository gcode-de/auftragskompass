import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { sql } from 'drizzle-orm';
import { database } from './database.js';
import {
  signGatewayMessage,
  verifyGatewayMessage,
  type GatewayMessage,
} from './gateway-message.js';
import { GatewayOperationError } from './gateway-operations.js';
import {
  inquirySyncOptions,
  postInquiryGatewayPacket,
  type InquirySyncOptions,
} from './website-inquiry-http.js';
import { ensureGalleryLink } from './gallery-links.js';
import {
  galleryContent,
  portalContent,
  portalContentHash,
  portalLinkColumns,
  type PortalLinkRow,
  type PortalLinkScope,
} from './portal.js';
import { portalTokenHash, sealPortalData } from './portal-crypto.js';
import { readDocumentPdf } from './document-artifacts.js';
import { portalAgreementFile } from './portal-agreements.js';
import { layoutPreviewKey } from './print-layout-drafts.js';
import type { StorageAdapter } from './storage.js';
import sharp from 'sharp';

// PORTAL-04b: the portal shows the document logo. It is shrunk once per
// stored logo and travels inside the sealed content.
const logos = new Map<string, string | null>();
async function portalLogo(
  store: StorageAdapter,
  version: string,
): Promise<string | null> {
  if (!logos.has(version)) {
    const logo = await store
      .read(version.slice(0, version.lastIndexOf(':')))
      .then((bytes) =>
        sharp(bytes)
          .resize({
            width: 480,
            height: 160,
            fit: 'inside',
            withoutEnlargement: true,
          })
          .png()
          .toBuffer(),
      )
      .then((bytes) => bytes.toString('base64'))
      .catch(() => null);
    logos.set(version, logo);
  }
  return logos.get(version) ?? null;
}

type Row = {
  id: string;
  scope: PortalLinkScope;
  event_id: string;
  token: string;
  created_at: Date;
  expires_at: Date;
  revoked_at: Date | null;
  delivered_hash: string | null;
};
type ReviewedSql = {
  execute: (query: ReturnType<typeof sql>) => Promise<{ rows: unknown[] }>;
};

// PORTAL-01: bring the gateway in line with the core, one link at a time. A
// link whose content changed is published again; the gateway answers which
// released documents it lacks and the core sends exactly those. A revoked or
// expired link is deleted there. Only a verified receipt for the complete
// state records it as delivered, so a failed cycle simply repeats.
export async function deliverPortals(
  pool: Pool,
  tenantId: string,
  options: InquirySyncOptions,
  store: StorageAdapter,
  limit = 20,
) {
  const config = inquirySyncOptions(options),
    db = database(pool) as unknown as ReviewedSql;
  const at = config.now();
  // PORTAL-06a: photos released before the gallery link existed get one.
  const { rows: unshared } = (await db.execute(sql`
    SELECT d.event_id FROM photo_deliveries d
     WHERE d.tenant_id = ${tenantId} AND d.released_at IS NOT NULL
       AND d.deleted_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM portal_links l
                        WHERE l.tenant_id = d.tenant_id AND l.event_id = d.event_id
                          AND l.scope = 'gallery' AND l.expires_at > ${at})
     LIMIT 50`)) as { rows: { event_id: string }[] };
  for (const { event_id } of unshared)
    await ensureGalleryLink(pool, tenantId, event_id, null, at);
  const { rows } = (await db.execute(sql`
    SELECT ${portalLinkColumns} FROM portal_links
     WHERE tenant_id = ${tenantId}
       AND (delivered_hash IS NOT NULL OR (revoked_at IS NULL AND expires_at > ${at}))
     ORDER BY created_at
     LIMIT 200`)) as { rows: Row[] };
  let delivered = 0;
  for (const row of rows) {
    if (delivered >= limit) break;
    const link: PortalLinkRow = {
      id: row.id,
      scope: row.scope,
      eventId: row.event_id,
      token: row.token,
      createdAt: new Date(row.created_at),
      expiresAt: new Date(row.expires_at),
      revokedAt: row.revoked_at ? new Date(row.revoked_at) : null,
      deliveredHash: row.delivered_hash,
    };
    const active = !link.revokedAt && link.expiresAt > at;
    const content = !active
      ? null
      : link.scope === 'gallery'
        ? await galleryContent(pool, tenantId, link.eventId)
        : await portalContent(pool, tenantId, link.eventId);
    const hash =
      content === null
        ? null
        : portalContentHash(link.token, link.expiresAt, content);
    if (hash === link.deliveredHash) continue;
    // The hash names the logo by version; its bytes join only the sealed copy.
    if (content?.logoVersion)
      content.logo = await portalLogo(store, content.logoVersion);
    const send = async (
      kind: 'portal.publish' | 'portal.file',
      payload: Record<string, unknown>,
    ) => {
      const messageId = randomUUID();
      const packet = signGatewayMessage(
        {
          version: 1,
          tenantId,
          messageId,
          operationId: randomUUID(),
          issuedAt: Math.floor(config.now().getTime() / 1000),
          kind,
          payload,
        },
        config.requestKey,
      );
      const receipt: GatewayMessage | null = verifyGatewayMessage(
        await postInquiryGatewayPacket(
          config.origin,
          kind === 'portal.publish' ? 'portal-publish' : 'portal-file',
          packet,
        ),
        {
          tenantId,
          direction: 'gateway-to-core',
          kind: 'portal.receipt',
          keys: config.keys,
          now: Math.floor(config.now().getTime() / 1000),
        },
      );
      if (
        !receipt ||
        receipt.payload.requestId !== messageId ||
        receipt.payload.linkId !== link.id
      )
        throw new GatewayOperationError('unauthorized');
      return receipt.payload;
    };
    const tokenHash = portalTokenHash(link.token);
    if (content === null || hash === null) {
      await send('portal.publish', {
        linkId: link.id,
        tokenHash,
        content: null,
      });
    } else {
      // PORTAL-09: the agreement's PDF travels like a released document.
      const agreement =
        content.booking?.state === 'open' && content.booking.agreement?.file
          ? await portalAgreementFile(
              pool,
              tenantId,
              content.booking.agreement.hash,
            )
          : null;
      const files = [
        ...content.documents.map((document) => ({
          id: document.id,
          hash: document.pdfHash,
          read: () => readDocumentPdf(store, document.pdfHash),
        })),
        ...(agreement
          ? [
              {
                id: agreement.id,
                hash: agreement.sha256,
                read: () => store.read(agreement.key),
              },
            ]
          : []),
        // PORTAL-11: the draft's web-sized picture.
        ...(content.layoutDraft
          ? [
              {
                id: content.layoutDraft.id,
                hash: content.layoutDraft.preview,
                read: () =>
                  store.read(layoutPreviewKey(content.layoutDraft!.id)),
              },
            ]
          : []),
      ];
      const receipt = await send('portal.publish', {
        linkId: link.id,
        tokenHash,
        contentHash: hash,
        expiresAt: link.expiresAt.toISOString(),
        content: sealPortalData(
          link.token,
          link.id,
          Buffer.from(JSON.stringify(content), 'utf8'),
        ),
        files: files.map(({ id, hash: fileHash }) => ({ id, hash: fileHash })),
      });
      const missing = Array.isArray(receipt.missing)
        ? (receipt.missing as unknown[])
        : [];
      for (const file of files) {
        if (!missing.includes(file.id)) continue;
        const bytes = await file.read();
        await send('portal.file', {
          linkId: link.id,
          fileId: file.id,
          hash: file.hash,
          file: sealPortalData(link.token, link.id, bytes),
        });
      }
    }
    await db.execute(sql`
      UPDATE portal_links SET delivered_hash = ${hash}, delivered_at = ${config.now()}
       WHERE tenant_id = ${tenantId} AND id = ${link.id}`);
    delivered += 1;
  }
  return delivered;
}
