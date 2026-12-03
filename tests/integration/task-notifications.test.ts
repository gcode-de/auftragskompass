import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../packages/core/src/identity.js';
import {
  AccessError,
  accessRepository,
  bootstrapAccess,
} from '../../packages/core/src/access.js';
import { digest, registerAuth } from '../../packages/core/src/auth.js';
import { mailRepository } from '../../packages/core/src/mail.js';
import {
  createHealthServer,
  loadRuntimeConfig,
} from '../../packages/core/src/runtime.js';
import {
  registerTaskNotificationRoutes,
  runTaskDigestPass,
  startTaskDigest,
  taskNotificationRepository,
  type TaskNotificationSettings,
} from '../../packages/core/src/task-notifications.js';
import {
  encryptTelegramToken,
  startTelegramNotifications,
} from '../../packages/core/src/telegram.js';
import { syntheticGoogle } from '../helpers/oidc.js';

// TASKS-05: every tenant is synthetic; addresses end in @example.invalid and
// Telegram is a stubbed fetch. Monday 10.03.2031, Berlin is UTC+1.
let container: StartedPostgreSqlContainer, pool: Pool;
const encryptionKey = Buffer.alloc(32, 13),
  telegramKey = Buffer.alloc(32, 11);
const before = new Date('2031-03-10T07:59:00Z'),
  at = new Date('2031-03-10T08:00:00Z');
const settings = (
  patch: Partial<TaskNotificationSettings> = {},
): TaskNotificationSettings => ({
  enabled: true,
  channels: ['email'],
  recipients: 'fictional.owner@example.invalid',
  time: '09:00',
  weekdays: [1, 2, 3, 4, 5],
  onlyWhenDue: true,
  version: 0,
  ...patch,
});

async function tenant(options: { account?: boolean; telegram?: boolean } = {}) {
  const tenantId = randomUUID(),
    email = `fictional.${tenantId.slice(0, 8)}@example.invalid`;
  await bootstrapAccess(pool, tenantId, email, 'Synthetic', 'Europe/Berlin');
  const session = randomUUID();
  await accessRepository(pool, tenantId).issueSession(
    { subject: tenantId, email },
    digest(session),
  );
  const userId = (await accessRepository(pool, tenantId).list())[0]!.userId!;
  if (options.account !== false)
    await mailRepository(pool, tenantId, encryptionKey).saveAccount(userId, {
      name: 'Fictional mailbox',
      provider: 'imap-smtp',
      smtpHost: 'smtp.example.invalid',
      smtpPort: 465,
      username: 'synthetic.sender@example.invalid',
      secret: 'synthetic-smtp-secret',
    });
  if (options.telegram) {
    const sealed = encryptTelegramToken(
      '123456:abcdefghijklmnopqrstuvwxyz_ABCDEF',
      telegramKey,
    );
    await pool.query(
      'INSERT INTO telegram_settings(tenant_id,token_ciphertext,token_nonce,token_tag,chat_id,enabled) VALUES($1,$2,$3,$4,$5,true)',
      [tenantId, sealed.ciphertext, sealed.nonce, sealed.tag, 'fictional-chat'],
    );
  }
  const repo = taskNotificationRepository(pool, tenantId);
  return { tenantId, userId, session, repo };
}

