import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import type { FastifyInstance } from 'fastify';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../packages/core/src/identity.js';
import { bootstrapAccess } from '../../packages/core/src/access.js';
import { migrateGateway } from '../../packages/core/src/gateway-operations.js';
import { createInquiryGateway } from '../../packages/core/src/inquiry-gateway.js';
import type { GatewayKey } from '../../packages/core/src/gateway-message.js';
import type { AvailabilitySnapshot } from '../../packages/core/src/availability.js';
import {
  availabilityWidgetPublication,
  availabilityWidgetSettingsDrafts,
} from '../../packages/core/src/availability-widget.js';
import {
  availabilityPushRetryDelaySeconds,
  deliverAvailabilityPush,
  enqueueAvailabilityPush,
} from '../../packages/core/src/availability-outbox.js';

// C030.1: the availability projection rides the core's outbox to the gateway:
// one push per change, a stable operation id, a verified receipt, backoff and
// crash-safe leases, and a visible final error. Everything here is fictional.
const tenantId = randomUUID(),
  email = 'availability.outbox@example.invalid',
  gatewayOrigin = 'https://fictional-gateway.example.invalid';
const epoch = Math.floor(Date.now() / 1000);
const core: GatewayKey = {
  id: 'fictional-core',
  tenantId,
  direction: 'core-to-gateway',
  secret: Buffer.alloc(32, 82),
  notBefore: epoch - 3600,
  expiresAt: epoch + 3600,
};
const gateway: GatewayKey = {
  ...core,
  id: 'fictional-gateway',
  direction: 'gateway-to-core',
  secret: Buffer.alloc(32, 83),
};
let container: StartedPostgreSqlContainer,
  pool: Pool,
  gatewayPool: Pool,
  gatewayApp: FastifyInstance;
beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  await pool.query('CREATE DATABASE fictional_gateway');
  gatewayPool = new Pool({
    connectionString: container
      .getConnectionUri()
      .replace(/\/[^/]+$/, '/fictional_gateway'),
  });
  await migrateGateway(gatewayPool);
  await bootstrapAccess(
    pool,
    tenantId,
    email,
    'Fictional availability tenant',
    'Europe/Berlin',
  );
  gatewayApp = await createInquiryGateway({
    pool: gatewayPool,
    storage: {
      tenantId,
      keys: [{ id: 'fictional-storage', secret: Buffer.alloc(32, 81) }],
      activeKeyId: 'fictional-storage',
      retentionHours: 24,
      maxStored: 100,
    },
    syncKeys: [core, gateway],
    responseKeyId: gateway.id,
    allowedOrigins: ['https://fictional-site.example.invalid'],
  });
});
afterAll(async () => {
  await gatewayApp?.close();
  await gatewayPool?.end();
  await pool?.end();
  await container?.stop();
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await pool.query('TRUNCATE availability_push_outbox');
  await gatewayPool.query('TRUNCATE ak_gateway_availability');
});

const snapshot = (
  generatedAt = '2026-12-22T10:00:00.000Z',
  freeUnits = 2,
): AvailabilitySnapshot => ({
  generatedAt,
  timeZone: 'Europe/Berlin',
  horizonDays: 30,
  days: [
    { date: '2026-12-23', freeUnits, level: 'available' },
    { date: '2026-12-24', freeUnits: 0, level: 'booked' },
  ],
});

const embedKey = 'akw_0123456789abcdef';
const publication = () => {
  const { allowedDomains, ...settings } = availabilityWidgetSettingsDrafts;
  return { embedKey, allowedDomains, settings };
};
const serve = () =>
  gatewayApp.inject({
    url: '/public/v1/availability?key=' + embedKey,
  });

