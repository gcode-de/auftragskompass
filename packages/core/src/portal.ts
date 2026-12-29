// PORTAL-01: one customer link per event, without a login. The link shows
// the event's date and place and the finalized documents the administration
// releases for it. The core stays authoritative: the worker publishes each
// link's content to the public gateway (see portal-delivery.ts), sealed with
// the link's own token, and removes it there once it is revoked or expired.
import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { sql } from 'drizzle-orm';
import { database, type Connection } from './database.js';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { appendAudit } from './audit.js';
import { newPortalToken } from './portal-crypto.js';
import {
  galleryUrl,
  renewGalleryLink,
  revokeGalleryLink,
} from './gallery-links.js';
import { paymentBalance } from './document-payments.js';
import { printLayoutState } from './print-layout.js';
import {
  portalLayoutDraft,
  type PortalLayoutDraft,
} from './print-layout-drafts.js';
import { portalPhotos, type PortalPhotos } from './photo-deliveries.js';
import {
  portalBookingContent,
  portalBookingView,
  isInformal,
  registerPortalBookingRoutes,
  type PortalBookingContent,
  type PortalBookingView,
} from './portal-booking.js';

export class PortalError extends Error {}

/** A link stays valid this long after the event, or after creation if undated. */
const afterEventDays = 90,
  undatedDays = 365,
  minimumDays = 30;

export type PortalDocumentKind =
  'offer' | 'order_confirmation' | 'deposit_invoice' | 'invoice' | 'correction';

/** What the customer sees; serialized, sealed and published as one value. */
export type PortalContent = {
  version: 1;
  business: string;
  event: {
    date: string | null;
    startsAt: string | null;
    endsAt: string | null;
    timeZone: string;
    place: string | null;
  };
  documents: {
    id: string;
    kind: PortalDocumentKind;
    number: string;
    issuedAt: string;
    grossMinor: number;
    pdfHash: string;
    /** PORTAL-13: what is still to pay; only on invoices with a claim. */
    payment?: { openMinor: number; paid: boolean; dueDate: string | null };
  }[];
  /** PORTAL-13: the operator's bank details, while something is open. */
  bank?: string;
  /** PORTAL-02: the print layout area shows only when one is booked. */
  printLayout: boolean;
  /** What already arrived, newest first (at most 50), and its total size. */
  uploads: {
    area: PortalUploadArea;
    name: string | null;
    sizeBytes: number;
    receivedAt: string;
  }[];
  uploadedBytes: number;
  /** PORTAL-03: the document offered for online confirmation, if any. */
  booking?: PortalBookingContent;
  /** PORTAL-09: the page says "Du" to the event's main contact. */
  informal?: true;
  /** PORTAL-11: the newest print layout draft, for the customer's word. */
  layoutDraft?: PortalLayoutDraft;
  /** PORTAL-07: how the customer reaches the business. */
  contact?: { email: string; phone: string };
  /** PORTAL-12: shown below the photos. */
  links?: { review: string; website: string };
  /** PORTAL-04a: released photos and the key to their sealed copies. */
  photos?: PortalPhotos | null;
  /** PORTAL-04b: which stored logo the portal shows; part of the hash. */
  logoVersion?: string | null;
  /** The logo itself, shrunk for the web as base64 PNG; added on delivery. */
  logo?: string | null;
  /** PORTAL-06a: set only on the shareable photo link's content. */
  gallery?: true;
  /** PORTAL-06a: the shareable photo link, shown beside the photos. */
  galleryToken?: string;
};
export type PortalUploadArea = 'layout' | 'other';
/** PORTAL-02 limits, user decision 10.12.2026. */
export const portalFileLimit = 50 * 1024 * 1024,
  portalEventLimit = 1024 * 1024 * 1024;

export type PortalLinkScope = 'portal' | 'gallery';
export type PortalLinkRow = {
  id: string;
  scope: PortalLinkScope;
  eventId: string;
  token: string;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  deliveredHash: string | null;
};

