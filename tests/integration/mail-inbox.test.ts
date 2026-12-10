import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import Fastify, { type FastifyInstance } from 'fastify';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../packages/core/src/identity.js';
import { bootstrapAccess } from '../../packages/core/src/access.js';
import { bootstrapPassword } from '../../packages/core/src/password-access.js';
import { registerAuth } from '../../packages/core/src/auth.js';
import {
  mailRepository,
  registerMailRoutes,
} from '../../packages/core/src/mail.js';
import {
  MailboxReadError,
  requestMailboxSync,
  runMailboxSyncPass,
  startMailboxSync,
  type MailboxCursor,
  type MailboxMessage,
  type MailboxReaderOptions,
  type MailboxSyncFailure,
} from '../../packages/core/src/mail-inbox.js';

// IMAP-02: a fake reader stands in for the provider; every message and address
// is synthetic. The contract with a real IMAP server is mail-imap.test.ts.
const tenantId = randomUUID(),
  email = 'inbox.owner@example.invalid',
  password = 'Fictional password 123!',
  key = Buffer.alloc(32, 5),
  now = new Date('2030-06-15T10:00:00Z');
let container: StartedPostgreSqlContainer,
  pool: Pool,
  app: FastifyInstance,
  actorId: string,
  accountId: string;

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  await bootstrapAccess(pool, tenantId, email, 'Fictional inbox', 'UTC');
  await bootstrapPassword(
    pool,
    tenantId,
    email,
    'fictional.inbox',
    () => password,
  );
  actorId = (
    await pool.query<{ user_id: string }>(
      'SELECT user_id FROM allowed_accounts WHERE tenant_id=$1',
      [tenantId],
    )
  ).rows[0]!.user_id;
  accountId = (
    await mailRepository(pool, tenantId, key).saveAccount(actorId, {
      name: 'Fictional inbox account',
      fromAddress: 'info@example.invalid',
      smtpHost: 'smtp.example.invalid',
      smtpPort: 587,
      imapHost: 'imap.example.invalid',
      imapPort: 993,
      username: 'info@example.invalid',
      secret: 'synthetic-imap-secret',
    })
  ).id;
  // A sending-only account is never read.
  await mailRepository(pool, tenantId, key).saveAccount(actorId, {
    name: 'Fictional sending only',
    fromAddress: 'versand@example.invalid',
    smtpHost: 'smtp.example.invalid',
    smtpPort: 587,
    username: 'versand@example.invalid',
    secret: 'synthetic-smtp-secret',
  });
  app = Fastify();
  await registerAuth(app, pool, {
    mode: 'password',
    origin: 'https://admin.example.invalid',
    tenantId,
  });
  registerMailRoutes(app, pool, tenantId, { key });
}, 120000);

afterAll(async () => {
  await app?.close();
  await pool?.end();
  await container?.stop();
});

const message = (uid: number, id: string | null, subject = 'Fiktiv ' + uid) =>
  ({
    uid,
    receivedAt: new Date(now.getTime() - uid * 60000),
    source: Buffer.from(
      [
        'From: Kunde <kunde@example.invalid>',
        'To: info@example.invalid',
        `Subject: ${subject}`,
        ...(id ? [`Message-ID: ${id}`] : []),
        '',
        'Synthetischer Text ' + uid,
      ].join('\r\n'),
    ),
  }) satisfies MailboxMessage;

// A scripted mailbox: answers what the cursor asks for and records the calls.
function mailbox(state: {
  uidValidity: bigint;
  messages: MailboxMessage[];
  fail?: MailboxReadError;
}) {
  const calls: {
    cursor: MailboxCursor;
    since: Date;
    options: MailboxReaderOptions;
  }[] = [];
  return {
    calls,
    createReader: (options: MailboxReaderOptions) => ({
      async read(cursor: MailboxCursor, since: Date, limit: number) {
        calls.push({ cursor, since, options });
        if (state.fail) throw state.fail;
        const fresh = cursor.uidValidity !== state.uidValidity;
        return {
          uidValidity: state.uidValidity,
          messages: state.messages
            .filter((entry) => fresh || entry.uid > cursor.lastUid)
            .slice(0, limit),
        };
      },
    }),
  };
}
const pass = async (
  createReader: ReturnType<typeof mailbox>['createReader'],
  options: { limit?: number; key?: Buffer | null } = {},
) => {
  const failures: MailboxSyncFailure[] = [];
  const imported = await runMailboxSyncPass(pool, (f) => failures.push(f), {
    createReader,
    key: options.key === undefined ? key : options.key,
    now: () => now,
    ...(options.limit ? { limit: options.limit } : {}),
  });
  return { imported, failures };
};
const inbox = async () =>
  (
    await pool.query<{
      subject: string;
      imap_uid: string;
      imap_uid_validity: string;
      from_address: string;
      folder: string;
      direction: string;
    }>(
      `SELECT subject, imap_uid::text, imap_uid_validity::text, from_address,
              folder, direction
         FROM mail_messages WHERE tenant_id=$1 AND direction='in'
        ORDER BY imap_uid_validity, imap_uid`,
      [tenantId],
    )
  ).rows;
