import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { appendAudit } from './audit.js';
import { inquiryFormV1 } from './inquiry-form-definition.js';
import {
  defaultInquiryFormSettings,
  inquiryFormLayout,
  inquiryFormSettingsSchema,
  isInquiryFormSettings,
  lockedInquiryFields,
  type InquiryFormSettings,
} from './inquiry-form-settings.js';

export {
  defaultInquiryFormSettings,
  inquiryFormSettingsSchema,
  type InquiryFormSettings,
};

type Tx = Pick<NodePgDatabase, 'execute' | 'insert'>;

// FORM-01: Bookitup's "Kontaktformulare" settings. A form keeps a name, the
// website domain and its settings; saved changes are a draft until they are
// published (FORM-02).

export type InquiryFormSummary = {
  id: string;
  publicId: string;
  name: string;
  createdAt: string;
  submissions: number;
};
export type InquiryForm = {
  id: string;
  publicId: string;
  name: string;
  domain: string;
  settings: InquiryFormSettings;
  /** The definition's fields; locked ones stay in the layout and required. */
  fields: {
    name: string;
    label: string;
    type: string;
    required: boolean;
    locked: boolean;
  }[];
  version: number;
  /** FORM-02: the newest publication and whether the draft differs. */
  publication: {
    revision: number;
    publishedAt: string;
    deliveredAt: string | null;
  } | null;
  changed: boolean;
};

class FormError extends Error {}

/** The existing website form becomes the first managed form. */
async function ensureDefault(tx: Tx, tenantId: string) {
  await tx
    .execute<{ id: string }>(
      sql`
    INSERT INTO inquiry_forms (tenant_id, public_id, name, domain, settings)
    VALUES (${tenantId}, ${inquiryFormV1.id}, 'Website-Anfrage',
            ${new URL(inquiryFormV1.privacyUrl).origin},
            ${JSON.stringify(defaultInquiryFormSettings)}::jsonb)
    ON CONFLICT (tenant_id, public_id) DO NOTHING
    RETURNING id`,
    )
    .then(async ({ rows }) => {
      const created = rows[0] as { id: string } | undefined;
      if (created)
        await appendAudit(
          tx,
          tenantId,
          'inquiry_form.created',
          null,
          created.id,
        );
    });
}

function fieldsOf(publicId: string): InquiryForm['fields'] {
  return publicId === inquiryFormV1.id
    ? inquiryFormV1.fields.map(({ name, label, type, required }) => ({
        name,
        label,
        type,
        required,
        locked: lockedInquiryFields.includes(name),
      }))
    : [];
}

async function readForm(tx: Tx, tenantId: string, id: string) {
  const { rows } = await tx.execute<{
    id: string;
    public_id: string;
    name: string;
    domain: string;
    settings: InquiryFormSettings;
    version: number;
    revision: number | null;
    published_at: Date | null;
    delivered_at: Date | null;
    changed: boolean;
  }>(sql`SELECT f.id, f.public_id, f.name, f.domain, f.settings, f.version,
                p.revision, p.published_at, p.delivered_at,
                p.settings IS DISTINCT FROM f.settings AS changed
           FROM inquiry_forms f
           LEFT JOIN LATERAL (
             SELECT revision, published_at, delivered_at, settings
               FROM inquiry_form_publications
              WHERE tenant_id = f.tenant_id AND form_id = f.id
              ORDER BY revision DESC LIMIT 1) p ON true
          WHERE f.tenant_id = ${tenantId} AND f.id = ${id}`);
  const row = rows[0];
  if (!row) throw new FormError('not_found');
  return {
    id: row.id,
    publicId: row.public_id,
    name: row.name,
    domain: row.domain,
    settings: { ...row.settings, layout: inquiryFormLayout(row.settings) },
    fields: fieldsOf(row.public_id),
    version: row.version,
    publication: row.revision
      ? {
          revision: row.revision,
          publishedAt: new Date(row.published_at!).toISOString(),
          deliveredAt: row.delivered_at
            ? new Date(row.delivered_at).toISOString()
            : null,
        }
      : null,
    changed: row.changed,
  } satisfies InquiryForm;
}

