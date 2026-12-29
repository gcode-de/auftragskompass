// PORTAL-11: the business designs a print layout and the customer approves it
// in the portal or writes what should change. Each draft is its own version;
// the customer's word stays with the version it was given for. The original
// stays in the core, the portal gets a web-sized JPEG made here.
import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { sql } from 'drizzle-orm';
import sharp, { type OutputInfo } from 'sharp';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { appendAudit } from './audit.js';
import { database, type Connection } from './database.js';
import { ensurePortalLink, isInformal } from './portal-booking.js';
import { portalExpiry, portalUrl } from './portal.js';
import { addPortalNotice } from './portal-notices.js';
import { portalMailBody, queuePortalMail } from './portal-mail.js';
import type { PortalAnswerSource } from './portal-answers.js';
import type { StorageAdapter } from './storage.js';

export const layoutFileLimit = 15 * 1024 * 1024;
const previewEdge = 1600;
export const layoutFileKey = (id: string) => `layout-draft-${id}`;
export const layoutPreviewKey = (id: string) => `layout-preview-${id}`;

type Decision = 'approved' | 'changes';
export type LayoutDraft = {
  id: string;
  version: number;
  fileName: string;
  width: number;
  height: number;
  note: string;
  createdAt: string;
  decision: Decision | null;
  decisionText: string;
  decidedBy: string | null;
  decidedAt: string | null;
  /** The customer answered in the portal; false: entered by hand. */
  inPortal: boolean;
  deviceCheckedAt: string | null;
};
/** What the customer sees of the newest draft. */
export type PortalLayoutDraft = {
  id: string;
  version: number;
  width: number;
  height: number;
  note: string;
  /** SHA-256 of the picture. */
  preview: string;
  state: 'open' | Decision;
  by: string | null;
  at: string | null;
  text: string;
};
export class LayoutDraftError extends Error {}

type Row = {
  id: string;
  version: number;
  file_name: string;
  media_type: string;
  width: number;
  height: number;
  note: string;
  preview_sha256: string;
  created_at: Date;
  decision: Decision | null;
  decision_text: string;
  decided_by: string | null;
  decided_at: Date | null;
  in_portal: boolean;
  device_checked_at: Date | null;
};
const iso = (value: Date | null) => value && new Date(value).toISOString();

async function draftRows(
  connection: Connection,
  tenantId: string,
  eventId: string,
): Promise<Row[]> {
  const { rows } = await database(connection).execute<Row>(
    sql`SELECT id, version, file_name, media_type, width, height, note, preview_sha256,
               created_at, decision, decision_text, decided_by, decided_at, in_portal,
               device_checked_at
          FROM print_layout_drafts
         WHERE tenant_id = ${tenantId} AND event_id = ${eventId} AND withdrawn_at IS NULL
         ORDER BY version DESC`,
  );
  return rows;
}
const view = (row: Row): LayoutDraft => ({
  id: row.id,
  version: row.version,
  fileName: row.file_name,
  width: row.width,
  height: row.height,
  note: row.note,
  createdAt: iso(row.created_at)!,
  decision: row.decision,
  decisionText: row.decision_text,
  decidedBy: row.decided_by,
  decidedAt: iso(row.decided_at),
  inPortal: row.in_portal,
  deviceCheckedAt: iso(row.device_checked_at),
});

export async function portalLayoutDraft(
  connection: Connection,
  tenantId: string,
  eventId: string,
): Promise<PortalLayoutDraft | null> {
  const [row] = await draftRows(connection, tenantId, eventId);
  return row
    ? {
        id: row.id,
        version: row.version,
        width: row.width,
        height: row.height,
        note: row.note,
        preview: row.preview_sha256,
        state: row.decision ?? 'open',
        // The customer reads their own name, not the operator's address.
        by: row.in_portal ? row.decided_by : null,
        at: iso(row.decided_at),
        text: row.decision_text,
      }
    : null;
}

/** The customer's word; only the first one for a version counts. */
export async function receiveLayoutDecision(
  pool: Pool,
  tenantId: string,
  source: PortalAnswerSource,
  value: unknown,
): Promise<void> {
  const input = value as {
    draftId: string;
    decision: Decision;
    name: string;
    text: string;
    at: string;
  } | null;
  if (
    !input ||
    typeof input !== 'object' ||
    !/^[0-9a-f-]{36}$/.test(String(input.draftId)) ||
    !['approved', 'changes'].includes(input.decision) ||
    typeof input.name !== 'string' ||
    input.name.length > 120 ||
    typeof input.text !== 'string' ||
    input.text.length > 2000 ||
    Number.isNaN(Date.parse(String(input.at)))
  )
    return;
  await database(pool).transaction(async (tx) => {
    await lockTenant(tx, tenantId);
    const { rows } = await tx.execute<{ version: number }>(
      sql`UPDATE print_layout_drafts
             SET decision = ${input.decision}, decision_text = ${input.text},
                 decided_by = ${input.name.trim() || 'Kunde'},
                 decided_at = ${new Date(input.at)}, in_portal = true
           WHERE tenant_id = ${tenantId} AND event_id = ${source.eventId}
             AND id = ${input.draftId} AND decision IS NULL
       RETURNING version`,
    );
    if (!rows[0]) return;
    await addPortalNotice(
      tx,
      tenantId,
      source.eventId,
      input.decision === 'approved' ? 'layout_approved' : 'layout_changes',
      input.decision === 'approved'
        ? `Entwurf ${rows[0].version}, ${input.name.trim()}`
        : input.text.replace(/\s+/g, ' '),
    );
  });
}

