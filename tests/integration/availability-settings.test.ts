import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import Fastify, { type FastifyInstance } from 'fastify';
import { Pool } from 'pg';
import { createHash, randomUUID } from 'node:crypto';
import { migrate } from '../../packages/core/src/identity.js';
import { bootstrapAccess } from '../../packages/core/src/access.js';
import { bootstrapPassword } from '../../packages/core/src/password-access.js';
import { registerAuth } from '../../packages/core/src/auth.js';
import {
  availabilitySnapshot,
  registerAvailabilityRoutes,
} from '../../packages/core/src/availability.js';

// C029.1: synthetic tenant only; every name below is fictional.
const tenantId = randomUUID(),
  otherTenantId = randomUUID(),
  email = 'availability.settings@example.invalid',
  password = 'Fictional password 123!';
const config = {
  mode: 'password' as const,
  origin: 'https://admin.example.invalid',
  tenantId,
};
let container: StartedPostgreSqlContainer, pool: Pool, app: FastifyInstance;

/** Berlin afternoon on 20.12.2026: the projection then starts at 2026-12-20. */
const fixedNow = new Date('2026-12-20T12:00:00.000Z');
/** The request hash must be a 64-character hex digest (migration 0013). */
const syntheticHash = createHash('sha256').update('synthetic').digest('hex');

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  for (const [tenant, owner, label] of [
    [tenantId, email, 'Fictional availability'],
    [otherTenantId, 'other.availability@example.invalid', 'Fictional other'],
  ] as const)
    await bootstrapAccess(pool, tenant, owner, label, 'Europe/Berlin');
  await bootstrapPassword(
    pool,
    tenantId,
    email,
    'fictional.availability',
    () => password,
  );
  app = Fastify();
  await registerAuth(app, pool, config);
  registerAvailabilityRoutes(app, pool, tenantId);
});
afterAll(async () => {
  await app?.close();
  await pool?.end();
  await container?.stop();
});

async function signedIn() {
  const login = await app.inject({
    method: 'POST',
    url: '/auth/login',
    headers: { origin: config.origin },
    payload: { identifier: 'fictional.availability', password },
  });
  const cookie = login.cookies[0]!,
    headers = {
      cookie: `${cookie.name}=${cookie.value}`,
      origin: config.origin,
    };
  const csrf = {
    'x-csrf-token': (await app.inject({ url: '/auth/me', headers })).json()
      .csrfToken,
  };
  return { headers, csrf };
}

const defaults = {
  reducingStatuses: ['option', 'booked', 'unavailable', 'blocked'],
  boxCategories: ['Fotobox'],
  horizonDays: 365,
};

test('availability settings need a session and CSRF, start from the defaults and save with versioning', async () => {
  expect((await app.inject('/api/v1/settings/availability')).statusCode).toBe(
    401,
  );
  const { headers, csrf } = await signedIn();
  // Without a stored row the defaults answer.
  expect(
    (
      await app.inject({ url: '/api/v1/settings/availability', headers })
    ).json(),
  ).toEqual({ ...defaults, version: 0 });
  // A write without the CSRF token is refused.
  expect(
    (
      await app.inject({
        method: 'PUT',
        url: '/api/v1/settings/availability',
        headers,
        payload: { ...defaults, version: 0 },
      })
    ).statusCode,
  ).toBe(403);
  // Malformed rules and horizons are refused before anything is stored.
  for (const payload of [
    { ...defaults, reducingStatuses: ['nonsense'], version: 0 },
    { ...defaults, reducingStatuses: ['booked', 'booked'], version: 0 },
    { ...defaults, horizonDays: 0, version: 0 },
    { ...defaults, boxCategories: [''], version: 0 },
  ])
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/api/v1/settings/availability',
          headers: { ...headers, ...csrf },
          payload,
        })
      ).statusCode,
    ).toBe(400);
  // Save a wider horizon with the current version; the row is created.
  const saved = await app.inject({
    method: 'PUT',
    url: '/api/v1/settings/availability',
    headers: { ...headers, ...csrf },
    payload: { ...defaults, horizonDays: 120, version: 0 },
  });
  expect(saved.statusCode).toBe(200);
  expect(saved.json()).toEqual({ ...defaults, horizonDays: 120, version: 1 });
  expect(
    (
      await app.inject({ url: '/api/v1/settings/availability', headers })
    ).json(),
  ).toEqual({ ...defaults, horizonDays: 120, version: 1 });
  // The change is audited.
  expect(
    (
      await pool.query(
        "SELECT action FROM audit_events WHERE tenant_id=$1 AND action='availability.settings_updated'",
        [tenantId],
      )
    ).rowCount,
  ).toBe(1);
  // A stale version conflicts instead of overwriting.
  expect(
    (
      await app.inject({
        method: 'PUT',
        url: '/api/v1/settings/availability',
        headers: { ...headers, ...csrf },
        payload: { ...defaults, horizonDays: 30, version: 0 },
      })
    ).statusCode,
  ).toBe(409);
});