const cursor = async () =>
  (
    await pool.query(
      `SELECT uid_validity::text, last_uid::text, error_code, synced_at
         FROM mail_mailbox_sync WHERE tenant_id=$1 AND account_id=$2`,
      [tenantId, accountId],
    )
  ).rows[0];

test('the first pass reads the 30-day window, later passes continue at the cursor', async () => {
  const box = mailbox({
    uidValidity: 7n,
    messages: [
      message(1, '<m1@example.invalid>'),
      message(2, '<m2@example.invalid>'),
    ],
  });
  expect(await pass(box.createReader)).toEqual({ imported: 2, failures: [] });
  // Only the IMAP account is read, with its sealed secret opened for the call.
  expect(box.calls).toHaveLength(1);
  expect(box.calls[0]).toMatchObject({
    cursor: { uidValidity: null, lastUid: 0 },
    since: new Date('2030-05-16T10:00:00Z'),
    options: {
      host: 'imap.example.invalid',
      port: 993,
      username: 'info@example.invalid',
      secret: 'synthetic-imap-secret',
    },
  });
  expect(await inbox()).toEqual([
    expect.objectContaining({
      subject: 'Fiktiv 1',
      imap_uid: '1',
      imap_uid_validity: '7',
      from_address: 'kunde@example.invalid',
      folder: 'inbox',
    }),
    expect.objectContaining({ subject: 'Fiktiv 2', imap_uid: '2' }),
  ]);
  expect(await cursor()).toMatchObject({
    uid_validity: '7',
    last_uid: '2',
    error_code: null,
  });
  // Nothing new: the cursor answers nothing and nothing is duplicated.
  expect(await pass(box.createReader)).toEqual({ imported: 0, failures: [] });
  expect(box.calls[1]!.cursor).toEqual({ uidValidity: 7n, lastUid: 2 });
  // A new message, and a page limit that the next pass continues.
  box.calls.length = 0;
  const later = mailbox({
    uidValidity: 7n,
    messages: [
      message(3, '<m3@example.invalid>'),
      message(4, null),
      message(5, '<m5@example.invalid>'),
    ],
  });
  expect((await pass(later.createReader, { limit: 2 })).imported).toBe(2);
  expect((await cursor()).last_uid).toBe('4');
  expect((await pass(later.createReader, { limit: 2 })).imported).toBe(1);
  expect((await inbox()).map((row) => row.imap_uid)).toEqual([
    '1',
    '2',
    '3',
    '4',
    '5',
  ]);
});

test('a reset mailbox re-reads the window without duplicating known messages', async () => {
  // Our own sent mail comes back as BCC: the same Message-ID is not imported.
  await pool.query(
    `INSERT INTO mail_messages (tenant_id,id,account_id,direction,folder,message_id)
     VALUES ($1,$2,$3,'out','drafts','<own@example.invalid>')`,
    [tenantId, randomUUID(), accountId],
  );
  const box = mailbox({
    uidValidity: 9n,
    messages: [
      message(1, '<m1@example.invalid>'),
      message(2, '<own@example.invalid>'),
      message(3, '<new@example.invalid>'),
    ],
  });
  expect(await pass(box.createReader)).toEqual({ imported: 1, failures: [] });
  expect(box.calls[0]!.cursor).toEqual({ uidValidity: 7n, lastUid: 5 });
  // The cursor starts over under the new UIDVALIDITY.
  expect(await cursor()).toMatchObject({ uid_validity: '9', last_uid: '3' });
  expect((await inbox()).at(-1)).toMatchObject({
    imap_uid: '3',
    imap_uid_validity: '9',
  });
});