type ReviewedSql = {
  execute: (query: ReturnType<typeof sql>) => Promise<unknown>;
};
async function query<T>(
  connection: Connection,
  statement: ReturnType<typeof sql>,
) {
  const result = (await (
    database(connection) as unknown as ReviewedSql
  ).execute(statement)) as { rows: T[] };
  return result.rows;
}

const iso = (value: Date | string | null) =>
  value === null ? null : new Date(value).toISOString();

/** The content hash also covers the token and expiry: a new link or a new
 * expiry is a new publication, and the hash alone reveals nothing. */
export function portalContentHash(
  token: string,
  expiresAt: Date,
  content: PortalContent,
): string {
  return createHash('sha256')
    .update(token + '\n' + expiresAt.toISOString() + '\n')
    .update(JSON.stringify(content))
    .digest('hex');
}

export async function portalContent(
  connection: Connection,
  tenantId: string,
  eventId: string,
): Promise<PortalContent | null> {
  const [event] = await query<{
    event_date: string | null;
    starts_at: Date | null;
    ends_at: Date | null;
    time_zone: string;
    place: string | null;
    business: string | null;
    logo_version: string | null;
    bank_account: string | null;
    contact_email: string | null;
    contact_phone: string | null;
    review_url: string | null;
    website_url: string | null;
  }>(
    connection,
    sql`
    SELECT e.event_date::text AS event_date, e.starts_at, e.ends_at, e.time_zone,
           CASE WHEN e.venue_override THEN nullif(btrim(e.venue), '')
                ELSE nullif(concat_ws(', ', nullif(l.name, ''),
                       nullif(l.street, ''),
                       nullif(btrim(concat_ws(' ', l.postal_code, l.city)), '')), '')
           END AS place,
           (SELECT sender_name FROM document_layouts WHERE tenant_id = e.tenant_id) AS business,
           (SELECT bank_account FROM document_layouts WHERE tenant_id = e.tenant_id) AS bank_account,
           coalesce((SELECT nullif(contact_email, '') FROM portal_settings
                      WHERE tenant_id = e.tenant_id),
                    (SELECT username FROM mail_accounts
                      WHERE tenant_id = e.tenant_id AND enabled = true
                      ORDER BY name, id LIMIT 1)) AS contact_email,
           (SELECT contact_phone FROM portal_settings
             WHERE tenant_id = e.tenant_id) AS contact_phone,
           (SELECT review_url FROM portal_settings
             WHERE tenant_id = e.tenant_id) AS review_url,
           (SELECT website_url FROM portal_settings
             WHERE tenant_id = e.tenant_id) AS website_url,
           (SELECT logo_key || ':' || version FROM document_layouts
             WHERE tenant_id = e.tenant_id AND logo_key IS NOT NULL) AS logo_version
      FROM events e
      LEFT JOIN locations l ON l.tenant_id = e.tenant_id AND l.id = e.location_id
     WHERE e.tenant_id = ${tenantId} AND e.id = ${eventId} AND e.deleted_at IS NULL`,
  );
  if (!event) return null;
  const photos = await portalPhotos(connection, tenantId, eventId);
  const [gallery] = photos
    ? await query<{ token: string }>(
        connection,
        sql`SELECT token FROM portal_links
             WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
               AND scope = 'gallery' AND revoked_at IS NULL AND expires_at > now()`,
      )
    : [];
  const documents = await query<{
    id: string;
    kind: PortalDocumentKind;
    number: string;
    issued_at: Date;
    gross_minor: string | number;
    pdf_hash: string;
    due_date: string | null;
  }>(
    connection,
    sql`
    SELECT d.id, d.kind, d.number, d.issued_at, d.gross_minor, d.pdf_hash,
           d.due_date::text AS due_date
      FROM portal_documents p
      JOIN documents d ON d.tenant_id = p.tenant_id AND d.id = p.document_id
     WHERE p.tenant_id = ${tenantId} AND p.event_id = ${eventId}
       AND d.event_id = ${eventId} AND d.state = 'final'
       AND d.pdf_hash IS NOT NULL AND d.number IS NOT NULL
     ORDER BY d.issued_at, d.number`,
  );
  const uploads = await query<{
    area: PortalUploadArea;
    file_name: string | null;
    size_bytes: string | number;
    received_at: Date;
  }>(
    connection,
    sql`SELECT area, file_name, size_bytes, received_at FROM portal_uploads
         WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
         ORDER BY received_at DESC, id LIMIT 50`,
  );
  const [total] = await query<{ bytes: string | number }>(
    connection,
    sql`SELECT coalesce(sum(size_bytes), 0) AS bytes FROM portal_uploads
         WHERE tenant_id = ${tenantId} AND event_id = ${eventId}`,
  );
  const booking = await portalBookingContent(connection, tenantId, eventId);
  // An invoice that still waits to be ordered is no debt yet.
  const waiting = booking?.state === 'open' ? booking.documentId : null;
  const payments = new Map<string, { openMinor: number; paid: boolean }>();
  for (const row of documents)
    if (
      (row.kind === 'invoice' || row.kind === 'deposit_invoice') &&
      row.id !== waiting
    ) {
      const { claimMinor, openMinor } = await paymentBalance(
        connection,
        tenantId,
        row.id,
      );
      if (claimMinor > 0)
        payments.set(row.id, { openMinor, paid: openMinor === 0 });
    }
  const bank = [...payments.values()].some((entry) => !entry.paid)
    ? event.bank_account?.trim()
    : '';
  const layoutDraft = await portalLayoutDraft(connection, tenantId, eventId);
  return {
    version: 1,
    business: event.business?.trim() ?? '',
    event: {
      date: event.event_date,
      startsAt: iso(event.starts_at),
      endsAt: iso(event.ends_at),
      timeZone: event.time_zone,
      place: event.place,
    },
    documents: documents.map((row) => ({
      id: row.id,
      kind: row.kind,
      number: row.number,
      issuedAt: new Date(row.issued_at).toISOString(),
      grossMinor: Number(row.gross_minor),
      pdfHash: row.pdf_hash,
      ...(payments.has(row.id)
        ? { payment: { ...payments.get(row.id)!, dueDate: row.due_date } }
        : {}),
    })),
    ...(bank ? { bank } : {}),
    printLayout: (await printLayoutState(connection, tenantId, eventId))
      .included,
    uploads: uploads.map((row) => ({
      area: row.area,
      name: row.file_name === null ? null : row.file_name.slice(0, 120),
      sizeBytes: Number(row.size_bytes),
      receivedAt: new Date(row.received_at).toISOString(),
    })),
    uploadedBytes: Number(total?.bytes ?? 0),
    booking,
    contact: {
      // A login name is only an address when it looks like one.
      email: event.contact_email?.includes('@') ? event.contact_email : '',
      phone: event.contact_phone ?? '',
    },
    ...(photos && (event.review_url || event.website_url)
      ? {
          links: {
            review: event.review_url ?? '',
            website: event.website_url ?? '',
          },
        }
      : {}),
    photos,
    logoVersion: event.logo_version,
    ...(gallery ? { galleryToken: gallery.token } : {}),
    ...(layoutDraft ? { layoutDraft } : {}),
    ...((await isInformal(connection, tenantId, eventId))
      ? { informal: true as const }
      : {}),
  };
}