export function layoutMail(version: number, link: string, informal: boolean) {
  return {
    subject: informal
      ? 'Dein Drucklayout ist fertig zur Freigabe'
      : 'Ihr Drucklayout ist fertig zur Freigabe',
    ...portalMailBody([
      informal ? 'Hallo,' : 'Guten Tag,',
      '',
      informal
        ? `Entwurf ${version} für dein Drucklayout ist fertig. Bitte schau ihn dir an. Wenn alles passt, gib ihn direkt frei. Wenn nicht, schreib dort, was anders werden soll:`
        : `Entwurf ${version} für Ihr Drucklayout ist fertig. Bitte sehen Sie ihn sich an. Wenn alles passt, geben Sie ihn direkt frei. Wenn nicht, schreiben Sie dort, was anders werden soll:`,
      link,
    ]),
  };
}

export type LayoutDraftUpload = {
  fileName: string;
  contentBase64: string;
  note: string;
  /** Sends the customer a mail with the portal link. */
  notify: boolean;
};

export function layoutDraftRepository(
  pool: Pool,
  tenantId: string,
  store: StorageAdapter,
  gatewayOrigin: string,
) {
  const list = async (connection: Connection, eventId: string) => {
    const { rows } = await database(connection).execute(
      sql`SELECT 1 FROM events
           WHERE tenant_id = ${tenantId} AND id = ${eventId} AND deleted_at IS NULL`,
    );
    if (!rows.length) throw new LayoutDraftError('not_found');
    return (await draftRows(connection, tenantId, eventId)).map(view);
  };
  return {
    list: (eventId: string) => list(pool, eventId),
    async upload(actorId: string, eventId: string, input: LayoutDraftUpload) {
      await list(pool, eventId);
      if (!gatewayOrigin) throw new LayoutDraftError('portal_unavailable');
      const bytes = Buffer.from(input.contentBase64, 'base64');
      if (!bytes.byteLength || bytes.byteLength > layoutFileLimit)
        throw new LayoutDraftError('file_too_large');
      let format: string | undefined,
        preview: { data: Buffer; info: OutputInfo };
      try {
        ({ format } = await sharp(bytes, { failOn: 'error' }).metadata());
        preview = await sharp(bytes, { failOn: 'error' })
          .rotate()
          .flatten({ background: '#ffffff' })
          .resize({
            width: previewEdge,
            height: previewEdge,
            fit: 'inside',
            withoutEnlargement: true,
          })
          .jpeg({ quality: 88 })
          .toBuffer({ resolveWithObject: true });
      } catch {
        throw new LayoutDraftError('file_unreadable');
      }
      if (format !== 'png' && format !== 'jpeg')
        throw new LayoutDraftError('file_unreadable');
      const id = randomUUID(),
        at = new Date(),
        digest = (value: Buffer) =>
          createHash('sha256').update(value).digest('hex');
      await store.put(layoutFileKey(id), bytes);
      await store.put(layoutPreviewKey(id), preview.data);
      return database(pool).transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const { rows } = await tx.execute<{ version: number }>(
          sql`INSERT INTO print_layout_drafts
                (tenant_id, id, event_id, version, file_name, media_type, sha256, size_bytes,
                 preview_sha256, width, height, note, created_at, created_by)
              SELECT ${tenantId}, ${id}, ${eventId},
                     (SELECT coalesce(max(version), 0) + 1 FROM print_layout_drafts
                       WHERE tenant_id = ${tenantId} AND event_id = ${eventId}),
                     ${input.fileName.trim().slice(0, 200) || 'Drucklayout'},
                     ${'image/' + format}, ${digest(bytes)}, ${bytes.byteLength},
                     ${digest(preview.data)}, ${preview.info.width}, ${preview.info.height},
                     ${input.note.trim()}, ${at}, ${actorId}
              RETURNING version`,
        );
        const token = await ensurePortalLink(
          tx,
          tenantId,
          actorId,
          eventId,
          at,
          (event) => portalExpiry(at, event),
        );
        if (input.notify)
          await queuePortalMail(tx, tenantId, {
            key: 'layout-draft:' + id,
            eventId,
            ...layoutMail(
              rows[0]!.version,
              portalUrl(gatewayOrigin, token),
              await isInformal(tx, tenantId, eventId),
            ),
          });
        await appendAudit(tx, tenantId, 'event.updated', actorId, eventId);
        return list(tx, eventId);
      });
    },
    async change(
      actorId: string,
      eventId: string,
      id: string,
      action: 'approve' | 'withdraw' | 'check' | 'uncheck',
    ) {
      return database(pool).transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const set = {
          approve: sql`decision = 'approved', decided_at = now(), in_portal = false,
                       decision_text = '',
                       decided_by = (SELECT email FROM users
                                      WHERE tenant_id = ${tenantId} AND id = ${actorId})`,
          withdraw: sql`withdrawn_at = now()`,
          check: sql`device_checked_at = now()`,
          uncheck: sql`device_checked_at = NULL`,
        }[action];
        const { rowCount } = await tx.execute(
          sql`UPDATE print_layout_drafts SET ${set}
               WHERE tenant_id = ${tenantId} AND event_id = ${eventId} AND id = ${id}
                 AND withdrawn_at IS NULL
                 AND (${action} <> 'approve' OR decision IS DISTINCT FROM 'approved')`,
        );
        if (!rowCount) throw new LayoutDraftError('not_found');
        await appendAudit(tx, tenantId, 'event.updated', actorId, eventId);
        return list(tx, eventId);
      });
    },
    async read(eventId: string, id: string, original: boolean) {
      const row = (await draftRows(pool, tenantId, eventId)).find(
        (entry) => entry.id === id,
      );
      if (!row) throw new LayoutDraftError('not_found');
      return {
        bytes: await store.read(
          original ? layoutFileKey(id) : layoutPreviewKey(id),
        ),
        mediaType: original ? row.media_type : 'image/jpeg',
        fileName: row.file_name,
      };
    },
  };
}

