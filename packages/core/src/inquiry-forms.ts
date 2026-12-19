import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import { randomBytes } from 'node:crypto';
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
import { inquiryFormChanges } from './inquiry-form-changes.js';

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
  archived: boolean;
};
/**
 * FORM-05a: the Code area's embed values from the deployment: the public
 * gateway origin and the widget module URL, both https only. Unset or
 * invalid values stay placeholders in the embed code.
 */
export function inquiryEmbedFromEnv(env: NodeJS.ProcessEnv): InquiryEmbed {
  const https = (value: string | undefined, origin: boolean) => {
    try {
      const url = new URL(value ?? '');
      if (url.protocol !== 'https:' || url.username || url.password)
        return null;
      return origin
        ? url.pathname === '/' && !url.search && !url.hash
          ? url.origin
          : null
        : url.href;
    } catch {
      return null;
    }
  };
  return {
    gatewayOrigin: https(env.AK_GATEWAY_ORIGIN, true),
    scriptUrl: https(env.AK_INQUIRY_WIDGET_URL, false),
  };
}
/** FORM-05a: what the Code area needs; unset values stay placeholders. */
export type InquiryEmbed = {
  gatewayOrigin: string | null;
  scriptUrl: string | null;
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
  archived: boolean;
  embed: InquiryEmbed;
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

// Every form shares the definition's fields; layouts choose and order them.
const fields: InquiryForm['fields'] = inquiryFormV1.fields.map(
  ({ name, label, type, required }) => ({
    name,
    label,
    type,
    required,
    locked: lockedInquiryFields.includes(name),
  }),
);

/** A readable, unique-enough public id: the name as a slug plus a suffix. */
function publicIdOf(name: string) {
  const slug = name
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  const suffix = randomBytes(4).readUInt32BE().toString(36).padStart(4, '0');
  return (slug || 'formular') + '-' + suffix.slice(-6);
}

async function readForm(
  tx: Tx,
  tenantId: string,
  id: string,
  embed: InquiryEmbed,
) {
  const { rows } = await tx.execute<{
    id: string;
    public_id: string;
    name: string;
    domain: string;
    settings: InquiryFormSettings;
    version: number;
    archived_at: Date | null;
    revision: number | null;
    published_at: Date | null;
    delivered_at: Date | null;
    changed: boolean;
  }>(sql`SELECT f.id, f.public_id, f.name, f.domain, f.settings, f.version,
                f.archived_at,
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
    fields,
    version: row.version,
    archived: row.archived_at !== null,
    embed,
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

/** Locks a form at the expected version and archive state. */
async function lockForm(
  tx: Tx,
  tenantId: string,
  id: string,
  version: number,
  archived: boolean,
) {
  const { rows } = await tx.execute<{
    version: number;
    archived_at: Date | null;
  }>(sql`
    SELECT version, archived_at FROM inquiry_forms
     WHERE tenant_id = ${tenantId} AND id = ${id} FOR UPDATE`);
  if (!rows[0]) throw new FormError('not_found');
  if (rows[0].version !== version) throw new FormError('conflict');
  if ((rows[0].archived_at !== null) !== archived)
    throw new FormError(archived ? 'active' : 'archived');
}

export function registerInquiryFormRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
  embed: InquiryEmbed = { gatewayOrigin: null, scriptUrl: null },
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
        archived: boolean;
      }>(sql`
        SELECT f.id, f.public_id, f.name, f.created_at,
          f.archived_at IS NOT NULL AS archived,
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
        archived: row.archived,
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
          readForm(tx, tenantId, request.params.id, embed),
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );

  // DESIGN-66 (Nr. 31): the publish preview compares the saved draft with the
  // newest published revision, or with the standard form while nothing was
  // published yet. The endpoint is read-only: it never publishes or delivers.
  app.get<{ Params: { id: string } }>(
    '/api/v1/inquiry-forms/:id/changes',
    {
      schema: {
        params,
        response: {
          200: {
            type: 'object',
            additionalProperties: false,
            required: ['published', 'revision', 'publishedAt', 'rows'],
            properties: {
              published: { type: 'boolean' },
              revision: { type: ['integer', 'null'], minimum: 1 },
              publishedAt: { type: ['string', 'null'] },
              rows: {
                type: 'array',
                items: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['status', 'kind', 'label', 'changes'],
                  properties: {
                    status: { enum: ['added', 'removed', 'changed'] },
                    kind: { enum: ['field', 'custom', 'text'] },
                    name: { type: 'string' },
                    label: { type: 'string' },
                    changes: {
                      type: 'array',
                      items: {
                        enum: [
                          'required',
                          'condition',
                          'label',
                          'placeholder',
                          'options',
                          'width',
                          'type',
                          'text',
                        ],
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      if (!request.authSession)
        return reply.code(401).send({ error: 'unauthorized' });
      try {
        return await drizzle(pool).transaction(async (tx) => {
          await ensureDefault(tx, tenantId);
          const { rows } = await tx.execute<{
            settings: InquiryFormSettings;
            revision: number | null;
            published_at: Date | null;
            published_settings: InquiryFormSettings | null;
          }>(sql`SELECT f.settings, p.revision, p.published_at,
                        p.settings AS published_settings
                   FROM inquiry_forms f
                   LEFT JOIN LATERAL (
                     SELECT revision, published_at, settings
                       FROM inquiry_form_publications
                      WHERE tenant_id = f.tenant_id AND form_id = f.id
                      ORDER BY revision DESC LIMIT 1) p ON true
                  WHERE f.tenant_id = ${tenantId} AND f.id = ${request.params.id}`);
          const row = rows[0];
          if (!row) throw new FormError('not_found');
          return {
            published: row.revision !== null,
            revision: row.revision,
            publishedAt: row.published_at
              ? new Date(row.published_at).toISOString()
              : null,
            rows: inquiryFormChanges(
              row.settings,
              row.published_settings ?? undefined,
            ),
          };
        });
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
          await lockForm(tx, tenantId, id, body.version, false);
          await tx.execute(sql`
            UPDATE inquiry_forms
               SET name = ${body.name.trim()},
                   domain = ${body.domain.replace(/\/$/, '')},
                   settings = ${JSON.stringify(body.settings)}::jsonb,
                   version = version + 1, updated_at = now()
             WHERE tenant_id = ${tenantId} AND id = ${id}`);
          await appendAudit(tx, tenantId, 'inquiry_form.updated', actor, id);
          return readForm(tx, tenantId, id, embed);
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
          await lockForm(tx, tenantId, id, request.body.version, false);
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
          return readForm(tx, tenantId, id, embed);
        });
      } catch (error) {
        return failure(error, reply);
      }
    },
  );

  // FORM-05a: several forms. A new form starts from the default settings;
  // a duplicate copies name, domain and settings; archiving hides a form
  // and freezes it until it is restored. Nothing is deleted.
  const versionBody = {
    type: 'object',
    additionalProperties: false,
    required: ['version'],
    properties: { version: { type: 'integer', minimum: 1 } },
  } as const;
  async function create(
    tx: Tx & Pick<NodePgDatabase, 'execute'>,
    actor: string,
    name: string,
    domain: string,
    settings: InquiryFormSettings,
  ) {
    const { rows } = await tx.execute<{ id: string }>(sql`
      INSERT INTO inquiry_forms (tenant_id, public_id, name, domain, settings)
      VALUES (${tenantId}, ${publicIdOf(name)}, ${name}, ${domain},
              ${JSON.stringify(settings)}::jsonb)
      RETURNING id`);
    const id = rows[0]!.id;
    await appendAudit(tx, tenantId, 'inquiry_form.created', actor, id);
    return readForm(tx, tenantId, id, embed);
  }
  app.post<{ Body: { name: string } }>(
    '/api/v1/inquiry-forms',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['name'],
          properties: {
            name: {
              type: 'string',
              minLength: 1,
              maxLength: 120,
              pattern: '\\S',
            },
          },
        },
      },
    },
    async (request, reply) => {
      const actor = request.authSession!.userId;
      try {
        const form = await drizzle(pool).transaction(async (tx) => {
          await lockTenant(tx, tenantId);
          await requireAdministrator(tx, tenantId, actor);
          await ensureDefault(tx, tenantId);
          return create(
            tx,
            actor,
            request.body.name.trim(),
            new URL(inquiryFormV1.privacyUrl).origin,
            defaultInquiryFormSettings,
          );
        });
        return reply.code(201).send(form);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.post<{ Params: { id: string } }>(
    '/api/v1/inquiry-forms/:id/duplicate',
    { schema: { params } },
    async (request, reply) => {
      const actor = request.authSession!.userId;
      try {
        const form = await drizzle(pool).transaction(async (tx) => {
          await lockTenant(tx, tenantId);
          await requireAdministrator(tx, tenantId, actor);
          const source = await readForm(tx, tenantId, request.params.id, embed);
          return create(
            tx,
            actor,
            (source.name.slice(0, 112) + ' (Kopie)').trim(),
            source.domain,
            source.settings,
          );
        });
        return reply.code(201).send(form);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  for (const [action, archive] of [
    ['archive', true],
    ['restore', false],
  ] as const)
    app.post<{ Params: { id: string }; Body: { version: number } }>(
      `/api/v1/inquiry-forms/:id/${action}`,
      { schema: { params, body: versionBody } },
      async (request, reply) => {
        const actor = request.authSession!.userId,
          { id } = request.params;
        try {
          return await drizzle(pool).transaction(async (tx) => {
            await lockTenant(tx, tenantId);
            await requireAdministrator(tx, tenantId, actor);
            await lockForm(tx, tenantId, id, request.body.version, !archive);
            await tx.execute(sql`
              UPDATE inquiry_forms
                 SET archived_at = ${archive ? sql`now()` : null},
                     version = version + 1, updated_at = now()
               WHERE tenant_id = ${tenantId} AND id = ${id}`);
            await appendAudit(
              tx,
              tenantId,
              archive ? 'inquiry_form.archived' : 'inquiry_form.restored',
              actor,
              id,
            );
            return readForm(tx, tenantId, id, embed);
          });
        } catch (error) {
          return failure(error, reply);
        }
      },
    );
}
