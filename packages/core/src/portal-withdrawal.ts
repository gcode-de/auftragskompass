// PORTAL-10: "Vertrag widerrufen" in the portal, for contracts concluded
// there (§ 356a BGB). The declaration is stored unchanged, the customer gets
// the receipt with date and time by mail, and the operator is told. The event
// itself is not touched: whether the withdrawal is effective is for a person.
import type { Pool } from 'pg';
import { sql } from 'drizzle-orm';
import { lockTenant } from './access.js';
import { database, type Connection } from './database.js';
import { addPortalNotice } from './portal-notices.js';
import { portalMailBody, queuePortalMail } from './portal-mail.js';
import type { PortalAnswerSource } from './portal-answers.js';

export type PortalWithdrawalInput = {
  name: string;
  email: string;
  number: string;
  declaredAt: string;
};
export const withdrawalEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function valid(value: unknown): value is PortalWithdrawalInput {
  const input = value as PortalWithdrawalInput;
  const text = (entry: unknown, min: number, max: number) =>
    typeof entry === 'string' &&
    entry.trim().length >= min &&
    entry.length <= max;
  return (
    typeof value === 'object' &&
    value !== null &&
    text(input.name, 3, 120) &&
    text(input.email, 3, 254) &&
    withdrawalEmail.test(input.email) &&
    text(input.number, 1, 80) &&
    !Number.isNaN(Date.parse(String(input.declaredAt)))
  );
}

export function withdrawalMail(input: PortalWithdrawalInput, business: string) {
  const at = new Intl.DateTimeFormat('de-DE', {
    dateStyle: 'long',
    timeStyle: 'medium',
    timeZone: 'Europe/Berlin',
  }).format(new Date(input.declaredAt));
  return {
    subject: `Eingang des Widerrufs – ${input.number}`,
    ...portalMailBody([
      'Guten Tag,',
      '',
      'der folgende Widerruf ist eingegangen:',
      '',
      `„Hiermit widerrufe ich den Vertrag ${input.number}.“`,
      `Name: ${input.name}`,
      `E-Mail: ${input.email}`,
      `Eingegangen am ${at} Uhr`,
      '',
      `Diese Mail bestätigt nur den Eingang. ${business || 'Wir'} ${business ? 'meldet' : 'melden'} sich dazu.`.replace(
        'Wir melden sich',
        'Wir melden uns',
      ),
    ]),
  };
}

export async function receiveWithdrawal(
  pool: Pool,
  tenantId: string,
  source: PortalAnswerSource,
  input: unknown,
): Promise<void> {
  if (!valid(input)) return;
  await database(pool).transaction(async (tx) => {
    await lockTenant(tx, tenantId);
    const stored = await tx.execute(
      sql`INSERT INTO portal_withdrawals
            (tenant_id, id, event_id, link_id, signer_name, email, document_number,
             declared_at, received_at)
          VALUES (${tenantId}, ${source.id}, ${source.eventId}, ${source.linkId},
                  ${input.name.trim()}, ${input.email}, ${input.number},
                  ${new Date(input.declaredAt)}, ${source.receivedAt})
          ON CONFLICT DO NOTHING RETURNING id`,
    );
    if (!stored.rows.length) return;
    await addPortalNotice(
      tx,
      tenantId,
      source.eventId,
      'withdrawal',
      `${input.number}, ${input.name.trim()}`,
    );
    const business = await tx.execute<{ sender_name: string }>(
      sql`SELECT sender_name FROM document_layouts WHERE tenant_id = ${tenantId}`,
    );
    await queuePortalMail(tx, tenantId, {
      key: 'portal-withdrawal:' + source.id,
      eventId: source.eventId,
      to: input.email,
      ...withdrawalMail(input, business.rows[0]?.sender_name.trim() ?? ''),
    });
  });
}

export async function eventWithdrawal(
  connection: Connection,
  tenantId: string,
  eventId: string,
): Promise<{ name: string; email: string; declaredAt: string } | null> {
  const { rows } = await database(connection).execute<{
    signer_name: string;
    email: string;
    declared_at: Date;
  }>(
    sql`SELECT signer_name, email, declared_at FROM portal_withdrawals
         WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
         ORDER BY declared_at LIMIT 1`,
  );
  const row = rows[0];
  return row
    ? {
        name: row.signer_name,
        email: row.email,
        declaredAt: new Date(row.declared_at).toISOString(),
      }
    : null;
}
