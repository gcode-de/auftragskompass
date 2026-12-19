import { sql, type SQL } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Pool } from 'pg';

// DESIGN-60 (Nr. 25): the release trail of an event's print layout files.
// Customers send the files through the portal (portal_uploads, area
// 'layout'); every file is one version, newest first. The release and the
// device check only ever come from an explicit action - a new file never
// inherits the release of an older version.
export type PrintLayoutFile = {
  uploadId: string;
  fileName: string | null;
  note: string | null;
  receivedAt: string;
  version: number;
  approvedAt: string | null;
  approvedBy: string | null;
  deviceCheckedAt: string | null;
  deviceCheckedBy: string | null;
};
export class PrintLayoutReleaseError extends Error {}

const instant = (column: string) =>
  `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

export function printLayoutReleaseRepository(pool: Pool, tenantId: string) {
  const db = drizzle(pool);
  async function requireEvent(eventId: string) {
    const { rows } = await db.execute(sql`
      SELECT 1 FROM events WHERE tenant_id = ${tenantId} AND id = ${eventId}
         AND deleted_at IS NULL`);
    if (!rows.length) throw new PrintLayoutReleaseError('event_not_found');
  }
  // One layout upload of the event, or nothing: an "other" upload, a foreign
  // event or a stale id all read as upload_not_found.
  async function requireUpload(eventId: string, uploadId: string) {
    const { rows } = await db.execute(sql`
      SELECT 1 FROM portal_uploads
       WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
         AND id = ${uploadId} AND area = 'layout'`);
    if (!rows.length) throw new PrintLayoutReleaseError('upload_not_found');
  }
  async function selectFiles(where: SQL | null) {
    const { rows } = await db.execute<PrintLayoutFile>(sql`
      SELECT u.id AS "uploadId", u.file_name AS "fileName", u.note,
             ${sql.raw(instant('u.received_at'))} AS "receivedAt",
             row_number() OVER (ORDER BY u.received_at, u.id)::int AS version,
             ${sql.raw(instant('r.approved_at'))} AS "approvedAt",
             au.email AS "approvedBy",
             ${sql.raw(instant('r.device_checked_at'))} AS "deviceCheckedAt",
             du.email AS "deviceCheckedBy"
        FROM portal_uploads u
        LEFT JOIN print_layout_reviews r
          ON r.tenant_id = u.tenant_id AND r.upload_id = u.id
        LEFT JOIN memberships am
          ON am.tenant_id = r.tenant_id AND am.user_id = r.approved_by
        LEFT JOIN users au ON au.tenant_id = am.tenant_id AND au.id = am.user_id
        LEFT JOIN memberships dm
          ON dm.tenant_id = r.tenant_id AND dm.user_id = r.device_checked_by
        LEFT JOIN users du ON du.tenant_id = dm.tenant_id AND du.id = dm.user_id
       WHERE u.tenant_id = ${tenantId} AND u.area = 'layout'
         ${where ?? sql``}
       ORDER BY version DESC`);
    return rows;
  }
  return {
    async list(eventId: string) {
      await requireEvent(eventId);
      return selectFiles(sql`AND u.event_id = ${eventId}`);
    },
    async release(eventId: string, uploadId: string, actorId: string) {
      await requireEvent(eventId);
      await requireUpload(eventId, uploadId);
      await db.execute(sql`
        INSERT INTO print_layout_reviews (tenant_id, upload_id, approved_at, approved_by)
        VALUES (${tenantId}, ${uploadId}, now(), ${actorId})
        ON CONFLICT (tenant_id, upload_id) DO UPDATE
           SET approved_at = now(), approved_by = ${actorId}`);
      return (await selectFiles(sql`AND u.id = ${uploadId}`))[0]!;
    },
    async deviceCheck(
      eventId: string,
      uploadId: string,
      actorId: string,
      checked: boolean,
    ) {
      await requireEvent(eventId);
      await requireUpload(eventId, uploadId);
      await db.execute(sql`
        INSERT INTO print_layout_reviews (tenant_id, upload_id, device_checked_at, device_checked_by)
        VALUES (${tenantId}, ${uploadId},
          ${checked ? sql`now()` : sql`NULL`},
          ${checked ? sql`${actorId}` : sql`NULL`})
        ON CONFLICT (tenant_id, upload_id) DO UPDATE
           SET device_checked_at = EXCLUDED.device_checked_at,
               device_checked_by = EXCLUDED.device_checked_by`);
      return (await selectFiles(sql`AND u.id = ${uploadId}`))[0]!;
    },
  };
}

const fileSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'uploadId',
    'fileName',
    'note',
    'receivedAt',
    'version',
    'approvedAt',
    'approvedBy',
    'deviceCheckedAt',
    'deviceCheckedBy',
  ],
  properties: {
    uploadId: { type: 'string', format: 'uuid' },
    fileName: { type: ['string', 'null'] },
    note: { type: ['string', 'null'] },
    receivedAt: { type: 'string', format: 'date-time' },
    version: { type: 'integer', minimum: 1 },
    approvedAt: { type: ['string', 'null'], format: 'date-time' },
    approvedBy: { type: ['string', 'null'] },
    deviceCheckedAt: { type: ['string', 'null'], format: 'date-time' },
    deviceCheckedBy: { type: ['string', 'null'] },
  },
};
const eventParams = {
  type: 'object',
  required: ['eventId', 'uploadId'],
  properties: {
    eventId: { type: 'string', format: 'uuid' },
    uploadId: { type: 'string', format: 'uuid' },
  },
};

export function registerPrintLayoutReleaseRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  const repo = printLayoutReleaseRepository(pool, tenantId);
  function failure(error: unknown, reply: FastifyReply) {
    if (error instanceof PrintLayoutReleaseError)
      return reply.code(404).send({ error: error.message });
    throw error;
  }
  app.get<{ Params: { eventId: string } }>(
    '/api/v1/events/:eventId/print-layout-files',
    {
      schema: {
        params: {
          type: 'object',
          required: ['eventId'],
          properties: { eventId: { type: 'string', format: 'uuid' } },
        },
        response: { 200: { type: 'array', items: fileSchema } },
      },
    },
    async (request, reply) => {
      try {
        return await repo.list(request.params.eventId);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.put<{ Params: { eventId: string; uploadId: string } }>(
    '/api/v1/events/:eventId/print-layout-files/:uploadId/approval',
    {
      schema: {
        params: eventParams,
        body: { type: 'object', additionalProperties: false },
        response: { 200: fileSchema },
      },
    },
    async (request, reply) => {
      try {
        return await repo.release(
          request.params.eventId,
          request.params.uploadId,
          request.authSession!.userId,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.put<{
    Params: { eventId: string; uploadId: string };
    Body: { checked: boolean };
  }>(
    '/api/v1/events/:eventId/print-layout-files/:uploadId/device-check',
    {
      schema: {
        params: eventParams,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['checked'],
          properties: { checked: { type: 'boolean' } },
        },
        response: { 200: fileSchema },
      },
    },
    async (request, reply) => {
      try {
        return await repo.deviceCheck(
          request.params.eventId,
          request.params.uploadId,
          request.authSession!.userId,
          request.body.checked,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}