test('a foreign tenant keeps its own row and non-administrators are refused', async () => {
  await pool.query(
    'INSERT INTO availability_settings(tenant_id,reducing_statuses,box_categories,horizon_days,version) VALUES($1,$2::jsonb,$3::jsonb,$4,$5)',
    [otherTenantId, '["booked"]', '["Fotobox"]', 30, 1],
  );
  const { headers, csrf } = await signedIn();
  expect(
    (
      await app.inject({
        method: 'PUT',
        url: '/api/v1/settings/availability',
        headers: { ...headers, ...csrf },
        payload: { ...defaults, horizonDays: 200, version: 1 },
      })
    ).statusCode,
  ).toBe(200);
  expect(
    (
      await pool.query(
        'SELECT reducing_statuses,box_categories,horizon_days FROM availability_settings WHERE tenant_id=$1',
        [otherTenantId],
      )
    ).rows[0],
  ).toEqual({
    reducing_statuses: ['booked'],
    box_categories: ['Fotobox'],
    horizon_days: 30,
  });

  // A session without an administrator account gets 403 on read and write.
  const forbidden = Fastify();
  forbidden.decorateRequest('authSession', null);
  forbidden.addHook('onRequest', async (request) => {
    request.authSession = { userId: randomUUID(), email };
  });
  registerAvailabilityRoutes(forbidden, pool, tenantId);
  expect(
    (await forbidden.inject('/api/v1/settings/availability')).statusCode,
  ).toBe(403);
  expect(
    (
      await forbidden.inject({
        method: 'PUT',
        url: '/api/v1/settings/availability',
        payload: { ...defaults, version: 0 },
      })
    ).statusCode,
  ).toBe(403);
  await forbidden.close();

  // An unknown tenant fails closed without leaking details.
  const failing = Fastify();
  failing.decorateRequest('authSession', null);
  failing.addHook('onRequest', async (request) => {
    request.authSession = { userId: randomUUID(), email };
  });
  registerAvailabilityRoutes(failing, pool, 'invalid-tenant');
  expect(
    (await failing.inject('/api/v1/settings/availability')).statusCode,
  ).toBe(500);
  await failing.close();
});

test('the projection stays anonymized and follows the status rules', async () => {
  // The tenant's seeded boxes FB1 and FB2 (migration 0007) are the public
  // boxes; give each one a physical unit if none exists yet.
  await pool.query(
    `INSERT INTO resource_units(tenant_id,id,resource_id,ordinal,enabled)
     SELECT $1, gen_random_uuid(), r.id, 1, true
       FROM resources r
      WHERE r.tenant_id = $1 AND r.code IN ('FB1','FB2')
        AND NOT EXISTS (
          SELECT 1 FROM resource_units u WHERE u.resource_id = r.id)`,
    [tenantId],
  );
  const units = await pool.query<{ id: string; code: string }>(
    `SELECT u.id, r.code
       FROM resource_units u
       JOIN resources r ON r.id = u.resource_id
      WHERE u.tenant_id = $1 AND r.code IN ('FB1','FB2')`,
    [tenantId],
  );
  expect(units.rowCount).toBe(2);
  const fb1Unit = units.rows.find((row) => row.code === 'FB1')!.id,
    fb2Unit = units.rows.find((row) => row.code === 'FB2')!.id,
    bookedEvent = randomUUID(),
    inquiryEvent = randomUUID();
  await pool.query(
    `INSERT INTO events(tenant_id,id,name,status,source,time_zone,description,notes_html)
     VALUES ($1,$2,'Fictional Hochzeit im Gasthaus','booked','synthetic','Europe/Berlin','',''),
            ($1,$3,'Fictional Firmenfeier','inquiry','synthetic','Europe/Berlin','','')`,
    [tenantId, bookedEvent, inquiryEvent],
  );
  await pool.query(
    `INSERT INTO reservations(tenant_id,id,request_id,request_hash,event_id,unit_id,state,period_source,base_start,base_end,time_zone,before_days,after_days,starts_at,ends_at)
     VALUES ($1,$2,$3,$10,$4,$5,'booked','event','2026-12-21T08:00:00+01:00','2026-12-21T22:00:00+01:00','Europe/Berlin',0,0,'2026-12-21T08:00:00+01:00','2026-12-21T22:00:00+01:00'),
            ($1,$6,$7,$10,$8,$9,'hold','event','2026-12-21T08:00:00+01:00','2026-12-21T22:00:00+01:00','Europe/Berlin',0,0,'2026-12-21T08:00:00+01:00','2026-12-21T22:00:00+01:00')`,
    [
      tenantId,
      randomUUID(),
      randomUUID(),
      bookedEvent,
      fb1Unit,
      randomUUID(),
      randomUUID(),
      inquiryEvent,
      fb2Unit,
      syntheticHash,
    ],
  );

  const snapshot = await availabilitySnapshot(pool, tenantId, {
    now: () => fixedNow,
  });
  // 20.12. fully free; on 21.12. only FB2 is free: the inquiry hold does not
  // reduce by default.
  expect(snapshot.days[0]).toEqual({
    date: '2026-12-20',
    freeUnits: 2,
    level: 'available',
  });
  expect(snapshot.days[1]).toEqual({
    date: '2026-12-21',
    freeUnits: 1,
    level: 'one_left',
  });
  // WK-06: no names, places or booking details leave the projection.
  const text = JSON.stringify(snapshot);
  expect(text).not.toContain('Fictional');
  expect(text).not.toContain('Gasthaus');
  expect(text).not.toContain('Hochzeit');

  // Turn inquiries on: the hold reduces and the day is fully occupied.
  const { headers, csrf } = await signedIn();
  const current = (
    await app.inject({ url: '/api/v1/settings/availability', headers })
  ).json() as { version: number };
  const saved = await app.inject({
    method: 'PUT',
    url: '/api/v1/settings/availability',
    headers: { ...headers, ...csrf },
    payload: {
      ...defaults,
      horizonDays: 120,
      reducingStatuses: [
        'inquiry',
        'option',
        'booked',
        'unavailable',
        'blocked',
      ],
      version: current.version,
    },
  });
  expect(saved.statusCode).toBe(200);
  const after = await availabilitySnapshot(pool, tenantId, {
    now: () => fixedNow,
  });
  expect(after.days[1]).toEqual({
    date: '2026-12-21',
    freeUnits: 0,
    level: 'booked',
  });
});

