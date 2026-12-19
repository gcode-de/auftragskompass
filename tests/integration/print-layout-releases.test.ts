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
  printLayoutReleaseRepository,
  registerPrintLayoutReleaseRoutes,
} from '../../packages/core/src/print-layout-releases.js';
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

async function event(tenant: string, name: string, deleted = false) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO events (tenant_id,id,name,status,source,time_zone,description,
       notes_html,event_date,event_type_id,deleted_at,deleted_by)
     VALUES ($1,$2,$3,'inquiry','','Europe/Berlin','','',NULL,NULL,$4,$5)`,
    [tenant, id, name, deleted ? new Date() : null, deleted ? userId : null],
  );
  return id;
}
async function upload(
  tenant: string,
  eventId: string,
  area: 'layout' | 'other',
  fileName: string,
  receivedAt: string,
  note: string | null = null,
) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO portal_uploads (tenant_id,id,event_id,link_id,area,file_name,
       note,size_bytes,sha256,chunk_count,received_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,1024,$8,1,$9)`,
    [
      tenant,
      id,
      eventId,
      randomUUID(),
      area,
      fileName,
      note,
      'a'.repeat(64),
      receivedAt,
    ],
  );
  return id;
}

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  for (const [tenant, email] of [
    [tenantId, 'releases@example.invalid'],
    [otherTenant, 'other.releases@example.invalid'],
  ] as const)
    await bootstrapAccess(
      pool,
      tenant,
      email,
      'Synthetic releases',
      'Europe/Berlin',
    );
  await accessRepository(pool, tenantId).issueSession(
    { subject: 'releases', email: 'releases@example.invalid' },
    digest('synthetic-releases-session'),
  );
  userId = (await accessRepository(pool, tenantId).list())[0]!.userId!;
});
afterAll(async () => {
  await pool?.end();
  await container?.stop();
});

test('layout uploads become numbered versions, newest first, and stay tenant-bound', async () => {
  const repo = printLayoutReleaseRepository(pool, tenantId);
  const fair = await event(tenantId, 'Fiktive Hochzeitsfreigabe');
  await upload(
    tenantId,
    fair,
    'layout',
    'layout-v1.pdf',
    '2031-07-01T10:00:00Z',
    'Erstfassung',
  );
  await upload(
    tenantId,
    fair,
    'layout',
    'layout-v2.pdf',
    '2031-07-02T10:00:00Z',
  );
  await upload(
    tenantId,
    fair,
    'layout',
    'layout-v3.pdf',
    '2031-07-03T10:00:00Z',
  );
  // An "other" upload is no print layout and never joins the list.
  await upload(tenantId, fair, 'other', 'foto.jpg', '2031-07-04T10:00:00Z');
  const rows = await repo.list(fair);
  expect(rows.map((row) => row.version)).toEqual([3, 2, 1]);
  expect(rows[0]).toMatchObject({
    fileName: 'layout-v3.pdf',
    receivedAt: '2031-07-03T10:00:00.000Z',
    approvedAt: null,
    deviceCheckedAt: null,
  });
  expect(rows[2]).toMatchObject({
    fileName: 'layout-v1.pdf',
    note: 'Erstfassung',
  });
  // A foreign or deleted event has no list.
  const foreign = await event(otherTenant, 'Fremde Dateien');
  await expect(repo.list(foreign)).rejects.toMatchObject({
    message: 'event_not_found',
  });
  const gone = await event(tenantId, 'Gelöschter Termin', true);
  await expect(repo.list(gone)).rejects.toMatchObject({
    message: 'event_not_found',
  });
  await expect(repo.list(randomUUID())).rejects.toMatchObject({
    message: 'event_not_found',
  });
});

test('an explicit release records actor and time under its own version', async () => {
  const repo = printLayoutReleaseRepository(pool, tenantId);
  const fair = await event(tenantId, 'Fiktive Freigabe');
  const first = await upload(
    tenantId,
    fair,
    'layout',
    'layout-a.pdf',
    '2031-07-01T10:00:00Z',
  );
  await upload(
    tenantId,
    fair,
    'layout',
    'layout-b.pdf',
    '2031-07-02T10:00:00Z',
  );
  const released = await repo.release(fair, first, userId);
  expect(released).toMatchObject({
    version: 1,
    fileName: 'layout-a.pdf',
    approvedBy: 'releases@example.invalid',
  });
  expect(released.approvedAt).toMatch(/^20\d\d-/);
  // The newer version carries no release of its own - never by inheritance.
  const rows = await repo.list(fair);
  expect(rows.map((row) => row.approvedAt !== null)).toEqual([false, true]);
  // Releasing again keeps one row and refreshes the record.
  const again = await repo.release(fair, first, userId);
  expect(again.version).toBe(1);
  expect(await repo.list(fair)).toHaveLength(2);
  // Unknown uploads and foreign events stay 404.
  await expect(repo.release(fair, randomUUID(), userId)).rejects.toMatchObject({
    message: 'upload_not_found',
  });
  // A foreign event is checked before the upload: event_not_found.
  const foreign = await event(otherTenant, 'Fremde Freigabe');
  await expect(repo.release(foreign, first, userId)).rejects.toMatchObject({
    message: 'event_not_found',
  });
});

