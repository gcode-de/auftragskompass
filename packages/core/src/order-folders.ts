import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { access, mkdir, open, rename, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { readDocumentPdf } from './document-artifacts.js';
import { portalUploadKey } from './portal-uploads.js';
import { runPhotoDeliveryPass } from './photo-deliveries.js';
import { runPhotoRetentionPass } from './photo-retention.js';
import type { StorageAdapter } from './storage.js';

// NAS-01: every booked event gets a folder on the operator's NAS,
// "<root>/<year>/FB <date> <customer>", with four fixed subfolders. Finalized
// documents and customer uploads are copied in once. The database is the
// source of truth; the folder is the operator's working copy.
// One root serves one installation; a second tenant needs its own root.

export const orderSubfolders = [
  'Uploads',
  'Drucklayout',
  'Dokumente',
  'Fotos',
] as const;

/** The root must carry this marker: a missing mount is an empty directory. */
export const orderRootMarker = '.auftragskompass';

const kindLabels: Record<string, string> = {
  offer: 'Angebot',
  order_confirmation: 'Auftragsbestätigung',
  deposit_invoice: 'Anzahlungsrechnung',
  invoice: 'Rechnung',
  correction: 'Rechnungskorrektur',
  reminder: 'Mahnung',
  delivery_note: 'Lieferschein',
  packing_list: 'Packliste',
};

/**
 * A name that is safe on the NAS and on macOS/Windows clients: no path
 * separators or reserved characters, no control characters, no leading dot,
 * trimmed and at most `max` characters. Falls back when nothing is left.
 */
export function safeName(value: string, fallback: string, max = 120): string {
  const cleaned = value
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+/, '')
    .replace(/[.\s]+$/, '');
  const short = [...cleaned].slice(0, max).join('').trim();
  return short || fallback;
}

/** "2027/FB 2027-05-14 Fictional Company" */
export function orderFolderPath(eventDate: string, customer: string): string {
  return `${eventDate.slice(0, 4)}/${safeName(`FB ${eventDate} ${customer}`, `FB ${eventDate}`, 100)}`;
}

/** Inserts " (2)", " (3)" … before the extension. */
function numbered(name: string, index: number): string {
  if (index < 2) return name;
  const dot = name.lastIndexOf('.');
  return dot > 0
    ? `${name.slice(0, dot)} (${index})${name.slice(dot)}`
    : `${name} (${index})`;
}

const exists = (path: string) =>
  access(path, constants.F_OK).then(
    () => true,
    () => false,
  );

/** Writes `chunks` to a free name in `directory`; returns the name used. */
async function writeNew(
  directory: string,
  name: string,
  chunks: () => AsyncIterable<Buffer>,
): Promise<string> {
  const temporary = join(directory, `.ak-${randomUUID()}.part`);
  const handle = await open(temporary, 'wx', 0o644);
  try {
    for await (const chunk of chunks()) await handle.write(chunk);
    await handle.sync();
  } catch (error) {
    await handle.close().catch(() => {});
    await unlink(temporary).catch(() => {});
    throw error;
  }
  await handle.close();
  for (let index = 1; index < 1000; index += 1) {
    const candidate = numbered(name, index);
    if (await exists(join(directory, candidate))) continue;
    // One worker writes at a time; rename makes the file appear complete.
    await rename(temporary, join(directory, candidate));
    return candidate;
  }
  await unlink(temporary).catch(() => {});
  throw new Error('order_folder_name_exhausted');
}

type FolderRow = { tenant_id: string; event_id: string; path: string };

