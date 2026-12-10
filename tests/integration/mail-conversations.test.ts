import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../packages/core/src/identity.js';
import { bootstrapAccess } from '../../packages/core/src/access.js';
import { bootstrapPassword } from '../../packages/core/src/password-access.js';
import { mailRepository } from '../../packages/core/src/mail.js';

// MAIL-THREAD-01: every mail carries the key of its conversation. All
// addresses and message ids are fictional.
const tenantId = randomUUID(),
  otherTenantId = randomUUID(),
  key = Buffer.alloc(32, 9);
let container: StartedPostgreSqlContainer,
  pool: Pool,
  accountId: string,
  otherAccountId: string;

async function account(tenant: string, owner: string) {
  await bootstrapAccess(pool, tenant, owner, 'Fictional threads', 'UTC');
  await bootstrapPassword(
    pool,
    tenant,
    owner,
    owner.split('@')[0]!,
    () => 'Fictional password 123!',
  );
  const actor = (
    await pool.query<{ user_id: string }>(
      'SELECT user_id FROM allowed_accounts WHERE tenant_id=$1',
      [tenant],
    )
  ).rows[0]!.user_id;
  return (
    await mailRepository(pool, tenant, key).saveAccount(actor, {
      name: 'Fictional inbox',
      fromAddress: 'info@example.invalid',
      smtpHost: 'smtp.example.invalid',
      smtpPort: 587,
      imapHost: 'imap.example.invalid',
      imapPort: 993,
      username: 'info@example.invalid',
      secret: 'synthetic-imap-secret',
    })
  ).id;
}

async function mail(
  values: {
    tenant?: string;
    account?: string;
    direction?: 'in' | 'out';
    messageId?: string | null;
    inReplyTo?: string | null;
    references?: string;
    at?: string;
  } = {},
) {
  const id = randomUUID(),
    out = values.direction === 'out';
  await pool.query(
    `INSERT INTO mail_messages (tenant_id,id,account_id,direction,folder,
       send_state,sent_at,message_id,in_reply_to,reference_ids,created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [
      values.tenant ?? tenantId,
      id,
      values.account ?? accountId,
      out ? 'out' : 'in',
      out ? 'sent' : 'inbox',
      out ? 'sent' : 'none',
      out ? new Date() : null,
      values.messageId ?? null,
      values.inReplyTo ?? null,
      values.references ?? '',
      values.at ?? new Date().toISOString(),
    ],
  );
  return id;
}
const threadOf = async (id: string) =>
  (
    await pool.query<{ thread_key: string }>(
      'SELECT thread_key FROM mail_messages WHERE id=$1',
      [id],
    )
  ).rows[0]!.thread_key;

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  accountId = await account(tenantId, 'threads@example.invalid');
  otherAccountId = await account(otherTenantId, 'other@example.invalid');
}, 120000);
afterAll(async () => {
  await pool?.end();
  await container?.stop();
});

test('answers join the conversation of the mail they answer', async () => {
  const first = await mail({ messageId: '<a1@example.invalid>' });
  expect(await threadOf(first)).toBe('<a1@example.invalid>');
  // Our reply (In-Reply-To), then the customer's answer to it.
  const reply = await mail({
    direction: 'out',
    messageId: '<a2@example.invalid>',
    inReplyTo: '<a1@example.invalid>',
    references: '<a1@example.invalid>',
  });
  const answer = await mail({
    messageId: '<a3@example.invalid>',
    inReplyTo: '<a2@example.invalid>',
  });
  // Only References, the newest known id counts; unknown ids are skipped.
  const late = await mail({
    messageId: '<a4@example.invalid>',
    references:
      ' <a1@example.invalid>  <a3@example.invalid> <gone@example.invalid> ',
  });
  for (const id of [reply, answer, late])
    expect(await threadOf(id)).toBe('<a1@example.invalid>');

  // A draft without a Message-ID starts its own conversation by row id.
  const draft = await mail({ direction: 'out' });
  expect(await threadOf(draft)).toBe(draft);
  // A reply to it once it has an id follows its key.
  await pool.query(
    "UPDATE mail_messages SET message_id='<d1@example.invalid>' WHERE id=$1",
    [draft],
  );
  expect(
    await threadOf(await mail({ inReplyTo: '<d1@example.invalid>' })),
  ).toBe(draft);

  // Unrelated mail and another tenant's identical id stay apart.
  const alone = await mail({
    messageId: '<b1@example.invalid>',
    inReplyTo: '<nowhere@example.invalid>',
  });
  expect(await threadOf(alone)).toBe('<b1@example.invalid>');
  const foreign = await mail({
    tenant: otherTenantId,
    account: otherAccountId,
    messageId: '<c1@example.invalid>',
    inReplyTo: '<a1@example.invalid>',
  });
  expect(await threadOf(foreign)).toBe('<c1@example.invalid>');

  // The function the migration backfilled with gives the same answer.
  const backfilled = await pool.query<{ key: string }>(
    `SELECT mail_thread_key($1,'<a3@example.invalid>','',
       '<z@example.invalid>',$2) AS key`,
    [tenantId, randomUUID()],
  );
  expect(backfilled.rows[0]!.key).toBe('<a1@example.invalid>');
});