export function registerLayoutDraftRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
  options: { store: StorageAdapter; gatewayOrigin: string },
) {
  const repo = layoutDraftRepository(
    pool,
    tenantId,
    options.store,
    options.gatewayOrigin,
  );
  const uuid = { type: 'string', format: 'uuid' },
    params = {
      type: 'object',
      additionalProperties: false,
      required: ['id'],
      properties: { id: uuid },
    },
    draftParams = {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'draftId'],
      properties: { id: uuid, draftId: uuid },
    };
  const answer = async (reply: FastifyReply, work: () => Promise<unknown>) => {
    try {
      return await work();
    } catch (error) {
      if (error instanceof AccessError)
        return reply.code(403).send({ error: 'forbidden' });
      if (error instanceof LayoutDraftError)
        return reply
          .code(
            error.message === 'not_found'
              ? 404
              : error.message === 'portal_unavailable'
                ? 503
                : 400,
          )
          .send({ error: error.message });
      throw error;
    }
  };
  const path = '/api/v1/events/:id/print-layout-drafts';
  app.get<{ Params: { id: string } }>(
    path,
    { schema: { params } },
    (request, reply) => answer(reply, () => repo.list(request.params.id)),
  );
  app.post<{ Params: { id: string }; Body: LayoutDraftUpload }>(
    path,
    {
      bodyLimit: Math.ceil((layoutFileLimit * 4) / 3) + 8192,
      schema: {
        params,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['fileName', 'contentBase64', 'note', 'notify'],
          properties: {
            fileName: { type: 'string', maxLength: 300 },
            contentBase64: { type: 'string', minLength: 1 },
            note: { type: 'string', maxLength: 1000 },
            notify: { type: 'boolean' },
          },
        },
      },
    },
    (request, reply) =>
      answer(reply, () =>
        repo.upload(
          request.authSession!.userId,
          request.params.id,
          request.body,
        ),
      ),
  );
  app.put<{
    Params: { id: string; draftId: string };
    Body: { action: 'approve' | 'withdraw' | 'check' | 'uncheck' };
  }>(
    path + '/:draftId',
    {
      schema: {
        params: draftParams,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['action'],
          properties: {
            action: {
              type: 'string',
              enum: ['approve', 'withdraw', 'check', 'uncheck'],
            },
          },
        },
      },
    },
    (request, reply) =>
      answer(reply, () =>
        repo.change(
          request.authSession!.userId,
          request.params.id,
          request.params.draftId,
          request.body.action,
        ),
      ),
  );
  for (const kind of ['preview', 'file'] as const)
    app.get<{ Params: { id: string; draftId: string } }>(
      `${path}/:draftId/${kind}`,
      { schema: { params: draftParams } },
      (request, reply) =>
        answer(reply, async () => {
          const file = await repo.read(
            request.params.id,
            request.params.draftId,
            kind === 'file',
          );
          return reply
            .type(file.mediaType)
            .header('x-content-type-options', 'nosniff')
            .header('cache-control', 'private, max-age=3600')
            .header(
              'content-disposition',
              kind === 'file'
                ? `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`
                : 'inline',
            )
            .send(file.bytes);
        }),
    );
}
