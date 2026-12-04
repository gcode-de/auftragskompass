import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { signGatewayMessage, verifyGatewayMessage } from './gateway-message.js';
import { GatewayOperationError } from './gateway-operations.js';
import {
  inquirySyncOptions,
  postInquiryGatewayPacket,
  type InquirySyncOptions,
} from './website-inquiry-http.js';

// FORM-02: deliver each form's newest undelivered revision to the public
// gateway. The stable operation id makes a retry a duplicate there; only a
// verified receipt marks the revision (and older ones) delivered.
export async function deliverInquiryForms(
  pool: Pool,
  tenantId: string,
  options: InquirySyncOptions,
) {
  const config = inquirySyncOptions(options),
    db = drizzle(pool);
  const { rows } = await db.execute<{
    form_id: string;
    public_id: string;
    revision: number;
    settings: Record<string, unknown>;
    operation_id: string;
  }>(sql`
    SELECT p.form_id, f.public_id, p.revision, p.settings, p.operation_id
      FROM inquiry_forms f
      JOIN LATERAL (
        SELECT * FROM inquiry_form_publications
         WHERE tenant_id = f.tenant_id AND form_id = f.id
         ORDER BY revision DESC LIMIT 1) p ON p.delivered_at IS NULL
     WHERE f.tenant_id = ${tenantId}`);
  let delivered = 0;
  for (const row of rows) {
    const messageId = randomUUID(),
      at = config.now();
    const packet = signGatewayMessage(
      {
        version: 1,
        tenantId,
        messageId,
        operationId: row.operation_id,
        issuedAt: Math.floor(at.getTime() / 1000),
        kind: 'forms.publish',
        payload: {
          formId: row.public_id,
          revision: row.revision,
          settings: row.settings,
        },
      },
      config.requestKey,
    );
    const response = await postInquiryGatewayPacket(
      config.origin,
      'publish',
      packet,
    );
    const receipt = verifyGatewayMessage(response, {
      tenantId,
      direction: 'gateway-to-core',
      kind: 'forms.receipt',
      keys: config.keys,
      now: Math.floor(config.now().getTime() / 1000),
    });
    if (
      !receipt ||
      receipt.payload.requestId !== messageId ||
      receipt.payload.formId !== row.public_id ||
      receipt.payload.revision !== row.revision
    )
      throw new GatewayOperationError('unauthorized');
    await db.execute(sql`
      UPDATE inquiry_form_publications SET delivered_at = now()
       WHERE tenant_id = ${tenantId} AND form_id = ${row.form_id}
         AND revision <= ${row.revision} AND delivered_at IS NULL`);
    delivered += 1;
  }
  return delivered;
}
