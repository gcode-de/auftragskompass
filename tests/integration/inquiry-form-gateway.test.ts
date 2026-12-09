import {
  beforeAll,
  beforeEach,
  afterEach,
  afterAll,
  test,
  expect,
} from 'vitest';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { migrateGateway } from '../../packages/core/src/gateway-operations.js';
import type { InquiryInboxConfig } from '../../packages/core/src/inquiry-inbox.js';
import { defaultInquiryFormSettings } from '../../packages/core/src/inquiry-forms.js';
import {
  signGatewayMessage,
  verifyGatewayMessage,
  type GatewayKey,
  type GatewayMessage,
} from '../../packages/core/src/gateway-message.js';
import { createInquiryGateway } from '../../packages/core/src/inquiry-gateway.js';
import type { FastifyInstance } from 'fastify';

let container: StartedPostgreSqlContainer, pool: Pool, app: FastifyInstance;
const tenantId = '00000000-0000-4000-8000-000000000271',
  origin = 'https://fictional.example.invalid';
const now = new Date('2030-10-26T10:00:00Z'),
  epoch = Math.floor(now.getTime() / 1000);
const storage: InquiryInboxConfig = {
  tenantId,
  keys: [{ id: 'fictional-storage', secret: Buffer.alloc(32, 61) }],
  activeKeyId: 'fictional-storage',
  retentionHours: 24,
  maxStored: 100,
};
const core: GatewayKey = {
  id: 'fictional-core',
  tenantId,
  direction: 'core-to-gateway',
  secret: Buffer.alloc(32, 62),
  notBefore: epoch - 1000,
  expiresAt: epoch + 1000,
};
const gateway: GatewayKey = {
  ...core,
  id: 'fictional-gateway',
  direction: 'gateway-to-core',
  secret: Buffer.alloc(32, 63),
};
const options = () => ({
  pool,
  storage,
  syncKeys: [core, gateway],
  responseKeyId: gateway.id,
  allowedOrigins: [origin],
  now: () => now,
});
// FORM-02: the core publishes a form's settings to the gateway; the public
// definition carries the newest published revision.
const settings = structuredClone(defaultInquiryFormSettings);
settings.submitLabel = 'Jetzt anfragen';
settings.style.button.background = '#7b2ff7';
const publish = (
  payload: Record<string, unknown>,
  operationId = randomUUID(),
  key: GatewayKey = core,
) =>
  app.inject({
    method: 'POST',
    url: '/sync/v1/forms/publish',
    payload: signGatewayMessage(
      {
        version: 1,
        tenantId,
        messageId: randomUUID(),
        operationId,
        issuedAt: epoch,
        kind: 'forms.publish',
        payload,
      },
      key,
    ),
  });
const receipt = (body: unknown) =>
  verifyGatewayMessage(body, {
    tenantId,
    direction: 'gateway-to-core',
    kind: 'forms.receipt',
    keys: [gateway],
    now: epoch,
  }) as GatewayMessage | null;
const definition = async () =>
  (
    await app.inject({
      url: '/public/v1/forms/fotobox-bw-main',
      headers: { origin },
    })
  ).json() as { revision?: number; settings?: unknown; fields: unknown[] };

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrateGateway(pool);
});
beforeEach(async () => {
  await pool.query(
    'TRUNCATE ak_gateway_forms,ak_gateway_messages,ak_gateway_operations',
  );
  app = await createInquiryGateway(options());
});
afterEach(async () => {
  await app?.close();
});
afterAll(async () => {
  await app?.close();
  await pool?.end();
  await container?.stop();
});

test('without a publication the public definition stays the built-in form', async () => {
  const value = await definition();
  expect(value.fields).toHaveLength(9); // eight observed fields plus the optional Anrede (SAL-03)
  expect(value.revision).toBeUndefined();
  expect(value.settings).toBeUndefined();
});

