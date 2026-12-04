import { afterAll, afterEach, beforeAll, expect, test } from 'vitest';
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
  defaultInquiryFormSettings,
  registerInquiryFormRoutes,
} from '../../packages/core/src/inquiry-forms.js';
import { deliverInquiryForms } from '../../packages/core/src/inquiry-form-delivery.js';
import { createInquiryGateway } from '../../packages/core/src/inquiry-gateway.js';
import { migrateGateway } from '../../packages/core/src/gateway-operations.js';
import type { GatewayKey } from '../../packages/core/src/gateway-message.js';
import { vi } from 'vitest';

// FORM-02: publishing freezes the settings; the worker delivers them to the
// public gateway, which serves the newest revision.
const tenantId = randomUUID(),
  otherTenant = randomUUID(),
  email = 'publish.owner@example.invalid',
  password = 'Fictional password 123!';
const config = {
  mode: 'password' as const,
  origin: 'https://admin.example.invalid',
  tenantId,
};
const epoch = Math.floor(Date.now() / 1000),
  website = 'https://fictional-site.example.invalid',
  gatewayOrigin = 'https://fictional-gateway.example.invalid';
const core: GatewayKey = {
  id: 'fictional-core',
  tenantId,
  direction: 'core-to-gateway',
  secret: Buffer.alloc(32, 62),
  notBefore: epoch - 3600,
  expiresAt: epoch + 3600,
};
const gateway: GatewayKey = {
  ...core,
  id: 'fictional-gateway',
  direction: 'gateway-to-core',
  secret: Buffer.alloc(32, 63),
};
let container: StartedPostgreSqlContainer, pool: Pool, app: FastifyInstance;
let headers: Record<string, string>,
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
    'Fictional tenant',
    'Europe/Berlin',
  );
  await bootstrapAccess(
    pool,
    otherTenant,
    'other.owner@example.invalid',
    'Fictional other tenant',
    'Europe/Berlin',
  );
  await bootstrapPassword(
    pool,
    tenantId,
    email,
    'fictional.publish',
    () => password,
  );
  app = Fastify();
  await registerAuth(app, pool, config);
  registerInquiryFormRoutes(app, pool, tenantId);
  const logged = await app.inject({
    method: 'POST',
    url: '/auth/login',
    headers: { origin: config.origin },
    payload: { identifier: 'fictional.publish', password },
  });
  const cookie = logged.cookies[0]!;
  const session = {
    cookie: `${cookie.name}=${cookie.value}`,
    origin: config.origin,
  };
  const me = await app.inject({ url: '/auth/me', headers: session });
  headers = { ...session, 'x-csrf-token': me.json().csrfToken };
  gatewayApp = await createInquiryGateway({
    pool: gatewayPool,
    storage: {
      tenantId,
      keys: [{ id: 'fictional-storage', secret: Buffer.alloc(32, 61) }],
      activeKeyId: 'fictional-storage',
      retentionHours: 24,
      maxStored: 100,
    },
    syncKeys: [core, gateway],
    responseKeyId: gateway.id,
    allowedOrigins: [website],
  });
});
afterAll(async () => {
  await app?.close();
  await gatewayApp?.close();
  await gatewayPool?.end();
  await pool?.end();
  await container?.stop();
});

afterEach(() => vi.unstubAllGlobals());