const sync = () => ({
  origin: gatewayOrigin,
  requestKey: core,
  responseKeys: [gateway],
});
/** The gateway answers over "HTTPS" through Fastify's injection. */
function gatewayFetch(fail = false) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      if (fail) return new Response('{}', { status: 503 });
      const result = await gatewayApp.inject({
        method: 'POST',
        url: new URL(url).pathname,
        headers: { 'content-type': 'application/json' },
        payload: JSON.parse(String(init.body)),
      });
      return Response.json(result.json(), { status: result.statusCode });
    }),
  );
}
const rows = async () =>
  (
    await pool.query(
      `SELECT sequence, state, attempts, last_error_code AS "errorCode",
              delivered_at AS "deliveredAt", next_attempt_at AS "nextAttempt"
         FROM availability_push_outbox ORDER BY sequence`,
    )
  ).rows as Array<{
    sequence: number;
    state: string;
    attempts: number;
    errorCode: string | null;
    deliveredAt: Date | null;
    nextAttempt: Date;
  }>;

test('the first snapshot becomes one push; identical content is not queued twice', async () => {
  expect(await enqueueAvailabilityPush(pool, tenantId, snapshot())).toBe(1);
  // The same meaningful content with a new timestamp changes nothing.
  expect(
    await enqueueAvailabilityPush(
      pool,
      tenantId,
      snapshot('2026-12-22T11:00:00.000Z'),
    ),
  ).toBeNull();
  // While the push is undelivered, a change waits for the delivery.
  expect(
    await enqueueAvailabilityPush(
      pool,
      tenantId,
      snapshot('2026-12-22T12:00:00.000Z'),
    ),
  ).toBeNull();
  expect(await rows()).toEqual([
    {
      sequence: 1,
      state: 'pending',
      attempts: 0,
      errorCode: null,
      deliveredAt: null,
      nextAttempt: expect.any(Date),
    },
  ]);
  // After the delivery the changed content becomes the next push.
  gatewayFetch();
  await deliverAvailabilityPush(pool, tenantId, sync());
  expect(
    await enqueueAvailabilityPush(
      pool,
      tenantId,
      snapshot('2026-12-22T12:00:00.000Z'),
    ),
  ).toBeNull();
  expect(
    await enqueueAvailabilityPush(
      pool,
      tenantId,
      snapshot('2026-12-22T12:00:00.000Z', 1),
    ),
  ).toBe(2);
  // While that push is pending, further changes wait for the delivery.
  expect(
    await enqueueAvailabilityPush(
      pool,
      tenantId,
      snapshot('2026-12-22T13:00:00.000Z'),
    ),
  ).toBeNull();
});

test('an unchanged stand is confirmed again, so a quiet week never expires', async () => {
  gatewayFetch();
  await enqueueAvailabilityPush(pool, tenantId, snapshot(), publication());
  await deliverAvailabilityPush(pool, tenantId, sync());
  // Almost a day without any change: the gateway's copy is about to expire.
  await gatewayPool.query(
    `UPDATE ak_gateway_availability SET received_at = now() - interval '23 hours',
            expires_at = now() + interval '1 hour'`,
  );
  await pool.query(
    "UPDATE availability_push_outbox SET delivered_at = now() - interval '3 minutes'",
  );
  expect(
    await enqueueAvailabilityPush(pool, tenantId, snapshot(), publication()),
  ).toBe(2);
  await deliverAvailabilityPush(pool, tenantId, sync());
  const served = (await serve()).json() as { ageSeconds: number };
  expect(served.ageSeconds).toBeLessThan(60);
  const { rows: kept } = await gatewayPool.query<{ hours: number }>(
    `SELECT extract(epoch FROM expires_at - now())::int / 3600 AS hours
       FROM ak_gateway_availability`,
  );
  expect(kept[0]!.hours).toBeGreaterThanOrEqual(23);
});

