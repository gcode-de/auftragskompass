import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { drizzle } from 'drizzle-orm/node-postgres';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { products } from './schema.js';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { appendAudit } from './audit.js';
import { csv } from './contacts.js';
export type ProductInput = {
  name: string;
  description: string;
  unit: string;
  priceMinor: number;
  priceBasis: 'net' | 'gross';
  taxBasisPoints: number;
  state: 'active' | 'inactive' | 'archived';
  position: number;
  /** PRINT-01: optional in requests; a create without it means no. */
  printLayout?: boolean;
};
class ProductError extends Error {}
export function productRepository(pool: Pool, tenantId: string) {
  const db = drizzle(pool),
    scope = and(eq(products.tenantId, tenantId), isNull(products.deletedAt));
  return {
    async list() {
      return db
        .select()
        .from(products)
        .where(scope)
        .orderBy(asc(products.position), asc(products.name));
    },
    async save(
      actorId: string,
      input: ProductInput,
      id?: string,
      version?: number,
    ) {
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        let previous = 0;
        if (id) {
          const [old] = await tx
            .select()
            .from(products)
            .where(and(scope, eq(products.id, id)));
          if (!old) throw new ProductError('not_found');
          if (old.version !== version) throw new ProductError('conflict');
          previous = old.version;
        }
        const values = {
          ...input,
          name: input.name.trim(),
          unit: input.unit.trim(),
          version: previous + 1,
        };
        const [row] = id
          ? await tx
              .update(products)
              .set(values)
              .where(and(scope, eq(products.id, id)))
              .returning()
          : await tx
              .insert(products)
              .values({ ...values, tenantId, id: randomUUID() })
              .returning();
        await appendAudit(
          tx,
          tenantId,
          id ? 'product.updated' : 'product.created',
          actorId,
          row!.id,
        );
        return row!;
      });
    },
    async remove(actorId: string, id: string, version: number) {
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const [row] = await tx
          .select({ id: products.id, version: products.version })
          .from(products)
          .where(and(scope, eq(products.id, id)));
        if (!row) throw new ProductError('not_found');
        if (row.version !== version) throw new ProductError('conflict');
        await tx
          .update(products)
          .set({
            state: 'archived',
            deletedAt: sql`now()`,
            version: version + 1,
          })
          .where(and(scope, eq(products.id, id)));
        await appendAudit(tx, tenantId, 'product.deleted', actorId, id);
      });
    },
  };
}
export function registerProductRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  const repo = productRepository(pool, tenantId);
  const fields = {
    name: { type: 'string', minLength: 1, maxLength: 120, pattern: '\\S' },
    description: { type: 'string', maxLength: 2000 },
    unit: { type: 'string', minLength: 1, maxLength: 40, pattern: '\\S' },
    priceMinor: {
      type: 'integer',
      minimum: 0,
      maximum: Number.MAX_SAFE_INTEGER,
    },
    priceBasis: { type: 'string', enum: ['net', 'gross'] },
    taxBasisPoints: { type: 'integer', minimum: 0, maximum: 10000 },
    state: { type: 'string', enum: ['active', 'inactive', 'archived'] },
    position: { type: 'integer', minimum: 0, maximum: 9999 },
  };
  // PRINT-01: optional so older callers keep working; every row has it.
  const printLayout = { type: 'boolean' };
  // DESIGN-65 (Nr. 30): the resources linked to a product, so the offer draft
  // can name what a product position would reserve.
  const linkedResource = {
    type: 'object',
    additionalProperties: false,
    required: ['id', 'name'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      name: { type: 'string' },
    },
  };
  const version = { type: 'integer', minimum: 1 },
    // The stored product row, exactly as create and update answer it.
    storedRow = {
      type: 'object',
      additionalProperties: false,
      required: [...Object.keys(fields), 'id', 'version', 'printLayout'],
      properties: {
        ...fields,
        printLayout,
        id: { type: 'string', format: 'uuid' },
        version,
      },
    },
    // DESIGN-65 (Nr. 30): the list adds the resources linked to each
    // product, so the offer draft can name what a position would reserve.
    row = {
      ...storedRow,
      required: [...storedRow.required, 'resources'],
      properties: {
        ...storedRow.properties,
        resources: { type: 'array', items: linkedResource },
      },
    };
  function failure(error: unknown, reply: FastifyReply) {
    if (error instanceof AccessError)
      return reply.code(403).send({ error: 'forbidden' });
    if (error instanceof ProductError)
      return reply
        .code(error.message === 'not_found' ? 404 : 409)
        .send({ error: error.message });
    throw error;
  }
  app.get(
    '/api/v1/products',
    { schema: { response: { 200: { type: 'array', items: row } } } },
    async () => {
      const rows = await repo.list();
      const { rows: links } = await pool.query<{
        product_id: string;
        resource_id: string;
        name: string;
      }>(
        `SELECT rp.product_id, r.id AS resource_id, r.name
           FROM resource_products rp
           JOIN resources r ON r.tenant_id = rp.tenant_id AND r.id = rp.resource_id
          WHERE rp.tenant_id = $1
          ORDER BY r.position, lower(r.name), r.id`,
        [tenantId],
      );
      const byProduct = new Map<string, { id: string; name: string }[]>();
      for (const link of links) {
        const list = byProduct.get(link.product_id) ?? [];
        list.push({ id: link.resource_id, name: link.name });
        byProduct.set(link.product_id, list);
      }
      return rows.map((product) => ({
        ...product,
        resources: byProduct.get(product.id) ?? [],
      }));
    },
  );
  app.get('/api/v1/products/export.csv', async (_request, reply) => {
    const rows = await repo.list();
    const columns = [
      'id',
      'version',
      'name',
      'description',
      'unit',
      'priceMinor',
      'priceBasis',
      'taxBasisPoints',
      'state',
      'position',
    ] as const;
    return reply
      .type('text/csv; charset=utf-8')
      .header('content-disposition', 'attachment; filename="products.csv"')
      .header('cache-control', 'no-store')
      .send(
        csv([
          columns.slice(),
          ...rows.map((row) => columns.map((key) => String(row[key]))),
        ]),
      );
  });
  app.post<{ Body: ProductInput }>(
    '/api/v1/products',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: Object.keys(fields),
          properties: { ...fields, printLayout },
        },
        response: { 201: storedRow },
      },
    },
    async (request, reply) => {
      try {
        return reply
          .code(201)
          .send(await repo.save(request.authSession!.userId, request.body));
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.put<{
    Params: { id: string };
    Body: ProductInput & { version: number };
  }>(
    '/api/v1/products/:id',
    {
      schema: {
        params: {
          type: 'object',
          required: ['id'],
          properties: { id: { type: 'string', format: 'uuid' } },
        },
        body: {
          type: 'object',
          additionalProperties: false,
          required: [...Object.keys(fields), 'version'],
          properties: { ...fields, printLayout, version },
        },
        response: { 200: storedRow },
      },
    },
    async (request, reply) => {
      try {
        return await repo.save(
          request.authSession!.userId,
          request.body,
          request.params.id,
          request.body.version,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  // The confirmation lives in the UI; the version keeps the deletion from
  // removing a product that was edited after the row was read.
  app.delete<{ Params: { id: string }; Body: { version: number } }>(
    '/api/v1/products/:id',
    {
      schema: {
        params: {
          type: 'object',
          required: ['id'],
          properties: { id: { type: 'string', format: 'uuid' } },
        },
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['version'],
          properties: { version },
        },
      },
    },
    async (request, reply) => {
      try {
        await repo.remove(
          request.authSession!.userId,
          request.params.id,
          request.body.version,
        );
        return reply.code(204).send();
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}
