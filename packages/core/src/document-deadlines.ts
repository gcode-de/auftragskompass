import type { Pool } from 'pg';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { eq, sql } from 'drizzle-orm';
import { database } from './database.js';
import { documentDeadlines } from './schema.js';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { appendAudit } from './audit.js';

// FR-01: Bookitup keeps the offer validity and the invoice payment term in one
// place ("Fristen" on the templates page) instead of per template. New offers
// and new invoices start with them; the editor can still change a single draft.
export type DocumentDeadlines = {
  offerValidityDays: number;
  /** `null` = no payment term; the invoice then prints no due day. */
  invoicePaymentTermDays: number | null;
  /** 0 while the tenant never saved; the first save expects 0. */
  version: number;
};
export type DocumentDeadlinesInput = {
  offerValidityDays?: number;
  invoicePaymentTermDays?: number | null;
};

export const defaultDeadlines: DocumentDeadlines = {
  offerValidityDays: 14,
  invoicePaymentTermDays: null,
  version: 0,
};

export class DocumentDeadlinesError extends Error {
  constructor(readonly reason: 'conflict' | 'invalid_days') {
    super('Document deadlines rejected');
  }
}

function daysOf(value: unknown): number {
  if (
    !Number.isInteger(value) ||
    (value as number) < 0 ||
    (value as number) > 365
  )
    throw new DocumentDeadlinesError('invalid_days');
  return value as number;
}

type Reader = Pick<ReturnType<typeof database>, 'select'>;

/** The tenant's deadlines, or the former defaults while none are saved. */
export async function deadlinesOf(
  db: Reader,
  tenantId: string,
): Promise<DocumentDeadlines> {
  const [row] = await db
    .select()
    .from(documentDeadlines)
    .where(eq(documentDeadlines.tenantId, tenantId));
  return row
    ? {
        offerValidityDays: row.offerValidityDays,
        invoicePaymentTermDays: row.invoicePaymentTermDays,
        version: row.version,
      }
    : defaultDeadlines;
}

export function documentDeadlineRepository(pool: Pool, tenantId: string) {
  return {
    get: () => deadlinesOf(database(pool), tenantId),
    async save(
      actorId: string,
      input: DocumentDeadlinesInput,
      version: number,
    ) {
      return database(pool).transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const old = await deadlinesOf(tx, tenantId);
        if (old.version !== version)
          throw new DocumentDeadlinesError('conflict');
        const values = {
          offerValidityDays:
            input.offerValidityDays === undefined
              ? old.offerValidityDays
              : daysOf(input.offerValidityDays),
          invoicePaymentTermDays:
            input.invoicePaymentTermDays === undefined
              ? old.invoicePaymentTermDays
              : input.invoicePaymentTermDays === null
                ? null
                : daysOf(input.invoicePaymentTermDays),
          version: old.version + 1,
        };
        const [row] = await tx
          .insert(documentDeadlines)
          .values({ tenantId, ...values })
          .onConflictDoUpdate({
            target: documentDeadlines.tenantId,
            set: values,
          })
          .returning();
        await appendAudit(tx, tenantId, 'document_template.updated', actorId);
        return {
          offerValidityDays: row!.offerValidityDays,
          invoicePaymentTermDays: row!.invoicePaymentTermDays,
          version: row!.version,
        };
      });
    },
  };
}

/**
 * FR-01: a new invoice or deposit invoice draft without its own term takes the
 * central payment term. Revisions copy their source and never come here.
 */
export async function applyDefaultPaymentTerm(
  tx: { execute: (query: ReturnType<typeof sql>) => Promise<unknown> },
  tenantId: string,
  documentId: string,
) {
  await tx.execute(sql`
    UPDATE documents d
       SET payment_term_days = dl.invoice_payment_term_days
      FROM document_deadlines dl
     WHERE d.tenant_id = ${tenantId} AND d.id = ${documentId}
       AND dl.tenant_id = d.tenant_id
       AND d.kind IN ('invoice', 'deposit_invoice')
       AND d.state = 'draft'
       AND d.payment_term_days IS NULL`);
}

export function registerDocumentDeadlineRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  const repo = documentDeadlineRepository(pool, tenantId);
  const days = { type: 'integer', minimum: 0, maximum: 365 };
  function failure(error: unknown, reply: FastifyReply) {
    if (error instanceof AccessError)
      return reply.code(403).send({ error: 'forbidden' });
    if (error instanceof DocumentDeadlinesError)
      return reply
        .code(error.reason === 'conflict' ? 409 : 400)
        .send({ error: error.reason });
    throw error;
  }
  app.get('/api/v1/document-deadlines', () => repo.get());
  app.put<{ Body: DocumentDeadlinesInput & { version: number } }>(
    '/api/v1/document-deadlines',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['version'],
          properties: {
            offerValidityDays: days,
            // null first: ajv would coerce a null into the integer branch as 0.
            invoicePaymentTermDays: { anyOf: [{ type: 'null' }, days] },
            version: { type: 'integer', minimum: 0 },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        const { version, ...input } = request.body;
        return await repo.save(request.authSession!.userId, input, version);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}
