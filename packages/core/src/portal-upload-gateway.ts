// PORTAL-02: the customer sends files (and, for the print layout, a note)
// through the portal link. The gateway seals each file in 4 MiB chunks with
// the link's token and keeps it only until the core has fetched it. One
// request is one transaction: an interrupted upload leaves nothing behind.
// Deliberately no virus scan (user decision 10.12.2026); the core offers the
// files for download only.
import { createHash, randomUUID } from 'node:crypto';
import { basename } from 'node:path';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import type { Readable } from 'node:stream';
import { finished } from 'node:stream/promises';
import multipart from '@fastify/multipart';
import { sql } from 'drizzle-orm';
import { database, type Connection } from './database.js';
import AjvCompiler from '@fastify/ajv-compiler';
import {
  signGatewayMessage,
  verifyGatewayMessage,
  type GatewayKey,
  type GatewayMessage,
} from './gateway-message.js';
import {
  processGatewayOperation,
  GatewayOperationError,
} from './gateway-operations.js';
import { openPortalData, sealPortalData } from './portal-crypto.js';
import {
  portalEventLimit,
  portalFileLimit,
  type PortalContent,
  type PortalUploadArea,
} from './portal.js';

export const portalChunkBytes = 4 * 1024 * 1024;
export type PortalUploadMeta = {
  name: string | null;
  note: string | null;
  sha256: string | null;
};
export type PendingUpload = {
  area: PortalUploadArea;
  name: string | null;
  sizeBytes: number;
  receivedAt: string;
};
export type OpenPortal = (token: string) => Promise<{
  linkId: string;
  expiresAt: Date;
  content: PortalContent;
} | null>;
export type PortalUploadError = 'zu-gross' | 'voll' | 'leer' | 'fehler';

const compile = AjvCompiler()(
  {},
  {
    customOptions: {
      coerceTypes: false,
      removeAdditional: false,
      useDefaults: false,
    },
  },
);
const uuid = {
  type: 'string',
  pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
};
const validPull = compile({
  schema: { type: 'object', additionalProperties: false },
});
const validChunk = compile({
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['uploadId', 'index'],
    properties: {
      uploadId: uuid,
      index: { type: 'integer', minimum: 0, maximum: 12 },
    },
  },
});
const validAck = compile({
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['uploadIds'],
    properties: {
      uploadIds: { type: 'array', minItems: 1, maxItems: 10, items: uuid },
    },
  },
});

/** A display name only: no path, no control characters, at most 255. */
export function portalFileName(raw: string): string {
  const name = basename(raw.replace(/\\/g, '/'))
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .trim()
    .slice(0, 255)
    .trim();
  return name || 'Datei';
}

/** Uploads not fetched yet, for the customer's list. */
export async function pendingPortalUploads(
  pool: Pool,
  tenantId: string,
  token: string,
  linkId: string,
): Promise<PendingUpload[]> {
  const { rows } = await pool.query<{
    area: PortalUploadArea;
    size_bytes: string;
    received_at: Date;
    iv: Buffer;
    tag: Buffer;
    meta: Buffer;
  }>(
    `SELECT area, size_bytes, received_at, iv, tag, meta FROM ak_gateway_portal_uploads
      WHERE tenant_id = $1 AND link_id = $2 ORDER BY received_at DESC, upload_id`,
    [tenantId, linkId],
  );
  return rows.map((row) => {
    const plain = openPortalData(token, linkId, {
      iv: row.iv,
      tag: row.tag,
      data: row.meta,
    });
    let name: string | null;
    try {
      name = plain
        ? (JSON.parse(plain.toString('utf8')) as PortalUploadMeta).name
        : null;
    } catch {
      name = null;
    }
    return {
      area: row.area,
      name,
      sizeBytes: Number(row.size_bytes),
      receivedAt: new Date(row.received_at).toISOString(),
    };
  });
}