async function createFolders(pool: Pool, root: string, limit: number) {
  const { rows } = await pool.query<{
    tenant_id: string;
    event_id: string;
    event_date: string;
    customer: string;
  }>(
    `SELECT e.tenant_id, e.id AS event_id, e.event_date::text AS event_date,
            COALESCE(NULLIF(trim(c.name), ''), e.name) AS customer
       FROM events e
       LEFT JOIN event_contacts ec ON ec.tenant_id = e.tenant_id
            AND ec.event_id = e.id AND ec.role = 'primary'
       LEFT JOIN contacts c ON c.tenant_id = ec.tenant_id AND c.id = ec.contact_id
      WHERE e.status = 'booked' AND e.deleted_at IS NULL AND e.event_date IS NOT NULL
        -- Past events keep the operator's own folders from before NAS-01.
        AND e.event_date >= (now() AT TIME ZONE e.time_zone)::date
        AND NOT EXISTS (SELECT 1 FROM order_folders f
                         WHERE f.tenant_id = e.tenant_id AND f.event_id = e.id)
      ORDER BY e.event_date, e.id
      LIMIT $1`,
    [limit],
  );
  let created = 0;
  for (const row of rows) {
    const base = orderFolderPath(row.event_date, row.customer);
    for (let index = 1; index < 100; index += 1) {
      const path = index < 2 ? base : `${base} (${index})`;
      const taken = await pool.query(
        `SELECT 1 FROM order_folders WHERE tenant_id = $1 AND path = $2`,
        [row.tenant_id, path],
      );
      if (taken.rowCount) continue;
      // A folder the operator made by hand under this name is adopted.
      for (const sub of orderSubfolders)
        await mkdir(join(root, path, sub), { recursive: true, mode: 0o755 });
      const inserted = await pool.query(
        `INSERT INTO order_folders (tenant_id, event_id, path)
         VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [row.tenant_id, row.event_id, path],
      );
      created += inserted.rowCount ?? 0;
      break;
    }
  }
  return created;
}

async function copyFiles(
  pool: Pool,
  root: string,
  store: StorageAdapter,
  limit: number,
) {
  const { rows } = await pool.query<
    FolderRow & {
      source: 'document' | 'upload';
      source_id: string;
      kind: string | null;
      name: string;
      sub: string;
      pdf_hash: string | null;
      chunk_count: number;
    }
  >(
    `SELECT * FROM (
       SELECT f.tenant_id, f.event_id, f.path, 'document' AS source, d.id AS source_id,
              d.kind, d.number AS name, 'Dokumente' AS sub, d.pdf_hash,
              0 AS chunk_count, d.finalized_at AS at
         FROM order_folders f
         JOIN documents d ON d.tenant_id = f.tenant_id AND d.event_id = f.event_id
        WHERE d.state = 'final' AND d.pdf_hash IS NOT NULL AND d.number IS NOT NULL
       UNION ALL
       SELECT f.tenant_id, f.event_id, f.path, 'upload', u.id, NULL, u.file_name,
              CASE u.area WHEN 'layout' THEN 'Drucklayout' ELSE 'Uploads' END,
              NULL, u.chunk_count, u.received_at
         FROM order_folders f
         JOIN portal_uploads u ON u.tenant_id = f.tenant_id AND u.event_id = f.event_id
        WHERE u.file_name IS NOT NULL
     ) pending
     WHERE NOT EXISTS (SELECT 1 FROM order_folder_files w
                        WHERE w.tenant_id = pending.tenant_id
                          AND w.event_id = pending.event_id
                          AND w.source = pending.source
                          AND w.source_id = pending.source_id)
     ORDER BY at, source_id
     LIMIT $1`,
    [limit],
  );
  let written = 0;
  for (const row of rows) {
    const directory = join(root, row.path, row.sub);
    await mkdir(directory, { recursive: true, mode: 0o755 });
    const name =
      row.source === 'document'
        ? safeName(
            `${kindLabels[row.kind ?? ''] ?? 'Dokument'} ${row.name}`,
            'Dokument',
          ) + '.pdf'
        : safeName(row.name, 'Datei', 150);
    const used = await writeNew(directory, name, async function* () {
      if (row.source === 'document')
        yield await readDocumentPdf(store, row.pdf_hash!);
      else
        for (let index = 0; index < row.chunk_count; index += 1)
          yield await store.read(portalUploadKey(row.source_id, index));
    });
    await pool.query(
      `INSERT INTO order_folder_files (tenant_id, event_id, source, source_id, file_name)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
      [row.tenant_id, row.event_id, row.source, row.source_id, used],
    );
    written += 1;
  }
  return written;
}

export class OrderFolderError extends Error {
  constructor(readonly reason: 'root_unavailable') {
    super('Order folder root unavailable');
  }
}

/** One pass: create missing folders, then copy missing files. */
export async function runOrderFolderPass(
  pool: Pool,
  options: { root: string; store: StorageAdapter; limit?: number },
): Promise<{ folders: number; files: number }> {
  const marker = await stat(join(options.root, orderRootMarker)).catch(
    () => null,
  );
  if (!marker) throw new OrderFolderError('root_unavailable');
  const limit = options.limit ?? 50;
  const folders = await createFolders(pool, options.root, limit);
  const files = await copyFiles(pool, options.root, options.store, limit);
  return { folders, files };
}

/**
 * The loop never pulls the worker's readiness down: a NAS outage must not
 * stop the administration. Failures are reported and retried next round.
 */
export function startOrderFolders(
  pool: Pool,
  report: (reason: string) => void,
  options: {
    root: string;
    store: StorageAdapter;
    /** PORTAL-04a: sealed photo copies; without it photos are not read. */
    photoStore?: StorageAdapter | undefined;
    /** PORTAL-04b: public origin of the customer links, for the mail. */
    portalOrigin?: string | undefined;
    intervalMs?: number;
  },
) {
  let pending: Promise<void> | null = null;
  const run = () => {
    if (pending) return;
    pending = runOrderFolderPass(pool, options)
      .catch((error: unknown) => {
        report(
          error instanceof OrderFolderError
            ? 'order_folder_root_unavailable'
            : 'order_folder_failed',
        );
        return null;
      })
      .then(async (done) => {
        if (!done || !options.photoStore) return;
        await runPhotoDeliveryPass(pool, {
          root: options.root,
          store: options.photoStore,
          portalOrigin: options.portalOrigin ?? '',
        }).catch(() => report('photo_delivery_failed'));
        // PORTAL-05a: warnings and deletion of expired portal copies.
        await runPhotoRetentionPass(pool, {
          store: options.photoStore,
          portalOrigin: options.portalOrigin ?? '',
        }).catch(() => report('photo_retention_failed'));
      })
      .finally(() => {
        pending = null;
      });
  };
  run();
  const timer = setInterval(run, options.intervalMs ?? 60_000);
  timer.unref();
  return {
    ready: () => true,
    stop: async () => {
      clearInterval(timer);
      await pending;
    },
  };
}

/** GET /api/v1/events/:id/order-folder: the relative path and the state. */
export function registerOrderFolderRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  app.get<{ Params: { id: string } }>(
    '/api/v1/events/:id/order-folder',
    {
      schema: {
        params: {
          type: 'object',
          additionalProperties: false,
          required: ['id'],
          properties: { id: { type: 'string', format: 'uuid' } },
        },
        response: {
          200: {
            type: 'object',
            additionalProperties: false,
            required: ['path', 'state'],
            properties: {
              path: { anyOf: [{ type: 'null' }, { type: 'string' }] },
              // DESIGN-62 (Nr. 27): "pending" follows the worker's own
              // eligibility rule, so the administration never claims a
              // folder that the pass will not create.
              state: {
                type: 'string',
                enum: ['ready', 'pending', 'none'] as const,
              },
            },
          },
        },
      },
    },
    async (request) => {
      const { rows } = await pool.query<{
        path: string | null;
        eligible: boolean;
      }>(
        `SELECT f.path AS path,
                (e.status = 'booked' AND e.deleted_at IS NULL
                 AND e.event_date IS NOT NULL
                 AND e.event_date >= (now() AT TIME ZONE e.time_zone)::date)
                  AS eligible
           FROM events e
           LEFT JOIN order_folders f
             ON f.tenant_id = e.tenant_id AND f.event_id = e.id
          WHERE e.tenant_id = $1 AND e.id = $2`,
        [tenantId, request.params.id],
      );
      const row = rows[0];
      if (!row) return { path: null, state: 'none' as const };
      if (row.path) return { path: row.path, state: 'ready' as const };
      return { path: null, state: row.eligible ? 'pending' : 'none' };
    },
  );
}
