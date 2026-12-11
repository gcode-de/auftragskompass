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
import type { StorageAdapter } from './storage.js';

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
};
export type PortalPhoto = {
  id: string;
  name: string;
  mediaType: 'image/jpeg' | 'image/png';
  sizeBytes: number;
  width: number;
  height: number;
};
export type PortalPhotos = { key: string; files: PortalPhoto[] };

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

export async function photoDeliveryView(
  connection: Connection,
  tenantId: string,
  eventId: string,
): Promise<PhotoDeliveryView | null> {
  const [row] = await query<{
    state: PhotoDeliveryState;
    problem: PhotoDeliveryProblem | null;
    files: string | number;
    bytes: string | number;
    released_at: Date | null;
  }>(
    connection,
    sql`SELECT d.state, d.problem, d.released_at,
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
  };
}

/** Released photos for the portal content; `null` before the first release. */
export async function portalPhotos(
  connection: Connection,
  tenantId: string,
  eventId: string,
): Promise<PortalPhotos | null> {
  const [delivery] = await query<{ file_key: Buffer }>(
    connection,
    sql`SELECT file_key FROM photo_deliveries
         WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
           AND released_at IS NOT NULL`,
  );
  if (!delivery) return null;
  const files = await query<{
    id: string;
    name: string;
    media_type: 'image/jpeg' | 'image/png';
    size_bytes: string | number;
    width: number;
    height: number;
  }>(
    connection,
    sql`SELECT id, name, media_type, size_bytes, width, height
          FROM photo_delivery_files
         WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
         ORDER BY name COLLATE "C", id`,
  );
  return {
    key: Buffer.from(delivery.file_key).toString('base64'),
    files: files.map((file) => ({
      id: file.id,
      name: file.name,
      mediaType: file.media_type,
      sizeBytes: Number(file.size_bytes),
      width: file.width,
      height: file.height,
    })),
  };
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
      sql`INSERT INTO photo_deliveries (tenant_id, event_id, state, file_key)
          VALUES (${tenantId}, ${eventId}, 'scanning', ${randomBytes(32)})
          ON CONFLICT (tenant_id, event_id)
          DO UPDATE SET state = 'scanning', problem = NULL, requested_at = now()`,
    );
    await appendAudit(tx, tenantId, 'photo.released', actorId, eventId);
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
  },
): Promise<number> {
  const { rows } = await pool.query<{
    tenant_id: string;
    event_id: string;
    file_key: Buffer;
    path: string | null;
  }>(
    `SELECT d.tenant_id, d.event_id, d.file_key, f.path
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
          required: ['state', 'problem', 'files', 'bytes', 'releasedAt'],
          properties: {
            state: { type: 'string' },
            problem: { anyOf: [{ type: 'null' }, { type: 'string' }] },
            files: { type: 'integer' },
            bytes: { type: 'integer' },
            releasedAt: { anyOf: [{ type: 'null' }, { type: 'string' }] },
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
}
