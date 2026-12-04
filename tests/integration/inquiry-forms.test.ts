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

test('FORM-03: the layout keeps the intake fields; older settings read with the default layout', async () => {
  const [form] = await list();
  const url = `/api/v1/inquiry-forms/${form!.id}`;
  const current = (await app.inject({ url, headers })).json() as {
    version: number;
    settings: typeof settings;
  };
  const layout = structuredClone(defaultInquiryFormSettings.layout!);
  const put = (next: unknown) =>
    app.inject({
      method: 'PUT',
      url,
      headers,
      payload: {
        name: 'Hochzeit',
        domain: 'https://fotobox.example.invalid',
        settings: { ...current.settings, layout: next },
        version: current.version,
      },
    });
  const field = (name: string) =>
    layout.find((item) => item.kind === 'field' && item.name === name)!;
  for (const [bad, status] of [
    // The intake needs the e-mail; it cannot be removed or made optional.
    [layout.filter((item) => item !== field('email')), 400],
    [
      layout.map((item) =>
        item === field('email') ? { ...item, required: false } : item,
      ),
      400,
    ],
    // A field appears once; texts and fields keep their own properties.
    [[...layout, field('phone')], 400],
    [
      [
        ...layout,
        { kind: 'heading', text: 'Titel', width: 'full', name: 'phone' },
      ],
      400,
    ],
    [
      [...layout, { kind: 'field', name: 'phone', label: 'x', width: 'full' }],
      400,
    ],
    [[...layout, { kind: 'paragraph', text: '   ', width: 'full' }], 400],
    [
      [
        ...layout,
        {
          kind: 'field',
          name: 'website',
          label: 'x',
          placeholder: '',
          required: false,
          width: 'full',
        },
      ],
      400,
    ],
    // Thirty elements of long text exceed the stored settings' size.
    [
      Array.from({ length: 30 }, (_, index) =>
        index < 4
          ? field(['firstName', 'lastName', 'email', 'eventDate'][index]!)
          : { kind: 'paragraph', text: 'ä'.repeat(400), width: 'full' },
      ),
      400,
    ],
  ] as const) {
    const response = await put(bad);
    expect(response.statusCode, JSON.stringify(bad).slice(-120)).toBe(status);
  }
  const trimmed = [
    { kind: 'heading', text: 'Über dich', width: 'full' },
    ...layout.filter(
      (item) => item.kind === 'field' && item.name !== 'location',
    ),
  ];
  const saved = await put(trimmed);
  expect(saved.statusCode).toBe(200);
  expect(saved.json().settings.layout).toEqual(trimmed);
  // Settings saved before FORM-03 have no layout and read with the default.
  await pool.query(
    "UPDATE inquiry_forms SET settings = settings - 'layout' WHERE id = $1",
    [form!.id],
  );
  expect((await app.inject({ url, headers })).json().settings.layout).toEqual(
    defaultInquiryFormSettings.layout,
  );
});

test('FORM-04: own fields need a unique key, fitting options and stay within ten', async () => {
  const [form] = await list();
  const url = `/api/v1/inquiry-forms/${form!.id}`;
  const current = (await app.inject({ url, headers })).json() as {
    version: number;
    settings: typeof settings;
  };
  const base = defaultInquiryFormSettings.layout!;
  const own = (key: string, patch: Record<string, unknown> = {}) => ({
    kind: 'custom',
    key,
    type: 'select',
    label: 'Hintergrund',
    options: ['Weiß', 'Gold'],
    placeholder: '',
    required: false,
    width: 'full',
    ...patch,
  });
  const put = (extra: unknown[]) =>
    app.inject({
      method: 'PUT',
      url,
      headers,
      payload: {
        name: 'Hochzeit',
        domain: 'https://fotobox.example.invalid',
        settings: { ...current.settings, layout: [...base, ...extra] },
        version: current.version,
      },
    });
  for (const bad of [
    [own('c_aaaaaaaa'), own('c_aaaaaaaa')],
    [own('c_aaaaaaaa', { options: [] })],
    [own('c_aaaaaaaa', { type: 'checkbox' })],
    [own('c_aaaaaaaa', { options: ['Gold', 'Gold'] })],
    [own('C_AAAAAAAA')],
    [own('c_aaaaaaaa', { type: 'date' })],
    [own('c_aaaaaaaa', { text: 'x' })],
    [own('c_aaaaaaaa', { name: 'phone' })],
    [
      {
        kind: 'field',
        key: 'c_aaaaaaaa',
        name: 'phone',
        label: 'x',
        placeholder: '',
        required: false,
        width: 'full',
      },
    ],
    [{ kind: 'heading', text: 'x', width: 'full', options: [] }],
    Array.from({ length: 11 }, (_, index) =>
      own('c_' + String(index).padStart(8, 'a')),
    ),
  ])
    expect((await put(bad)).statusCode, JSON.stringify(bad).slice(0, 120)).toBe(
      400,
    );
  const fine = [
    own('c_aaaaaaaa'),
    own('c_bbbbbbbb', { type: 'checkbox', options: [] }),
    own('c_cccccccc', { type: 'multiselect' }),
    own('c_dddddddd', { type: 'text', options: [] }),
  ];
  const saved = await put(fine);
  expect(saved.statusCode).toBe(200);
  expect(saved.json().settings.layout.slice(-4)).toEqual(fine);
});
