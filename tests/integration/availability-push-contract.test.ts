import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { migrateGateway } from '../../packages/core/src/gateway-operations.js';
import type { InquiryInboxConfig } from '../../packages/core/src/inquiry-inbox.js';
import {
  signGatewayMessage,
  verifyGatewayMessage,
  type GatewayKey,
  type GatewayMessage,
} from '../../packages/core/src/gateway-message.js';
import { createInquiryGateway } from '../../packages/core/src/inquiry-gateway.js';
import { availabilityWidgetSettingsDrafts } from '../../packages/core/src/availability-widget.js';
import type { FastifyInstance } from 'fastify';

// C030.1: the availability projection travels to the gateway as a signed
// message; the gateway stores the anonymized snapshot with a limited
// retention window and serves it read-only. Everything here is fictional.
const tenantId = '00000000-0000-4000-8000-000000000301',
  otherTenantId = '00000000-0000-4000-8000-000000000302',
  origin = 'https://fotobox-beispiel.invalid';
const now = new Date('2030-11-02T10:00:00Z'),
  epoch = Math.floor(now.getTime() / 1000);
const storage: InquiryInboxConfig = {
  tenantId,
  keys: [{ id: 'fictional-storage', secret: Buffer.alloc(32, 71) }],
  activeKeyId: 'fictional-storage',
  retentionHours: 24,
  maxStored: 100,
};
const core: GatewayKey = {
  id: 'fictional-core',
  tenantId,
  direction: 'core-to-gateway',
  secret: Buffer.alloc(32, 72),
  notBefore: epoch - 1000,
  expiresAt: epoch + 1000,
};
const gateway: GatewayKey = {
  ...core,
  id: 'fictional-gateway',
  direction: 'gateway-to-core',
  secret: Buffer.alloc(32, 73),
};
const foreign: GatewayKey = {
  ...core,
  id: 'fictional-foreign',
  tenantId: otherTenantId,
};

let container: StartedPostgreSqlContainer, pool: Pool, app: FastifyInstance;
beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrateGateway(pool);
  app = await createInquiryGateway({
    pool,
    storage,
    syncKeys: [core, gateway],
    responseKeyId: gateway.id,
    allowedOrigins: [origin],
    now: () => now,
  });
});
afterAll(async () => {
  await app?.close();
  await pool?.end();
  await container?.stop();
});
beforeEach(async () => {
  await pool.query(
    'TRUNCATE ak_gateway_availability,ak_gateway_messages,ak_gateway_operations',
  );
});

type Snapshot = {
  generatedAt: string;
  timeZone: string;
  horizonDays: number;
  days: Array<{ date: string; freeUnits: number; level: string }>;
};
const snapshot = (generatedAt = '2030-11-02T09:59:00.000Z'): Snapshot => ({
  generatedAt,
  timeZone: 'Europe/Berlin',
  horizonDays: 30,
  days: [
    { date: '2030-11-03', freeUnits: 2, level: 'available' },
    { date: '2030-11-04', freeUnits: 0, level: 'booked' },
  ],
});

const embedKey = 'akw_0123456789abcdef';
const widget = (
  changes: { embedKey?: string | null; allowedDomains?: string[] } = {},
) => {
  const { allowedDomains, ...settings } = availabilityWidgetSettingsDrafts;
  return { embedKey, allowedDomains, settings, ...changes };
};

/** One signed availability push; the caller keeps the message id for the receipt. */
function signedPush(
  payload: Record<string, unknown>,
  options: {
    operationId?: string;
    key?: GatewayKey;
    tenant?: string;
    kind?: GatewayMessage['kind'];
  } = {},
) {
  const messageId = randomUUID(),
    packet = signGatewayMessage(
      {
        version: 1,
        tenantId: options.tenant ?? tenantId,
        messageId,
        operationId: options.operationId ?? randomUUID(),
        issuedAt: epoch,
        kind: options.kind ?? 'availability.push',
        payload,
      },
      options.key ?? core,
    );
  return {
    messageId,
    packet,
    post: () =>
      app.inject({
        method: 'POST',
        url: '/sync/v1/availability/push',
        payload: packet,
      }),
  };
}
const receipt = (body: unknown) =>
  verifyGatewayMessage(body, {
    tenantId,
    direction: 'gateway-to-core',
    kind: 'availability.receipt',
    keys: [gateway],
    now: epoch,
  }) as GatewayMessage | null;
const serve = (headers: Record<string, string> = {}, key = embedKey) =>
  app.inject({ url: '/public/v1/availability?key=' + key, headers });
const stored = async () =>
  (
    await pool.query(
      'SELECT sequence, received_at, expires_at FROM ak_gateway_availability',
    )
  ).rows as Array<{ sequence: number; received_at: Date; expires_at: Date }>;

