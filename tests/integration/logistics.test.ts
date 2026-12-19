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
  logisticsRepository,
  registerLogisticsRoutes,
} from '../../packages/core/src/logistics.js';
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
async function contact(tenant: string, name: string) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO contacts (tenant_id,id,kind,name,contact_person,street,
       postal_code,city,country,email,phone,mobile,phone_key,mobile_key,state)
     VALUES ($1,$2,'private',$3,'','Musterweg 1','12345','Beispielstadt','DE',
       $4,'+4930000000','+49150000000','','','active')`,
    [tenant, id, name, `kontakt-${id.slice(0, 8)}@example.invalid`],
  );
  return id;
}
async function resource(tenant: string, name: string) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO resources (tenant_id,id,name,code,category,quantity,
       before_days,after_days,state,position)
     VALUES ($1,$2,$3,$4,'Fotobox',1,0,0,'active',0)`,
    [tenant, id, name, 'SYNTH-' + randomUUID().slice(0, 8).toUpperCase()],
  );
  const { rows } = await pool.query(
    `SELECT id FROM resource_units WHERE tenant_id=$1 AND resource_id=$2
      ORDER BY ordinal LIMIT 1`,
    [tenant, id],
  );
  return { id, unit: rows[0]!.id as string };
}
async function reservation(
  tenant: string,
  unit: string,
  from: string,
  to: string,
  state = 'booked',
  owner?: string,
) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO reservations(tenant_id,id,request_id,request_hash,event_id,
       unit_id,state,period_source,base_start,base_end,time_zone,before_days,
       after_days,starts_at,ends_at)
     VALUES($1,$2,$2,$3,$4,$5,$6,'manual',$7,$8,'Europe/Berlin',0,0,$7,$8)`,
    [tenant, id, 'a'.repeat(64), owner ?? null, unit, state, from, to],
  );
  return id;
}

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  for (const [tenant, email] of [
    [tenantId, 'logistics@example.invalid'],
    [otherTenant, 'other.logistics@example.invalid'],
  ] as const)
    await bootstrapAccess(
      pool,
      tenant,
      email,
      'Synthetic logistics',
      'Europe/Berlin',
    );
  await accessRepository(pool, tenantId).issueSession(
    { subject: 'logistics', email: 'logistics@example.invalid' },
    digest('synthetic-logistics-session'),
  );
  userId = (await accessRepository(pool, tenantId).list())[0]!.userId!;
});
afterAll(async () => {
  await pool?.end();
  await container?.stop();
});

test('an agreed kind stores one row and updates it with a version', async () => {
  const repo = logisticsRepository(pool, tenantId);
  const fair = await event(tenantId, 'Fiktive Hochzeit');
  const contactId = await contact(tenantId, 'Fiktive Ansprechpartnerin');
  const saved = await repo.save(fair, 'pickup', {
    windowStart: '2031-07-12T12:00:00Z',
    windowEnd: '2031-07-12T14:00:00Z',
    location: '  Fiktivhof  ',
    contactId,
    checklist: [
      { label: 'Kabel', done: false },
      { label: 'Stromkabel', done: false },
    ],
  });
  expect(saved).toMatchObject({
    kind: 'pickup',
    windowStart: '2031-07-12T12:00:00.000Z',
    windowEnd: '2031-07-12T14:00:00.000Z',
    location: 'Fiktivhof',
    contactId,
    contactName: 'Fiktive Ansprechpartnerin',
    done: false,
    version: 1,
    conflicts: [],
  });
  expect(saved.checklist).toHaveLength(2);
  expect(saved.checklist.every((item) => item.id && item.done === false)).toBe(
    true,
  );
  // A second kind stays independent; the same kind updates in place.
  await repo.save(fair, 'delivery', { location: 'Saal Nord' });
  const updated = await repo.save(fair, 'pickup', {
    windowStart: '2031-07-12T13:00:00Z',
    windowEnd: '2031-07-12T15:00:00Z',
    version: 1,
  });
  expect(updated).toMatchObject({
    version: 2,
    windowStart: '2031-07-12T13:00:00.000Z',
  });
  // The checklist survives an update that does not mention it.
  expect(updated.checklist).toHaveLength(2);
  const rows = await repo.list(fair);
  expect(rows.map((row) => row.kind)).toEqual(['pickup', 'delivery']);
  await expect(repo.save(fair, 'pickup', { version: 1 })).rejects.toMatchObject(
    { message: 'conflict' },
  );
});

test('the checklist decides "erledigt" and an empty one stays manual', async () => {
  const repo = logisticsRepository(pool, tenantId);
  const fair = await event(tenantId, 'Fiktive Rückgabe');
  const manual = await repo.save(fair, 'return', { done: true });
  expect(manual.done).toBe(true);
  const withItems = await repo.save(fair, 'pickup', {
    checklist: [{ label: 'Kabel', done: true }],
  });
  expect(withItems.done).toBe(true);
  const partly = await repo.save(fair, 'pickup', {
    version: 1,
    checklist: [
      { id: withItems.checklist[0]!.id, label: 'Kabel', done: true },
      { label: 'Dekoration', done: false },
    ],
  });
  expect(partly.done).toBe(false);
  const all = await repo.save(fair, 'pickup', {
    version: 2,
    checklist: [
      { id: withItems.checklist[0]!.id, label: 'Kabel', done: true },
      { id: partly.checklist[1]!.id, label: 'Dekoration', done: true },
    ],
  });
  expect(all.done).toBe(true);
  // An empty checklist keeps whatever the operator set by hand.
  const emptied = await repo.save(fair, 'pickup', {
    version: 3,
    checklist: [],
    done: false,
  });
  expect(emptied).toMatchObject({ done: false, checklist: [] });
});

test('a window needs both ends and an order, a checklist stays sane', async () => {
  const repo = logisticsRepository(pool, tenantId);
  const fair = await event(tenantId, 'Fiktive Fenster');
  await expect(
    repo.save(fair, 'pickup', { windowStart: '2031-07-12T12:00:00Z' }),
  ).rejects.toMatchObject({ message: 'invalid_window' });
  await expect(
    repo.save(fair, 'pickup', {
      windowStart: '2031-07-12T14:00:00Z',
      windowEnd: '2031-07-12T14:00:00Z',
    }),
  ).rejects.toMatchObject({ message: 'invalid_window' });
  await expect(
    repo.save(fair, 'pickup', { checklist: [{ label: '  ', done: false }] }),
  ).rejects.toMatchObject({ message: 'invalid_checklist' });
  await expect(
    repo.save(fair, 'pickup', {
      checklist: Array.from({ length: 51 }, () => ({
        label: 'x',
        done: false,
      })),
    }),
  ).rejects.toMatchObject({ message: 'invalid_checklist' });
  await expect(
    repo.save(fair, 'pickup', { contactId: randomUUID() }),
  ).rejects.toMatchObject({ message: 'contact_not_found' });
  await expect(repo.save(randomUUID(), 'pickup', {})).rejects.toMatchObject({
    message: 'event_not_found',
  });
  const gone = await event(tenantId, 'Fiktiv gelöschter Termin', true);
  await expect(repo.save(gone, 'pickup', {})).rejects.toMatchObject({
    message: 'event_not_found',
  });
});

test('overlapping active reservations are named as conflicts', async () => {
  const repo = logisticsRepository(pool, tenantId);
  const fair = await event(tenantId, 'Fiktive Konflikte');
  const { unit } = await resource(tenantId, 'Fiktive Fotobox');
  const booked = await reservation(
    tenantId,
    unit,
    '2031-07-12T13:00:00Z',
    '2031-07-12T15:00:00Z',
    'booked',
    fair,
  );
  await reservation(
    tenantId,
    unit,
    '2031-07-12T16:00:00Z',
    '2031-07-12T18:00:00Z',
    'released',
    fair,
  );
  const row = await repo.save(fair, 'delivery', {
    windowStart: '2031-07-12T12:30:00Z',
    windowEnd: '2031-07-12T15:30:00Z',
  });
  expect(row.conflicts).toEqual([
    {
      reservationId: booked,
      resourceName: 'Fiktive Fotobox',
      startsAt: '2031-07-12T13:00:00.000Z',
      endsAt: '2031-07-12T15:00:00.000Z',
    },
  ]);
  // A window that misses the reservation names nothing.
  const clear = await repo.save(fair, 'pickup', {
    windowStart: '2031-07-12T09:00:00Z',
    windowEnd: '2031-07-12T10:00:00Z',
  });
  expect(clear.conflicts).toEqual([]);
  // The agreements never moved the reservation itself.
  const { rows } = await pool.query(
    `SELECT starts_at, ends_at, state FROM reservations WHERE id=$1`,
    [booked],
  );
  expect(rows[0]).toMatchObject({
    state: 'booked',
    starts_at: new Date('2031-07-12T13:00:00Z'),
    ends_at: new Date('2031-07-12T15:00:00Z'),
  });
});

test('logistics stay inside their tenant and the routes need session and CSRF', async () => {
  const repo = logisticsRepository(pool, tenantId);
  const fair = await event(tenantId, 'Fiktive Routen');
  await repo.save(fair, 'pickup', { location: 'Hof' });
  const foreign = await event(otherTenant, 'Fremde Logistik');
  await expect(repo.list(foreign)).rejects.toMatchObject({
    message: 'event_not_found',
  });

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
  registerLogisticsRoutes(app, pool, tenantId);
  const cookies = { '__Host-ak-session': 'synthetic-logistics-session' };
  expect(
    (await app.inject(`/api/v1/events/${fair}/logistics`)).statusCode,
  ).toBe(401);
  const listed = await app.inject({
    url: `/api/v1/events/${fair}/logistics`,
    cookies,
  });
  expect(listed.statusCode).toBe(200);
  expect(listed.json()).toHaveLength(1);
  const put = `/api/v1/events/${fair}/logistics/return`;
  expect(
    (
      await app.inject({
        method: 'PUT',
        url: put,
        cookies,
        headers: { origin: config.origin },
        payload: { location: 'Saal' },
      })
    ).statusCode,
  ).toBe(403);
  const saved = await app.inject({
    method: 'PUT',
    url: put,
    cookies,
    headers: {
      origin: config.origin,
      'x-csrf-token': digest('csrf:synthetic-logistics-session'),
    },
    payload: { location: 'Saal' },
  });
  expect(saved.statusCode).toBe(200);
  expect(saved.json()).toMatchObject({ kind: 'return', location: 'Saal' });
  expect(
    (
      await app.inject({
        method: 'PUT',
        url: `/api/v1/events/${fair}/logistics/unknown`,
        cookies,
        headers: {
          origin: config.origin,
          'x-csrf-token': digest('csrf:synthetic-logistics-session'),
        },
        payload: {},
      })
    ).statusCode,
  ).toBe(400);
  expect(
    (
      await app.inject({
        url: `/api/v1/events/${randomUUID()}/logistics`,
        cookies,
      })
    ).statusCode,
  ).toBe(404);
  expect(
    (
      await app.inject({
        method: 'PUT',
        url: `/api/v1/events/${randomUUID()}/logistics/pickup`,
        cookies,
        headers: {
          origin: config.origin,
          'x-csrf-token': digest('csrf:synthetic-logistics-session'),
        },
        payload: {},
      })
    ).statusCode,
  ).toBe(404);
  // A one-sided window and a foreign contact map to their plain errors.
  const badWindow = await app.inject({
    method: 'PUT',
    url: `/api/v1/events/${fair}/logistics/pickup`,
    cookies,
    headers: {
      origin: config.origin,
      'x-csrf-token': digest('csrf:synthetic-logistics-session'),
    },
    payload: { windowStart: '2031-07-12T12:00:00Z' },
  });
  expect(badWindow.statusCode).toBe(400);
  expect(badWindow.json()).toEqual({ error: 'invalid_window' });
  const badContact = await app.inject({
    method: 'PUT',
    url: `/api/v1/events/${fair}/logistics/pickup`,
    cookies,
    headers: {
      origin: config.origin,
      'x-csrf-token': digest('csrf:synthetic-logistics-session'),
    },
    payload: { contactId: randomUUID() },
  });
  expect(badContact.statusCode).toBe(404);
  expect(badContact.json()).toEqual({ error: 'contact_not_found' });
  await app.close();
});
