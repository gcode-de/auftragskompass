// DESIGN-89 (UX-Review Nr. 41): per-tenant feature switches. A switched-off
// module disappears from navigation, the event record and search; its data
// stays, and switching it back on shows it unchanged. The settings save like
// the other tenant settings: one versioned row per tenant, optimistic locking
// on the version, audited change.
import type { Pool } from 'pg';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { sql } from 'drizzle-orm';
import { database, type Connection } from './database.js';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { appendAudit } from './audit.js';

export type FeatureSettings = {
  logistics: boolean;
  printLayoutReleases: boolean;
  galleryLink: boolean;
  websiteInquiries: boolean;
};
/** Defaults follow what the business uses today; logistics starts off until
 * the operator wants it (decision 19.12.2026). */
export const featureSettingsDrafts: FeatureSettings = {
  logistics: false,
  printLayoutReleases: true,
  galleryLink: true,
  websiteInquiries: true,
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

export class FeatureSettingsError extends Error {}

export async function featureSettings(
  connection: Connection,
  tenantId: string,
): Promise<FeatureSettings & { version: number }> {
  const [row] = await query<{
    logistics: boolean;
    print_layout_releases: boolean;
    gallery_link: boolean;
    website_inquiries: boolean;
    version: number;
  }>(
    connection,
    sql`SELECT logistics, print_layout_releases, gallery_link, website_inquiries, version
          FROM feature_settings WHERE tenant_id = ${tenantId}`,
  );
  if (!row) return { ...featureSettingsDrafts, version: 0 };
  return {
    logistics: row.logistics,
    printLayoutReleases: row.print_layout_releases,
    galleryLink: row.gallery_link,
    websiteInquiries: row.website_inquiries,
    version: row.version,
  };
}

const settingsSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'logistics',
    'printLayoutReleases',
    'galleryLink',
    'websiteInquiries',
  ],
  properties: {
    logistics: { type: 'boolean' },
    printLayoutReleases: { type: 'boolean' },
    galleryLink: { type: 'boolean' },
    websiteInquiries: { type: 'boolean' },
  },
};

export function registerFeatureSettingsRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
  options: { now?: () => Date } = {},
) {
  const now = options.now ?? (() => new Date());
  const settingsResponse = {
    ...settingsSchema,
    required: [...settingsSchema.required, 'version'],
    properties: {
      ...settingsSchema.properties,
      version: { type: 'integer', minimum: 0 },
    },
  };
  app.get('/api/v1/settings/features', async (request, reply) => {
    if (!request.authSession)
      return reply.code(401).send({ error: 'unauthorized' });
    try {
      return await database(pool).transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, request.authSession!.userId);
        return featureSettings(tx, tenantId);
      });
    } catch (error) {
      return failure(error, reply);
    }
  });
  app.put<{ Body: FeatureSettings & { version: number } }>(
    '/api/v1/settings/features',
    {
      schema: {
        body: {
          ...settingsSchema,
          required: [...settingsSchema.required, 'version'],
          properties: {
            ...settingsSchema.properties,
            version: { type: 'integer', minimum: 0 },
          },
        },
        response: { 200: settingsResponse },
      },
    },
    async (request, reply) => {
      try {
        return await database(pool).transaction(async (tx) => {
          await lockTenant(tx, tenantId);
          await requireAdministrator(tx, tenantId, request.authSession!.userId);
          const current = await featureSettings(tx, tenantId);
          if (current.version !== request.body.version)
            throw new FeatureSettingsError('conflict');
          const body = request.body;
          await query(
            tx,
            sql`INSERT INTO feature_settings
                  (tenant_id, logistics, print_layout_releases, gallery_link, website_inquiries, version, updated_at)
                VALUES (${tenantId}, ${body.logistics}, ${body.printLayoutReleases},
                        ${body.galleryLink}, ${body.websiteInquiries}, 1, ${now()})
                ON CONFLICT (tenant_id) DO UPDATE
                  SET logistics = EXCLUDED.logistics,
                      print_layout_releases = EXCLUDED.print_layout_releases,
                      gallery_link = EXCLUDED.gallery_link,
                      website_inquiries = EXCLUDED.website_inquiries,
                      version = feature_settings.version + 1,
                      updated_at = EXCLUDED.updated_at`,
          );
          await appendAudit(
            tx,
            tenantId,
            'feature.settings_updated',
            request.authSession!.userId,
            null,
          );
          return featureSettings(tx, tenantId);
        });
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}

function failure(error: unknown, reply: FastifyReply) {
  if (error instanceof AccessError)
    return reply.code(403).send({ error: 'forbidden' });
  if (error instanceof FeatureSettingsError)
    return reply.code(409).send({ error: 'conflict' });
  throw error;
}
