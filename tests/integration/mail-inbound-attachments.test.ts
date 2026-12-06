import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import Fastify, { type FastifyInstance } from 'fastify';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from '../../packages/core/src/identity.js';
import { bootstrapAccess } from '../../packages/core/src/access.js';
import { bootstrapPassword } from '../../packages/core/src/password-access.js';
import { registerAuth } from '../../packages/core/src/auth.js';
import { localStorageAdapter } from '../../packages/core/src/storage.js';
import {
  mailRepository,
  registerMailRoutes,
} from '../../packages/core/src/mail.js';
import { runMailboxSyncPass } from '../../packages/core/src/mail-inbox.js';

// IMAP-05: synthetic attachments through the sync, the detail and the download.
const tenantId = randomUUID(),
  email = 'attach.owner@example.invalid',
  password = 'Fictional password 123!',
  key = Buffer.alloc(32, 9),
  origin = 'https://admin.example.invalid',
  pdf = Buffer.from('%PDF-1.4\nfiktiver Vertrag\n%%EOF'),
  zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
let container: StartedPostgreSqlContainer,
  pool: Pool,
  app: FastifyInstance,
  root: string,
  cookie: string;

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  root = mkdtempSync(join(tmpdir(), 'ak-mailin-'));
  await migrate(pool);
  await bootstrapAccess(pool, tenantId, email, 'Fictional attach', 'UTC');
  await bootstrapPassword(
    pool,
    tenantId,
    email,
    'fictional.attach',
    () => password,
  );
  const actorId = (
    await pool.query<{ user_id: string }>(
      'SELECT user_id FROM allowed_accounts WHERE tenant_id=$1',
      [tenantId],
    )
  ).rows[0]!.user_id;
  await mailRepository(pool, tenantId, key).saveAccount(actorId, {
    name: 'Fictional inbox',
    fromAddress: 'info@example.invalid',
    smtpHost: 'smtp.example.invalid',
    smtpPort: 587,
    imapHost: 'imap.example.invalid',
    imapPort: 993,
    username: 'info@example.invalid',
    secret: 'synthetic-imap-secret',
  });
  app = Fastify();
  await registerAuth(app, pool, { mode: 'password', origin, tenantId });
  registerMailRoutes(app, pool, tenantId, {
    key,
    store: localStorageAdapter({ root }),
  });
  const login = await app.inject({
    method: 'POST',
    url: '/auth/login',
    headers: { origin },
    payload: { identifier: 'fictional.attach', password },
  });
  const session = login.cookies[0]!;
  cookie = `${session.name}=${session.value}`;
}, 120000);

afterAll(async () => {
  await app?.close();
  await pool?.end();
  await container?.stop();
  if (root) rmSync(root, { recursive: true, force: true });
});

const boundary = 'fiktiv-grenze';
const part = (name: string, type: string, bytes: Buffer) => [
  `--${boundary}`,
  `Content-Type: ${type}`,
  `Content-Disposition: attachment; filename="${name}"`,
  'Content-Transfer-Encoding: base64',
  '',
  bytes.toString('base64'),
];

test('allowed attachments are kept and downloadable, others stay listed only', async () => {
  const source = Buffer.from(
    [
      'From: kunde@example.invalid',
      'To: info@example.invalid',
      'Subject: Fiktiv mit Anhang',
      'Message-ID: <attach-1@example.invalid>',
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain',
      '',
      'Anbei.',
      ...part('Vertrag \\"neu\\".pdf', 'application/pdf', pdf),
      ...part('Ablauf.docx', 'application/vnd.openxmlformats', zip),
      `--${boundary}--`,
    ].join('\r\n'),
  );
  const run = () =>
    runMailboxSyncPass(pool, () => undefined, {
      createReader: () => ({
        read: async () => ({
          uidValidity: 1n,
          messages: [{ uid: 1, receivedAt: new Date(), source }],
        }),
      }),
      key,
      store: localStorageAdapter({ root }),
    });
  expect(await run()).toBe(1);
  // The overlapping pass imports nothing twice.
  expect(await run()).toBe(0);
  const id = (
    await pool.query<{ id: string }>(
      `SELECT id::text FROM mail_messages WHERE tenant_id=$1 AND direction='in'`,
      [tenantId],
    )
  ).rows[0]!.id;
  const get = (url: string, withCookie = true) =>
    app.inject({ url, headers: withCookie ? { cookie, origin } : {} });
  const detail = (await get(`/api/v1/mail/messages/${id}`)).json() as {
    inboundAttachments: {
      id: string;
      filename: string;
      sizeBytes: number;
      state: string;
      mediaType: string | null;
    }[];
  };
  expect(detail.inboundAttachments).toEqual([
    {
      id: expect.any(String),
      filename: 'Vertrag "neu".pdf',
      sizeBytes: pdf.length,
      state: 'available',
      mediaType: 'application/pdf',
    },
    {
      id: expect.any(String),
      filename: 'Ablauf.docx',
      sizeBytes: zip.length,
      state: 'blocked_type',
      mediaType: null,
    },
  ]);
  const [kept, blocked] = detail.inboundAttachments;
  const url = (attachment: string) =>
    `/api/v1/mail/messages/${id}/attachments/${attachment}`;
  expect((await get(url(kept!.id), false)).statusCode).toBe(401);
  const download = await get(url(kept!.id));
  expect(download.statusCode).toBe(200);
  expect(download.rawPayload.equals(pdf)).toBe(true);
  expect(download.headers).toMatchObject({
    'content-type': 'application/pdf',
    'x-content-type-options': 'nosniff',
    'cache-control': 'private, no-store',
    'content-security-policy': "default-src 'none'; sandbox",
  });
  expect(download.headers['content-disposition']).toBe(
    `attachment; filename="Vertrag _neu_.pdf"; filename*=UTF-8''Vertrag%20_neu_.pdf`,
  );
  // A quarantined attachment has no bytes; an id of another mail is missing.
  expect((await get(url(blocked!.id))).statusCode).toBe(404);
  expect(
    (await get(`/api/v1/mail/messages/${randomUUID()}/attachments/${kept!.id}`))
      .statusCode,
  ).toBe(404);
  expect((await get(url('not-a-uuid'))).statusCode).toBe(400);
  // A replaced file in the store is refused instead of served.
  const stored = (
    await pool.query<{ storage_key: string }>(
      `SELECT storage_key FROM mail_inbound_attachments WHERE id=$1`,
      [kept!.id],
    )
  ).rows[0]!.storage_key;
  writeFileSync(join(root, stored), Buffer.from('%PDF-1.4 manipuliert'));
  const tampered = await get(url(kept!.id));
  expect(tampered.statusCode).toBe(409);
  expect(tampered.json()).toEqual({ error: 'attachment_unavailable' });
});