/** PORTAL-06a: what the shareable photo link shows: the date, the logo and
 * the photos. No documents, uploads, place, times or booking. */
export async function galleryContent(
  connection: Connection,
  tenantId: string,
  eventId: string,
): Promise<PortalContent | null> {
  const full = await portalContent(connection, tenantId, eventId);
  if (!full) return null;
  return {
    version: 1,
    gallery: true,
    business: full.business,
    event: {
      date: full.event.date,
      startsAt: null,
      endsAt: null,
      timeZone: full.event.timeZone,
      place: null,
    },
    documents: [],
    printLayout: false,
    uploads: [],
    uploadedBytes: 0,
    photos: full.photos
      ? {
          key: full.photos.key,
          files: full.photos.files.filter((file) => !file.hidden),
          ...(full.photos.deletesAt
            ? { deletesAt: full.photos.deletesAt }
            : {}),
        }
      : null,
    logoVersion: full.logoVersion ?? null,
    ...(full.links?.website
      ? { links: { review: '', website: full.links.website } }
      : {}),
  };
}

export function portalExpiry(
  now: Date,
  event: { eventDate: string | null; endsAt: Date | null },
): Date {
  const day = 86_400_000,
    end = event.endsAt
      ? event.endsAt.getTime()
      : event.eventDate
        ? Date.parse(event.eventDate + 'T23:59:59Z')
        : null;
  const expiry =
    end === null
      ? now.getTime() + undatedDays * day
      : end + afterEventDays * day;
  return new Date(Math.max(expiry, now.getTime() + minimumDays * day));
}