test('saved widget settings reach the public answer as their own push', async () => {
  gatewayFetch();
  const publish = async () => {
    const queued = await enqueueAvailabilityPush(
      pool,
      tenantId,
      snapshot(),
      await availabilityWidgetPublication(pool, tenantId),
    );
    await deliverAvailabilityPush(pool, tenantId, sync());
    return queued;
  };
  const served = async () =>
    (await serve()).json() as {
      widget: { levels: { available: { label: string } } };
    };
  // Without a saved key nothing is public yet.
  expect(await publish()).toBe(1);
  expect((await serve()).statusCode).toBe(403);
  expect(await publish()).toBeNull();
  const { settings, allowedDomains } = await availabilityWidgetPublication(
    pool,
    tenantId,
  );
  settings.levels.available = { label: 'Frei', color: '#166534' };
  await pool.query(
    `INSERT INTO availability_widget_settings (tenant_id, settings, embed_key)
     VALUES ($1, $2::jsonb, 'akw_0123456789abcdef')`,
    [
      tenantId,
      JSON.stringify({
        ...settings,
        allowedDomains: [...allowedDomains, 'fotobox-beispiel.invalid'],
      }),
    ],
  );
  try {
    expect(await publish()).toBe(2);
    expect((await served()).widget.levels.available.label).toBe('Frei');
    expect(JSON.stringify(await served())).not.toMatch(/akw_|fotobox-beispiel/);
    // Revoking the key in the app closes the calendar with the next push.
    await pool.query(
      'UPDATE availability_widget_settings SET embed_key_revoked_at = now()',
    );
    expect(await publish()).toBe(3);
    expect((await serve()).statusCode).toBe(403);
  } finally {
    await pool.query('TRUNCATE availability_widget_settings');
  }
});

test('a full year with settings fits into one signed push', async () => {
  gatewayFetch();
  const year = {
    ...snapshot(),
    horizonDays: 365,
    days: Array.from({ length: 365 }, (_, index) => ({
      date: new Date(Date.UTC(2027, 0, 1 + index)).toISOString().slice(0, 10),
      freeUnits: 10,
      level: 'on_request' as const,
    })),
  };
  await enqueueAvailabilityPush(pool, tenantId, year, publication());
  expect(await deliverAvailabilityPush(pool, tenantId, sync())).toEqual({
    delivered: 1,
    failed: 0,
  });
  expect((await serve()).json()).toMatchObject({
    ...year,
    days: year.days.map((day) => ({ ...day, freeUnits: 2 })),
  });
});

test('finished pushes are pruned while the newest stay for diagnosis', async () => {
  await pool.query(
    `INSERT INTO availability_push_outbox (tenant_id, sequence, snapshot, state, delivered_at)
     SELECT $1, n, $2::jsonb, 'delivered', now() - interval '1 hour'
       FROM generate_series(1, 200) n`,
    [tenantId, JSON.stringify(snapshot())],
  );
  expect(await enqueueAvailabilityPush(pool, tenantId, snapshot())).toBe(201);
  const left = (await rows()).map((row) => row.sequence);
  expect(left[0]).toBe(181);
  expect(left).toHaveLength(21);
});

test('delivery marks the row delivered and the gateway serves the snapshot', async () => {
  gatewayFetch();
  const snap = snapshot();
  await enqueueAvailabilityPush(pool, tenantId, snap, publication());
  expect(await deliverAvailabilityPush(pool, tenantId, sync())).toEqual({
    delivered: 1,
    failed: 0,
  });
  const [row] = await rows();
  expect(row!.state).toBe('delivered');
  expect(row!.deliveredAt).toBeInstanceOf(Date);
  expect(row!.errorCode).toBeNull();
  const served = await serve();
  expect(served.statusCode).toBe(200);
  expect(served.json()).toMatchObject(snap);
});

test('a network failure backs off the push with a visible error', async () => {
  gatewayFetch(true);
  await enqueueAvailabilityPush(pool, tenantId, snapshot());
  const fixed = new Date('2030-11-02T10:00:00Z');
  expect(
    await deliverAvailabilityPush(pool, tenantId, {
      ...sync(),
      now: () => fixed,
    }),
  ).toEqual({ delivered: 0, failed: 1 });
  const [row] = await rows();
  expect(row!.state).toBe('pending');
  expect(row!.attempts).toBe(1);
  expect(row!.errorCode).toBe('delivery');
  // The retry waits 15 s doubling with a two minute ceiling (AVAIL-03).
  expect(row!.nextAttempt).toEqual(
    new Date(fixed.getTime() + availabilityPushRetryDelaySeconds(1) * 1000),
  );
  expect(availabilityPushRetryDelaySeconds(1)).toBe(15);
  expect(availabilityPushRetryDelaySeconds(4)).toBe(120);
  expect(availabilityPushRetryDelaySeconds(50)).toBe(120);
});

