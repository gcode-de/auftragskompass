// C030.1: the availability projection travels from the core to the public
// gateway through its own outbox (WK-15, WK-17). One push per change with a
// stable operation id: a retry is recognised at the gateway and stored once.
// A two minute lease resumes a crashed worker's push, retries are spaced
// with the mail queue's 15 s doubling, and a final error stays visible in
// the row. The gateway answers with a signed availability.receipt; only a
// verified receipt marks the push delivered.
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { sql } from 'drizzle-orm';
import { database, type Connection } from './database.js';
import { signGatewayMessage, verifyGatewayMessage } from './gateway-message.js';
import {
  inquirySyncOptions,
  postInquiryGatewayPacket,
  type InquirySyncOptions,
} from './website-inquiry-http.js';
import type { AvailabilitySnapshot } from './availability.js';
import type { AvailabilityWidgetPublication } from './availability-widget.js';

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

/** AVAIL-03: an unchanged stand is confirmed again after this time, so the
 *  gateway can tell a quiet calendar from a silent core. */
export const availabilityHeartbeatSeconds = 120;
/** Finished pushes kept for diagnosis; older ones go with the next push. */
const keptPushes = 20;

/** 15 s doubling with a two minute ceiling: unlike a mail, a late stand is
 *  worthless, so a recovered gateway hears from the core within minutes. */
export function availabilityPushRetryDelaySeconds(attempts: number): number {
  const bounded = Math.max(1, Math.min(Math.trunc(attempts), 12));
  return Math.min(120, 15 * 2 ** (bounded - 1));
}

async function insertPush(
  tx: Connection,
  tenantId: string,
  sequence: number,
  snapshot: AvailabilitySnapshot,
  widget: string | null,
) {
  await query(
    tx,
    sql`INSERT INTO availability_push_outbox (tenant_id, sequence, snapshot, widget)
          VALUES (${tenantId}, ${sequence}, ${JSON.stringify(snapshot)}::jsonb,
                  ${widget}::jsonb)`,
  );
  await query(
    tx,
    sql`DELETE FROM availability_push_outbox
         WHERE tenant_id = ${tenantId} AND state IN ('delivered', 'failed')
           AND sequence < ${sequence - keptPushes}`,
  );
  return sequence;
}

/** Queues the snapshot as the tenant's next push. One undelivered push is
 *  enough while the network is down - the change waits for the delivery -
 *  and a final ('failed') row never blocks a recovery push. Against a
 *  delivered row only a real change or a due confirmation (AVAIL-03) queues
 *  another push. PostgreSQL compares the contents, because jsonb does not keep
 *  the key order a text comparison would need. Returns the sequence or null
 *  when nothing was queued. */
export async function enqueueAvailabilityPush(
  pool: Pool,
  tenantId: string,
  snapshot: AvailabilitySnapshot,
  publication: AvailabilityWidgetPublication | null = null,
): Promise<number | null> {
  const widget = publication && JSON.stringify(publication);
  return database(pool).transaction(async (tx) => {
    const [latest] = await query<{
      sequence: number;
      state: string;
      settled: boolean;
    }>(
      tx,
      sql`SELECT sequence, state,
                 snapshot - 'generatedAt'
                   = ${JSON.stringify(snapshot)}::jsonb - 'generatedAt'
                 AND widget IS NOT DISTINCT FROM ${widget}::jsonb
                 AND delivered_at > now()
                   - make_interval(secs => ${availabilityHeartbeatSeconds})
                 AS settled
            FROM availability_push_outbox
           WHERE tenant_id = ${tenantId}
        ORDER BY sequence DESC LIMIT 1`,
    );
    if (!latest) return insertPush(tx, tenantId, 1, snapshot, widget);
    if (latest.state === 'pending' || latest.state === 'sending') return null;
    if (latest.state === 'delivered' && latest.settled) return null;
    return insertPush(tx, tenantId, latest.sequence + 1, snapshot, widget);
  });
}

