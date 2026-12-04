import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { appendAudit } from './audit.js';
import { inquiryFormV1 } from './inquiry-form-definition.js';

type Tx = Pick<NodePgDatabase, 'execute' | 'insert'>;

// FORM-01: Bookitup's "Kontaktformulare" settings. A form keeps a name, the
// website domain and its settings - submit label, thank-you text or page and
// the styles of form, fields and button. Saved changes are a draft; the
// website follows only a published version (FORM-02).

const color = { type: 'string', pattern: '^(#[0-9a-fA-F]{6})?$' } as const;
const size = (maximum: number) =>
  ({ type: 'integer', minimum: 0, maximum }) as const;
const strict = <P extends Record<string, unknown>>(properties: P) =>
  ({
    type: 'object',
    additionalProperties: false,
    required: Object.keys(properties),
    properties,
  }) as const;

export const inquiryFormSettingsSchema = strict({
  submitLabel: { type: 'string', minLength: 1, maxLength: 60, pattern: '\\S' },
  thankYouText: { type: 'string', maxLength: 1000 },
  thankYouUrl: {
    type: 'string',
    maxLength: 500,
    pattern: '^(|https://[^\\s<>"]+)$',
  },
  style: strict({
    fontFamily: {
      type: 'string',
      maxLength: 200,
      pattern: '^[A-Za-z0-9 ,\'"-]*$',
    },
    fontSize: { type: 'integer', minimum: 12, maximum: 24 },
    form: strict({
      background: color,
      labelColor: color,
      choiceColor: color,
      linkColor: color,
      radius: size(40),
      padding: size(64),
    }),
    field: strict({
      labelWeight: { enum: ['normal', 'bold'] },
      radius: size(40),
      border: { enum: ['none', 'thin', 'medium', 'thick'] },
      background: color,
      textColor: color,
      borderColor: color,
      focusColor: color,
      requiredColor: color,
    }),
    button: strict({
      align: { enum: ['left', 'center', 'right', 'stretch'] },
      radius: size(40),
      background: color,
      textColor: color,
      hoverColor: color,
    }),
  }),
});

export type InquiryFormSettings = {
  submitLabel: string;
  thankYouText: string;
  thankYouUrl: string;
  style: {
    fontFamily: string;
    fontSize: number;
    form: {
      background: string;
      labelColor: string;
      choiceColor: string;
      linkColor: string;
      radius: number;
      padding: number;
    };
    field: {
      labelWeight: 'normal' | 'bold';
      radius: number;
      border: 'none' | 'thin' | 'medium' | 'thick';
      background: string;
      textColor: string;
      borderColor: string;
      focusColor: string;
      requiredColor: string;
    };
    button: {
      align: 'left' | 'center' | 'right' | 'stretch';
      radius: number;
      background: string;
      textColor: string;
      hoverColor: string;
    };
  };
};

/** The published widget's look and texts, so nothing changes on adoption. */
export const defaultInquiryFormSettings: InquiryFormSettings = {
  submitLabel: inquiryFormV1.submitLabel,
  thankYouText:
    'Vielen Dank. Ihre Anfrage ist eingegangen. Wir melden uns innerhalb von 24 Stunden!',
  thankYouUrl: '',
  style: {
    fontFamily: '',
    fontSize: 16,
    form: {
      background: '#ffffff',
      labelColor: '#202d29',
      choiceColor: '#176b52',
      linkColor: '#176b52',
      radius: 0,
      padding: 24,
    },
    field: {
      labelWeight: 'normal',
      radius: 6,
      border: 'thin',
      background: '#fafcfd',
      textColor: '#202d29',
      borderColor: '#9facbb',
      focusColor: '#137a69',
      requiredColor: '#a62c22',
    },
    button: {
      align: 'left',
      radius: 6,
      background: '#176b52',
      textColor: '#ffffff',
      hoverColor: '#0b5144',
    },
  },
};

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
  fields: { name: string; label: string; type: string; required: boolean }[];
  version: number;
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
  }>(sql`SELECT id, public_id, name, domain, settings, version
           FROM inquiry_forms WHERE tenant_id = ${tenantId} AND id = ${id}`);
  const row = rows[0];
  if (!row) throw new FormError('not_found');
  return {
    id: row.id,
    publicId: row.public_id,
    name: row.name,
    domain: row.domain,
    settings: row.settings,
    fields: fieldsOf(row.public_id),
    version: row.version,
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
}