test('an overlapping pass imports the same IMAP message only once', async () => {
  const box = mailbox({
    uidValidity: 9n,
    messages: [message(4, null, 'Ohne Kennung')],
  });
  // Two workers read the same cursor at the same time.
  const [first, second] = await Promise.all([
    pass(box.createReader),
    pass(box.createReader),
  ]);
  expect(first.imported + second.imported).toBe(1);
  expect(
    (await inbox()).filter((row) => row.subject === 'Ohne Kennung'),
  ).toHaveLength(1);
});

test('a provider or key failure is stored as a code and cleared by the next success', async () => {
  const before = await cursor();
  const failing = mailbox({
    uidValidity: 9n,
    messages: [],
    fail: new MailboxReadError('provider_auth_failed'),
  });
  expect((await pass(failing.createReader)).failures).toEqual([
    { type: 'provider_auth_failed' },
  ]);
  // The cursor is untouched; only the code and its time are recorded.
  expect(await cursor()).toMatchObject({
    uid_validity: before.uid_validity,
    last_uid: before.last_uid,
    error_code: 'provider_auth_failed',
  });
  const { failures } = await pass(failing.createReader, { key: null });
  expect(failures).toEqual([{ type: 'encryption_unavailable' }]);
  expect((await cursor()).error_code).toBe('encryption_unavailable');
  const healthy = mailbox({ uidValidity: 9n, messages: [] });
  await pass(healthy.createReader);
  expect((await cursor()).error_code).toBeNull();
});

test('a broken message is kept with an honest subject instead of being lost', async () => {
  const box = mailbox({
    uidValidity: 9n,
    messages: [
      {
        uid: 6,
        receivedAt: now,
        source: Buffer.from([0xff, 0xfe, 0x00, 0x0d]),
      },
    ],
  });
  expect((await pass(box.createReader)).imported).toBe(1);
  expect((await inbox()).at(-1)!.imap_uid).toBe('6');
});

test('the mailbox status route needs a session and names only codes', async () => {
  expect(
    (await app.inject({ url: '/api/v1/mail/mailbox-status' })).statusCode,
  ).toBe(401);
  const login = await app.inject({
    method: 'POST',
    url: '/auth/login',
    headers: { origin: 'https://admin.example.invalid' },
    payload: { identifier: 'fictional.inbox', password },
  });
  const cookie = login.cookies[0]!;
  const answer = await app.inject({
    url: '/api/v1/mail/mailbox-status',
    headers: { cookie: `${cookie.name}=${cookie.value}` },
  });
  expect(answer.statusCode).toBe(200);
  expect(answer.json()).toEqual([
    {
      accountId,
      syncedAt: '2030-06-15T10:00:00.000Z',
      errorCode: null,
      failedAt: null,
    },
  ]);
  expect(answer.body).not.toContain('synthetic-imap-secret');
});

// IMAP-06: "Jetzt abrufen" signals the worker, which runs a pass at once
// instead of waiting for the interval; repeated signals fold into one.
test('a fetch-now signal runs a pass at once and the route needs a session', async () => {
  let reads = 0;
  const loop = startMailboxSync(pool, () => undefined, 3600000, {
    createReader: () => ({
      read: async () => {
        reads += 1;
        await new Promise((resolve) => setTimeout(resolve, 50));
        return { uidValidity: 1n, messages: [] };
      },
    }),
    key,
    now: () => new Date('2030-06-15T10:00:00Z'),
  });
  try {
    const until = async (check: () => boolean) => {
      for (let i = 0; i < 100 && !check(); i++)
        await new Promise((resolve) => setTimeout(resolve, 50));
      expect(check()).toBe(true);
    };
    await until(() => reads >= 1);
    // The listener needs a moment to be registered after the first pass.
    await new Promise((resolve) => setTimeout(resolve, 300));
    const before = reads;
    expect(
      (await app.inject({ method: 'POST', url: '/api/v1/mail/fetch-now' }))
        .statusCode,
    ).toBe(401);
    const login = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { origin: 'https://admin.example.invalid' },
      payload: { identifier: 'fictional.inbox', password },
    });
    const cookie = `${login.cookies[0]!.name}=${login.cookies[0]!.value}`;
    const csrf = (
      await app.inject({ url: '/auth/me', headers: { cookie } })
    ).json().csrfToken as string;
    const answer = await app.inject({
      method: 'POST',
      url: '/api/v1/mail/fetch-now',
      headers: {
        cookie,
        'x-csrf-token': csrf,
        origin: 'https://admin.example.invalid',
      },
    });
    expect(answer.statusCode).toBe(202);
    await until(() => reads === before + 1);
    // Three signals while one pass runs end in at most two more passes.
    await requestMailboxSync(pool);
    await requestMailboxSync(pool);
    await requestMailboxSync(pool);
    await until(() => reads >= before + 2);
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(reads).toBeLessThanOrEqual(before + 3);
  } finally {
    await loop.stop();
  }
  // After stop no signal starts a pass any more.
  const stoppedAt = reads;
  await requestMailboxSync(pool);
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(reads).toBe(stoppedAt);
});

