import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
} from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import sharp from 'sharp';
import { sql } from 'drizzle-orm';
import { database, type Connection } from './database.js';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { appendAudit } from './audit.js';
import { ensureGalleryLink, galleryUrl } from './gallery-links.js';
import type { StorageAdapter } from './storage.js';
import { loadMailValueSources } from './mail.js';
import { formatDocumentDate } from './document-totals.js';
import {
  mailBodyTextFromHtml,
  mailHtmlValue,
  mailPlaceholderValues,
  resolveMailPlaceholders,
  resolveMailSubject,
  sanitizeMailHtml,
  type MailPlaceholder,
} from './mail-content.js';

// PORTAL-04a: the operator puts the finished photos into the order folder's
// "Fotos" and releases them from the event. The worker reads that folder,
// renders a gallery image and a thumbnail per photo and stores all three
// sealed with a per-event key. Only the core and the token-sealed portal
// content know the key, so the gateway's photo store alone reveals nothing.
export const photoDeliveryLimitBytes = 10 * 1024 ** 3;
export const photoDeliveryMaxFiles = 3000;
export const photoFileMaxBytes = 200 * 1024 * 1024;
export const photoVariants = ['thumb', 'view', 'original'] as const;
export type PhotoVariant = (typeof photoVariants)[number];
const photoTypes: Record<string, 'image/jpeg' | 'image/png'> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

export type PhotoDeliveryState = 'scanning' | 'released' | 'failed';
export type PhotoDeliveryProblem =
  'no_folder' | 'no_photos' | 'too_large' | 'unavailable';
export type PhotoDeliveryView = {
  state: PhotoDeliveryState;
  problem: PhotoDeliveryProblem | null;
  files: number;
  bytes: number;
  releasedAt: string | null;
  /** PORTAL-04b: what became of the "Fotos verfügbar" mail. */
  mail: PhotoMailState | null;
  /** PORTAL-05a: retention of the portal copies. */
  retentionDays: number;
  deletesAt: string | null;
  warnedAt: string | null;
  finalWarnedAt: string | null;
  extendedAt: string | null;
  deletedAt: string | null;
  retentionMail: PhotoMailState | null;
};
export type PhotoMailState =
  | 'queued'
  | 'no_address'
  | 'no_link'
  | 'no_template'
  | 'no_account'
  | 'incomplete';
export type PortalPhoto = {
  id: string;
  name: string;
  mediaType: 'image/jpeg' | 'image/png';
  sizeBytes: number;
  width: number;
  height: number;
  /** PORTAL-12: the customer keeps it from the guests. */
  hidden?: true;
};
export type PortalPhotos = {
  key: string;
  files: PortalPhoto[];
  /** PORTAL-05a: when the portal copies are deleted (planned). */
  deletesAt?: string;
  /** PORTAL-05b: the customer may extend once, after the first warning. */
  extendable?: boolean;
};

export class PhotoDeliveryError extends Error {
  constructor(readonly reason: 'not_found' | 'no_folder') {
    super('Photo delivery rejected');
  }
}

export const photoKey = (id: string, variant: PhotoVariant) =>
  `photo-${id}-${variant}`;

/** iv | tag | ciphertext; the file id and variant are bound as AAD. */
export function sealPhoto(
  key: Buffer,
  id: string,
  variant: PhotoVariant,
  bytes: Buffer,
): Buffer {
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(id + '\n' + variant, 'utf8'));
  const data = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]);
}

/** `null` for a wrong key, a swapped file or tampered data. */
export function openPhoto(
  key: Buffer,
  id: string,
  variant: PhotoVariant,
  sealed: Buffer,
): Buffer | null {
  try {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      key,
      sealed.subarray(0, 12),
    );
    decipher.setAAD(Buffer.from(id + '\n' + variant, 'utf8'));
    decipher.setAuthTag(sealed.subarray(12, 28));
    return Buffer.concat([
      decipher.update(sealed.subarray(28)),
      decipher.final(),
    ]);
  } catch {
    return null;
  }
}

