import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import Fastify, { type FastifyInstance } from 'fastify';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { migrate } from '../../packages/core/src/identity.js';
import { bootstrapAccess } from '../../packages/core/src/access.js';
import { bootstrapPassword } from '../../packages/core/src/password-access.js';
import { registerAuth } from '../../packages/core/src/auth.js';
import { registerAvailabilityWidgetRoutes } from '../../packages/core/src/availability-widget.js';

// C032.1: synthetic tenant only; every name below is fictional.
const tenantId = randomUUID(),
  otherTenantId = randomUUID(),
  email = 'availability.widget@example.invalid',
  password = 'Fictional widget password 123!';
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
    [tenantId, email, 'Fictional widget'],
    [otherTenantId, 'other.widget@example.invalid', 'Fictional other'],
  ] as const)
    await bootstrapAccess(pool, tenant, owner, label, 'Europe/Berlin');
  await bootstrapPassword(
    pool,
    tenantId,
    email,
    'fictional.widget',
    () => password,
  );
  app = Fastify();
  await registerAuth(app, pool, config);
  registerAvailabilityWidgetRoutes(app, pool, tenantId);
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
    payload: { identifier: 'fictional.widget', password },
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

/** The document defaults (C032.1): empty colours keep the widget's theme. */
const defaults = {
  mode: 'month',
  theme: 'light',
  design: 'tiles',
  arrows: { shape: 'chevron', frame: 'none' },
  levels: {
    available: { label: 'Mehrere Fotoboxen verfügbar', color: '' },
    one_left: { label: 'Nur noch eine Fotobox verfügbar', color: '' },
    on_request: { label: 'Auf Anfrage', color: '' },
    booked: { label: 'Keine Fotobox verfügbar', color: '' },
  },
  legend: { visible: true, placement: 'below' },
  style: {
    background: '',
    ink: '',
    surface: '',
    border: '',
    accent: '',
    accentTo: '',
    secondary: '',
    buttonRadius: 10,
    frame: true,
    fontFamily: '',
    fontSize: 15,
    radius: 10,
    padding: 14,
  },
  inquiryUrl: '',
  configuratorUrl: '#konfigurator',
  allowedDomains: [],
};

/** C033.1: without deployment addresses the Code area stays placeholdered. */
const noEmbed = { gatewayOrigin: null, scriptUrl: null };

test('widget settings need a session and CSRF, start from the defaults and save with versioning', async () => {
  expect(
    (await app.inject('/api/v1/settings/availability-widget')).statusCode,
  ).toBe(401);
  const { headers, csrf } = await signedIn();
  // Without a stored row the defaults answer; no embed key exists yet.
  expect(
    (
      await app.inject({ url: '/api/v1/settings/availability-widget', headers })
    ).json(),
  ).toEqual({
    ...defaults,
    embedKey: '',
    embedKeyRevokedAt: null,
    version: 0,
    embed: noEmbed,
  });
  // A write without the CSRF token is refused.
  expect(
    (
      await app.inject({
        method: 'PUT',
        url: '/api/v1/settings/availability-widget',
        headers,
        payload: { ...defaults, version: 0 },
      })
    ).statusCode,
  ).toBe(403);
  // Save a configured document with the current version; the row is created.
  const configured = {
    ...defaults,
    mode: 'compact' as const,
    design: 'dots' as const,
    arrows: { shape: 'arrow' as const, frame: 'circle' as const },
    levels: {
      ...defaults.levels,
      available: { label: 'Frei', color: '#166534' },
    },
    legend: { visible: false, placement: 'above' as const },
    style: { ...defaults.style, radius: 16, padding: 20, fontSize: 16 },
    inquiryUrl: 'https://fotobox-beispiel.de/anfrage/#formular',
    allowedDomains: ['fotobox-beispiel.de'],
  };
  const saved = await app.inject({
    method: 'PUT',
    url: '/api/v1/settings/availability-widget',
    headers: { ...headers, ...csrf },
    payload: { ...configured, version: 0 },
  });
  expect(saved.statusCode).toBe(200);
  expect(saved.json()).toEqual({
    ...configured,
    embedKey: '',
    embedKeyRevokedAt: null,
    version: 1,
    embed: noEmbed,
  });
  expect(
    (
      await app.inject({ url: '/api/v1/settings/availability-widget', headers })
    ).json(),
  ).toEqual({
    ...configured,
    embedKey: '',
    embedKeyRevokedAt: null,
    version: 1,
    embed: noEmbed,
  });
  // The change is audited.
  expect(
    (
      await pool.query(
        "SELECT action FROM audit_events WHERE tenant_id=$1 AND action='availability.widget_settings_updated'",
        [tenantId],
      )
    ).rowCount,
  ).toBe(1);
  // A stale version conflicts instead of overwriting.
  expect(
    (
      await app.inject({
        method: 'PUT',
        url: '/api/v1/settings/availability-widget',
        headers: { ...headers, ...csrf },
        payload: { ...configured, mode: 'month', version: 0 },
      })
    ).statusCode,
  ).toBe(409);
});