/** Delivers at most one due push of the tenant: claim with the two minute
 *  lease, sign, send, and finalize only on a verified receipt. Every
 *  finalize statement is bound to state 'sending', so an old attempt can
 *  never overwrite a newer outcome, exactly like the mail outbox. */
export async function deliverAvailabilityPush(
  pool: Pool,
  tenantId: string,
  options: InquirySyncOptions & { maxAttempts?: number },
): Promise<{ delivered: number; failed: number }> {
  const config = inquirySyncOptions(options),
    maxAttempts = options.maxAttempts ?? 10,
    at = config.now();
  const claimed = await database(pool).transaction(async (tx) => {
    const [row] = await query<{
      id: string;
      operationId: string;
      sequence: number;
      attempts: number;
      snapshot: AvailabilitySnapshot;
      widget: AvailabilityWidgetPublication | null;
    }>(
      tx,
      sql`WITH picked AS (
              SELECT id FROM availability_push_outbox
               WHERE tenant_id = ${tenantId}
                 AND state IN ('pending','sending')
                 AND next_attempt_at <= now()
                 AND (locked_at IS NULL OR locked_at < now() - interval '2 minutes')
               ORDER BY sequence
               FOR UPDATE SKIP LOCKED LIMIT 1)
            UPDATE availability_push_outbox o
               SET state = 'sending', attempts = o.attempts + 1,
                   locked_at = now(), last_error_code = NULL
              FROM picked p
             WHERE o.id = p.id
           RETURNING o.id, o.operation_id AS "operationId", o.sequence,
                     o.attempts, o.snapshot, o.widget`,
    );
    return row;
  });
  if (!claimed) return { delivered: 0, failed: 0 };
  const messageId = randomUUID();
  let errorCode: 'delivery' | 'receipt' | null = null;
  try {
    const response = await postInquiryGatewayPacket(
      config.origin,
      'availability-push',
      signGatewayMessage(
        {
          version: 1,
          tenantId,
          messageId,
          operationId: claimed.operationId,
          issuedAt: Math.floor(at.getTime() / 1000),
          kind: 'availability.push',
          payload: {
            sequence: claimed.sequence,
            snapshot: claimed.snapshot,
            ...(claimed.widget ? { widget: claimed.widget } : {}),
          },
        },
        config.requestKey,
      ),
    );
    const receipt = verifyGatewayMessage(response, {
      tenantId,
      direction: 'gateway-to-core',
      kind: 'availability.receipt',
      keys: config.keys,
      now: Math.floor(at.getTime() / 1000),
    });
    if (
      !receipt ||
      receipt.payload.requestId !== messageId ||
      receipt.payload.sequence !== claimed.sequence
    )
      throw new Error('receipt');
  } catch (error) {
    errorCode =
      error instanceof Error && error.message === 'receipt'
        ? 'receipt'
        : 'delivery';
  }
  if (errorCode) {
    // A definite failure backs off; the attempt ceiling makes the error
    // final and visible (state 'failed'), and the claim never picks it up
    // again until a recovery push supersedes it.
    const retryAt = new Date(
      at.getTime() + availabilityPushRetryDelaySeconds(claimed.attempts) * 1000,
    );
    await database(pool).transaction(async (tx) => {
      await query(
        tx,
        sql`UPDATE availability_push_outbox
               SET state = CASE WHEN attempts >= ${maxAttempts}
                                THEN 'failed' ELSE 'pending' END,
                   next_attempt_at = CASE WHEN attempts >= ${maxAttempts}
                                          THEN next_attempt_at ELSE ${retryAt} END,
                   last_error_code = ${errorCode}, locked_at = NULL
             WHERE id = ${claimed.id} AND state = 'sending'`,
      );
    });
    return { delivered: 0, failed: 1 };
  }
  await database(pool).transaction(async (tx) => {
    await query(
      tx,
      sql`UPDATE availability_push_outbox
             SET state = 'delivered', delivered_at = ${at},
                 last_error_code = NULL, locked_at = NULL
           WHERE id = ${claimed.id} AND state = 'sending'`,
    );
  });
  return { delivered: 1, failed: 0 };
}