type Row = Record<string, unknown>;
async function query<T extends Row>(
  connection: Connection,
  statement: ReturnType<typeof sql>,
) {
  const result = (await (
    database(connection) as unknown as {
      execute: (query: ReturnType<typeof sql>) => Promise<{ rows: unknown[] }>;
    }
  ).execute(statement)) as { rows: T[] };
  return result.rows;
}

const day = 24 * 60 * 60 * 1000;
export type PhotoTimeline = {
  released_at: Date | null;
  retention_days: number;
  extended_at: Date | null;
  warned_at: Date | null;
  final_warned_at: Date | null;
  deleted_at: Date | null;
};
/**
 * PORTAL-05a: the dates of one release. The period ends `retention_days`
 * after the release; then the warning goes out. The final warning follows 7
 * days after it, or 30 days after the period's end when the customer
 * extended; the copies are deleted 7 days after the final warning.
 */
export function photoTimeline(row: PhotoTimeline) {
  if (!row.released_at || row.deleted_at) return null;
  const at = (value: Date) => new Date(value).getTime();
  const end = at(row.released_at) + row.retention_days * day;
  const finalDue = row.extended_at
    ? end + 30 * day
    : (row.warned_at ? at(row.warned_at) : end) + 7 * day;
  const deletes = row.final_warned_at
    ? at(row.final_warned_at) + 7 * day
    : finalDue + 7 * day;
  return {
    end: new Date(end),
    finalDue: new Date(finalDue),
    deletes: new Date(deletes),
  };
}

export async function photoDeliveryView(
  connection: Connection,
  tenantId: string,
  eventId: string,
): Promise<PhotoDeliveryView | null> {
  const [row] = await query<
    {
      state: PhotoDeliveryState;
      problem: PhotoDeliveryProblem | null;
      files: string | number;
      bytes: string | number;
      released_at: Date | null;
      mail_state: PhotoMailState | null;
      retention_mail_state: PhotoMailState | null;
    } & PhotoTimeline
  >(
    connection,
    sql`SELECT d.state, d.problem, d.released_at, d.mail_state, d.retention_days,
               d.extended_at, d.warned_at, d.final_warned_at, d.deleted_at,
               d.retention_mail_state,
               count(f.id) AS files, coalesce(sum(f.size_bytes), 0) AS bytes
          FROM photo_deliveries d
          LEFT JOIN photo_delivery_files f
            ON f.tenant_id = d.tenant_id AND f.event_id = d.event_id
         WHERE d.tenant_id = ${tenantId} AND d.event_id = ${eventId}
         GROUP BY d.tenant_id, d.event_id`,
  );
  if (!row) return null;
  return {
    state: row.state,
    problem: row.problem,
    files: Number(row.files),
    bytes: Number(row.bytes),
    releasedAt: row.released_at
      ? new Date(row.released_at).toISOString()
      : null,
    mail: row.mail_state,
    retentionDays: row.retention_days,
    deletesAt: photoTimeline(row)?.deletes.toISOString() ?? null,
    warnedAt: iso(row.warned_at),
    finalWarnedAt: iso(row.final_warned_at),
    extendedAt: iso(row.extended_at),
    deletedAt: iso(row.deleted_at),
    retentionMail: row.retention_mail_state,
  };
}
const iso = (value: Date | null) =>
  value ? new Date(value).toISOString() : null;