test('unsafe CSS, HTML and domain values are refused before anything is stored', async () => {
  const { headers, csrf } = await signedIn();
  const current = (
    await app.inject({ url: '/api/v1/settings/availability-widget', headers })
  ).json() as { version: number };
  const base = { ...defaults, version: current.version };
  const invalid = [
    // AVAIL-06: the inquiry page is a plain https address.
    { ...base, inquiryUrl: 'javascript:alert(1)' },
    { ...base, inquiryUrl: 'http://fotobox-beispiel.invalid' },
    { ...base, inquiryUrl: 'https://x.invalid/"><script>' },
    // WIDGET-02: the configurator is an anchor or an https address.
    { ...base, configuratorUrl: 'javascript:alert(1)' },
    { ...base, configuratorUrl: '#"><script>' },
    { ...base, theme: 'neon' },
    { ...base, style: { ...base.style, accent: 'red' } },
    { ...base, style: { ...base.style, accentTo: '#fff' } },
    { ...base, style: { ...base.style, buttonRadius: 99 } },
    // Colours must be hex or empty - no CSS fragments.
    { ...base, style: { ...base.style, background: 'red; } body {' } },
    {
      ...base,
      levels: { ...base.levels, booked: { label: 'x', color: '#12345' } },
    },
    // Labels stay plain text - no HTML, no newlines.
    {
      ...base,
      levels: {
        ...base.levels,
        available: { label: '<b>Frei</b>', color: '' },
      },
    },
    {
      ...base,
      levels: { ...base.levels, available: { label: '', color: '' } },
    },
    {
      ...base,
      levels: {
        ...base.levels,
        available: { label: 'a'.repeat(61), color: '' },
      },
    },
    // The font stack cannot carry CSS syntax.
    { ...base, style: { ...base.style, fontFamily: 'Arial; color: red' } },
    // Closed enums for the presentation variants.
    { ...base, mode: 'year' },
    { ...base, design: 'huge' },
    { ...base, arrows: { shape: 'sideways', frame: 'none' } },
    { ...base, arrows: { shape: 'arrow', frame: 'star' } },
    { ...base, legend: { visible: true, placement: 'middle' } },
    // Ranges for the pixel values.
    { ...base, style: { ...base.style, fontSize: 11 } },
    { ...base, style: { ...base.style, radius: 41 } },
    { ...base, style: { ...base.style, padding: 65 } },
    // Domains are lowercase hostnames only - no scheme, path or HTML.
    { ...base, allowedDomains: ['https://fotobox-beispiel.de'] },
    { ...base, allowedDomains: ['Fotobox-Beispiel.de'] },
    { ...base, allowedDomains: ['fotobox <b>beispiel</b>.de'] },
    { ...base, allowedDomains: [''] },
  ];
  for (const payload of invalid)
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/api/v1/settings/availability-widget',
          headers: { ...headers, ...csrf },
          payload,
        })
      ).statusCode,
    ).toBe(400);
  // The refused writes stored nothing: the version did not move.
  expect(
    (
      await app.inject({ url: '/api/v1/settings/availability-widget', headers })
    ).json(),
  ).toMatchObject({ version: current.version });
});

