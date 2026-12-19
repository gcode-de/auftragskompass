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
import type { InquiryFormItem } from '../../packages/core/src/inquiry-form-settings.js';

// DESIGN-66 (Nr. 31): the read-only changes endpoint compares the saved draft
// with the newest published revision, or with the standard form while nothing
// was published yet. It never publishes, delivers or writes anything else.
const tenantId = randomUUID(),
  otherTenant = randomUUID(),
  email = 'changes.owner@example.invalid',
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
    'fictional.changes',
    () => password,
  );
  app = Fastify();
  await registerAuth(app, pool, config);
  registerInquiryFormRoutes(app, pool, tenantId);
  const logged = await app.inject({
    method: 'POST',
    url: '/auth/login',
    headers: { origin: config.origin },
    payload: { identifier: 'fictional.changes', password },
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

type Changes = {
  published: boolean;
  revision: number | null;
  publishedAt: string | null;
  rows: {
    status: 'added' | 'removed' | 'changed';
    kind: 'field' | 'custom' | 'text';
    name?: string;
    label: string;
    changes: string[];
  }[];
};
type Form = {
  id: string;
  version: number;
  settings: typeof defaultInquiryFormSettings;
};
const changesOf = async (id: string) =>
  (
    await app.inject({
      url: `/api/v1/inquiry-forms/${id}/changes`,
      headers,
    })
  ).json() as Changes;

test('the changes endpoint answers the draft against the published revision', async () => {
  expect(
    (
      await app.inject({
        url: '/api/v1/inquiry-forms/00000000-0000-4000-8000-000000000000/changes',
      })
    ).statusCode,
  ).toBe(401);
  const [first] = (
    await app.inject({ url: '/api/v1/inquiry-forms', headers })
  ).json() as { id: string }[];
  // A foreign form stays invisible.
  const { rows: foreign } = await pool.query(
    `INSERT INTO inquiry_forms (tenant_id, public_id, name, domain, settings)
     VALUES ($1, 'fotobox-bw-main', 'Fremd', 'https://other.example.invalid', '{}')
     RETURNING id`,
    [otherTenant],
  );
  expect(
    (
      await app.inject({
        url: `/api/v1/inquiry-forms/${foreign[0].id}/changes`,
        headers,
      })
    ).statusCode,
  ).toBe(404);

  // Nothing published yet: the draft equals the standard form, so no row.
  const form = (
    await app.inject({
      url: `/api/v1/inquiry-forms/${first!.id}`,
      headers,
    })
  ).json() as Form;
  expect(await changesOf(first!.id)).toMatchObject({
    published: false,
    revision: null,
    publishedAt: null,
    rows: [],
  });

  // A saved draft that makes the phone number required names the field and
  // the change; locked fields stay required, so the flag must be changeable
  // only on an optional one.
  const draft = structuredClone(form.settings);
  draft.layout!.find(
    (item): item is Extract<InquiryFormItem, { kind: 'field' }> =>
      item.kind === 'field' && item.name === 'phone',
  )!.required = true;
  const saved = await app.inject({
    method: 'PUT',
    url: `/api/v1/inquiry-forms/${first!.id}`,
    headers,
    payload: {
      name: 'Website-Anfrage',
      domain: 'https://fotobox-bw.de',
      settings: draft,
      version: form.version,
    },
  });
  expect(saved.statusCode).toBe(200);
  const savedForm = saved.json() as Form;
  const changed = (await changesOf(first!.id)).rows;
  expect(changed).toEqual([
    {
      status: 'changed',
      kind: 'field',
      name: 'phone',
      label: 'Telefonnummer',
      changes: ['required'],
    },
  ]);

  // Publishing freezes the draft as the comparison baseline.
  const published = await app.inject({
    method: 'POST',
    url: `/api/v1/inquiry-forms/${first!.id}/publish`,
    headers,
    payload: { version: savedForm.version },
  });
  expect(published.statusCode).toBe(200);
  expect(await changesOf(first!.id)).toMatchObject({
    published: true,
    revision: 1,
    rows: [],
  });

  // A further draft change shows up against the published revision.
  const afterPublish = published.json() as Form;
  const next = structuredClone(afterPublish.settings);
  next.layout!.push({
    kind: 'custom',
    key: 'c_22222222',
    type: 'checkbox',
    label: 'Fiktive Zusatzoption',
    options: [],
    placeholder: '',
    required: false,
    width: 'full',
  });
  const saved2 = await app.inject({
    method: 'PUT',
    url: `/api/v1/inquiry-forms/${first!.id}`,
    headers,
    payload: {
      name: 'Website-Anfrage',
      domain: 'https://fotobox-bw.de',
      settings: next,
      version: afterPublish.version,
    },
  });
  expect(saved2.statusCode).toBe(200);
  const final = await changesOf(first!.id);
  expect(final.published).toBe(true);
  expect(final.rows).toEqual([
    {
      status: 'added',
      kind: 'custom',
      name: 'c_22222222',
      label: 'Fiktive Zusatzoption',
      changes: [],
    },
  ]);
  // The endpoint stayed read-only: no new revision, no audit entry beyond the
  // explicit publish act.
  const { rows: revisions } = await pool.query(
    'SELECT count(*)::int AS n FROM inquiry_form_publications WHERE tenant_id=$1',
    [tenantId],
  );
  expect(revisions[0].n).toBe(1);
});