test('the gateway accepts a signed availability push and serves the snapshot read-only', async () => {
  const snap = snapshot();
  snap.days[0]!.freeUnits = 7;
  const { messageId, post } = signedPush({
    sequence: 1,
    snapshot: snap,
    widget: widget(),
  });
  const response = await post();
  expect(response.statusCode).toBe(200);
  // The receipt names the request and the stored sequence.
  expect(receipt(response.json())?.payload).toEqual({
    requestId: messageId,
    sequence: 1,
  });
  // The public route serves exactly the snapshot shape the widget reads.
  const served = await serve();
  expect(served.statusCode).toBe(200);
  expect(served.json()).toEqual({
    ...snap,
    // WIDGET-02: „keine, eine, mehrere“ is all the public learns.
    days: snap.days.map((day) => ({
      ...day,
      freeUnits: Math.min(2, day.freeUnits),
    })),
    ageSeconds: 0,
    widget: widget().settings,
  });
  // WK-17: the row is stored only for the retention window (24 h here).
  const [row] = await stored();
  expect(row!.sequence).toBe(1);
  const kept = row!.expires_at.getTime() - row!.received_at.getTime();
  expect(kept).toBeGreaterThan(23 * 3600 * 1000);
  expect(kept).toBeLessThanOrEqual(24 * 3600 * 1000);
});

test('WIDGET-02: a core from before the new settings still gets through', async () => {
  const { settings, ...rest } = widget();
  const { theme, configuratorUrl, ...before } = settings;
  expect([theme, configuratorUrl]).toEqual(['light', '#konfigurator']);
  const style: Record<string, unknown> = { ...before.style };
  for (const added of [
    'accent',
    'accentTo',
    'secondary',
    'buttonRadius',
    'frame',
  ])
    delete style[added];
  const answer = await signedPush({
    sequence: 1,
    snapshot: snapshot(),
    widget: { ...rest, settings: { ...before, style } },
  }).post();
  expect(answer.statusCode).toBe(200);
});

test('only the valid embed key opens the calendar', async () => {
  await signedPush({
    sequence: 1,
    snapshot: snapshot(),
    widget: widget(),
  }).post();
  expect((await serve()).statusCode).toBe(200);
  for (const key of ['', 'akw_ffffffffffffffff', 'x'.repeat(65)])
    expect((await serve({}, key)).statusCode).toBeGreaterThanOrEqual(400);
  expect(
    (await app.inject({ url: '/public/v1/availability' })).statusCode,
  ).toBe(403);
  // Revoked, never created, or a core that did not send any widget document.
  for (const [sequence, extra] of [
    [2, { widget: widget({ embedKey: null }) }],
    [3, {}],
  ] as const) {
    await signedPush({ sequence, snapshot: snapshot(), ...extra }).post();
    expect((await serve()).statusCode).toBe(403);
    expect((await serve({}, 'null')).statusCode).toBe(403);
  }
});

test('the allowed domains decide which website may read the calendar', async () => {
  const from = (value: string) => serve({ origin: value });
  // Without a list every website may embed it.
  await signedPush({
    sequence: 1,
    snapshot: snapshot(),
    widget: widget(),
  }).post();
  expect((await from(origin)).headers['access-control-allow-origin']).toBe(
    origin,
  );
  await signedPush({
    sequence: 2,
    snapshot: snapshot(),
    widget: widget({ allowedDomains: ['fotobox-beispiel.invalid'] }),
  }).post();
  const allowed = await from(origin);
  expect(allowed.statusCode).toBe(200);
  expect(allowed.headers['access-control-allow-origin']).toBe(origin);
  expect(allowed.headers.vary).toContain('Origin');
  for (const foreign of [
    'https://fremd.invalid',
    'https://fotobox-beispiel.invalid.fremd.invalid',
    'https://www.fotobox-beispiel.invalid',
    'null',
  ]) {
    const refused = await from(foreign);
    expect(refused.statusCode).toBe(403);
    expect(refused.headers['access-control-allow-origin']).toBeUndefined();
  }
});

test('tampered, misaddressed or wrongly typed messages are rejected', async () => {
  const snap = snapshot();
  // A broken signature never reaches storage.
  const { packet } = signedPush({ sequence: 1, snapshot: snap });
  expect(
    (
      await app.inject({
        method: 'POST',
        url: '/sync/v1/availability/push',
        payload: { ...packet, signature: 'A'.repeat(43) },
      })
    ).statusCode,
  ).toBe(401);
  // A form publish packet on the availability route is the wrong purpose.
  expect(
    (
      await signedPush(
        { sequence: 1, snapshot: snap },
        { kind: 'forms.publish' },
      ).post()
    ).statusCode,
  ).toBe(401);
  // Another tenant's message is not this gateway's business.
  expect(
    (
      await app.inject({
        method: 'POST',
        url: '/sync/v1/availability/push',
        payload: signGatewayMessage(
          {
            version: 1,
            tenantId: otherTenantId,
            messageId: randomUUID(),
            operationId: randomUUID(),
            issuedAt: epoch,
            kind: 'availability.push',
            payload: { sequence: 1, snapshot: snap },
          },
          foreign,
        ),
      })
    ).statusCode,
  ).toBe(401);
  // Malformed payloads are refused before any storage happens.
  for (const payload of [
    { sequence: 1, snapshot: { generatedAt: 'nope' } },
    { sequence: -1, snapshot: snapshot() },
    { sequence: 1 },
    { sequence: 1, snapshot: snapshot(), extra: true },
    { sequence: 1, snapshot: snapshot(), widget: null },
    {
      sequence: 1,
      snapshot: snapshot(),
      widget: { embedKey: null, allowedDomains: [], settings: { mode: 'x' } },
    },
    {
      sequence: 1,
      snapshot: {
        ...snapshot(),
        days: [{ date: 'today', freeUnits: 0, level: 'available' }],
      },
    },
  ])
    expect((await signedPush(payload).post()).statusCode).toBe(400);
  expect(await stored()).toHaveLength(0);
});

