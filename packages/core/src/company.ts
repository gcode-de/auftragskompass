// COMPANY-01: the business itself, entered once under Einstellungen →
// Stammdaten and used wherever the app names it: documents, customer portal,
// mails and signatures. Name, address, tax number and bank details live in
// the document layout, because the printed documents read them there.
import type { Pool } from 'pg';
import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { database, type Connection } from './database.js';
import {
  DocumentLayoutError,
  footerText,
  saveLayoutSender,
  taxNumberMaxLength,
  type LayoutSender,
} from './document-layouts.js';

export type CompanyContact = {
  email: string;
  phone: string;
  websiteUrl: string;
  reviewUrl: string;
};
export type Company = LayoutSender &
  CompanyContact & {
    /** The mail account's address; stands in while `email` is empty. */
    mailAddress: string;
    /** The document layout's version; 0 before the first save. */
    version: number;
  };

export async function companyDetails(
  connection: Connection,
  tenantId: string,
): Promise<Company> {
  const { rows } = await database(connection).execute<{
    name: string | null;
    street: string | null;
    postal_code: string | null;
    city: string | null;
    tax_number: string | null;
    bank_account: string | null;
    version: number | null;
    email: string | null;
    phone: string | null;
    website_url: string | null;
    review_url: string | null;
    mail_address: string | null;
  }>(
    sql`SELECT l.sender_name AS name, l.sender_street AS street,
               l.sender_postal_code AS postal_code, l.sender_city AS city,
               l.tax_number, l.bank_account, l.version,
               c.email, c.phone, c.website_url, c.review_url,
               (SELECT username FROM mail_accounts
                 WHERE tenant_id = t.id AND enabled = true
                 ORDER BY name, id LIMIT 1) AS mail_address
          FROM tenants t
          LEFT JOIN document_layouts l ON l.tenant_id = t.id
          LEFT JOIN company_details c ON c.tenant_id = t.id
         WHERE t.id = ${tenantId}`,
  );
  const row = rows[0],
    mailAddress = row?.mail_address ?? '';
  return {
    name: row?.name ?? '',
    street: row?.street ?? '',
    postalCode: row?.postal_code ?? '',
    city: row?.city ?? '',
    taxNumber: row?.tax_number ?? '',
    bankAccount: row?.bank_account ?? '',
    email: row?.email ?? '',
    phone: row?.phone ?? '',
    websiteUrl: row?.website_url ?? '',
    reviewUrl: row?.review_url ?? '',
    mailAddress: mailAddress.includes('@') ? mailAddress : '',
    version: row?.version ?? 0,
  };
}

/** Saves everything or nothing; the layout's version guards both parts. */
export async function saveCompany(
  pool: Pool,
  tenantId: string,
  actorId: string,
  input: LayoutSender & CompanyContact,
  version: number,
): Promise<Company> {
  return database(pool).transaction(async (tx) => {
    await lockTenant(tx, tenantId);
    await requireAdministrator(tx, tenantId, actorId);
    await saveLayoutSender(tx, tenantId, actorId, input, version);
    await tx.execute(
      sql`INSERT INTO company_details
            (tenant_id, email, phone, website_url, review_url, updated_at)
          VALUES (${tenantId}, ${input.email.trim()}, ${input.phone.trim()},
                  ${input.websiteUrl}, ${input.reviewUrl}, now())
          ON CONFLICT (tenant_id) DO UPDATE
            SET email = EXCLUDED.email, phone = EXCLUDED.phone,
                website_url = EXCLUDED.website_url, review_url = EXCLUDED.review_url,
                updated_at = EXCLUDED.updated_at`,
    );
    return companyDetails(tx, tenantId);
  });
}

export function registerCompanyRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  const url = { type: 'string', maxLength: 520, pattern: '^(|https://\\S+)$' };
  const properties = {
    name: { type: 'string', minLength: 1, maxLength: 120, pattern: '\\S' },
    street: { type: 'string', maxLength: 120 },
    postalCode: { type: 'string', maxLength: 20 },
    city: { type: 'string', maxLength: 80 },
    taxNumber: { type: 'string', maxLength: taxNumberMaxLength },
    bankAccount: footerText,
    email: {
      type: 'string',
      maxLength: 254,
      pattern: '^(|[^\\s@]+@[^\\s@]+\\.[^\\s@]+)$',
    },
    phone: {
      type: 'string',
      maxLength: 40,
      pattern: '^(|[+0-9][0-9 ()/-]*)$',
    },
    websiteUrl: url,
    reviewUrl: url,
    version: { type: 'integer', minimum: 0 },
  };
  app.get('/api/v1/company', async () => companyDetails(pool, tenantId));
  app.put<{ Body: LayoutSender & CompanyContact & { version: number } }>(
    '/api/v1/company',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: Object.keys(properties),
          properties,
        },
      },
    },
    async (request, reply) => {
      const { version, ...input } = request.body;
      try {
        return await saveCompany(
          pool,
          tenantId,
          request.authSession!.userId,
          input,
          version,
        );
      } catch (error) {
        if (error instanceof AccessError)
          return reply.code(403).send({ error: 'forbidden' });
        if (error instanceof DocumentLayoutError)
          return reply
            .code(error.reason === 'conflict' ? 409 : 400)
            .send({ error: error.reason });
        throw error;
      }
    },
  );
}
