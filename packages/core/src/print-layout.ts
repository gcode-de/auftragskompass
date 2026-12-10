// PRINT-01: does an event include an individual print layout? By default
// ("auto") the newest finalized offer, order confirmation or invoice of the
// event decides: it does if one of its booked (not optional) positions is a
// product marked as including a print layout. "yes" and "no" override that for bookings whose
// positions are written freely. The answer names where it comes from.
import type { Pool } from 'pg';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { sql } from 'drizzle-orm';
import { database, type Connection } from './database.js';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { appendAudit } from './audit.js';

export const printLayoutModes = ['auto', 'yes', 'no'] as const;
export type PrintLayoutMode = (typeof printLayoutModes)[number];
export type PrintLayoutState = {
  mode: PrintLayoutMode;
  included: boolean;
  /** The document "auto" looked at; null without a finalized one. */
  source: {
    documentId: string;
    kind: 'offer' | 'order_confirmation' | 'invoice';
    number: string;
    products: string[];
  } | null;
};
export class PrintLayoutError extends Error {}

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

export async function printLayoutState(
  connection: Connection,
  tenantId: string,
  eventId: string,
): Promise<PrintLayoutState> {
  const [event] = await query<{ print_layout: PrintLayoutMode }>(
    connection,
    sql`SELECT print_layout FROM events
         WHERE tenant_id = ${tenantId} AND id = ${eventId} AND deleted_at IS NULL`,
  );
  if (!event) throw new PrintLayoutError('not_found');
  const [document] = await query<{
    id: string;
    kind: 'offer' | 'order_confirmation' | 'invoice';
    number: string;
    products: string[];
  }>(
    connection,
    sql`
    SELECT d.id, d.kind, d.number,
           coalesce(array(
             SELECT DISTINCT p.name FROM document_lines l
               JOIN products p ON p.tenant_id = l.tenant_id AND p.id = l.product_id
              WHERE l.tenant_id = d.tenant_id AND l.document_id = d.id
                AND p.print_layout AND NOT l.is_optional
              ORDER BY p.name), '{}') AS products
      FROM documents d
     WHERE d.tenant_id = ${tenantId} AND d.event_id = ${eventId}
       AND d.state = 'final' AND d.number IS NOT NULL
       AND d.kind IN ('offer', 'order_confirmation', 'invoice')
     ORDER BY d.finalized_at DESC NULLS LAST, d.issued_at DESC
     LIMIT 1`,
  );
  const source = document
    ? {
        documentId: document.id,
        kind: document.kind,
        number: document.number,
        products: document.products,
      }
    : null;
  return {
    mode: event.print_layout,
    included:
      event.print_layout === 'yes' ||
      (event.print_layout === 'auto' && Boolean(source?.products.length)),
    source,
  };
}

export function registerPrintLayoutRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  const db = database(pool);
  const mode = { type: 'string', enum: [...printLayoutModes] };
  const state = {
    type: 'object',
    additionalProperties: false,
    required: ['mode', 'included', 'source'],
    properties: {
      mode,
      included: { type: 'boolean' },
      source: {
        anyOf: [
          { type: 'null' },
          {
            type: 'object',
            additionalProperties: false,
            required: ['documentId', 'kind', 'number', 'products'],
            properties: {
              documentId: { type: 'string', format: 'uuid' },
              kind: {
                type: 'string',
                enum: ['offer', 'order_confirmation', 'invoice'],
              },
              number: { type: 'string' },
              products: { type: 'array', items: { type: 'string' } },
            },
          },
        ],
      },
    },
  };
  const params = {
    type: 'object',
    additionalProperties: false,
    required: ['id'],
    properties: { id: { type: 'string', format: 'uuid' } },
  };
  function failure(error: unknown, reply: FastifyReply) {
    if (error instanceof AccessError)
      return reply.code(403).send({ error: 'forbidden' });
    if (error instanceof PrintLayoutError)
      return reply.code(404).send({ error: 'not_found' });
    throw error;
  }
  const path = '/api/v1/events/:id/print-layout';
  app.get<{ Params: { id: string } }>(
    path,
    { schema: { params, response: { 200: state } } },
    async (request, reply) => {
      try {
        return await printLayoutState(pool, tenantId, request.params.id);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.put<{ Params: { id: string }; Body: { mode: PrintLayoutMode } }>(
    path,
    {
      schema: {
        params,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['mode'],
          properties: { mode },
        },
        response: { 200: state },
      },
    },
    async (request, reply) => {
      const actorId = request.authSession!.userId;
      try {
        return await db.transaction(async (tx) => {
          await lockTenant(tx, tenantId);
          await requireAdministrator(tx, tenantId, actorId);
          const changed = await query<{ id: string }>(
            tx,
            sql`UPDATE events SET print_layout = ${request.body.mode}
                 WHERE tenant_id = ${tenantId} AND id = ${request.params.id}
                   AND deleted_at IS NULL AND print_layout <> ${request.body.mode}
             RETURNING id`,
          );
          if (changed.length)
            await appendAudit(
              tx,
              tenantId,
              'event.updated',
              actorId,
              request.params.id,
            );
          return printLayoutState(tx, tenantId, request.params.id);
        });
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}