function linkRow(row: {
  id: string;
  scope: PortalLinkScope;
  event_id: string;
  token: string;
  created_at: Date;
  expires_at: Date;
  revoked_at: Date | null;
  delivered_hash: string | null;
}): PortalLinkRow {
  return {
    id: row.id,
    scope: row.scope,
    eventId: row.event_id,
    token: row.token,
    createdAt: new Date(row.created_at),
    expiresAt: new Date(row.expires_at),
    revokedAt: row.revoked_at ? new Date(row.revoked_at) : null,
    deliveredHash: row.delivered_hash,
  };
}

export const portalLinkColumns = sql`id, scope, event_id, token, created_at, expires_at, revoked_at, delivered_hash`;

/** PORTAL-06b: the shareable photo link as the administration sees it. */
export type GalleryView = {
  gallery: { url: string; createdAt: string; published: boolean } | null;
};

export type PortalView = {
  link: {
    url: string;
    createdAt: string;
    expiresAt: string;
    published: boolean;
  } | null;
  documents: {
    id: string;
    kind: PortalDocumentKind;
    number: string;
    issuedAt: string;
    grossMinor: number;
    released: boolean;
  }[];
  /** PORTAL-02: everything the customer sent, newest first. */
  uploads: {
    id: string;
    area: PortalUploadArea;
    fileName: string | null;
    note: string | null;
    sizeBytes: number;
    receivedAt: string;
  }[];
  booking: PortalBookingView;
};