test('a retry after the failure delivers the push', async () => {
  gatewayFetch(true);
  await enqueueAvailabilityPush(pool, tenantId, snapshot());
  await deliverAvailabilityPush(pool, tenantId, sync());
  // The backoff window passed and the gateway answers again.
  await pool.query(
    "UPDATE availability_push_outbox SET next_attempt_at = now() - interval '1 minute'",
  );
  gatewayFetch();
  expect(await deliverAvailabilityPush(pool, tenantId, sync())).toEqual({
    delivered: 1,
    failed: 0,
  });
  const [row] = await rows();
  expect(row!.state).toBe('delivered');
  expect(row!.attempts).toBe(2);
});

test("a crashed worker's push resumes only after its lease expired", async () => {
  gatewayFetch();
  await enqueueAvailabilityPush(pool, tenantId, snapshot());
  // A parallel worker never touches a row under a fresh lease.
  await pool.query(
    "UPDATE availability_push_outbox SET state='sending', locked_at=now(), attempts=1",
  );
  expect(await deliverAvailabilityPush(pool, tenantId, sync())).toEqual({
    delivered: 0,
    failed: 0,
  });
  // Once the lease expired the push resumes where it stopped.
  await pool.query(
    "UPDATE availability_push_outbox SET locked_at=now()-interval '3 minutes'",
  );
  expect(await deliverAvailabilityPush(pool, tenantId, sync())).toEqual({
    delivered: 1,
    failed: 0,
  });
  const [row] = await rows();
  expect(row!.state).toBe('delivered');
  expect(row!.attempts).toBe(2);
});

test('a final error stays visible after the attempt ceiling', async () => {
  gatewayFetch(true);
  await enqueueAvailabilityPush(pool, tenantId, snapshot());
  await deliverAvailabilityPush(pool, tenantId, { ...sync(), maxAttempts: 2 });
  await pool.query(
    "UPDATE availability_push_outbox SET next_attempt_at = now() - interval '1 minute'",
  );
  await deliverAvailabilityPush(pool, tenantId, { ...sync(), maxAttempts: 2 });
  const [row] = await rows();
  expect(row!.state).toBe('failed');
  expect(row!.attempts).toBe(2);
  expect(row!.errorCode).toBe('delivery');
  // The final row is never retried automatically again.
  expect(await deliverAvailabilityPush(pool, tenantId, sync())).toEqual({
    delivered: 0,
    failed: 0,
  });
  // A new push for the same content recovers after the failure, so the
  // gateway still receives the snapshot once the outage ended.
  gatewayFetch();
  expect(await enqueueAvailabilityPush(pool, tenantId, snapshot())).toBe(2);
  expect(await deliverAvailabilityPush(pool, tenantId, sync())).toEqual({
    delivered: 1,
    failed: 0,
  });
});

test('a receipt that does not match never marks the row delivered', async () => {
  // The gateway answers with an unsigned packet; the correlation fails.
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({ keyId: 'x', body: '{}', signature: 'A'.repeat(43) }),
    ),
  );
  await enqueueAvailabilityPush(pool, tenantId, snapshot());
  expect(await deliverAvailabilityPush(pool, tenantId, sync())).toEqual({
    delivered: 0,
    failed: 1,
  });
  const [row] = await rows();
  expect(row!.state).toBe('pending');
  expect(row!.errorCode).toBe('receipt');
});

test('pushes reach the gateway in queue order', async () => {
  gatewayFetch();
  const first = snapshot('2026-12-22T09:00:00.000Z'),
    second = snapshot('2026-12-22T10:00:00.000Z', 1);
  await enqueueAvailabilityPush(pool, tenantId, first, publication());
  expect(await deliverAvailabilityPush(pool, tenantId, sync())).toEqual({
    delivered: 1,
    failed: 0,
  });
  await enqueueAvailabilityPush(pool, tenantId, second, publication());
  expect(await deliverAvailabilityPush(pool, tenantId, sync())).toEqual({
    delivered: 1,
    failed: 0,
  });
  expect((await rows()).map((row) => [row.sequence, row.state])).toEqual([
    [1, 'delivered'],
    [2, 'delivered'],
  ]);
  const served = await serve();
  expect(served.json()).toMatchObject(second);
});
