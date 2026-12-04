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
import {
  defaultInquiryFormSettings,
  registerInquiryFormRoutes,
} from '../../packages/core/src/inquiry-forms.js';

// FORM-01: the managed contact forms and their settings.
const tenantId = randomUUID(),
  otherTenant = randomUUID(),
  email = 'forms.owner@example.invalid',
  password = 'Fictional password 123!';
const config = {
  mode: 'password' as const,
  origin: 'https://admin.example.invalid',
  tenantId,
};
let container: StartedPostgreSqlContainer, pool: Pool, app: FastifyInstance;
let headers: Record<string, string>;
beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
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
    'fictional.forms',
    () => password,
  );
  app = Fastify();
  await registerAuth(app, pool, config);
  registerInquiryFormRoutes(app, pool, tenantId);
  const logged = await app.inject({
    method: 'POST',
    url: '/auth/login',
    headers: { origin: config.origin },
    payload: { identifier: 'fictional.forms', password },
  });
  const cookie = logged.cookies[0]!;
  const session = {
    cookie: `${cookie.name}=${cookie.value}`,
    origin: config.origin,
  };
  const me = await app.inject({ url: '/auth/me', headers: session });
  headers = { ...session, 'x-csrf-token': me.json().csrfToken };
});
afterAll(async () => {
  await app?.close();
  await pool?.end();
  await container?.stop();
});

type Summary = {
  id: string;
  publicId: string;
  name: string;
  createdAt: string;
  submissions: number;
};
const list = async () =>
  (
    await app.inject({ url: '/api/v1/inquiry-forms', headers })
  ).json() as Summary[];
const settings = structuredClone(defaultInquiryFormSettings);

test('the existing website form becomes the first managed form, once per tenant', async () => {
  expect((await app.inject({ url: '/api/v1/inquiry-forms' })).statusCode).toBe(
    401,
  );
  const [first, again] = [await list(), await list()];
  expect(again).toEqual(first);
  expect(first).toEqual([
    {
      id: expect.any(String),
      publicId: 'fotobox-bw-main',
      name: 'Website-Anfrage',
      createdAt: expect.any(String),
      submissions: 0,
    },
  ]);
  const { rows } = await pool.query(
    "SELECT count(*)::int AS n FROM audit_events WHERE tenant_id=$1 AND action='inquiry_form.created'",
    [tenantId],
  );
  expect(rows[0].n).toBe(1);
  const form = await app.inject({
    url: `/api/v1/inquiry-forms/${first[0]!.id}`,
    headers,
  });
  expect(form.json()).toMatchObject({
    publicId: 'fotobox-bw-main',
    domain: 'https://fotobox-bw.de',
    settings: defaultInquiryFormSettings,
    version: 1,
  });
  expect(
    (form.json() as { fields: { name: string; required: boolean }[] }).fields,
  ).toHaveLength(8);
  // Another tenant's form shares the public id but is never visible here.
  const { rows: foreign } = await pool.query(
    `INSERT INTO inquiry_forms (tenant_id, public_id, name, domain, settings)
     VALUES ($1, 'fotobox-bw-main', 'Fremd', 'https://other.example.invalid', '{}')
     RETURNING id`,
    [otherTenant],
  );
  expect(
    (
      await app.inject({
        url: `/api/v1/inquiry-forms/${foreign[0].id}`,
        headers,
      })
    ).statusCode,
  ).toBe(404);
  expect(await list()).toEqual(first);
  expect(
    (await app.inject({ url: `/api/v1/inquiry-forms/${first[0]!.id}` }))
      .statusCode,
  ).toBe(401);
});

test('an administrator saves texts and styles; stale, unsafe and incomplete values are refused', async () => {
  const [form] = await list();
  const url = `/api/v1/inquiry-forms/${form!.id}`;
  const changed = structuredClone(settings);
  changed.submitLabel = 'Jetzt anfragen';
  changed.thankYouText = 'Danke! Wir melden uns.';
  changed.thankYouUrl = 'https://fotobox.example.invalid/danke/';
  changed.style.fontFamily = 'Lato, "Open Sans", sans-serif';
  changed.style.button = {
    align: 'center',
    radius: 8,
    background: '#7B2FF7',
    textColor: '#ffffff',
    hoverColor: '',
  };
  const saved = await app.inject({
    method: 'PUT',
    url,
    headers,
    payload: {
      name: ' Hochzeit ',
      domain: 'https://fotobox.example.invalid/',
      settings: changed,
      version: 1,
    },
  });
  expect(saved.statusCode).toBe(200);
  expect(saved.json()).toMatchObject({
    name: 'Hochzeit',
    domain: 'https://fotobox.example.invalid',
    settings: changed,
    version: 2,
  });
  expect((await list())[0]!.name).toBe('Hochzeit');
  const payload = (patch: Record<string, unknown>) => ({
    name: 'Hochzeit',
    domain: 'https://fotobox.example.invalid',
    settings: changed,
    version: 2,
    ...patch,
  });
  const stale = await app.inject({
    method: 'PUT',
    url,
    headers,
    payload: payload({ version: 1 }),
  });
  expect([stale.statusCode, stale.json()]).toEqual([
    409,
    { error: 'conflict' },
  ]);
  for (const bad of [
    { domain: 'http://fotobox.example.invalid' },
    { domain: 'https://fotobox.example.invalid/pfad' },
    { name: '   ' },
    { settings: { ...changed, thankYouUrl: 'javascript:alert(1)' } },
    { settings: { ...changed, submitLabel: '' } },
    {
      settings: {
        ...changed,
        style: {
          ...changed.style,
          form: { ...changed.style.form, background: 'red' },
        },
      },
    },
    {
      settings: {
        ...changed,
        style: { ...changed.style, fontFamily: 'x;}body{display:none' },
      },
    },
    { settings: { ...changed, style: { ...changed.style, fontSize: 40 } } },
  ]) {
    const refused = await app.inject({
      method: 'PUT',
      url,
      headers,
      payload: payload(bad),
    });
    expect(refused.statusCode, JSON.stringify(bad)).toBe(400);
  }
  const missing = await app.inject({
    method: 'PUT',
    url: '/api/v1/inquiry-forms/00000000-0000-4000-8000-000000000000',
    headers,
    payload: payload({}),
  });
  expect(missing.statusCode).toBe(404);
  const withoutCsrf = await app.inject({
    method: 'PUT',
    url,
    headers: { cookie: headers.cookie!, origin: config.origin },
    payload: payload({}),
  });
  expect(withoutCsrf.statusCode).toBe(403);
  const { rows } = await pool.query(
    "SELECT count(*)::int AS n FROM audit_events WHERE tenant_id=$1 AND action='inquiry_form.updated'",
    [tenantId],
  );
  expect(rows[0].n).toBe(1);
});