export function portalRepository(
  pool: Pool,
  tenantId: string,
  options: { gatewayOrigin: string; now?: () => Date },
) {
  const db = database(pool),
    now = options.now ?? (() => new Date());
  async function requireEvent(connection: Connection, eventId: string) {
    const [event] = await query<{
      event_date: string | null;
      ends_at: Date | null;
    }>(
      connection,
      sql`SELECT event_date::text AS event_date, ends_at FROM events
           WHERE tenant_id = ${tenantId} AND id = ${eventId} AND deleted_at IS NULL`,
    );
    if (!event) throw new PortalError('not_found');
    return {
      eventDate: event.event_date,
      endsAt: event.ends_at ? new Date(event.ends_at) : null,
    };
  }
  async function view(
    connection: Connection,
    eventId: string,
  ): Promise<PortalView> {
    await requireEvent(connection, eventId);
    const [row] = await query<Parameters<typeof linkRow>[0]>(
      connection,
      sql`SELECT ${portalLinkColumns} FROM portal_links
           WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
             AND scope = 'portal' AND revoked_at IS NULL AND expires_at > ${now()}`,
    );
    const documents = await query<{
      id: string;
      kind: PortalDocumentKind;
      number: string;
      issued_at: Date;
      gross_minor: string | number;
      released: boolean;
    }>(
      connection,
      sql`
      SELECT d.id, d.kind, d.number, d.issued_at, d.gross_minor,
             EXISTS (SELECT 1 FROM portal_documents p
                      WHERE p.tenant_id = d.tenant_id AND p.event_id = ${eventId}
                        AND p.document_id = d.id) AS released
        FROM documents d
       WHERE d.tenant_id = ${tenantId} AND d.event_id = ${eventId}
         AND d.state = 'final' AND d.pdf_hash IS NOT NULL AND d.number IS NOT NULL
       ORDER BY d.issued_at, d.number`,
    );
    const uploads = await query<{
      id: string;
      area: PortalUploadArea;
      file_name: string | null;
      note: string | null;
      size_bytes: string | number;
      received_at: Date;
    }>(
      connection,
      sql`SELECT id, area, file_name, note, size_bytes, received_at FROM portal_uploads
           WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
           ORDER BY received_at DESC, id`,
    );
    let link: PortalView['link'] = null;
    if (row) {
      const current = linkRow(row),
        content = await portalContent(connection, tenantId, eventId);
      link = {
        url: portalUrl(options.gatewayOrigin, current.token),
        createdAt: current.createdAt.toISOString(),
        expiresAt: current.expiresAt.toISOString(),
        published:
          content !== null &&
          current.deliveredHash ===
            portalContentHash(current.token, current.expiresAt, content),
      };
    }
    return {
      link,
      documents: documents.map((entry) => ({
        id: entry.id,
        kind: entry.kind,
        number: entry.number,
        issuedAt: new Date(entry.issued_at).toISOString(),
        grossMinor: Number(entry.gross_minor),
        released: entry.released,
      })),
      uploads: uploads.map((entry) => ({
        id: entry.id,
        area: entry.area,
        fileName: entry.file_name,
        note: entry.note,
        sizeBytes: Number(entry.size_bytes),
        receivedAt: new Date(entry.received_at).toISOString(),
      })),
      booking: await portalBookingView(connection, tenantId, eventId),
    };
  }
  async function galleryView(
    connection: Connection,
    eventId: string,
  ): Promise<GalleryView> {
    await requireEvent(connection, eventId);
    const [row] = await query<Parameters<typeof linkRow>[0]>(
      connection,
      sql`SELECT ${portalLinkColumns} FROM portal_links
           WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
             AND scope = 'gallery' AND revoked_at IS NULL AND expires_at > ${now()}`,
    );
    if (!row) return { gallery: null };
    const current = linkRow(row),
      content = await galleryContent(connection, tenantId, eventId);
    return {
      gallery: {
        url: galleryUrl(options.gatewayOrigin, current.token),
        createdAt: current.createdAt.toISOString(),
        published:
          content !== null &&
          current.deliveredHash ===
            portalContentHash(current.token, current.expiresAt, content),
      },
    };
  }
  async function changeGallery(
    actorId: string,
    eventId: string,
    renew: boolean,
  ) {
    if (renew && !options.gatewayOrigin) throw new PortalError('unavailable');
    return db.transaction(async (tx) => {
      await lockTenant(tx, tenantId);
      await requireAdministrator(tx, tenantId, actorId);
      await requireEvent(tx, eventId);
      await (renew ? renewGalleryLink : revokeGalleryLink)(
        tx,
        tenantId,
        eventId,
        actorId,
        now(),
      );
      return galleryView(tx, eventId);
    });
  }
  async function revokeActive(connection: Connection, eventId: string) {
    return query<{ id: string }>(
      connection,
      sql`UPDATE portal_links SET revoked_at = ${now()}
           WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
             AND scope = 'portal' AND revoked_at IS NULL
       RETURNING id`,
    );
  }
  return {
    view: (eventId: string) => view(pool, eventId),
    gallery: (eventId: string) => galleryView(pool, eventId),
    /** PORTAL-06b: a new gallery link; the old one stops working. */
    renewGallery: (actorId: string, eventId: string) =>
      changeGallery(actorId, eventId, true),
    revokeGallery: (actorId: string, eventId: string) =>
      changeGallery(actorId, eventId, false),
    /** Creates the event's link; an existing one is revoked first. */
    async create(actorId: string, eventId: string) {
      if (!options.gatewayOrigin) throw new PortalError('unavailable');
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const event = await requireEvent(tx, eventId);
        for (const old of await revokeActive(tx, eventId))
          await appendAudit(tx, tenantId, 'portal.revoked', actorId, old.id);
        const id = randomUUID(),
          at = now();
        await query(
          tx,
          sql`INSERT INTO portal_links
                (tenant_id, id, event_id, token, created_at, created_by, expires_at)
              VALUES (${tenantId}, ${id}, ${eventId}, ${newPortalToken()}, ${at},
                      ${actorId}, ${portalExpiry(at, event)})`,
        );
        await appendAudit(tx, tenantId, 'portal.created', actorId, id);
        return view(tx, eventId);
      });
    },
    async revoke(actorId: string, eventId: string) {
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        await requireEvent(tx, eventId);
        for (const old of await revokeActive(tx, eventId))
          await appendAudit(tx, tenantId, 'portal.revoked', actorId, old.id);
        return view(tx, eventId);
      });
    },
    async release(
      actorId: string,
      eventId: string,
      documentId: string,
      released: boolean,
    ) {
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        await requireEvent(tx, eventId);
        const [document] = await query<{ id: string }>(
          tx,
          sql`SELECT id FROM documents
               WHERE tenant_id = ${tenantId} AND id = ${documentId}
                 AND event_id = ${eventId} AND state = 'final'
                 AND pdf_hash IS NOT NULL AND number IS NOT NULL`,
        );
        if (!document) throw new PortalError('not_found');
        const changed = released
          ? await query(
              tx,
              sql`INSERT INTO portal_documents (tenant_id, event_id, document_id, released_at)
                  VALUES (${tenantId}, ${eventId}, ${documentId}, ${now()})
                  ON CONFLICT DO NOTHING RETURNING document_id`,
            )
          : await query(
              tx,
              sql`DELETE FROM portal_documents
                   WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
                     AND document_id = ${documentId} RETURNING document_id`,
            );
        if (changed.length)
          await appendAudit(
            tx,
            tenantId,
            released ? 'portal.document_released' : 'portal.document_withdrawn',
            actorId,
            documentId,
          );
        return view(tx, eventId);
      });
    },
  };
}