/** Released photos for the portal content; `null` before the first release. */
export async function portalPhotos(
  connection: Connection,
  tenantId: string,
  eventId: string,
): Promise<PortalPhotos | null> {
  const [delivery] = await query<{ file_key: Buffer } & PhotoTimeline>(
    connection,
    sql`SELECT file_key, released_at, retention_days, extended_at, warned_at,
               final_warned_at, deleted_at
          FROM photo_deliveries
         WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
           AND released_at IS NOT NULL AND deleted_at IS NULL`,
  );
  if (!delivery) return null;
  const timeline = photoTimeline(delivery)!;
  const files = await query<{
    id: string;
    name: string;
    media_type: 'image/jpeg' | 'image/png';
    size_bytes: string | number;
    width: number;
    height: number;
    hidden_at: Date | null;
  }>(
    connection,
    sql`SELECT id, name, media_type, size_bytes, width, height, hidden_at
          FROM photo_delivery_files
         WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
         ORDER BY name COLLATE "C", id`,
  );
  return {
    key: Buffer.from(delivery.file_key).toString('base64'),
    deletesAt: timeline.deletes.toISOString(),
    extendable: Boolean(delivery.warned_at && !delivery.extended_at),
    files: files.map((file) => ({
      id: file.id,
      name: file.name,
      mediaType: file.media_type,
      sizeBytes: Number(file.size_bytes),
      width: file.width,
      height: file.height,
      ...(file.hidden_at ? { hidden: true as const } : {}),
    })),
  };
}

/** What a customer chose for the guests; ids as the page names them. */
export type PhotoVisibility = { photos: string[]; hidden: boolean };
export const photoChoice = /^[0-9a-f]{8}(,[0-9a-f]{8}){0,499}$/;

/** PORTAL-12: hides photos from the guest gallery or shows them again. */
export async function receivePhotoVisibility(
  pool: Pool,
  tenantId: string,
  eventId: string,
  value: unknown,
): Promise<void> {
  const input = value as PhotoVisibility | null;
  if (
    !Array.isArray(input?.photos) ||
    typeof input.hidden !== 'boolean' ||
    !photoChoice.test(input.photos.join(','))
  )
    return;
  await query(
    pool,
    sql`UPDATE photo_delivery_files
           SET hidden_at = ${input.hidden ? sql`coalesce(hidden_at, now())` : sql`NULL`}
         WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
           AND left(id::text, 8) IN
               (SELECT jsonb_array_elements_text(${JSON.stringify(input.photos)}::jsonb))`,
  );
}

/** Starts (or repeats) reading the "Fotos" folder; the worker does the rest. */
export async function requestPhotoRelease(
  pool: Pool,
  tenantId: string,
  actorId: string,
  eventId: string,
): Promise<PhotoDeliveryView> {
  return database(pool).transaction(async (tx) => {
    await lockTenant(tx, tenantId);
    await requireAdministrator(tx, tenantId, actorId);
    const [event] = await query<{ path: string | null }>(
      tx,
      sql`SELECT f.path FROM events e
            LEFT JOIN order_folders f ON f.tenant_id = e.tenant_id AND f.event_id = e.id
           WHERE e.tenant_id = ${tenantId} AND e.id = ${eventId} AND e.deleted_at IS NULL`,
    );
    if (!event) throw new PhotoDeliveryError('not_found');
    if (!event.path) throw new PhotoDeliveryError('no_folder');
    await query(
      tx,
      sql`INSERT INTO photo_deliveries (tenant_id, event_id, state, file_key, retention_days)
          VALUES (${tenantId}, ${eventId}, 'scanning', ${randomBytes(32)},
                  coalesce((SELECT retention_days FROM photo_settings
                             WHERE tenant_id = ${tenantId}), 30))
          ON CONFLICT (tenant_id, event_id)
          DO UPDATE SET state = 'scanning', problem = NULL, requested_at = now()`,
    );
    // PORTAL-05a: after a deletion a new release starts a new period.
    await query(
      tx,
      sql`UPDATE photo_deliveries
             SET released_at = NULL, extended_at = NULL, warned_at = NULL,
                 final_warned_at = NULL, deleted_at = NULL, retention_mail_state = NULL,
                 retention_days = coalesce((SELECT retention_days FROM photo_settings
                                             WHERE tenant_id = ${tenantId}), 30)
           WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
             AND deleted_at IS NOT NULL`,
    );
    await appendAudit(tx, tenantId, 'photo.released', actorId, eventId);
    // PORTAL-06a: the photos get their own shareable link with the release.
    await ensureGalleryLink(tx, tenantId, eventId, actorId, new Date());
    return (await photoDeliveryView(tx, tenantId, eventId))!;
  });
}

