import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';

// AB-06..AB-08: lost events by reason for a period of event dates. Cancelled
// events carry a reason from the master data (or none, counted as unknown);
// "Nicht verfügbar" is its own group so it stays apart from customer
// cancellations. Archived reasons keep their name and stay in the result.
export type CancellationReportRow = {
  status: 'cancelled' | 'unavailable';
  reasonId: string | null;
  reasonName: string | null;
  reasonArchived: boolean;
  count: number;
};
export type CancellationReportFilter = {
  from: string;
  to: string;
  eventTypeId?: string;
  packageId?: string;
};

export function cancellationReport(pool: Pool, tenantId: string) {
  const db = drizzle(pool);
  return async ({
    from,
    to,
    eventTypeId,
    packageId,
  }: CancellationReportFilter): Promise<CancellationReportRow[]> => {
    const result = await db.execute<CancellationReportRow>(sql`
      SELECT e.status,
             e.cancellation_reason_id AS "reasonId",
             m.name AS "reasonName",
             coalesce(m.state = 'archived', false) AS "reasonArchived",
             count(*)::int AS count
        FROM events e
        LEFT JOIN master_data m
          ON m.tenant_id = e.tenant_id AND m.id = e.cancellation_reason_id
       WHERE e.tenant_id = ${tenantId}
         AND e.deleted_at IS NULL
         AND e.status IN ('cancelled', 'unavailable')
         AND e.event_date BETWEEN ${from}::date AND ${to}::date
         AND (${eventTypeId ?? null}::uuid IS NULL
              OR e.event_type_id = ${eventTypeId ?? null}::uuid)
         AND (${packageId ?? null}::uuid IS NULL
              OR e.package_id = ${packageId ?? null}::uuid)
       GROUP BY e.status, e.cancellation_reason_id, m.name, m.state, m.position
       ORDER BY e.status, m.position NULLS LAST, m.name`);
    return result.rows;
  };
}

export function registerCancellationReportRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  const report = cancellationReport(pool, tenantId);
  const id = { type: 'string', format: 'uuid' };
  app.get<{ Querystring: CancellationReportFilter }>(
    '/api/v1/reports/cancellations',
    {
      schema: {
        querystring: {
          type: 'object',
          required: ['from', 'to'],
          additionalProperties: false,
          properties: {
            from: { type: 'string', format: 'date' },
            to: { type: 'string', format: 'date' },
            eventTypeId: id,
            packageId: id,
          },
        },
        response: {
          200: {
            type: 'array',
            items: {
              type: 'object',
              required: [
                'status',
                'reasonId',
                'reasonName',
                'reasonArchived',
                'count',
              ],
              additionalProperties: false,
              properties: {
                status: { type: 'string', enum: ['cancelled', 'unavailable'] },
                reasonId: { type: ['string', 'null'] },
                reasonName: { type: ['string', 'null'] },
                reasonArchived: { type: 'boolean' },
                count: { type: 'integer', minimum: 1 },
              },
            },
          },
        },
      },
    },
    async (request, reply) =>
      request.query.from > request.query.to
        ? reply.code(400).send({ error: 'invalid_range' })
        : report(request.query),
  );
}
