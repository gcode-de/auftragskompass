import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../packages/core/src/identity.js';
import {
  bootstrapAccess,
  accessRepository,
} from '../../packages/core/src/access.js';
import {
  reminderRepository,
  registerReminderRoutes,
} from '../../packages/core/src/reminders.js';
import {
  createHealthServer,
  loadRuntimeConfig,
} from '../../packages/core/src/runtime.js';
import { registerAuth, digest } from '../../packages/core/src/auth.js';
import { syntheticGoogle } from '../helpers/oidc.js';

let container: StartedPostgreSqlContainer;
let pool: Pool;
const tenantId = randomUUID();
const otherTenant = randomUUID();
let userId: string;
let account: string;
const now = new Date('2031-03-10T12:00:00Z');

async function inquiry(
  tenant: string,
  createdAt: string,
  extra: { status?: string; deleted?: boolean; website?: string } = {},
) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO events (tenant_id,id,name,status,source,time_zone,description,
       notes_html,event_date,deleted_at,deleted_by)
     VALUES ($1,$2,'Fictional inquiry',$3,'','Europe/Berlin','','','2031-08-01',
       $4,$5)`,
    [
      tenant,
      id,
      extra.status ?? 'inquiry',
      extra.deleted ? now : null,
      extra.deleted ? userId : null,
    ],
  );
  await pool.query(
    `INSERT INTO event_activities (tenant_id,event_id,kind,occurred_at)
     VALUES ($1,$2,'created',$3)`,
    [tenant, id, createdAt],
  );
  if (extra.website)
    await pool.query(
      `INSERT INTO website_inquiries (tenant_id,id,event_id,payload,payload_hash,
         received_at,expires_at)
       VALUES ($1,$2,$3,'{}',encode(sha256(convert_to('{}'::jsonb::text,'UTF8')),'hex'),
         $4,$4::timestamptz + interval '1 day')`,
      [tenant, randomUUID(), id, extra.website],
    );
  return id;
}

async function mail(eventId: string, sendState: 'sent' | 'scheduled' | 'none') {
  await pool.query(
    `INSERT INTO mail_messages (tenant_id,id,account_id,direction,folder,
       send_state,sent_at,event_id)
     VALUES ($1,$2,$3,'out',$4,$5,$6,$7)`,
    [
      tenantId,
      randomUUID(),
      account,
      sendState === 'sent' ? 'sent' : 'drafts',
      sendState,
      sendState === 'sent' ? now : null,
      eventId,
    ],
  );
}

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  for (const [tenant, email] of [
    [tenantId, 'reminders@example.invalid'],
    [otherTenant, 'other.reminders@example.invalid'],
  ] as const)
    await bootstrapAccess(
      pool,
      tenant,
      email,
      'Synthetic reminders',
      'Europe/Berlin',
    );
  await accessRepository(pool, tenantId).issueSession(
    { subject: 'reminders', email: 'reminders@example.invalid' },
    digest('synthetic-reminder-session'),
  );
  userId = (await accessRepository(pool, tenantId).list())[0]!.userId!;
  account = randomUUID();
  await pool.query(
    `INSERT INTO mail_accounts (tenant_id,id,name,enabled)
     VALUES ($1,$2,'Fictional mailbox',false)`,
    [tenantId, account],
  );
});
afterAll(async () => {
  await pool?.end();
  await container?.stop();
});

test('an inquiry without a sent or planned mail is due after the period', async () => {
  const repo = reminderRepository(pool, tenantId);
  // Default period: two days.
  const due = await inquiry(tenantId, '2031-03-07T09:00:00Z');
  const fresh = await inquiry(tenantId, '2031-03-09T09:00:00Z');
  const answered = await inquiry(tenantId, '2031-03-01T09:00:00Z');
  await mail(answered, 'sent');
  const planned = await inquiry(tenantId, '2031-03-01T09:00:00Z');
  await mail(planned, 'scheduled');
  const draftOnly = await inquiry(tenantId, '2031-03-01T09:00:00Z');
  await mail(draftOnly, 'none');
  // The website arrival counts, not the later import into the core.
  const website = await inquiry(tenantId, '2031-03-09T09:00:00Z', {
    website: '2031-03-05T09:00:00Z',
  });
  await inquiry(tenantId, '2031-03-01T09:00:00Z', { status: 'option' });
  await inquiry(tenantId, '2031-03-01T09:00:00Z', { deleted: true });
  await inquiry(otherTenant, '2031-03-01T09:00:00Z');

  const open = await repo.list('open', now);
  // Ordered by due date: arrival 03-01, website arrival 03-05, then 03-07.
  expect(open.map((row) => row.subjectId)).toEqual([draftOnly, website, due]);
  expect(open[0]).toMatchObject({
    kind: 'inquiry',
    eventId: draftOnly,
    eventName: 'Fictional inquiry',
    eventDate: '2031-08-01',
    documentNumber: null,
    state: 'open',
  });
  expect(new Date(open[0]!.since).toISOString()).toBe(
    '2031-03-01T09:00:00.000Z',
  );
  expect(new Date(open[0]!.dueAt).toISOString()).toBe(
    '2031-03-03T09:00:00.000Z',
  );
  expect(open.map((row) => row.subjectId)).not.toContain(fresh);

  // A longer period moves the due date.
  const saved = await repo.saveSettings(userId, {
    inquiryDays: 4,
    offerDays: 7,
    version: 0,
  });
  expect(saved).toEqual({ inquiryDays: 4, offerDays: 7, version: 1 });
  expect((await repo.list('open', now)).map((row) => row.subjectId)).toEqual([
    draftOnly,
    website,
  ]);
  await expect(
    repo.saveSettings(userId, { inquiryDays: 2, offerDays: 7, version: 0 }),
  ).rejects.toThrow('conflict');
  expect(
    await repo.saveSettings(userId, {
      inquiryDays: 2,
      offerDays: 7,
      version: 1,
    }),
  ).toEqual({ inquiryDays: 2, offerDays: 7, version: 2 });
  expect(await reminderRepository(pool, otherTenant).settings()).toEqual({
    inquiryDays: 2,
    offerDays: 7,
    version: 0,
  });
});

test('done and dismissed are decisions that can be reopened', async () => {
  const repo = reminderRepository(pool, tenantId);
  const id = await inquiry(tenantId, '2031-02-01T09:00:00Z');
  await repo.resolve(userId, 'inquiry', id, 'done');
  expect((await repo.list('open', now)).map((r) => r.subjectId)).not.toContain(
    id,
  );
  expect(await repo.list('done', now)).toMatchObject([
    { subjectId: id, state: 'done' },
  ]);
  await repo.resolve(userId, 'inquiry', id, 'dismissed');
  expect(await repo.list('done', now)).toEqual([]);
  expect(await repo.list('dismissed', now)).toMatchObject([
    { subjectId: id, state: 'dismissed' },
  ]);
  await repo.resolve(userId, 'inquiry', id, 'open');
  expect((await repo.list('open', now)).map((r) => r.subjectId)).toContain(id);
  // Another tenant's event and an unknown id are not found.
  const foreign = await inquiry(otherTenant, '2031-02-01T09:00:00Z');
  await expect(
    repo.resolve(userId, 'inquiry', foreign, 'done'),
  ).rejects.toThrow('not_found');
  await expect(
    repo.resolve(userId, 'offer', randomUUID(), 'done'),
  ).rejects.toThrow('not_found');
});

test('the reminder routes need a session, CSRF and valid input', async () => {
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
  registerReminderRoutes(app, pool, tenantId);
  const cookies = { '__Host-ak-session': 'synthetic-reminder-session' },
    headers = {
      origin: config.origin,
      'x-csrf-token': digest('csrf:synthetic-reminder-session'),
    };
  const id = await inquiry(tenantId, '2020-01-01T09:00:00Z');
  try {
    expect((await app.inject('/api/v1/reminders')).statusCode).toBe(401);
    expect(
      (await app.inject({ url: '/api/v1/reminders?state=later', cookies }))
        .statusCode,
    ).toBe(400);
    const listed = await app.inject({ url: '/api/v1/reminders', cookies });
    expect(listed.statusCode).toBe(200);
    expect(
      listed.json().map((r: { subjectId: string }) => r.subjectId),
    ).toContain(id);
    const put = (url: string, payload: unknown, withCsrf = true) =>
      app.inject({
        method: 'PUT',
        url,
        cookies,
        headers: withCsrf ? headers : { origin: config.origin },
        payload: payload as Record<string, unknown>,
      });
    expect(
      (await put(`/api/v1/reminders/inquiry/${id}`, { state: 'done' }, false))
        .statusCode,
    ).toBe(403);
    expect(
      (await put(`/api/v1/reminders/task/${id}`, { state: 'done' })).statusCode,
    ).toBe(400);
    expect(
      (await put(`/api/v1/reminders/inquiry/${id}`, { state: 'later' }))
        .statusCode,
    ).toBe(400);
    expect(
      (
        await put(`/api/v1/reminders/inquiry/${randomUUID()}`, {
          state: 'done',
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (await put(`/api/v1/reminders/inquiry/${id}`, { state: 'done' }))
        .statusCode,
    ).toBe(204);
    const settings = await app.inject({
      url: '/api/v1/reminder-settings',
      cookies,
    });
    expect(settings.json()).toMatchObject({ inquiryDays: 2, offerDays: 7 });
    expect(
      (
        await put('/api/v1/reminder-settings', {
          inquiryDays: 0,
          offerDays: 7,
          version: settings.json().version,
        })
      ).statusCode,
    ).toBe(400);
    const stale = await put('/api/v1/reminder-settings', {
      inquiryDays: 3,
      offerDays: 7,
      version: 99,
    });
    expect(stale.statusCode).toBe(409);
    const saved = await put('/api/v1/reminder-settings', {
      inquiryDays: 3,
      offerDays: 10,
      version: settings.json().version,
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({ inquiryDays: 3, offerDays: 10 });
  } finally {
    await app.close();
  }
});