test('a signed publication is stored once, answered with a signed receipt and served publicly', async () => {
  const operation = randomUUID();
  const first = await publish(
    { formId: 'fotobox-bw-main', revision: 1, settings },
    operation,
  );
  expect(first.statusCode).toBe(200);
  expect(receipt(first.json())?.payload).toMatchObject({
    formId: 'fotobox-bw-main',
    revision: 1,
  });
  // A retry of the same operation is a duplicate, not a second effect.
  const retry = await publish(
    { formId: 'fotobox-bw-main', revision: 1, settings },
    operation,
  );
  expect(receipt(retry.json())?.payload).toMatchObject({ revision: 1 });
  expect(await definition()).toMatchObject({ revision: 1, settings });
  // A newer revision wins; an older one arriving late changes nothing.
  const newer = structuredClone(settings);
  newer.thankYouUrl = 'https://fictional.example.invalid/danke/';
  await publish({ formId: 'fotobox-bw-main', revision: 3, settings: newer });
  await publish({ formId: 'fotobox-bw-main', revision: 2, settings });
  expect(await definition()).toMatchObject({ revision: 3, settings: newer });
  const { rows } = await pool.query(
    'SELECT count(*)::int AS n FROM ak_gateway_forms',
  );
  expect(rows[0].n).toBe(3);
});

test('unsigned, foreign, unknown or unsafe publications change nothing', async () => {
  const wrong = { ...core, id: 'fictional-core', secret: Buffer.alloc(32, 9) };
  expect(
    (
      await publish(
        { formId: 'fotobox-bw-main', revision: 1, settings },
        randomUUID(),
        wrong,
      )
    ).statusCode,
  ).toBe(401);
  for (const payload of [
    { formId: 'Other_Form!', revision: 1, settings },
    { formId: 'fotobox-bw-main', revision: 0, settings },
    {
      formId: 'fotobox-bw-main',
      revision: 1,
      settings: { ...settings, thankYouUrl: 'javascript:alert(1)' },
    },
    {
      formId: 'fotobox-bw-main',
      revision: 1,
      settings: {
        ...settings,
        style: { ...settings.style, fontFamily: 'x;}body{display:none' },
      },
    },
    { formId: 'fotobox-bw-main', revision: 1 },
    // FORM-03: a layout without the e-mail field would lose the intake.
    {
      formId: 'fotobox-bw-main',
      revision: 1,
      settings: {
        ...settings,
        layout: settings.layout!.filter(
          (item) => item.kind !== 'field' || item.name !== 'email',
        ),
      },
    },
  ])
    expect((await publish(payload)).statusCode, JSON.stringify(payload)).toBe(
      400,
    );
  // A browser may never reach the sync endpoint.
  const browser = await app.inject({
    method: 'POST',
    url: '/sync/v1/forms/publish',
    headers: { origin },
    payload: {},
  });
  expect(browser.statusCode).toBe(403);
  expect((await definition()).revision).toBeUndefined();
});

// FORM-05a: further forms exist publicly once a revision is published.
test('a further form is served and accepts submissions only after publication', async () => {
  const id = 'hochzeit-ab12';
  const get = () =>
    app.inject({ url: `/public/v1/forms/${id}`, headers: { origin } });
  const submit = (formId = id) =>
    app.inject({
      method: 'POST',
      url: `/public/v1/forms/${id}/inquiries`,
      headers: { origin },
      payload: {
        submissionId: randomUUID(),
        submission: {
          formId,
          formVersion: 1,
          fields: {
            firstName: 'Fictional',
            lastName: 'Example',
            email: 'fictional@example.invalid',
            eventDate: '2030-10-27',
          },
        },
      },
    });
  expect((await get()).statusCode).toBe(404);
  expect((await submit()).statusCode).toBe(404);
  await publish({ formId: id, revision: 1, settings });
  expect((await get()).json()).toMatchObject({ id, revision: 1, settings });
  expect((await submit('fotobox-bw-main')).statusCode).toBe(400);
  expect((await submit()).statusCode).toBe(202);
  expect(
    (await app.inject({ url: '/public/v1/forms/Bad_Id', headers: { origin } }))
      .statusCode,
  ).toBe(400);
});