const sync = (responseKeys: GatewayKey[] = [gateway]) => ({
  origin: gatewayOrigin,
  requestKey: core,
  responseKeys,
});
/** The gateway answers over "HTTPS" through Fastify's injection. */
function gatewayFetch(fail = false) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push(url);
      if (fail) return new Response('{}', { status: 503 });
      const result = await gatewayApp.inject({
        method: 'POST',
        url: url.slice(gatewayOrigin.length),
        headers: { 'content-type': 'application/json' },
        payload: init.body as string,
      });
      return new Response(result.body, {
        status: result.statusCode,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
  return calls;
}
const publicDefinition = async () =>
  (
    await gatewayApp.inject({
      url: '/public/v1/forms/fotobox-bw-main',
      headers: { origin: website },
    })
  ).json() as { revision?: number; settings?: { submitLabel: string } };
type Form = {
  id: string;
  version: number;
  settings: typeof defaultInquiryFormSettings;
  publication: { revision: number; deliveredAt: string | null } | null;
  changed: boolean;
};
let form: Form;

test('publishing freezes the saved settings once; unchanged settings add no revision', async () => {
  const [summary] = (
    await app.inject({ url: '/api/v1/inquiry-forms', headers })
  ).json() as { id: string }[];
  const url = `/api/v1/inquiry-forms/${summary!.id}`;
  form = (await app.inject({ url, headers })).json() as Form;
  expect(form).toMatchObject({ publication: null, changed: true });
  const stale = await app.inject({
    method: 'POST',
    url: url + '/publish',
    headers,
    payload: { version: 9 },
  });
  expect([stale.statusCode, stale.json()]).toEqual([
    409,
    { error: 'conflict' },
  ]);
  const first = await app.inject({
    method: 'POST',
    url: url + '/publish',
    headers,
    payload: { version: 1 },
  });
  expect(first.json()).toMatchObject({
    publication: { revision: 1, deliveredAt: null },
    changed: false,
  });
  const again = await app.inject({
    method: 'POST',
    url: url + '/publish',
    headers,
    payload: { version: 1 },
  });
  expect(again.json()).toMatchObject({ publication: { revision: 1 } });
  const settings = structuredClone(defaultInquiryFormSettings);
  settings.submitLabel = 'Jetzt anfragen';
  const saved = await app.inject({
    method: 'PUT',
    url,
    headers,
    payload: {
      name: 'Website-Anfrage',
      domain: 'https://fotobox-bw.de',
      settings,
      version: 1,
    },
  });
  expect(saved.json()).toMatchObject({
    publication: { revision: 1 },
    changed: true,
  });
  form = (
    await app.inject({
      method: 'POST',
      url: url + '/publish',
      headers,
      payload: { version: 2 },
    })
  ).json() as Form;
  expect(form).toMatchObject({ publication: { revision: 2 }, changed: false });
  const withoutCsrf = await app.inject({
    method: 'POST',
    url: url + '/publish',
    headers: { cookie: headers.cookie!, origin: config.origin },
    payload: { version: 2 },
  });
  expect(withoutCsrf.statusCode).toBe(403);
  const { rows } = await pool.query(
    "SELECT count(*)::int AS n FROM audit_events WHERE tenant_id=$1 AND action='inquiry_form.published'",
    [tenantId],
  );
  expect(rows[0].n).toBe(2);
});

test('a failed or forged delivery stays pending; a retry delivers the newest revision once', async () => {
  gatewayFetch(true);
  await expect(deliverInquiryForms(pool, tenantId, sync())).rejects.toThrow();
  expect((await publicDefinition()).revision).toBeUndefined();
  // A receipt signed with a key the core does not trust is refused.
  gatewayFetch();
  const foreign = { ...gateway, secret: Buffer.alloc(32, 7) };
  await expect(
    deliverInquiryForms(pool, tenantId, sync([foreign])),
  ).rejects.toThrow();
  const pending = await pool.query(
    'SELECT revision FROM inquiry_form_publications WHERE tenant_id=$1 AND delivered_at IS NULL ORDER BY revision',
    [tenantId],
  );
  expect(pending.rows.map((row) => row.revision)).toEqual([1, 2]);
  // The forged attempt already reached the gateway: the retry is a duplicate.
  const calls = gatewayFetch();
  expect(await deliverInquiryForms(pool, tenantId, sync())).toBe(1);
  expect(calls).toEqual([gatewayOrigin + '/sync/v1/forms/publish']);
  expect(await publicDefinition()).toMatchObject({
    revision: 2,
    settings: { submitLabel: 'Jetzt anfragen' },
  });
  expect(await deliverInquiryForms(pool, tenantId, sync())).toBe(0);
  const read = (
    await app.inject({ url: `/api/v1/inquiry-forms/${form.id}`, headers })
  ).json() as Form;
  expect(read.publication?.deliveredAt).toEqual(expect.any(String));
  const { rows } = await gatewayPool.query(
    'SELECT count(*)::int AS n FROM ak_gateway_forms',
  );
  expect(rows[0].n).toBe(1);
});