type Candidate = {
  name: string;
  mediaType: 'image/jpeg' | 'image/png';
  size: number;
  modified: Date;
};
type Stored = {
  id: string;
  name: string;
  size_bytes: string | number;
  modified_at: Date;
};

async function candidates(directory: string): Promise<Candidate[] | null> {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  const found: Candidate[] = [];
  for (const entry of entries) {
    const extension = /\.([a-z]+)$/i.exec(entry.name)?.[1]?.toLowerCase(),
      mediaType = extension ? photoTypes[extension] : undefined;
    if (!entry.isFile() || entry.name.startsWith('.') || !mediaType) continue;
    if (entry.name.length > 200) continue;
    const info = await stat(join(directory, entry.name));
    found.push({
      name: entry.name,
      mediaType,
      size: info.size,
      modified: info.mtime,
    });
  }
  return found;
}

async function render(bytes: Buffer) {
  const image = () => sharp(bytes, { failOn: 'error' }).rotate();
  const view = await image()
    .resize({
      width: 2048,
      height: 2048,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .jpeg({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  const thumb = await image()
    .resize({
      width: 480,
      height: 480,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .jpeg({ quality: 72 })
    .toBuffer();
  return { view: view.data, thumb, info: view.info };
}

async function scan(
  pool: Pool,
  store: StorageAdapter,
  root: string,
  delivery: {
    tenant_id: string;
    event_id: string;
    file_key: Buffer;
    path: string | null;
  },
  limitBytes: number,
): Promise<PhotoDeliveryProblem | null> {
  if (!delivery.path) return 'no_folder';
  const found = await candidates(join(root, delivery.path, 'Fotos'));
  if (!found?.length) return 'no_photos';
  if (
    found.length > photoDeliveryMaxFiles ||
    found.reduce((sum, file) => sum + file.size, 0) > limitBytes ||
    found.some((file) => file.size > photoFileMaxBytes)
  )
    return 'too_large';
  const key = Buffer.from(delivery.file_key),
    ids = [delivery.tenant_id, delivery.event_id];
  const { rows: stored } = await pool.query<Stored>(
    `SELECT id, name, size_bytes, modified_at FROM photo_delivery_files
      WHERE tenant_id = $1 AND event_id = $2`,
    ids,
  );
  const current = new Map(found.map((file) => [file.name, file]));
  for (const row of stored) {
    const file = current.get(row.name);
    if (
      file &&
      Number(row.size_bytes) === file.size &&
      new Date(row.modified_at).getTime() === file.modified.getTime()
    ) {
      current.delete(row.name);
      continue;
    }
    // Gone or replaced: the row goes first, so a failure never leaves a
    // listed photo without its files.
    await pool.query(
      `DELETE FROM photo_delivery_files WHERE tenant_id = $1 AND event_id = $2 AND id = $3`,
      [...ids, row.id],
    );
    for (const variant of photoVariants)
      await store.remove(photoKey(row.id, variant));
  }
  for (const file of current.values()) {
    const bytes = await readFile(join(root, delivery.path, 'Fotos', file.name));
    let rendered;
    try {
      rendered = await render(bytes);
    } catch {
      continue; // Not a readable image: it stays out of the gallery.
    }
    const id = randomUUID();
    await store.put(
      photoKey(id, 'original'),
      sealPhoto(key, id, 'original', bytes),
    );
    await store.put(
      photoKey(id, 'view'),
      sealPhoto(key, id, 'view', rendered.view),
    );
    await store.put(
      photoKey(id, 'thumb'),
      sealPhoto(key, id, 'thumb', rendered.thumb),
    );
    await pool.query(
      `INSERT INTO photo_delivery_files
         (tenant_id, event_id, id, name, media_type, size_bytes, modified_at, width, height)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        ...ids,
        id,
        file.name,
        file.mediaType,
        bytes.byteLength,
        file.modified,
        rendered.info.width,
        rendered.info.height,
      ],
    );
  }
  return null;
}

export type PhotoSettings = {
  mailTemplateFormal: string | null;
  mailTemplateInformal: string | null;
  /** PORTAL-05a: default retention for new releases, and its two warnings. */
  retentionDays: number;
  warningTemplateFormal: string | null;
  warningTemplateInformal: string | null;
  finalTemplateFormal: string | null;
  finalTemplateInformal: string | null;
};
export type PhotoMailKind = 'release' | 'warning' | 'final';
const templateColumns: Record<
  PhotoMailKind,
  { formal: keyof PhotoSettings; informal: keyof PhotoSettings }
> = {
  release: { formal: 'mailTemplateFormal', informal: 'mailTemplateInformal' },
  warning: {
    formal: 'warningTemplateFormal',
    informal: 'warningTemplateInformal',
  },
  final: { formal: 'finalTemplateFormal', informal: 'finalTemplateInformal' },
};

export async function photoSettings(
  connection: Connection,
  tenantId: string,
): Promise<PhotoSettings> {
  const [row] = await query<{
    formal: string | null;
    informal: string | null;
    retention_days: number;
    warning_formal: string | null;
    warning_informal: string | null;
    final_formal: string | null;
    final_informal: string | null;
  }>(
    connection,
    sql`SELECT mail_template_formal AS formal, mail_template_informal AS informal,
               retention_days,
               warning_template_formal AS warning_formal,
               warning_template_informal AS warning_informal,
               final_template_formal AS final_formal,
               final_template_informal AS final_informal
          FROM photo_settings WHERE tenant_id = ${tenantId}`,
  );
  return {
    mailTemplateFormal: row?.formal ?? null,
    mailTemplateInformal: row?.informal ?? null,
    retentionDays: row?.retention_days ?? 30,
    warningTemplateFormal: row?.warning_formal ?? null,
    warningTemplateInformal: row?.warning_informal ?? null,
    finalTemplateFormal: row?.final_formal ?? null,
    finalTemplateInformal: row?.final_informal ?? null,
  };
}

export async function savePhotoSettings(
  pool: Pool,
  tenantId: string,
  actorId: string,
  input: PhotoSettings,
): Promise<PhotoSettings> {
  return database(pool).transaction(async (tx) => {
    await lockTenant(tx, tenantId);
    await requireAdministrator(tx, tenantId, actorId);
    for (const id of [
      input.mailTemplateFormal,
      input.mailTemplateInformal,
      input.warningTemplateFormal,
      input.warningTemplateInformal,
      input.finalTemplateFormal,
      input.finalTemplateInformal,
    ]) {
      if (!id) continue;
      const [template] = await query(
        tx,
        sql`SELECT 1 FROM mail_templates
             WHERE tenant_id = ${tenantId} AND id = ${id} AND state = 'active'`,
      );
      if (!template) throw new PhotoDeliveryError('not_found');
    }
    await query(
      tx,
      sql`INSERT INTO photo_settings
            (tenant_id, mail_template_formal, mail_template_informal, retention_days,
             warning_template_formal, warning_template_informal,
             final_template_formal, final_template_informal, updated_at)
          VALUES (${tenantId}, ${input.mailTemplateFormal}, ${input.mailTemplateInformal},
                  ${input.retentionDays}, ${input.warningTemplateFormal},
                  ${input.warningTemplateInformal}, ${input.finalTemplateFormal},
                  ${input.finalTemplateInformal}, now())
          ON CONFLICT (tenant_id) DO UPDATE
            SET mail_template_formal = EXCLUDED.mail_template_formal,
                mail_template_informal = EXCLUDED.mail_template_informal,
                retention_days = EXCLUDED.retention_days,
                warning_template_formal = EXCLUDED.warning_template_formal,
                warning_template_informal = EXCLUDED.warning_template_informal,
                final_template_formal = EXCLUDED.final_template_formal,
                final_template_informal = EXCLUDED.final_template_informal,
                updated_at = EXCLUDED.updated_at`,
    );
    await appendAudit(
      tx,
      tenantId,
      'photo.settings_updated',
      actorId,
      tenantId,
    );
    return photoSettings(tx, tenantId);
  });
}

/**
 * PORTAL-04b: queues the "Fotos verfügbar" mail from the template matching
 * the main contact's form of address, through the mail outbox like every
 * other mail. Without a usable address, link, template or account nothing
 * is sent and the reason is returned for the event card.
 */
export async function queuePhotoMail(
  pool: Pool,
  tenantId: string,
  eventId: string,
  portalOrigin: string,
  // PORTAL-05a: the warnings use their own templates, a once-per-release
  // key and name the deletion date as {{photoDeadline}}.
  kind: PhotoMailKind = 'release',
  extra: { key?: string; deadline?: Date } = {},
): Promise<PhotoMailState> {
  const { rows: contacts } = await pool.query<{
    id: string;
    email: string;
    address_form: 'formal' | 'informal';
  }>(
    `SELECT c.id, c.email, c.address_form FROM event_contacts ec
       JOIN contacts c ON c.tenant_id = ec.tenant_id AND c.id = ec.contact_id
      WHERE ec.tenant_id = $1 AND ec.event_id = $2 AND ec.role = 'primary'`,
    [tenantId, eventId],
  );
  const contact = contacts[0];
  if (!contact?.email.trim()) return 'no_address';
  const { rows: links } = await pool.query<{ token: string }>(
    `SELECT token FROM portal_links
      WHERE tenant_id = $1 AND event_id = $2 AND scope = 'portal'
        AND revoked_at IS NULL AND expires_at > now()
      ORDER BY created_at DESC LIMIT 1`,
    [tenantId, eventId],
  );
  if (!links[0] || !portalOrigin) return 'no_link';
  // PORTAL-06a: the shareable photo link, for {{galleryLink}}.
  const { rows: galleries } = await pool.query<{ token: string }>(
    `SELECT token FROM portal_links
      WHERE tenant_id = $1 AND event_id = $2 AND scope = 'gallery'
        AND revoked_at IS NULL AND expires_at > now()`,
    [tenantId, eventId],
  );
  const settings = await photoSettings(pool, tenantId);
  const templateId = settings[
    templateColumns[kind][
      contact.address_form === 'informal' ? 'informal' : 'formal'
    ]
  ] as string | null;
  const { rows: templates } = templateId
    ? await pool.query<{ subject: string; body_html: string }>(
        `SELECT subject, body_html FROM mail_templates
          WHERE tenant_id = $1 AND id = $2 AND state = 'active'`,
        [tenantId, templateId],
      )
    : { rows: [] };
  const template = templates[0];
  if (!template) return 'no_template';
  const { rows: accounts } = await pool.query<{
    id: string;
    username: string;
  }>(
    `SELECT id, username FROM mail_accounts
      WHERE tenant_id = $1 AND enabled = true ORDER BY name, id LIMIT 1`,
    [tenantId],
  );
  const account = accounts[0];
  if (!account) return 'no_account';
  const sources = await loadMailValueSources(pool, tenantId, '', {
    id: null,
    grossMinor: 0,
    contactId: contact.id,
    eventId,
  });
  const values: Partial<Record<MailPlaceholder, string>> = {
    ...mailPlaceholderValues(sources),
    ...(extra.deadline
      ? {
          photoDeadline: formatDocumentDate(extra.deadline, sources.timezone),
        }
      : {}),
    portalLink:
      portalOrigin.replace(/\/+$/, '') + '/kundenportal/' + links[0].token,
    ...(galleries[0]
      ? { galleryLink: galleryUrl(portalOrigin, galleries[0].token) }
      : {}),
  };
  const subject = resolveMailSubject(template.subject, values),
    body = resolveMailPlaceholders(
      template.body_html,
      Object.fromEntries(
        Object.entries(values).map(([name, value]) => [
          name,
          mailHtmlValue(value),
        ]),
      ),
    );
  if (subject.missing.length || body.missing.length) return 'incomplete';
  const html = sanitizeMailHtml(body.text);
  await pool.query(
    `WITH created AS (
       INSERT INTO mail_messages
         (tenant_id, id, account_id, direction, folder, send_state, subject,
          body_text, body_html, from_address, to_addresses, event_id, contact_id)
       SELECT $1, $2, $3, 'out', 'drafts', 'scheduled', $4, $5, $6, $7, $8, $9, $10
        WHERE NOT EXISTS (SELECT 1 FROM mail_outbox
                           WHERE tenant_id = $1 AND idempotency_key = $11)
       RETURNING id
     )
     INSERT INTO mail_outbox (tenant_id, id, message_id, idempotency_key)
     SELECT $1, $12, id, $11 FROM created
     ON CONFLICT (tenant_id, idempotency_key) DO NOTHING`,
    [
      tenantId,
      randomUUID(),
      account.id,
      subject.subject.slice(0, 998),
      mailBodyTextFromHtml(html),
      html,
      account.username,
      contact.email,
      eventId,
      contact.id,
      extra.key ?? 'photo-release:' + eventId,
      randomUUID(),
    ],
  );
  return 'queued';
}

/**
 * Handles requested releases. A delivery whose folder cannot be read is left
 * as requested and retried next round; the thrown error is reported.
 */
export async function runPhotoDeliveryPass(
  pool: Pool,
  options: {
    root: string;
    store: StorageAdapter;
    limit?: number;
    limitBytes?: number;
    /** PORTAL-04b: public origin of the customer links, for the mail. */
    portalOrigin?: string;
  },
): Promise<number> {
  const { rows } = await pool.query<{
    tenant_id: string;
    event_id: string;
    file_key: Buffer;
    path: string | null;
    mail_state: PhotoMailState | null;
  }>(
    `SELECT d.tenant_id, d.event_id, d.file_key, f.path, d.mail_state
       FROM photo_deliveries d
       LEFT JOIN order_folders f ON f.tenant_id = d.tenant_id AND f.event_id = d.event_id
      WHERE d.state = 'scanning'
      ORDER BY d.requested_at, d.event_id
      LIMIT $1`,
    [options.limit ?? 5],
  );
  for (const delivery of rows) {
    const problem = await scan(
      pool,
      options.store,
      options.root,
      delivery,
      options.limitBytes ?? photoDeliveryLimitBytes,
    );
    await pool.query(
      problem
        ? `UPDATE photo_deliveries SET state = 'failed', problem = $3
            WHERE tenant_id = $1 AND event_id = $2 AND state = 'scanning'`
        : `UPDATE photo_deliveries
              SET state = 'released', problem = NULL,
                  released_at = coalesce(released_at, now())
            WHERE tenant_id = $1 AND event_id = $2 AND state = 'scanning'`,
      problem
        ? [delivery.tenant_id, delivery.event_id, problem]
        : [delivery.tenant_id, delivery.event_id],
    );
    // The customer hears once; a reason that kept the mail back is retried
    // with the next release.
    if (problem || delivery.mail_state === 'queued') continue;
    const mail = await queuePhotoMail(
      pool,
      delivery.tenant_id,
      delivery.event_id,
      options.portalOrigin ?? '',
    );
    await pool.query(
      `UPDATE photo_deliveries SET mail_state = $3 WHERE tenant_id = $1 AND event_id = $2`,
      [delivery.tenant_id, delivery.event_id, mail],
    );
  }
  return rows.length;
}

export function registerPhotoDeliveryRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  const params = {
      type: 'object',
      additionalProperties: false,
      required: ['id'],
      properties: { id: { type: 'string', format: 'uuid' } },
    },
    view = {
      anyOf: [
        { type: 'null' },
        {
          type: 'object',
          additionalProperties: false,
          required: [
            'state',
            'problem',
            'files',
            'bytes',
            'releasedAt',
            'mail',
            'retentionDays',
            'deletesAt',
            'warnedAt',
            'finalWarnedAt',
            'extendedAt',
            'deletedAt',
            'retentionMail',
          ],
          properties: {
            state: { type: 'string' },
            problem: { anyOf: [{ type: 'null' }, { type: 'string' }] },
            files: { type: 'integer' },
            bytes: { type: 'integer' },
            releasedAt: { anyOf: [{ type: 'null' }, { type: 'string' }] },
            mail: { anyOf: [{ type: 'null' }, { type: 'string' }] },
            retentionDays: { type: 'integer' },
            deletesAt: { anyOf: [{ type: 'null' }, { type: 'string' }] },
            warnedAt: { anyOf: [{ type: 'null' }, { type: 'string' }] },
            finalWarnedAt: { anyOf: [{ type: 'null' }, { type: 'string' }] },
            extendedAt: { anyOf: [{ type: 'null' }, { type: 'string' }] },
            deletedAt: { anyOf: [{ type: 'null' }, { type: 'string' }] },
            retentionMail: { anyOf: [{ type: 'null' }, { type: 'string' }] },
          },
        },
      ],
    },
    response = {
      200: {
        type: 'object',
        additionalProperties: false,
        required: ['delivery'],
        properties: { delivery: view },
      },
    };
  const failure = (error: unknown, reply: FastifyReply) => {
    if (error instanceof AccessError)
      return reply.code(403).send({ error: 'forbidden' });
    if (error instanceof PhotoDeliveryError)
      return reply
        .code(error.reason === 'not_found' ? 404 : 409)
        .send({ error: error.reason });
    throw error;
  };
  app.get<{ Params: { id: string } }>(
    '/api/v1/events/:id/photos',
    { schema: { params, response } },
    async (request) => ({
      delivery: await photoDeliveryView(pool, tenantId, request.params.id),
    }),
  );
  app.post<{ Params: { id: string } }>(
    '/api/v1/events/:id/photos',
    { schema: { params, response } },
    async (request, reply) => {
      try {
        return {
          delivery: await requestPhotoRelease(
            pool,
            tenantId,
            request.authSession!.userId,
            request.params.id,
          ),
        };
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  // PORTAL-04b: which mail template goes to Sie and to Du customers.
  const templateId = {
      anyOf: [{ type: 'null' }, { type: 'string', format: 'uuid' }],
    },
    settings = {
      type: 'object',
      additionalProperties: false,
      required: [
        'mailTemplateFormal',
        'mailTemplateInformal',
        'retentionDays',
        'warningTemplateFormal',
        'warningTemplateInformal',
        'finalTemplateFormal',
        'finalTemplateInformal',
      ],
      properties: {
        mailTemplateFormal: templateId,
        mailTemplateInformal: templateId,
        retentionDays: { type: 'integer', minimum: 1, maximum: 365 },
        warningTemplateFormal: templateId,
        warningTemplateInformal: templateId,
        finalTemplateFormal: templateId,
        finalTemplateInformal: templateId,
      },
    };
  app.get(
    '/api/v1/settings/photos',
    { schema: { response: { 200: settings } } },
    async () => photoSettings(pool, tenantId),
  );
  app.put<{ Body: PhotoSettings }>(
    '/api/v1/settings/photos',
    { schema: { body: settings, response: { 200: settings } } },
    async (request, reply) => {
      try {
        return await savePhotoSettings(
          pool,
          tenantId,
          request.authSession!.userId,
          request.body,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}