type ReviewedSql = {
  execute: (
    query: ReturnType<typeof sql>,
  ) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
};
const run = (connection: Connection, statement: ReturnType<typeof sql>) =>
  (database(connection) as unknown as ReviewedSql).execute(statement);
const drain = async (stream: Readable) => {
  stream.resume();
  await finished(stream).catch(() => {});
};

const rejection = (error: unknown): PortalUploadError =>
  error instanceof UploadRejected
    ? error.code
    : (error as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE'
      ? 'zu-gross'
      : 'fehler';

class UploadRejected extends Error {
  constructor(readonly code: PortalUploadError) {
    super(code);
  }
}

export function registerPortalUploadGateway(
  app: FastifyInstance,
  options: {
    pool: Pool;
    tenantId: string;
    keys: readonly GatewayKey[];
    responseKey: GatewayKey;
    now: () => Date;
    checkKeys: (at: Date) => void;
    probe: (kind: GatewayMessage['kind'], issuedAt: number) => GatewayMessage;
    open: OpenPortal;
  },
) {
  const { pool, tenantId, keys, responseKey, now, checkKeys, probe, open } =
    options;
  const sealed = (token: string, linkId: string, bytes: Buffer) => {
    const value = sealPortalData(token, linkId, bytes);
    return {
      iv: Buffer.from(value.iv, 'base64'),
      tag: Buffer.from(value.tag, 'base64'),
      data: Buffer.from(value.data, 'base64'),
    };
  };

  // The public upload: a plain HTML form, answered with a redirect back to
  // the page and its message. Multipart parsing lives in this scope only.
  void app.register(async (scope) => {
    await scope.register(multipart, {
      limits: {
        fileSize: portalFileLimit,
        files: 20,
        fields: 2,
        fieldSize: 8000,
        parts: 24,
        headerPairs: 100,
      },
    });
    scope.post<{ Params: { token: string } }>(
      '/kundenportal/:token/uploads',
      {
        config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
        schema: {
          params: {
            type: 'object',
            additionalProperties: false,
            required: ['token'],
            properties: { token: { type: 'string', maxLength: 64 } },
          },
        },
      },
      async (request, reply) => {
        const token = request.params.token;
        const back = (query: string) =>
          reply.code(303).redirect(`/kundenportal/${token}?${query}#dateien`);
        const portal = await open(token);
        if (!portal || !request.isMultipart())
          return reply.code(404).send({ error: 'not_found' });
        const client = await pool.connect();
        let stored: number;
        try {
          await client.query('BEGIN');
          stored = await receive(client, request, token, portal);
          if (stored === 0) throw new UploadRejected('leer');
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK').catch(() => {});
          return back(
            'fehler=' +
              (error instanceof UploadRejected ? error.code : 'fehler'),
          );
        } finally {
          client.release();
        }
        return back('gesendet=' + stored);
      },
    );
  });

  async function receive(
    client: PoolClient,
    request: import('fastify').FastifyRequest,
    token: string,
    portal: NonNullable<Awaited<ReturnType<OpenPortal>>>,
  ): Promise<number> {
    const { linkId, content } = portal;
    // One upload per link at a time, so the quota cannot be raced.
    await client.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      ['portal-upload:' + tenantId + ':' + linkId],
    );
    const pending = await client.query<{ bytes: string }>(
      `SELECT coalesce(sum(size_bytes), 0) AS bytes FROM ak_gateway_portal_uploads
        WHERE tenant_id = $1 AND link_id = $2`,
      [tenantId, linkId],
    );
    let remaining =
      portalEventLimit - content.uploadedBytes - Number(pending.rows[0]!.bytes);
    let area: PortalUploadArea = 'other',
      note: string | null = null,
      count = 0;
    const insert = async (
      size: number,
      chunks: number,
      meta: PortalUploadMeta,
      id = randomUUID(),
      exists = false,
    ) => {
      const value = sealed(
        token,
        linkId,
        Buffer.from(JSON.stringify(meta), 'utf8'),
      );
      if (exists)
        await client.query(
          `UPDATE ak_gateway_portal_uploads SET size_bytes = $3, chunk_count = $4,
             iv = $5, tag = $6, meta = $7 WHERE tenant_id = $1 AND upload_id = $2`,
          [tenantId, id, size, chunks, value.iv, value.tag, value.data],
        );
      else
        await client.query(
          `INSERT INTO ak_gateway_portal_uploads
             (tenant_id, upload_id, link_id, area, size_bytes, chunk_count, received_at, iv, tag, meta)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            tenantId,
            id,
            linkId,
            area,
            size,
            chunks,
            now(),
            value.iv,
            value.tag,
            value.data,
          ],
        );
    };
    // After a rejection the rest of the sending is read and discarded, so
    // the browser gets the answer instead of a broken connection.
    let rejected: PortalUploadError | null = null;
    try {
      for await (const part of request.parts()) {
        if (part.type === 'field') {
          const value = typeof part.value === 'string' ? part.value : '';
          if (part.fieldname === 'area')
            area = value === 'layout' ? 'layout' : 'other';
          else if (part.fieldname === 'note')
            note = value.trim().slice(0, 2000) || null;
          continue;
        }
        // An empty file field (nothing chosen) arrives with no name.
        if (rejected || !part.filename) {
          await drain(part.file);
          continue;
        }
        try {
          if (area === 'layout' && !content.printLayout)
            throw new UploadRejected('fehler');
          const id = randomUUID(),
            hash = createHash('sha256');
          await insert(0, 0, { name: null, note: null, sha256: null }, id);
          let size = 0,
            index = 0,
            buffered: Buffer[] = [],
            bufferedBytes = 0;
          const flush = async () => {
            if (!bufferedBytes) return;
            const value = sealed(token, linkId, Buffer.concat(buffered));
            await client.query(
              `INSERT INTO ak_gateway_portal_upload_chunks (tenant_id, upload_id, index, iv, tag, data)
             VALUES ($1, $2, $3, $4, $5, $6)`,
              [tenantId, id, index, value.iv, value.tag, value.data],
            );
            index += 1;
            buffered = [];
            bufferedBytes = 0;
          };
          for await (const piece of part.file as AsyncIterable<Buffer>) {
            size += piece.byteLength;
            if (size > remaining) throw new UploadRejected('voll');
            hash.update(piece);
            let rest = piece;
            while (rest.byteLength) {
              const take = rest.subarray(0, portalChunkBytes - bufferedBytes);
              buffered.push(take);
              bufferedBytes += take.byteLength;
              rest = rest.subarray(take.byteLength);
              if (bufferedBytes === portalChunkBytes) await flush();
            }
          }
          if (part.file.truncated) throw new UploadRejected('zu-gross');
          await flush();
          remaining -= size;
          await insert(
            size,
            index,
            {
              name: portalFileName(part.filename),
              // The note travels with the first file of the sending.
              note: count === 0 ? note : null,
              sha256: hash.digest('hex'),
            },
            id,
            true,
          );
          count += 1;
        } catch (error) {
          rejected = rejection(error);
          await drain(part.file);
        }
      }
    } catch (error) {
      // The parser itself fails on a limit, also after a part was drained.
      rejected ??= rejection(error);
    }
    if (rejected) throw new UploadRejected(rejected);
    if (count === 0 && note && area === 'layout' && content.printLayout) {
      await insert(0, 0, { name: null, note, sha256: null });
      count = 1;
    }
    return count;
  }

  // The core's side: list waiting uploads, fetch them chunk by chunk, and
  // acknowledge them, after which they are deleted here.
  const packet = {
    type: 'object',
    additionalProperties: false,
    required: ['keyId', 'body', 'signature'],
    properties: {
      keyId: { type: 'string' },
      body: { type: 'string' },
      signature: { type: 'string' },
    },
  };
  const routes = [
    ['portal.uploads.pull', 'pull', 'portal.uploads.batch', validPull],
    ['portal.upload.chunk', 'chunk', 'portal.upload.data', validChunk],
    ['portal.uploads.ack', 'ack', 'portal.receipt', validAck],
  ] as const;
  for (const [kind, path, answer, valid] of routes) {
    app.post(
      '/sync/v1/portal/uploads/' + path,
      {
        bodyLimit: 132_096,
        config: { rateLimit: { max: 600, timeWindow: '1 minute' } },
        schema: {
          response: {
            200: packet,
            '4xx': {
              type: 'object',
              additionalProperties: false,
              required: ['error'],
              properties: { error: { type: 'string' } },
            },
          },
        },
      },
      async (request, reply: FastifyReply) => {
        const at = now();
        checkKeys(at);
        const context = {
          tenantId,
          direction: 'core-to-gateway' as const,
          kind,
          keys,
          now: Math.floor(at.getTime() / 1000),
        };
        const message = verifyGatewayMessage(request.body, context);
        if (!message) throw new GatewayOperationError('unauthorized');
        if (!valid(message.payload))
          return reply.code(400).send({ error: 'invalid_request' });
        let result: Record<string, unknown> = {};
        await processGatewayOperation(
          pool,
          request.body,
          context,
          async (tx) => {
            if (kind === 'portal.uploads.pull') {
              const rows = (
                await run(
                  tx,
                  sql`SELECT upload_id, link_id, area, size_bytes, chunk_count, received_at, iv, tag, meta
                      FROM ak_gateway_portal_uploads WHERE tenant_id = ${tenantId}
                     ORDER BY received_at, upload_id LIMIT 10`,
                )
              ).rows as {
                upload_id: string;
                link_id: string;
                area: PortalUploadArea;
                size_bytes: string;
                chunk_count: number;
                received_at: Date;
                iv: Buffer;
                tag: Buffer;
                meta: Buffer;
              }[];
              result = {
                uploads: rows.map((row) => ({
                  uploadId: row.upload_id,
                  linkId: row.link_id,
                  area: row.area,
                  sizeBytes: Number(row.size_bytes),
                  chunks: row.chunk_count,
                  receivedAt: new Date(row.received_at).toISOString(),
                  meta: {
                    iv: row.iv.toString('base64'),
                    tag: row.tag.toString('base64'),
                    data: row.meta.toString('base64'),
                  },
                })),
              };
              return 0;
            }
            if (kind === 'portal.upload.chunk') {
              const payload = message.payload as {
                uploadId: string;
                index: number;
              };
              const row = (
                await run(
                  tx,
                  sql`SELECT iv, tag, data FROM ak_gateway_portal_upload_chunks
                     WHERE tenant_id = ${tenantId} AND upload_id = ${payload.uploadId}
                       AND index = ${payload.index}`,
                )
              ).rows[0] as
                { iv: Buffer; tag: Buffer; data: Buffer } | undefined;
              result = {
                uploadId: payload.uploadId,
                index: payload.index,
                data: row
                  ? {
                      iv: row.iv.toString('base64'),
                      tag: row.tag.toString('base64'),
                      data: row.data.toString('base64'),
                    }
                  : null,
              };
              return 0;
            }
            const ids = (message.payload as { uploadIds: string[] }).uploadIds;
            const removed = await run(
              tx,
              sql`DELETE FROM ak_gateway_portal_uploads
                 WHERE tenant_id = ${tenantId}
                   AND upload_id::text IN (SELECT jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb))`,
            );
            result = { removed: removed.rowCount ?? 0 };
            return removed.rowCount ?? 0;
          },
        );
        return signGatewayMessage(
          {
            ...probe(answer, context.now),
            payload: { requestId: message.messageId, ...result },
          },
          responseKey,
        );
      },
    );
  }
}