async function task(
  tenantId: string,
  userId: string,
  title: string,
  dueDate: string,
  status: 'open' | 'done' = 'open',
) {
  await pool.query(
    `INSERT INTO tasks (tenant_id,title,due_date,status,created_by,
       resolved_at,resolved_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [
      tenantId,
      title,
      dueDate,
      status,
      userId,
      status === 'done' ? at : null,
      status === 'done' ? userId : null,
    ],
  );
}

async function sent(tenantId: string) {
  const { rows } = await pool.query<{
    subject: string;
    body_text: string;
    to_addresses: string;
    idempotency_key: string;
  }>(
    `SELECT m.subject, m.body_text, m.to_addresses, o.idempotency_key
       FROM mail_outbox o JOIN mail_messages m
         ON m.tenant_id = o.tenant_id AND m.id = o.message_id
      WHERE o.tenant_id = $1 ORDER BY o.created_at`,
    [tenantId],
  );
  const { rows: telegram } = await pool.query<{ day: string; body: string }>(
    `SELECT day::text, body FROM telegram_digest_jobs WHERE tenant_id = $1`,
    [tenantId],
  );
  const { rows: state } = await pool.query<{ last_sent_on: string | null }>(
    `SELECT last_sent_on::text FROM task_notification_settings
      WHERE tenant_id = $1`,
    [tenantId],
  );
  return { mails: rows, telegram, lastSentOn: state[0]?.last_sent_on };
}

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
});
// The pass covers all tenants; earlier tests' tenants stay out of the way.
beforeEach(async () => {
  await pool.query('UPDATE task_notification_settings SET enabled = false');
});
afterAll(async () => {
  await pool?.end();
  await container?.stop();
});

test('settings start from the defaults, validate and keep their version', async () => {
  const { repo, userId } = await tenant();
  expect(await repo.get(userId)).toEqual({
    enabled: false,
    channels: ['email'],
    recipients: '',
    time: '09:00',
    weekdays: [1, 2, 3, 4, 5, 6, 7],
    onlyWhenDue: true,
    version: 0,
  });
  await expect(
    repo.save(userId, settings({ channels: [] }), before),
  ).rejects.toThrow('channel_required');
  await expect(
    repo.save(userId, settings({ recipients: ' ' }), before),
  ).rejects.toThrow('recipients_required');
  await expect(
    repo.save(userId, settings({ recipients: 'not an address' }), before),
  ).rejects.toThrow('invalid_recipients');
  await expect(repo.save(randomUUID(), settings(), before)).rejects.toThrow(
    AccessError,
  );
  await expect(repo.get(randomUUID())).rejects.toThrow(AccessError);
  // Off needs neither channel nor address; duplicates and order are tidied.
  const off = await repo.save(
    userId,
    settings({
      enabled: false,
      channels: ['telegram', 'email', 'telegram'],
      recipients: '',
      weekdays: [5, 1, 5],
    }),
    before,
  );
  expect(off).toMatchObject({
    enabled: false,
    channels: ['email', 'telegram'],
    weekdays: [1, 5],
    version: 1,
  });
  await expect(
    repo.save(userId, settings({ version: 0 }), before),
  ).rejects.toThrow('conflict');
  const saved = await repo.save(
    userId,
    settings({
      recipients: 'a@example.invalid ,b@example.invalid',
      time: '18:45',
      onlyWhenDue: false,
      version: 1,
    }),
    before,
  );
  expect(saved).toMatchObject({
    enabled: true,
    recipients: 'a@example.invalid, b@example.invalid',
    time: '18:45',
    onlyWhenDue: false,
    version: 2,
  });
  expect(await repo.get(userId)).toEqual(saved);
});

test('the database refuses settings the API never writes', async () => {
  const { tenantId } = await tenant({ account: false });
  for (const values of [
    "true, '{email}', '', '09:00'",
    "true, '{}', '', '09:00'",
    "false, '{fax}', '', '09:00'",
    "false, '{email}', '', '09:00:30'",
  ])
    await expect(
      pool.query(
        `INSERT INTO task_notification_settings
           (tenant_id, enabled, channels, recipients, send_time)
         VALUES ($1, ${values})`,
        [tenantId],
      ),
    ).rejects.toThrow();
  await expect(
    pool.query(
      `INSERT INTO task_notification_settings (tenant_id, weekdays)
       VALUES ($1, '{0}')`,
      [tenantId],
    ),
  ).rejects.toThrow();
});

test('the summary goes out once, at the local time, with what is due', async () => {
  const { tenantId, userId, repo } = await tenant({ telegram: true });
  const other = await tenant();
  await repo.save(
    userId,
    settings({ channels: ['email', 'telegram'] }),
    before,
  );
  await task(tenantId, userId, 'Overdue fictional task', '2031-03-07');
  await task(tenantId, userId, 'Fictional task today', '2031-03-10');
  await task(tenantId, userId, 'Fictional task tomorrow', '2031-03-11');
  await task(tenantId, userId, 'Finished fictional task', '2031-03-09', 'done');
  await task(
    other.tenantId,
    other.userId,
    'Foreign fictional task',
    '2031-03-10',
  );
  // 08:59 in Berlin: not yet.
  await runTaskDigestPass(pool, { now: before });
  expect((await sent(tenantId)).mails).toEqual([]);
  expect(
    await runTaskDigestPass(pool, {
      now: at,
      origin: 'https://admin.example.invalid',
    }),
  ).toBe(1);
  const first = await sent(tenantId);
  expect(first.lastSentOn).toBe('2031-03-10');
  expect(first.mails).toHaveLength(1);
  expect(first.mails[0]).toMatchObject({
    subject: 'Aufgaben am 10.03.2031: 2 fällig',
    to_addresses: 'fictional.owner@example.invalid',
    idempotency_key: 'task-digest:2031-03-10',
  });
  const body = first.mails[0]!.body_text;
  expect(body).toContain('- 07.03. Overdue fictional task');
  expect(body).toContain('- Fictional task today');
  expect(body).toContain('Alle Aufgaben: https://admin.example.invalid/#tasks');
  for (const absent of ['tomorrow', 'Finished', 'Foreign'])
    expect(body).not.toContain(absent);
  expect(first.telegram).toEqual([{ day: '2031-03-10', body }]);
  // Later the same day nothing new is ordered, even with a fresh task.
  await task(tenantId, userId, 'Late fictional task', '2031-03-10');
  expect(
    await runTaskDigestPass(pool, { now: new Date('2031-03-10T15:00:00Z') }),
  ).toBe(0);
  expect((await sent(tenantId)).mails).toHaveLength(1);
  // The next weekday brings the next summary.
  await runTaskDigestPass(pool, { now: new Date('2031-03-11T08:00:00Z') });
  const second = await sent(tenantId);
  expect(second.mails.map((mail) => mail.idempotency_key)).toEqual([
    'task-digest:2031-03-10',
    'task-digest:2031-03-11',
  ]);
  expect(second.mails[1]!.body_text).toContain('Heute (1)');
});

test('weekdays, empty days, missing senders and late saves send nothing', async () => {
  const quiet = await tenant();
  await quiet.repo.save(quiet.userId, settings(), before);
  // Saturday is not chosen.
  await task(
    quiet.tenantId,
    quiet.userId,
    'Weekend fictional task',
    '2031-03-15',
  );
  await runTaskDigestPass(pool, { now: new Date('2031-03-15T08:00:00Z') });
  expect(await sent(quiet.tenantId)).toMatchObject({
    mails: [],
    lastSentOn: null,
  });
  // A weekday without anything due counts as done without a message ...
  await pool.query('DELETE FROM tasks WHERE tenant_id = $1', [quiet.tenantId]);
  await runTaskDigestPass(pool, { now: new Date('2031-03-17T08:00:00Z') });
  expect(await sent(quiet.tenantId)).toMatchObject({
    mails: [],
    lastSentOn: '2031-03-17',
  });
  // ... unless the operator wants a message every day.
  const daily = await tenant();
  await daily.repo.save(daily.userId, settings({ onlyWhenDue: false }), before);
  await runTaskDigestPass(pool, { now: at });
  expect((await sent(daily.tenantId)).mails[0]).toMatchObject({
    subject: 'Aufgaben am 10.03.2031: nichts fällig',
  });
  // No enabled mail account and no Telegram: nothing to order, day settled.
  const unsent = await tenant({ account: false });
  await unsent.repo.save(
    unsent.userId,
    settings({ channels: ['email', 'telegram'] }),
    before,
  );
  await task(unsent.tenantId, unsent.userId, 'Fictional task', '2031-03-10');
  await runTaskDigestPass(pool, { now: at });
  expect(await sent(unsent.tenantId)).toEqual({
    mails: [],
    telegram: [],
    lastSentOn: '2031-03-10',
  });
  // Saving after today's time waits for tomorrow instead of firing at once.
  const late = await tenant();
  await late.repo.save(
    late.userId,
    settings(),
    new Date('2031-03-10T09:00:00Z'),
  );
  await task(late.tenantId, late.userId, 'Fictional task', '2031-03-10');
  await runTaskDigestPass(pool, { now: new Date('2031-03-10T09:01:00Z') });
  expect(await sent(late.tenantId)).toMatchObject({
    mails: [],
    lastSentOn: '2031-03-10',
  });
});

test('the reminders and workflow tasks of the day are part of the summary', async () => {
  const { tenantId, userId, repo } = await tenant();
  await repo.save(userId, settings(), before);
  const eventId = randomUUID();
  await pool.query(
    `INSERT INTO events (tenant_id,id,name,status,source,time_zone,description,
       notes_html,event_date)
     VALUES ($1,$2,'Fictional inquiry','inquiry','','Europe/Berlin','','',
       '2031-08-01')`,
    [tenantId, eventId],
  );
  await pool.query(
    `INSERT INTO event_activities (tenant_id,event_id,kind,occurred_at)
     VALUES ($1,$2,'created','2031-03-01T09:00:00Z')`,
    [tenantId, eventId],
  );
  await runTaskDigestPass(pool, { now: at });
  expect((await sent(tenantId)).mails[0]!.body_text).toContain(
    '- Anfrage unbeantwortet · Fictional inquiry (01.08.2031)',
  );
});

test('Telegram delivers the stored summary and retries a refusal', async () => {
  const { tenantId, userId, repo } = await tenant({
    account: false,
    telegram: true,
  });
  await repo.save(
    userId,
    settings({ channels: ['telegram'], recipients: '' }),
    before,
  );
  await task(tenantId, userId, 'Fictional telegram task', '2031-03-10');
  await runTaskDigestPass(pool, { now: at });
  const { telegram } = await sent(tenantId);
  expect(telegram).toHaveLength(1);
  // The Telegram loop is global; earlier tests' summaries must not be claimed.
  await pool.query(
    'UPDATE telegram_digest_jobs SET cancelled_at = now() WHERE tenant_id <> $1',
    [tenantId],
  );
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: false, error_code: 429 }), {
        status: 429,
      }),
    )
    .mockResolvedValue(new Response(JSON.stringify({ ok: true })));
  const failures: unknown[] = [];
  const worker = startTelegramNotifications(
    pool,
    telegramKey,
    (failure) => failures.push(failure),
    fetcher,
  );
  try {
    // The refusal schedules a retry with backoff; bring it forward.
    await vi.waitFor(async () => {
      const { rows } = await pool.query(
        `UPDATE telegram_digest_jobs SET available_at = now()
          WHERE tenant_id = $1 AND locked_at IS NULL AND attempts = 1
          RETURNING day`,
        [tenantId],
      );
      expect(rows).toHaveLength(1);
    });
    await vi.waitFor(
      async () => {
        const { rows } = await pool.query(
          'SELECT attempts, delivered_at FROM telegram_digest_jobs WHERE tenant_id = $1',
          [tenantId],
        );
        expect(rows[0].delivered_at).not.toBeNull();
        expect(rows[0].attempts).toBe(2);
      },
      { timeout: 15000 },
    );
  } finally {
    await worker.stop();
  }
  expect(failures).toEqual([
    { type: 'telegram_rejected', httpStatus: 429, errorCode: 429 },
  ]);
  const request = JSON.parse(fetcher.mock.calls[1]![1]!.body as string);
  expect(request).toEqual({
    chat_id: 'fictional-chat',
    text: telegram[0]!.body,
  });
});

test('the worker loop runs a pass and reports a failure', async () => {
  const report = vi.fn();
  const loop = startTaskDigest(pool, report, { intervalMs: 60_000 });
  expect(loop.ready()).toBe(true);
  await loop.stop();
  expect(report).not.toHaveBeenCalled();
  const broken = new Pool({
    connectionString: 'postgres://nobody:nothing@127.0.0.1:1/none',
  });
  const failing = startTaskDigest(broken, report);
  await vi.waitFor(() => expect(report).toHaveBeenCalledTimes(1));
  await failing.stop();
  await broken.end();
});

test('the routes need an administrator session, CSRF and valid input', async () => {
  const { tenantId, session } = await tenant();
  const config = {
    origin: 'https://admin.example.invalid',
    tenantId,
    clientId: 'synthetic',
    clientSecret: 'synthetic',
  };
  const app = createHealthServer(
    loadRuntimeConfig(
      {
        AK_DB_HOST: 'synthetic',
        AK_DB_NAME: 'synthetic',
        AK_DB_USER: 'synthetic',
        AK_DB_PASSWORD_FILE: 'synthetic',
        AK_LOG_LEVEL: 'silent',
      },
      () => 'synthetic-long-secret',
    ),
    { database: async () => true, worker: async () => true },
  );
  await registerAuth(
    app,
    pool,
    config,
    (await syntheticGoogle(config)).provider,
  );
  registerTaskNotificationRoutes(app, pool, tenantId);
  const url = '/api/v1/settings/task-notifications';
  const cookies = { '__Host-ak-session': session },
    headers = {
      origin: config.origin,
      'x-csrf-token': digest(`csrf:${session}`),
    };
  const put = (payload: unknown, withCsrf = true) =>
    app.inject({
      method: 'PUT',
      url,
      cookies,
      headers: withCsrf ? headers : { origin: config.origin },
      payload: payload as Record<string, unknown>,
    });
  try {
    expect((await app.inject(url)).statusCode).toBe(401);
    const loaded = await app.inject({ url, cookies });
    expect(loaded.statusCode).toBe(200);
    expect(loaded.json()).toMatchObject({ enabled: false, version: 0 });
    expect((await put(settings(), false)).statusCode).toBe(403);
    expect((await put(settings({ time: '24:00' }))).statusCode).toBe(400);
    expect((await put(settings({ weekdays: [] }))).statusCode).toBe(400);
    expect(
      (await put(settings({ channels: ['sms'] as never }))).statusCode,
    ).toBe(400);
    const missing = await put(settings({ recipients: '' }));
    expect(missing.statusCode).toBe(400);
    expect(missing.json()).toEqual({ error: 'recipients_required' });
    expect((await put(settings({ version: 7 }))).statusCode).toBe(409);
    const saved = await put(settings());
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({ enabled: true, version: 1 });
  } finally {
    await app.close();
  }
});