test('the device check toggles independently of the release', async () => {
  const repo = printLayoutReleaseRepository(pool, tenantId);
  const fair = await event(tenantId, 'Fiktive Geräteprüfung');
  const file = await upload(
    tenantId,
    fair,
    'layout',
    'layout-c.pdf',
    '2031-07-01T10:00:00Z',
  );
  const checked = await repo.deviceCheck(fair, file, userId, true);
  expect(checked).toMatchObject({
    deviceCheckedBy: 'releases@example.invalid',
    approvedAt: null,
  });
  expect(checked.deviceCheckedAt).toMatch(/^20\d\d-/);
  const cleared = await repo.deviceCheck(fair, file, userId, false);
  expect(cleared).toMatchObject({
    deviceCheckedAt: null,
    deviceCheckedBy: null,
  });
  // The release stays untouched by the device check.
  await repo.release(fair, file, userId);
  const both = await repo.list(fair);
  expect(both[0]).toMatchObject({
    deviceCheckedAt: null,
    approvedBy: 'releases@example.invalid',
  });
  await expect(
    repo.deviceCheck(fair, randomUUID(), userId, true),
  ).rejects.toMatchObject({ message: 'upload_not_found' });
});

test('the routes need a session, CSRF and a valid body', async () => {
  const fair = await event(tenantId, 'Fiktive Routen');
  const file = await upload(
    tenantId,
    fair,
    'layout',
    'layout-d.pdf',
    '2031-07-01T10:00:00Z',
  );
  const other = await upload(
    tenantId,
    fair,
    'other',
    'not-a-layout.jpg',
    '2031-07-02T10:00:00Z',
  );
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
  registerPrintLayoutReleaseRoutes(app, pool, tenantId);
  const cookies = { '__Host-ak-session': 'synthetic-releases-session' };
  const base = `/api/v1/events/${fair}/print-layout-files`;
  expect((await app.inject(base)).statusCode).toBe(401);
  const listed = await app.inject({ url: base, cookies });
  expect(listed.statusCode).toBe(200);
  expect(listed.json()).toHaveLength(1);
  expect(
    (
      await app.inject({
        method: 'PUT',
        url: `${base}/${file}/approval`,
        cookies,
        headers: { origin: config.origin },
        payload: {},
      })
    ).statusCode,
  ).toBe(403);
  const approved = await app.inject({
    method: 'PUT',
    url: `${base}/${file}/approval`,
    cookies,
    headers: {
      origin: config.origin,
      'x-csrf-token': digest('csrf:synthetic-releases-session'),
    },
    payload: {},
  });
  expect(approved.statusCode).toBe(200);
  expect(approved.json()).toMatchObject({
    version: 1,
    approvedBy: 'releases@example.invalid',
  });
  const checked = await app.inject({
    method: 'PUT',
    url: `${base}/${file}/device-check`,
    cookies,
    headers: {
      origin: config.origin,
      'x-csrf-token': digest('csrf:synthetic-releases-session'),
    },
    payload: { checked: true },
  });
  expect(checked.statusCode).toBe(200);
  expect(checked.json()).toMatchObject({
    deviceCheckedBy: 'releases@example.invalid',
  });
  // A malformed body stays 400.
  expect(
    (
      await app.inject({
        method: 'PUT',
        url: `${base}/${file}/device-check`,
        cookies,
        headers: {
          origin: config.origin,
          'x-csrf-token': digest('csrf:synthetic-releases-session'),
        },
        payload: {},
      })
    ).statusCode,
  ).toBe(400);
  // An "other" upload is not a print layout file.
  expect(
    (
      await app.inject({
        method: 'PUT',
        url: `${base}/${other}/approval`,
        cookies,
        headers: {
          origin: config.origin,
          'x-csrf-token': digest('csrf:synthetic-releases-session'),
        },
        payload: {},
      })
    ).statusCode,
  ).toBe(404);
  expect(
    (
      await app.inject({
        method: 'PUT',
        url: `${base}/${randomUUID()}/approval`,
        cookies,
        headers: {
          origin: config.origin,
          'x-csrf-token': digest('csrf:synthetic-releases-session'),
        },
        payload: {},
      })
    ).statusCode,
  ).toBe(404);
  expect(
    (
      await app.inject({
        url: `/api/v1/events/${randomUUID()}/print-layout-files`,
        cookies,
      })
    ).statusCode,
  ).toBe(404);
  await app.close();
});
