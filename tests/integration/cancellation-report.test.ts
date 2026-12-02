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
  masterDataRepository,
  registerMasterDataRoutes,
} from '../../packages/core/src/master-data.js';
import {
  cancellationReport,
  registerCancellationReportRoutes,
} from '../../packages/core/src/cancellation-report.js';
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
let reasons: { id: string; name: string; version: number }[];
let eventType: string;
let otherType: string;

async function event(
  tenant: string,
  status: string,
  date: string | null,
  extra: {
    reason?: string;
    eventType?: string;
    deleted?: boolean;
  } = {},
) {
  await pool.query(
    `INSERT INTO events (tenant_id,id,name,status,source,time_zone,description,
       notes_html,event_date,cancellation_reason_id,event_type_id,deleted_at,
       deleted_by)
     VALUES ($1,$2,'Fictional lost event',$3,'Fictional source','Europe/Berlin',
       '','',$4,$5,$6,$7,$8)`,
    [
      tenant,
      randomUUID(),
      status,
      date,
      extra.reason ?? null,
      extra.eventType ?? null,
      extra.deleted ? new Date() : null,
      extra.deleted ? userId : null,
    ],
  );
}

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  for (const [tenant, email] of [
    [tenantId, 'report@example.invalid'],
    [otherTenant, 'other.report@example.invalid'],
  ] as const)
    await bootstrapAccess(
      pool,
      tenant,
      email,
      'Synthetic report',
      'Europe/Berlin',
    );
  await accessRepository(pool, tenantId).issueSession(
    { subject: 'report', email: 'report@example.invalid' },
    digest('synthetic-report-session'),
  );
  userId = (await accessRepository(pool, tenantId).list())[0]!.userId!;
  const repo = masterDataRepository(pool, tenantId);
  reasons = await repo.list('cancellation_reason');
  eventType = (
    await repo.create(userId, 'event_type', {
      name: 'Fictional wedding',
      position: 0,
      state: 'active',
    })
  ).id;
  otherType = (
    await repo.create(userId, 'event_type', {
      name: 'Fictional fair',
      position: 1,
      state: 'active',
    })
  ).id;
  const [busy, price] = [reasons[0]!, reasons[2]!];
  await event(tenantId, 'cancelled', '2031-03-01', {
    reason: busy.id,
    eventType,
  });
  await event(tenantId, 'cancelled', '2031-03-02', {
    reason: busy.id,
    eventType: otherType,
  });
  await event(tenantId, 'cancelled', '2031-03-03', {
    reason: price.id,
    eventType,
  });
  await event(tenantId, 'cancelled', '2031-03-04');
  await event(tenantId, 'unavailable', '2031-03-05', { eventType });
  // Outside the report: other statuses, other dates, no date, deleted, and
  // another tenant's cancellation on the same day.
  await event(tenantId, 'booked', '2031-03-06');
  await event(tenantId, 'cancelled', '2031-05-01', { reason: busy.id });
  await event(tenantId, 'cancelled', null, { reason: busy.id });
  await event(tenantId, 'cancelled', '2031-03-07', {
    reason: busy.id,
    deleted: true,
  });
  await event(otherTenant, 'cancelled', '2031-03-01');
  // An archived reason keeps its name and its count.
  await repo.update(userId, 'cancellation_reason', price.id, {
    name: price.name,
    position: 2,
    state: 'archived',
    version: price.version,
  });
});
afterAll(async () => {
  await pool?.end();
  await container?.stop();
});

test('lost events are counted by reason, unavailable apart, archived kept', async () => {
  const report = cancellationReport(pool, tenantId);
  const rows = await report({ from: '2031-03-01', to: '2031-03-31' });
  expect(rows).toEqual([
    {
      status: 'cancelled',
      reasonId: reasons[0]!.id,
      reasonName: 'Termin belegt',
      reasonArchived: false,
      count: 2,
    },
    {
      status: 'cancelled',
      reasonId: reasons[2]!.id,
      reasonName: 'Preis',
      reasonArchived: true,
      count: 1,
    },
    {
      status: 'cancelled',
      reasonId: null,
      reasonName: null,
      reasonArchived: false,
      count: 1,
    },
    {
      status: 'unavailable',
      reasonId: null,
      reasonName: null,
      reasonArchived: false,
      count: 1,
    },
  ]);
  // The period is inclusive on both ends.
  expect(
    (await report({ from: '2031-03-02', to: '2031-03-03' })).map(
      (row) => row.count,
    ),
  ).toEqual([1, 1]);
  expect(
    await report({
      from: '2031-03-01',
      to: '2031-03-31',
      eventTypeId: eventType,
    }),
  ).toMatchObject([
    { reasonName: 'Termin belegt', count: 1 },
    { reasonName: 'Preis', count: 1 },
    { status: 'unavailable', count: 1 },
  ]);
  expect(
    await report({
      from: '2031-03-01',
      to: '2031-03-31',
      packageId: randomUUID(),
    }),
  ).toEqual([]);
  expect(
    await cancellationReport(
      pool,
      otherTenant,
    )({
      from: '2031-03-01',
      to: '2031-03-01',
    }),
  ).toMatchObject([{ status: 'cancelled', reasonId: null, count: 1 }]);
});

test('the report route requires a session and a valid period', async () => {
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
  registerMasterDataRoutes(app, pool, tenantId);
  registerCancellationReportRoutes(app, pool, tenantId);
  const cookies = { '__Host-ak-session': 'synthetic-report-session' };
  const get = (query: string, withSession = true) =>
    app.inject({
      url: '/api/v1/reports/cancellations' + query,
      ...(withSession ? { cookies } : {}),
    });
  try {
    expect(
      (await get('?from=2031-03-01&to=2031-03-31', false)).statusCode,
    ).toBe(401);
    expect((await get('?from=2031-03-01')).statusCode).toBe(400);
    expect((await get('?from=2031-13-01&to=2031-03-31')).statusCode).toBe(400);
    expect(
      (await get('?from=2031-03-01&to=2031-03-31&eventTypeId=x')).statusCode,
    ).toBe(400);
    const reversed = await get('?from=2031-04-01&to=2031-03-01');
    expect(reversed.statusCode).toBe(400);
    expect(reversed.json()).toEqual({ error: 'invalid_range' });
    const ok = await get(
      `?from=2031-03-01&to=2031-03-31&eventTypeId=${otherType}`,
    );
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual([
      {
        status: 'cancelled',
        reasonId: reasons[0]!.id,
        reasonName: 'Termin belegt',
        reasonArchived: false,
        count: 1,
      },
    ]);
  } finally {
    await app.close();
  }
});