// MAIL-SYNC-01: a mail archived, moved or deleted in the mail program is
// missing from INBOX; the next pass marks it "erledigt" once.
test('a mail that left INBOX becomes erledigt once and may be reopened', async () => {
  let present: number[] | undefined = [1, 2, 3];
  let validity = 11n;
  const reader = () => ({
    async read(cursor: MailboxCursor) {
      const fresh = cursor.uidValidity !== validity;
      return {
        uidValidity: validity,
        messages: fresh
          ? [
              message(1, '<gone1@example.invalid>', 'Bleibt'),
              message(2, '<gone2@example.invalid>', 'Archiviert'),
              message(3, '<gone3@example.invalid>', 'Schon erledigt'),
            ]
          : [],
        ...(present ? { present } : {}),
      };
    },
  });
  const state = async (subject: string) =>
    (
      await pool.query<{
        id: string;
        edit_state: string;
        imap_seen: boolean;
        removed: boolean;
      }>(
        `SELECT id::text, edit_state, imap_seen, imap_removed_at IS NOT NULL AS removed
           FROM mail_messages WHERE tenant_id=$1 AND subject=$2`,
        [tenantId, subject],
      )
    ).rows[0]!;
  // The first pass under a new UIDVALIDITY imports and removes nothing.
  expect((await pass(reader)).imported).toBe(3);
  const repository = mailRepository(pool, tenantId, key);
  await repository.setDone(actorId, (await state('Schon erledigt')).id, true);
  // Without a list of present UIDs nothing is concluded.
  present = undefined;
  await pass(reader);
  expect((await state('Archiviert')).edit_state).toBe('open');
  // Two left INBOX: the open one becomes erledigt, the done one only marked.
  present = [1, 7];
  const audits = async () =>
    (
      await pool.query(
        `SELECT count(*)::int AS n FROM audit_events
          WHERE tenant_id=$1 AND action='mail.message_done' AND actor_id IS NULL`,
        [tenantId],
      )
    ).rows[0].n;
  const before = await audits();
  await pass(reader);
  expect(await state('Bleibt')).toMatchObject({
    edit_state: 'open',
    removed: false,
  });
  expect(await state('Archiviert')).toMatchObject({
    edit_state: 'done',
    imap_seen: true,
    removed: true,
  });
  expect(await state('Schon erledigt')).toMatchObject({
    edit_state: 'done',
    removed: true,
  });
  expect(await audits()).toBe(before + 1);
  // Reopened in the app, it stays open and no flag is written for it.
  const archived = (await state('Archiviert')).id;
  await repository.setDone(actorId, archived, false);
  const seen: unknown[] = [];
  await runMailboxSyncPass(pool, () => undefined, {
    createReader: () => ({
      async read(_cursor, _since, _limit, changes) {
        seen.push(changes);
        return { uidValidity: validity, messages: [], present: [1] };
      },
    }),
    key,
    now: () => now,
  });
  expect((await state('Archiviert')).edit_state).toBe('open');
  expect(seen).toEqual([undefined]);
  // A reset mailbox (new UIDVALIDITY) concludes nothing about old UIDs.
  validity = 12n;
  present = [];
  await pass(reader);
  expect((await state('Bleibt')).edit_state).toBe('open');
});
