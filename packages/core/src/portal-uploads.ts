// PORTAL-02: the worker fetches what customers sent through their portal
// link, chunk by chunk, verifies it against the sealed SHA-256 and stores it
// in document storage. Only then is it acknowledged and deleted at the
// gateway, so a failed cycle simply repeats. The administration downloads
// the files as attachments; nothing is ever shown inline (no virus scan,
// user decision 10.12.2026).
import { createHash, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import type { Pool } from 'pg';
import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import AjvCompiler from '@fastify/ajv-compiler';
import { database } from './database.js';
import { appendAudit } from './audit.js';
import { addPortalNotice } from './portal-notices.js';
import {
  signGatewayMessage,
  verifyGatewayMessage,
  type GatewayKind,
} from './gateway-message.js';
import { GatewayOperationError } from './gateway-operations.js';
import {
  inquirySyncOptions,
  postInquiryGatewayPacket,
  type InquirySyncOptions,
} from './website-inquiry-http.js';
import { openPortalData } from './portal-crypto.js';
import { portalFileLimit } from './portal.js';
import type { PortalUploadMeta } from './portal-upload-gateway.js';
import type { StorageAdapter } from './storage.js';
import { receivePortalConfirmation } from './portal-booking.js';
import { receivePhotoExtension } from './photo-retention.js';
import { receiveGalleryRenewal } from './gallery-links.js';
import {
  portalAnswerKinds,
  receivePortalAnswer,
  type PortalAnswerKind,
} from './portal-answers.js';

type ReviewedSql = {
  execute: (
    query: ReturnType<typeof sql>,
  ) => Promise<{ rows: Record<string, unknown>[] }>;
};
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
const sealed = {
  type: 'object',
  additionalProperties: false,
  required: ['iv', 'tag', 'data'],
  properties: {
    iv: { type: 'string', maxLength: 16 },
    tag: { type: 'string', maxLength: 24 },
    data: { type: 'string', maxLength: 6_000_000 },
  },
};
const validConfirmations = compile({
  schema: {
    type: 'array',
    maxItems: 3,
    items: {
      type: 'object',
      additionalProperties: false,
      required: ['confirmationId', 'linkId', 'receivedAt', 'data'],
      properties: {
        confirmationId: uuid,
        linkId: uuid,
        receivedAt: { type: 'string', format: 'date-time' },
        data: sealed,
      },
    },
  },
});
const validExtensions = compile({
  schema: {
    type: 'array',
    maxItems: 5,
    items: {
      type: 'object',
      additionalProperties: false,
      required: ['linkId', 'receivedAt'],
      properties: {
        linkId: uuid,
        receivedAt: { type: 'string', format: 'date-time' },
      },
    },
  },
});
const validAnswers = compile({
  schema: {
    type: 'array',
    maxItems: 2,
    items: {
      type: 'object',
      additionalProperties: false,
      required: ['answerId', 'linkId', 'kind', 'receivedAt', 'data'],
      properties: {
        answerId: uuid,
        linkId: uuid,
        kind: { type: 'string', enum: [...portalAnswerKinds] },
        receivedAt: { type: 'string', format: 'date-time' },
        data: sealed,
      },
    },
  },
});
const validBatch = compile({
  schema: {
    type: 'array',
    maxItems: 10,
    items: {
      type: 'object',
      additionalProperties: false,
      required: [
        'uploadId',
        'linkId',
        'area',
        'sizeBytes',
        'chunks',
        'receivedAt',
        'meta',
      ],
      properties: {
        uploadId: uuid,
        linkId: uuid,
        area: { type: 'string', enum: ['layout', 'other'] },
        sizeBytes: { type: 'integer', minimum: 0, maximum: portalFileLimit },
        chunks: { type: 'integer', minimum: 0, maximum: 13 },
        receivedAt: { type: 'string', format: 'date-time' },
        meta: sealed,
      },
    },
  },
});
type BatchEntry = {
  uploadId: string;
  linkId: string;
  area: 'layout' | 'other';
  sizeBytes: number;
  chunks: number;
  receivedAt: string;
  meta: { iv: string; tag: string; data: string };
};
const bytesOf = (value: { iv: string; tag: string; data: string }) => ({
  iv: Buffer.from(value.iv, 'base64'),
  tag: Buffer.from(value.tag, 'base64'),
  data: Buffer.from(value.data, 'base64'),
});
export const portalUploadKey = (id: string, index: number) =>
  `portal-upload-${id}-${index}`;

function readMeta(plain: Buffer | null): PortalUploadMeta | null {
  if (!plain) return null;
  try {
    const meta = JSON.parse(plain.toString('utf8')) as PortalUploadMeta;
    const text = (value: unknown, max: number) =>
      value === null ||
      (typeof value === 'string' && value.length >= 1 && value.length <= max);
    if (
      !text(meta.name, 255) ||
      !text(meta.note, 2000) ||
      !(meta.sha256 === null || /^[0-9a-f]{64}$/.test(String(meta.sha256))) ||
      (meta.name === null) !== (meta.sha256 === null) ||
      (meta.name === null && meta.note === null)
    )
      return null;
    return meta;
  } catch {
    return null;
  }
}

export async function collectPortalUploads(
  pool: Pool,
  tenantId: string,
  actorId: string | null,
  options: InquirySyncOptions,
  store: StorageAdapter,
): Promise<number> {
  const config = inquirySyncOptions(options),
    db = database(pool) as unknown as ReviewedSql;
  const exchange = async (
    kind: GatewayKind,
    path: 'portal-uploads' | 'portal-chunk' | 'portal-uploads-ack',
    answer: GatewayKind,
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
    const reply = verifyGatewayMessage(
      await postInquiryGatewayPacket(config.origin, path, packet),
      {
        tenantId,
        direction: 'gateway-to-core',
        kind: answer,
        keys: config.keys,
        now: Math.floor(config.now().getTime() / 1000),
      },
    );
    if (!reply || reply.payload.requestId !== messageId)
      throw new GatewayOperationError('unauthorized');
    return reply.payload;
  };
  const answer = await exchange(
    'portal.uploads.pull',
    'portal-uploads',
    'portal.uploads.batch',
    {},
  );
  const batch = answer.uploads,
    confirmations = answer.confirmations ?? [],
    extensions = answer.extensions ?? [],
    renewals = answer.renewals ?? [],
    answers = answer.answers ?? [];
  if (
    !validBatch(batch) ||
    !validConfirmations(confirmations) ||
    !validExtensions(extensions) ||
    !validExtensions(renewals) ||
    !validAnswers(answers)
  )
    throw new GatewayOperationError('invalid_result');
  // PORTAL-06b: a blocked guest link gets its successor before the ack.
  const renewed: string[] = [];
  for (const entry of renewals as { linkId: string; receivedAt: string }[]) {
    await receiveGalleryRenewal(pool, tenantId, entry);
    renewed.push(entry.linkId);
  }
  // PORTAL-05b: photo extensions are tiny and applied (or found stale)
  // before they are acknowledged.
  const extended: string[] = [];
  for (const entry of extensions as { linkId: string; receivedAt: string }[]) {
    await receivePhotoExtension(pool, tenantId, actorId, entry);
    extended.push(entry.linkId);
  }
  // PORTAL-03: confirmations first - each is stored (or dropped when
  // unreadable) before it is acknowledged.
  const confirmed: string[] = [];
  for (const entry of confirmations as {
    confirmationId: string;
    linkId: string;
    receivedAt: string;
    data: { iv: string; tag: string; data: string };
  }[]) {
    await receivePortalConfirmation(
      pool,
      tenantId,
      actorId,
      { ...entry, data: bytesOf(entry.data) },
      store,
    );
    confirmed.push(entry.confirmationId);
  }
  // PORTAL-10: after the confirmations, so a withdrawal finds its booking.
  const answered: string[] = [];
  for (const entry of answers as {
    answerId: string;
    linkId: string;
    kind: PortalAnswerKind;
    receivedAt: string;
    data: { iv: string; tag: string; data: string };
  }[]) {
    await receivePortalAnswer(pool, tenantId, {
      ...entry,
      data: bytesOf(entry.data),
    });
    answered.push(entry.answerId);
  }
  const handled: string[] = [];
  for (const upload of batch as BatchEntry[]) {
    const [known] = (
      await db.execute(
        sql`SELECT 1 FROM portal_uploads WHERE tenant_id = ${tenantId} AND id = ${upload.uploadId}`,
      )
    ).rows;
    if (known) {
      handled.push(upload.uploadId);
      continue;
    }
    const [link] = (
      await db.execute(
        sql`SELECT token, event_id FROM portal_links
             WHERE tenant_id = ${tenantId} AND id = ${upload.linkId}
               AND scope = 'portal'`,
      )
    ).rows as { token: string; event_id: string }[];
    const meta = link
      ? readMeta(
          openPortalData(link.token, upload.linkId, bytesOf(upload.meta)),
        )
      : null;
    // Unreadable or foreign entries are dropped, never stored.
    if (!link || !meta) {
      handled.push(upload.uploadId);
      continue;
    }
    const hash = createHash('sha256');
    let size = 0,
      intact = true;
    for (let index = 0; index < upload.chunks; index += 1) {
      const answer = await exchange(
        'portal.upload.chunk',
        'portal-chunk',
        'portal.upload.data',
        { uploadId: upload.uploadId, index },
      );
      const data = answer.data as {
        iv: string;
        tag: string;
        data: string;
      } | null;
      const bytes =
        answer.uploadId === upload.uploadId &&
        answer.index === index &&
        data &&
        typeof data.data === 'string'
          ? openPortalData(link.token, upload.linkId, bytesOf(data))
          : null;
      if (!bytes) {
        intact = false;
        break;
      }
      size += bytes.byteLength;
      hash.update(bytes);
      await store.put(portalUploadKey(upload.uploadId, index), bytes);
    }
    if (
      !intact ||
      size !== upload.sizeBytes ||
      (meta.sha256 ?? '') !== (meta.name ? hash.digest('hex') : '')
    ) {
      for (let index = 0; index < upload.chunks; index += 1)
        await store.remove(portalUploadKey(upload.uploadId, index));
      handled.push(upload.uploadId);
      continue;
    }
    await database(pool).transaction(async (tx) => {
      const added = await (tx as unknown as ReviewedSql).execute(
        sql`INSERT INTO portal_uploads
              (tenant_id, id, event_id, link_id, area, file_name, note, size_bytes,
               sha256, chunk_count, received_at)
            VALUES (${tenantId}, ${upload.uploadId}, ${link.event_id}, ${upload.linkId},
                    ${upload.area}, ${meta.name}, ${meta.note}, ${size}, ${meta.sha256},
                    ${upload.chunks}, ${new Date(upload.receivedAt)})
            ON CONFLICT DO NOTHING RETURNING id`,
      );
      if (added.rows.length)
        await addPortalNotice(tx, tenantId, link.event_id, 'files');
      await appendAudit(
        tx,
        tenantId,
        'portal.upload_received',
        actorId,
        upload.uploadId,
      );
    });
    handled.push(upload.uploadId);
  }
  const collected =
    handled.length +
    confirmed.length +
    extended.length +
    renewed.length +
    answered.length;
  if (collected)
    await exchange(
      'portal.uploads.ack',
      'portal-uploads-ack',
      'portal.receipt',
      {
        uploadIds: handled,
        confirmationIds: confirmed,
        ...(extended.length ? { extensionLinkIds: extended } : {}),
        ...(renewed.length ? { renewalLinkIds: renewed } : {}),
        ...(answered.length ? { answerIds: answered } : {}),
      },
    );
  return collected;
}

/** RFC 6266: an ASCII fallback and the exact UTF-8 name. */
function disposition(name: string): string {
  const ascii =
    name
      .normalize('NFKD')
      .replace(/[^\x20-\x7e]/g, '')
      .replace(/["\\]/g, '')
      .trim() || 'Datei';
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

export function registerPortalUploadRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
  store: StorageAdapter,
) {
  const uuidFormat = { type: 'string', format: 'uuid' };
  app.get<{ Params: { id: string; uploadId: string } }>(
    '/api/v1/events/:id/portal/uploads/:uploadId/file',
    {
      schema: {
        params: {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'uploadId'],
          properties: { id: uuidFormat, uploadId: uuidFormat },
        },
      },
    },
    async (request, reply) => {
      const { rows } = await pool.query<{
        file_name: string;
        size_bytes: string;
        chunk_count: number;
      }>(
        `SELECT file_name, size_bytes, chunk_count FROM portal_uploads
          WHERE tenant_id = $1 AND event_id = $2 AND id = $3 AND file_name IS NOT NULL`,
        [tenantId, request.params.id, request.params.uploadId],
      );
      const upload = rows[0];
      if (!upload) return reply.code(404).send({ error: 'not_found' });
      const id = request.params.uploadId;
      async function* chunks() {
        for (let index = 0; index < upload!.chunk_count; index += 1)
          yield await store.read(portalUploadKey(id, index));
      }
      return reply
        .code(200)
        .type('application/octet-stream')
        .header('content-length', String(upload.size_bytes))
        .header('content-disposition', disposition(upload.file_name))
        .header('x-content-type-options', 'nosniff')
        .header('content-security-policy', "default-src 'none'; sandbox")
        .header('cache-control', 'private, no-store')
        .send(Readable.from(chunks()));
    },
  );
}