export function portalUrl(gatewayOrigin: string, token: string): string {
  return gatewayOrigin.replace(/\/$/, '') + '/kundenportal/' + token;
}

export function registerPortalRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
  options: { gatewayOrigin: string; now?: () => Date },
) {
  const repo = portalRepository(pool, tenantId, options);
  const uuid = { type: 'string', format: 'uuid' };
  const kind = {
    type: 'string',
    enum: [
      'offer',
      'order_confirmation',
      'deposit_invoice',
      'invoice',
      'correction',
    ],
  };
  const viewSchema = {
    type: 'object',
    additionalProperties: false,
    required: ['link', 'documents', 'uploads', 'booking'],
    properties: {
      link: {
        anyOf: [
          { type: 'null' },
          {
            type: 'object',
            additionalProperties: false,
            required: ['url', 'createdAt', 'expiresAt', 'published'],
            properties: {
              url: { type: 'string' },
              createdAt: { type: 'string' },
              expiresAt: { type: 'string' },
              published: { type: 'boolean' },
            },
          },
        ],
      },
      documents: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: [
            'id',
            'kind',
            'number',
            'issuedAt',
            'grossMinor',
            'released',
          ],
          properties: {
            id: uuid,
            kind,
            number: { type: 'string' },
            issuedAt: { type: 'string' },
            grossMinor: { type: 'integer' },
            released: { type: 'boolean' },
          },
        },
      },
      uploads: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: [
            'id',
            'area',
            'fileName',
            'note',
            'sizeBytes',
            'receivedAt',
          ],
          properties: {
            id: uuid,
            area: { type: 'string', enum: ['layout', 'other'] },
            fileName: { type: ['string', 'null'] },
            note: { type: ['string', 'null'] },
            sizeBytes: { type: 'integer' },
            receivedAt: { type: 'string' },
          },
        },
      },
      booking: {
        type: 'object',
        additionalProperties: false,
        required: ['request', 'confirmation', 'withdrawal'],
        properties: {
          withdrawal: {
            anyOf: [
              { type: 'null' },
              {
                type: 'object',
                additionalProperties: false,
                required: ['name', 'email', 'declaredAt'],
                properties: {
                  name: { type: 'string' },
                  email: { type: 'string' },
                  declaredAt: { type: 'string' },
                },
              },
            ],
          },
          request: {
            anyOf: [
              { type: 'null' },
              {
                type: 'object',
                additionalProperties: false,
                required: ['documentId', 'kind', 'number', 'requestedAt'],
                properties: {
                  documentId: uuid,
                  kind,
                  number: { type: 'string' },
                  requestedAt: { type: 'string' },
                },
              },
            ],
          },
          confirmation: {
            anyOf: [
              { type: 'null' },
              {
                type: 'object',
                additionalProperties: false,
                required: [
                  'signerName',
                  'confirmedAt',
                  'kind',
                  'number',
                  'proofHash',
                  'bookingState',
                  'bookingProblem',
                  'earlyStart',
                ],
                properties: {
                  signerName: { type: 'string' },
                  confirmedAt: { type: 'string' },
                  kind,
                  number: { type: 'string' },
                  proofHash: { type: 'string' },
                  bookingState: {
                    type: 'string',
                    enum: ['booked', 'already_booked', 'needs_review'],
                  },
                  bookingProblem: { type: ['string', 'null'] },
                  earlyStart: { type: 'boolean' },
                },
              },
            ],
          },
        },
      },
    },
  };
  const params = {
    type: 'object',
    additionalProperties: false,
    required: ['id'],
    properties: { id: uuid },
  };
  function failure(error: unknown, reply: FastifyReply) {
    if (error instanceof AccessError)
      return reply.code(403).send({ error: 'forbidden' });
    if (error instanceof PortalError)
      return reply.code(error.message === 'not_found' ? 404 : 503).send({
        error:
          error.message === 'not_found' ? 'not_found' : 'portal_unavailable',
      });
    throw error;
  }
  // PORTAL-06b: show, renew and block the shareable photo link.
  const galleryPath = '/api/v1/events/:id/gallery',
    gallerySchema = {
      type: 'object',
      additionalProperties: false,
      required: ['gallery'],
      properties: {
        gallery: {
          anyOf: [
            { type: 'null' },
            {
              type: 'object',
              additionalProperties: false,
              required: ['url', 'createdAt', 'published'],
              properties: {
                url: { type: 'string' },
                createdAt: { type: 'string' },
                published: { type: 'boolean' },
              },
            },
          ],
        },
      },
    };
  for (const method of ['GET', 'POST', 'DELETE'] as const)
    app.route<{ Params: { id: string } }>({
      method,
      url: galleryPath,
      schema: { params, response: { 200: gallerySchema } },
      handler: async (request, reply) => {
        try {
          const { id } = request.params,
            actor = request.authSession!.userId;
          return await (method === 'GET'
            ? repo.gallery(id)
            : method === 'POST'
              ? repo.renewGallery(actor, id)
              : repo.revokeGallery(actor, id));
        } catch (error) {
          return failure(error, reply);
        }
      },
    });
  const path = '/api/v1/events/:id/portal';
  registerPortalBookingRoutes(app, pool, tenantId, {
    view: (eventId) => repo.view(eventId),
    ...(options.now ? { now: options.now } : {}),
  });
  app.get<{ Params: { id: string } }>(
    path,
    { schema: { params, response: { 200: viewSchema } } },
    async (request, reply) => {
      try {
        return await repo.view(request.params.id);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.post<{ Params: { id: string } }>(
    path,
    { schema: { params, response: { 200: viewSchema } } },
    async (request, reply) => {
      try {
        return await repo.create(
          request.authSession!.userId,
          request.params.id,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.delete<{ Params: { id: string } }>(
    path,
    { schema: { params, response: { 200: viewSchema } } },
    async (request, reply) => {
      try {
        return await repo.revoke(
          request.authSession!.userId,
          request.params.id,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.put<{
    Params: { id: string; documentId: string };
    Body: { released: boolean };
  }>(
    path + '/documents/:documentId',
    {
      schema: {
        params: {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'documentId'],
          properties: { id: uuid, documentId: uuid },
        },
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['released'],
          properties: { released: { type: 'boolean' } },
        },
        response: { 200: viewSchema },
      },
    },
    async (request, reply) => {
      try {
        return await repo.release(
          request.authSession!.userId,
          request.params.id,
          request.params.documentId,
          request.body.released,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}