export function registerInquiryFormRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  const params = {
    type: 'object',
    required: ['id'],
    properties: { id: { type: 'string', format: 'uuid' } },
  } as const;
  function failure(error: unknown, reply: FastifyReply) {
    if (error instanceof AccessError)
      return reply.code(403).send({ error: 'forbidden' });
    if (error instanceof FormError)
      return reply
        .code(error.message === 'not_found' ? 404 : 409)
        .send({ error: error.message });
    throw error;
  }

  app.get('/api/v1/inquiry-forms', async (request, reply) => {
    if (!request.authSession)
      return reply.code(401).send({ error: 'unauthorized' });
    return drizzle(pool).transaction(async (tx) => {
      await ensureDefault(tx, tenantId);
      const { rows } = await tx.execute<{
        id: string;
        public_id: string;
        name: string;
        created_at: Date;
        submissions: number;
      }>(sql`
        SELECT f.id, f.public_id, f.name, f.created_at,
          (SELECT count(*)::int FROM website_inquiries w
            WHERE w.tenant_id = f.tenant_id
              AND w.payload->>'formId' = f.public_id) AS submissions
        FROM inquiry_forms f WHERE f.tenant_id = ${tenantId}
        ORDER BY f.created_at, f.name`);
      return rows.map((row): InquiryFormSummary => ({
        id: row.id,
        publicId: row.public_id,
        name: row.name,
        createdAt: new Date(row.created_at).toISOString(),
        submissions: row.submissions,
      }));
    });
  });

  app.get<{ Params: { id: string } }>(
    '/api/v1/inquiry-forms/:id',
    { schema: { params } },
    async (request, reply) => {
      if (!request.authSession)
        return reply.code(401).send({ error: 'unauthorized' });
      try {
        return await drizzle(pool).transaction((tx) =>
          readForm(tx, tenantId, request.params.id),
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );

  app.put<{
    Params: { id: string };
    Body: {
      name: string;
      domain: string;
      settings: InquiryFormSettings;
      version: number;
    };
  }>(
    '/api/v1/inquiry-forms/:id',
    {
      schema: {
        params,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['name', 'domain', 'settings', 'version'],
          properties: {
            name: {
              type: 'string',
              minLength: 1,
              maxLength: 120,
              pattern: '\\S',
            },
            domain: {
              type: 'string',
              maxLength: 200,
              pattern: '^https://[a-z0-9.-]+(:[0-9]{1,5})?/?$',
            },
            settings: inquiryFormSettingsSchema,
            version: { type: 'integer', minimum: 1 },
          },
        },
      },
    },
    async (request, reply) => {
      const actor = request.authSession!.userId,
        { id } = request.params,
        body = request.body;
      if (!isInquiryFormSettings(body.settings))
        return reply.code(400).send({ error: 'invalid_layout' });
      try {
        return await drizzle(pool).transaction(async (tx) => {
          await lockTenant(tx, tenantId);
          await requireAdministrator(tx, tenantId, actor);
          const { rows } = await tx.execute<{ version: number }>(sql`
            SELECT version FROM inquiry_forms
             WHERE tenant_id = ${tenantId} AND id = ${id} FOR UPDATE`);
          if (!rows[0]) throw new FormError('not_found');
          if (rows[0].version !== body.version) throw new FormError('conflict');
          await tx.execute(sql`
            UPDATE inquiry_forms
               SET name = ${body.name.trim()},
                   domain = ${body.domain.replace(/\/$/, '')},
                   settings = ${JSON.stringify(body.settings)}::jsonb,
                   version = version + 1, updated_at = now()
             WHERE tenant_id = ${tenantId} AND id = ${id}`);
          await appendAudit(tx, tenantId, 'inquiry_form.updated', actor, id);
          return readForm(tx, tenantId, id);
        });
      } catch (error) {
        return failure(error, reply);
      }
    },
  );

  // FORM-02: freeze the saved settings as the next revision; the worker
  // delivers it to the public gateway. Unchanged settings add nothing.
  app.post<{ Params: { id: string }; Body: { version: number } }>(
    '/api/v1/inquiry-forms/:id/publish',
    {
      schema: {
        params,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['version'],
          properties: { version: { type: 'integer', minimum: 1 } },
        },
      },
    },
    async (request, reply) => {
      const actor = request.authSession!.userId,
        { id } = request.params;
      try {
        return await drizzle(pool).transaction(async (tx) => {
          await lockTenant(tx, tenantId);
          await requireAdministrator(tx, tenantId, actor);
          const { rows } = await tx.execute<{ version: number }>(sql`
            SELECT version FROM inquiry_forms
             WHERE tenant_id = ${tenantId} AND id = ${id} FOR UPDATE`);
          if (!rows[0]) throw new FormError('not_found');
          if (rows[0].version !== request.body.version)
            throw new FormError('conflict');
          const { rows: added } = await tx.execute<{ revision: number }>(sql`
            INSERT INTO inquiry_form_publications
              (tenant_id, form_id, revision, settings, published_by)
            SELECT f.tenant_id, f.id,
                   coalesce((SELECT max(revision) FROM inquiry_form_publications
                              WHERE tenant_id = f.tenant_id AND form_id = f.id), 0) + 1,
                   f.settings, ${actor}
              FROM inquiry_forms f
             WHERE f.tenant_id = ${tenantId} AND f.id = ${id}
               AND f.settings IS DISTINCT FROM (
                 SELECT settings FROM inquiry_form_publications
                  WHERE tenant_id = f.tenant_id AND form_id = f.id
                  ORDER BY revision DESC LIMIT 1)
            RETURNING revision`);
          if (added[0])
            await appendAudit(
              tx,
              tenantId,
              'inquiry_form.published',
              actor,
              id,
            );
          return readForm(tx, tenantId, id);
        });
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}