test('a replay is refused and a repeat is stored once', async () => {
  const snap = snapshot(),
    operationId = randomUUID();
  const first = signedPush({ sequence: 1, snapshot: snap }, { operationId });
  expect((await first.post()).statusCode).toBe(200);
  // The very same message again is a replay.
  expect(
    (
      await app.inject({
        method: 'POST',
        url: '/sync/v1/availability/push',
        payload: signGatewayMessage(
          {
            version: 1,
            tenantId,
            messageId: first.messageId,
            operationId,
            issuedAt: epoch,
            kind: 'availability.push',
            payload: { sequence: 1, snapshot: snap },
          },
          core,
        ),
      })
    ).statusCode,
  ).toBe(409);
  // A new message with the same operation and content is a duplicate and
  // confirms once; the row is stored only a single time.
  const again = signedPush({ sequence: 1, snapshot: snap }, { operationId });
  expect((await again.post()).statusCode).toBe(200);
  expect(await stored()).toHaveLength(1);
  // The same operation with different content conflicts.
  expect(
    (
      await signedPush(
        { sequence: 1, snapshot: snapshot('2030-11-02T10:00:00.000Z') },
        { operationId },
      ).post()
    ).statusCode,
  ).toBe(409);
  expect(await stored()).toHaveLength(1);
});

test('the newest snapshot wins in push order', async () => {
  const first = snapshot('2030-11-02T09:00:00.000Z'),
    second = snapshot('2030-11-02T10:00:00.000Z');
  expect(
    (
      await signedPush({
        sequence: 1,
        snapshot: first,
        widget: widget(),
      }).post()
    ).statusCode,
  ).toBe(200);
  expect(
    (
      await signedPush({
        sequence: 2,
        snapshot: second,
        widget: widget(),
      }).post()
    ).statusCode,
  ).toBe(200);
  expect((await serve()).json()).toMatchObject(second);
  const [row] = await stored();
  expect(row!.sequence).toBe(2);
});

test('a late older sequence never rolls the snapshot back', async () => {
  // C036.1: pushes may cross on the wire. The older push is confirmed, but
  // the served snapshot stays the newer version.
  const newer = snapshot('2030-11-02T10:00:00.000Z');
  expect(
    (
      await signedPush({
        sequence: 2,
        snapshot: newer,
        widget: widget(),
      }).post()
    ).statusCode,
  ).toBe(200);
  const late = signedPush({
    sequence: 1,
    snapshot: snapshot('2030-11-02T09:00:00.000Z'),
  });
  const response = await late.post();
  expect(response.statusCode).toBe(200);
  expect(receipt(response.json())?.payload).toEqual({
    requestId: late.messageId,
    sequence: 1,
  });
  expect((await serve()).json()).toMatchObject(newer);
  const [row] = await stored();
  expect(row!.sequence).toBe(2);
});

test('the answer tells how long the core has been silent', async () => {
  await signedPush({
    sequence: 1,
    snapshot: snapshot(),
    widget: widget(),
  }).post();
  await pool.query(
    "UPDATE ak_gateway_availability SET received_at = received_at - interval '20 minutes'",
  );
  expect((await serve()).json()).toMatchObject({ ageSeconds: 1200 });
});

test('an expired snapshot is not served and the next push replaces it', async () => {
  await signedPush({
    sequence: 1,
    snapshot: snapshot(),
    widget: widget(),
  }).post();
  // WK-17: once the window passed, the public route no longer serves it.
  // The retention window is anchored at received_at, so both move back.
  await pool.query(
    `UPDATE ak_gateway_availability
        SET received_at = now() - interval '25 hours',
            expires_at = now() - interval '1 hour'`,
  );
  expect((await serve()).statusCode).toBe(404);
  // The next push starts a fresh window.
  expect(
    (
      await signedPush({
        sequence: 2,
        snapshot: snapshot('2030-11-02T10:00:00.000Z'),
        widget: widget(),
      }).post()
    ).statusCode,
  ).toBe(200);
  expect((await serve()).statusCode).toBe(200);
  const [row] = await stored();
  expect(row!.sequence).toBe(2);
});