test('booked events without a resource and retired boxes are counted honestly', async () => {
  const at = async (date: string) =>
    (
      await availabilitySnapshot(pool, tenantId, { now: () => fixedNow })
    ).days.find((day) => day.date === date)!.freeUnits;
  const event = async (
    status: string,
    date: string,
    options: { times?: [string, string]; removed?: boolean } = {},
  ) => {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO events(tenant_id,id,name,status,source,event_date,starts_at,ends_at,time_zone,description,notes_html,deleted_at,deleted_by)
       VALUES ($1,$2,'Fictional event',$3,'synthetic',$4,$5,$6,'Europe/Berlin','','',$7,
               CASE WHEN $7::timestamptz IS NULL THEN NULL ELSE (SELECT id FROM users LIMIT 1) END)`,
      [
        tenantId,
        id,
        status,
        date,
        options.times?.[0] ?? null,
        options.times?.[1] ?? null,
        options.removed ? new Date() : null,
      ],
    );
    return id;
  };
  await pool.query(
    "UPDATE resources SET before_days = 0, after_days = 0 WHERE tenant_id = $1 AND code = 'FB1'",
    [tenantId],
  );
  await pool.query(
    "UPDATE resources SET before_days = 1, after_days = 0 WHERE tenant_id = $1 AND code = 'FB2'",
    [tenantId],
  );
  // A whole-day booking takes one box, with the longest buffer of the boxes.
  const wholeDay = await event('booked', '2027-01-10');
  expect(await at('2027-01-10')).toBe(1);
  expect(await at('2027-01-09')).toBe(1);
  expect(await at('2027-01-08')).toBe(2);
  expect(await at('2027-01-11')).toBe(2);
  await event('booked', '2027-01-10', {
    times: ['2027-01-10T18:00:00+01:00', '2027-01-11T01:00:00+01:00'],
  });
  expect(await at('2027-01-10')).toBe(0);
  expect(await at('2027-01-11')).toBe(1);
  // Removed, declined and cancelled events take nothing.
  await event('booked', '2027-01-20', { removed: true });
  await event('unavailable', '2027-01-20');
  await event('cancelled', '2027-01-20');
  expect(await at('2027-01-20')).toBe(2);
  // Assigning the box later never counts the event twice.
  const { rows } = await pool.query<{ id: string }>(
    `SELECT u.id FROM resource_units u JOIN resources r ON r.id = u.resource_id
      WHERE u.tenant_id = $1 AND r.code = 'FB1'`,
    [tenantId],
  );
  const reserve = (eventId: string, state: string, date: string) =>
    pool.query(
      `INSERT INTO reservations(tenant_id,id,request_id,request_hash,event_id,unit_id,state,period_source,base_start,base_end,time_zone,before_days,after_days,starts_at,ends_at)
       VALUES ($1,$2,$2,$3,$4,$5,$6,'event',$7,$8,'Europe/Berlin',0,0,$7,$8)`,
      [
        tenantId,
        randomUUID(),
        syntheticHash,
        eventId,
        rows[0]!.id,
        state,
        `${date}T08:00:00+01:00`,
        `${date}T22:00:00+01:00`,
      ],
    );
  await reserve(wholeDay, 'booked', '2027-01-10');
  expect(await at('2027-01-10')).toBe(0);
  // An option whose hold was released gives its box back.
  const option = await event('option', '2027-01-25');
  expect(await at('2027-01-25')).toBe(1);
  await reserve(option, 'released', '2027-01-25');
  expect(await at('2027-01-25')).toBe(2);
  // A box that is no longer in use cannot be promised.
  await pool.query(
    "UPDATE resources SET state = 'archived' WHERE tenant_id = $1 AND code = 'FB2'",
    [tenantId],
  );
  expect(await at('2027-01-25')).toBe(1);
});
