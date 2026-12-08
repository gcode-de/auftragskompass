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
import { registerContactRoutes } from '../../packages/core/src/contacts.js';
import {
  registerSalutationRoutes,
  salutationRepository,
} from '../../packages/core/src/salutation.js';

// SAL-01: synthetic tenant, synthetic contacts (@example.invalid).
const tenantId = randomUUID(),
  email = 'salutation.owner@example.invalid',
  password = 'Fictional password 123!';
const config = {
  mode: 'password' as const,
  origin: 'https://admin.example.invalid',
  tenantId,
};
let container: StartedPostgreSqlContainer,
  pool: Pool,
  app: FastifyInstance,
  actorId: string;

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  await bootstrapAccess(
    pool,
    tenantId,
    email,
    'Fictional salutation business',
    'Europe/Berlin',
  );
  await bootstrapPassword(
    pool,
    tenantId,
    email,
    'fictional.salutation.owner',
    () => password,
  );
  actorId = (
    await pool.query<{ user_id: string }>(
      'SELECT user_id FROM allowed_accounts WHERE tenant_id=$1',
      [tenantId],
    )
  ).rows[0]!.user_id;
  app = Fastify();
  await registerAuth(app, pool, config);
  registerSalutationRoutes(app, pool, tenantId);
  registerContactRoutes(app, pool, tenantId);
}, 120000);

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
    payload: { identifier: 'fictional.salutation.owner', password },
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

test('the settings start with defaults, save with versions and refuse empty text', async () => {
  const { headers, csrf } = await signedIn();
  expect(
    (await app.inject({ url: '/api/v1/settings/salutation' })).statusCode,
  ).toBe(401);
  const initial = await app.inject({
    url: '/api/v1/settings/salutation',
    headers,
  });
  expect(initial.json()).toEqual({
    greetingFormal: 'Hallo',
    greetingInformal: 'Hallo',
    closingFormal: 'Mit freundlichen Grüßen',
    closingInformal: 'Viele Grüße',
    version: 0,
  });
  const put = (payload: Record<string, unknown>) =>
    app.inject({
      method: 'PUT',
      url: '/api/v1/settings/salutation',
      headers: { ...headers, ...csrf },
      payload,
    });
  const input = {
    greetingFormal: '  Guten   Tag ',
    greetingInformal: 'Liebe/r',
    closingFormal: 'Mit freundlichen Grüßen \r\n Ihr Kai Fiktiv',
    closingInformal: 'Viele Grüße\n\n\n\nDein Kai',
  };
  const saved = await put({ ...input, version: 0 });
  expect(saved.statusCode).toBe(200);
  expect(saved.json()).toEqual({
    greetingFormal: 'Guten Tag',
    greetingInformal: 'Liebe/r',
    closingFormal: 'Mit freundlichen Grüßen\nIhr Kai Fiktiv',
    closingInformal: 'Viele Grüße\n\nDein Kai',
    version: 1,
  });
  // A second "first save" and a stale version are conflicts.
  expect((await put({ ...input, version: 0 })).statusCode).toBe(409);
  expect((await put({ ...input, version: 7 })).statusCode).toBe(409);
  expect(
    (await put({ ...input, greetingFormal: '   ', version: 1 })).statusCode,
  ).toBe(400);
  expect(
    (await put({ ...input, closingInformal: 'x'.repeat(301), version: 1 }))
      .statusCode,
  ).toBe(400);
  const updated = await put({ ...input, greetingFormal: 'Hallo', version: 1 });
  expect(updated.json()).toMatchObject({ greetingFormal: 'Hallo', version: 2 });
  const audit = await pool.query(
    "SELECT count(*)::int AS n FROM audit_events WHERE tenant_id=$1 AND action='mail.salutation_saved'",
    [tenantId],
  );
  expect(audit.rows[0].n).toBe(2);
  // Only an administrator of the tenant reads or writes the words.
  await expect(
    salutationRepository(pool, tenantId).get(randomUUID()),
  ).rejects.toThrow();
  await expect(
    salutationRepository(pool, tenantId).save(randomUUID(), {
      ...input,
      version: 2,
    }),
  ).rejects.toThrow();
  expect(await salutationRepository(pool, tenantId).get(actorId)).toMatchObject(
    { version: 2 },
  );
});

test('contacts store Anrede, Ansprache and an own greeting line', async () => {
  const { headers, csrf } = await signedIn();
  const base = {
    kind: 'private',
    name: 'Kai Fiktiv',
    firstName: 'Kai',
    contactPerson: '',
    street: '',
    postalCode: '',
    city: '',
    country: 'DE',
    email: 'kai.fiktiv@example.invalid',
    phone: '',
    mobile: '',
    state: 'active',
  };
  // An old client without the fields gets the defaults.
  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/contacts',
    headers: { ...headers, ...csrf },
    payload: base,
  });
  expect(created.statusCode).toBe(201);
  expect(created.json()).toMatchObject({
    salutation: '',
    addressForm: 'formal',
    greeting: '',
  });
  const id = created.json().id as string;
  const updated = await app.inject({
    method: 'PUT',
    url: '/api/v1/contacts/' + id,
    headers: { ...headers, ...csrf },
    payload: {
      ...base,
      salutation: 'mr',
      addressForm: 'informal',
      greeting: '  Moin   Kai ',
      version: 1,
    },
  });
  expect(updated.json()).toMatchObject({
    salutation: 'mr',
    addressForm: 'informal',
    greeting: 'Moin Kai',
    version: 2,
  });
  // Omitting the fields keeps them.
  const kept = await app.inject({
    method: 'PUT',
    url: '/api/v1/contacts/' + id,
    headers: { ...headers, ...csrf },
    payload: { ...base, version: 2 },
  });
  expect(kept.json()).toMatchObject({
    salutation: 'mr',
    addressForm: 'informal',
    greeting: 'Moin Kai',
  });
  const invalid = await app.inject({
    method: 'PUT',
    url: '/api/v1/contacts/' + id,
    headers: { ...headers, ...csrf },
    payload: { ...base, salutation: 'divers', version: 3 },
  });
  expect(invalid.statusCode).toBe(400);
});
