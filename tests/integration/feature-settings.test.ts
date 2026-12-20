import { afterAll, beforeAll, expect, test } from 'vitest';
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
import { registerFeatureSettingsRoutes } from '../../packages/core/src/feature-settings.js';

// DESIGN-89 (UX-Review Nr. 41): synthetic tenant only, no module data touched.
const tenantId = randomUUID(),
  otherTenantId = randomUUID(),
  email = 'feature.settings@example.invalid',
  password = 'Fictional password 123!';
const config = {
  mode: 'password' as const,
  origin: 'https://admin.example.invalid',
  tenantId,
};
let container: StartedPostgreSqlContainer, pool: Pool, app: FastifyInstance;

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  for (const [tenant, owner, label] of [
    [tenantId, email, 'Fictional feature settings'],
    [
      otherTenantId,
      'other.feature.settings@example.invalid',
      'Fictional other',
    ],
  ] as const)
    await bootstrapAccess(pool, tenant, owner, label, 'Europe/Berlin');
  await bootstrapPassword(
    pool,
    tenantId,
    email,
    'fictional.feature.settings',
    () => password,
  );
  app = Fastify();
  await registerAuth(app, pool, config);
  registerFeatureSettingsRoutes(app, pool, tenantId);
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
    payload: { identifier: 'fictional.feature.settings', password },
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
  logistics: false,
  printLayoutReleases: true,
  galleryLink: true,
  websiteInquiries: true,
};

test('feature settings need a session and CSRF, start from the defaults and save with versioning', async () => {
  expect((await app.inject('/api/v1/settings/features')).statusCode).toBe(401);
  const { headers, csrf } = await signedIn();
  // Without a stored row the defaults answer: logistics off, the rest on.
  expect(
    (await app.inject({ url: '/api/v1/settings/features', headers })).json(),
  ).toEqual({ ...defaults, version: 0 });
  // A write without the CSRF token is refused.
  expect(
    (
      await app.inject({
        method: 'PUT',
        url: '/api/v1/settings/features',
        headers,
        payload: { ...defaults, version: 0 },
      })
    ).statusCode,
  ).toBe(403);
  // Switch logistics on with the current version; the row is created.
  const saved = await app.inject({
    method: 'PUT',
    url: '/api/v1/settings/features',
    headers: { ...headers, ...csrf },
    payload: { ...defaults, logistics: true, version: 0 },
  });
  expect(saved.statusCode).toBe(200);
  expect(saved.json()).toEqual({ ...defaults, logistics: true, version: 1 });
  expect(
    (await app.inject({ url: '/api/v1/settings/features', headers })).json(),
  ).toEqual({ ...defaults, logistics: true, version: 1 });
  // A stale version conflicts instead of overwriting.
  expect(
    (
      await app.inject({
        method: 'PUT',
        url: '/api/v1/settings/features',
        headers: { ...headers, ...csrf },
        payload: { ...defaults, logistics: false, version: 0 },
      })
    ).statusCode,
  ).toBe(409);
  // Switching back off with the fresh version works and keeps the row.
  const off = await app.inject({
    method: 'PUT',
    url: '/api/v1/settings/features',
    headers: { ...headers, ...csrf },
    payload: { ...defaults, logistics: false, version: 1 },
  });
  expect(off.statusCode).toBe(200);
  expect(off.json()).toEqual({ ...defaults, logistics: false, version: 2 });
});

test('a foreign tenant keeps its own row and non-administrators are refused', async () => {
  await pool.query(
    'INSERT INTO feature_settings(tenant_id,logistics,print_layout_releases,gallery_link,website_inquiries,version) VALUES($1,$2,$3,$4,$5,$6)',
    [otherTenantId, true, false, false, false, 1],
  );
  const { headers, csrf } = await signedIn();
  expect(
    (
      await app.inject({
        method: 'PUT',
        url: '/api/v1/settings/features',
        headers: { ...headers, ...csrf },
        payload: { ...defaults, logistics: true, version: 2 },
      })
    ).statusCode,
  ).toBe(200);
  expect(
    (
      await pool.query(
        'SELECT logistics,print_layout_releases,gallery_link,website_inquiries FROM feature_settings WHERE tenant_id=$1',
        [otherTenantId],
      )
    ).rows[0],
  ).toEqual({
    logistics: true,
    print_layout_releases: false,
    gallery_link: false,
    website_inquiries: false,
  });

  // A session without an administrator account gets 403 on read and write.
  const forbidden = Fastify();
  forbidden.decorateRequest('authSession', null);
  forbidden.addHook('onRequest', async (request) => {
    request.authSession = { userId: randomUUID(), email };
  });
  registerFeatureSettingsRoutes(forbidden, pool, tenantId);
  expect((await forbidden.inject('/api/v1/settings/features')).statusCode).toBe(
    403,
  );
  expect(
    (
      await forbidden.inject({
        method: 'PUT',
        url: '/api/v1/settings/features',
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
  registerFeatureSettingsRoutes(failing, pool, 'invalid-tenant');
  expect((await failing.inject('/api/v1/settings/features')).statusCode).toBe(
    500,
  );
  expect(
    (
      await failing.inject({
        method: 'PUT',
        url: '/api/v1/settings/features',
        payload: { ...defaults, version: 0 },
      })
    ).statusCode,
  ).toBe(500);
  await failing.close();
});