test('the embed key rotates and revokes without secrets and with versioning', async () => {
  const { headers, csrf } = await signedIn();
  // The earlier tests in this file moved the version; start from the current.
  const start = (
    await app.inject({ url: '/api/v1/settings/availability-widget', headers })
  ).json() as { version: number };
  // Rotate: a fresh, public identifier appears and is not revoked.
  const rotated = await app.inject({
    method: 'POST',
    url: '/api/v1/settings/availability-widget/embed-key',
    headers: { ...headers, ...csrf },
    payload: { action: 'rotate', version: start.version },
  });
  expect(rotated.statusCode).toBe(200);
  const first = rotated.json() as {
    embedKey: string;
    embedKeyRevokedAt: string | null;
    version: number;
  };
  expect(first.embedKey).toMatch(/^akw_[a-z0-9]{16}$/);
  expect(first.embedKeyRevokedAt).toBeNull();
  expect(first.version).toBe(start.version + 1);
  expect(
    (
      await pool.query(
        "SELECT action FROM audit_events WHERE tenant_id=$1 AND action='availability.widget_key_rotated'",
        [tenantId],
      )
    ).rowCount,
  ).toBe(1);
  // Revoke: the current key is flagged, the document stays untouched.
  const revoked = await app.inject({
    method: 'POST',
    url: '/api/v1/settings/availability-widget/embed-key',
    headers: { ...headers, ...csrf },
    payload: { action: 'revoke', version: start.version + 1 },
  });
  expect(revoked.statusCode).toBe(200);
  const second = revoked.json() as {
    embedKey: string;
    embedKeyRevokedAt: string | null;
    version: number;
  };
  expect(second.embedKey).toBe(first.embedKey);
  expect(second.embedKeyRevokedAt).toBeTruthy();
  expect(second.version).toBe(start.version + 2);
  expect(
    (
      await pool.query(
        "SELECT action FROM audit_events WHERE tenant_id=$1 AND action='availability.widget_key_revoked'",
        [tenantId],
      )
    ).rowCount,
  ).toBe(1);
  // A stale version conflicts; an unknown action is refused.
  expect(
    (
      await app.inject({
        method: 'POST',
        url: '/api/v1/settings/availability-widget/embed-key',
        headers: { ...headers, ...csrf },
        payload: { action: 'rotate', version: 0 },
      })
    ).statusCode,
  ).toBe(409);
  expect(
    (
      await app.inject({
        method: 'POST',
        url: '/api/v1/settings/availability-widget/embed-key',
        headers: { ...headers, ...csrf },
        payload: { action: 'delete', version: start.version + 2 },
      })
    ).statusCode,
  ).toBe(400);
  // Rotating again replaces the key and lifts the revocation.
  const third = await app.inject({
    method: 'POST',
    url: '/api/v1/settings/availability-widget/embed-key',
    headers: { ...headers, ...csrf },
    payload: { action: 'rotate', version: start.version + 2 },
  });
  const fresh = third.json() as {
    embedKey: string;
    embedKeyRevokedAt: string | null;
  };
  expect(fresh.embedKey).not.toBe(first.embedKey);
  expect(fresh.embedKeyRevokedAt).toBeNull();
});

test('a foreign tenant keeps its own row and non-administrators are refused', async () => {
  await pool.query(
    "INSERT INTO availability_widget_settings(tenant_id,settings,embed_key,version) VALUES($1,$2::jsonb,'akw_0000000000000000',1)",
    [otherTenantId, JSON.stringify({ ...defaults, mode: 'compact' })],
  );
  const { headers, csrf } = await signedIn();
  // The earlier tests moved this tenant's version; save against the current.
  const current = (
    await app.inject({ url: '/api/v1/settings/availability-widget', headers })
  ).json() as { version: number };
  expect(
    (
      await app.inject({
        method: 'PUT',
        url: '/api/v1/settings/availability-widget',
        headers: { ...headers, ...csrf },
        payload: { ...defaults, design: 'solid', version: current.version },
      })
    ).statusCode,
  ).toBe(200);
  expect(
    (
      await pool.query(
        'SELECT settings FROM availability_widget_settings WHERE tenant_id=$1',
        [otherTenantId],
      )
    ).rows[0],
  ).toEqual({ settings: { ...defaults, mode: 'compact' } });

  // A session without an administrator account gets 403 on read and write.
  const forbidden = Fastify();
  forbidden.decorateRequest('authSession', null);
  forbidden.addHook('onRequest', async (request) => {
    request.authSession = { userId: randomUUID(), email };
  });
  registerAvailabilityWidgetRoutes(forbidden, pool, tenantId);
  expect(
    (await forbidden.inject('/api/v1/settings/availability-widget')).statusCode,
  ).toBe(403);
  expect(
    (
      await forbidden.inject({
        method: 'PUT',
        url: '/api/v1/settings/availability-widget',
        payload: { ...defaults, version: 1 },
      })
    ).statusCode,
  ).toBe(403);
  expect(
    (
      await forbidden.inject({
        method: 'POST',
        url: '/api/v1/settings/availability-widget/embed-key',
        payload: { action: 'rotate', version: 1 },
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
  registerAvailabilityWidgetRoutes(failing, pool, 'invalid-tenant');
  expect(
    (await failing.inject('/api/v1/settings/availability-widget')).statusCode,
  ).toBe(500);
  await failing.close();
});

test('the embed addresses answer from the deployment configuration', async () => {
  // C033.1: a second app instance carries the deployment addresses; they ride
  // along with every settings response so the Code area can render them.
  const embed = {
    gatewayOrigin: 'https://gateway.example.invalid',
    scriptUrl:
      'https://www.example.invalid/availability-widget/availability-widget.js',
  };
  const configured = Fastify();
  await registerAuth(configured, pool, config);
  registerAvailabilityWidgetRoutes(configured, pool, tenantId, { embed });
  const login = await configured.inject({
    method: 'POST',
    url: '/auth/login',
    headers: { origin: config.origin },
    payload: { identifier: 'fictional.widget', password },
  });
  const cookie = login.cookies[0]!;
  const headers = {
    cookie: `${cookie.name}=${cookie.value}`,
    origin: config.origin,
  };
  expect(
    (
      await configured.inject({
        url: '/api/v1/settings/availability-widget',
        headers,
      })
    ).json(),
  ).toMatchObject({ embed });
  const csrf = {
    'x-csrf-token': (
      await configured.inject({ url: '/auth/me', headers })
    ).json().csrfToken,
  };
  // Reads move the shared row's version only through writes; save against
  // the current one and check the response carries the addresses back.
  const current = (
    await configured.inject({
      url: '/api/v1/settings/availability-widget',
      headers,
    })
  ).json() as { version: number };
  const saved = await configured.inject({
    method: 'PUT',
    url: '/api/v1/settings/availability-widget',
    headers: { ...headers, ...csrf },
    payload: { ...defaults, design: 'solid', version: current.version },
  });
  expect(saved.statusCode).toBe(200);
  expect(saved.json()).toMatchObject({ embed });
  await configured.close();
});

test('WIDGET-02: a document from before keeps its own words and gains the defaults', async () => {
  const { headers } = await signedIn();
  const style: Record<string, unknown> = { ...defaults.style, radius: 4 };
  for (const added of [
    'accent',
    'accentTo',
    'secondary',
    'buttonRadius',
    'frame',
  ])
    delete style[added];
  const old = {
    ...defaults,
    theme: undefined,
    configuratorUrl: undefined,
    style,
    levels: {
      ...defaults.levels,
      available: { label: 'Verfügbar', color: '#166534' },
      booked: { label: 'Leider voll', color: '' },
    },
  };
  await pool.query(
    'UPDATE availability_widget_settings SET settings=$2 WHERE tenant_id=$1',
    [tenantId, JSON.stringify(old)],
  );
  await pool.query(
    await readFile(
      new URL(
        '../../packages/core/migrations/0153_availability_widget_wording.sql',
        import.meta.url,
      ),
      'utf8',
    ),
  );
  expect(
    (
      await app.inject({ url: '/api/v1/settings/availability-widget', headers })
    ).json(),
  ).toMatchObject({
    theme: 'light',
    configuratorUrl: '#konfigurator',
    style: { radius: 4, accent: '', buttonRadius: 10, frame: true },
    levels: {
      available: { label: 'Mehrere Fotoboxen verfügbar', color: '#166534' },
      booked: { label: 'Leider voll' },
    },
  });
});
