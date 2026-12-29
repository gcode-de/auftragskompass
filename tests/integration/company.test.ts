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
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { localStorageAdapter } from '../../packages/core/src/storage.js';
import { registerCompanyRoutes } from '../../packages/core/src/company.js';
import { registerDocumentLayoutRoutes } from '../../packages/core/src/document-layouts.js';
import { mailPlaceholderValues } from '../../packages/core/src/mail-content.js';
import { loadMailValueSources } from '../../packages/core/src/mail.js';

// COMPANY-01: the business is entered once; synthetic data only.
const tenantId = randomUUID(),
  otherTenantId = randomUUID(),
  email = 'company.owner@example.invalid',
  password = 'Fictional password 123!';
const config = {
  mode: 'password' as const,
  origin: 'https://admin.example.invalid',
  tenantId,
};
let container: StartedPostgreSqlContainer,
  pool: Pool,
  app: FastifyInstance,
  storeRoot: string,
  store: ReturnType<typeof localStorageAdapter>;

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  await bootstrapAccess(
    pool,
    tenantId,
    email,
    'Fictional template business',
    'Europe/Berlin',
  );
  await bootstrapAccess(
    pool,
    otherTenantId,
    'other.mail.owner@example.invalid',
    'Fictional other tenant',
    'Europe/Berlin',
  );
  await bootstrapPassword(
    pool,
    tenantId,
    email,
    'fictional.mail.owner',
    () => password,
  );
  await bootstrapPassword(
    pool,
    otherTenantId,
    'other.mail.owner@example.invalid',
    'fictional.other.mail.owner',
    () => password,
  );
  storeRoot = mkdtempSync(join(tmpdir(), 'ak-company-'));
  store = localStorageAdapter({ root: storeRoot });
  app = Fastify();
  await registerAuth(app, pool, config);
  registerCompanyRoutes(app, pool, tenantId);
  registerDocumentLayoutRoutes(app, pool, tenantId, store, async () =>
    Buffer.from('%PDF-1.4 synthetic'),
  );
}, 120000);

afterAll(async () => {
  await app?.close();
  await pool?.end();
  await container?.stop();
  if (storeRoot) rmSync(storeRoot, { recursive: true, force: true });
});

async function signedIn() {
  const login = await app.inject({
    method: 'POST',
    url: '/auth/login',
    headers: { origin: config.origin },
    payload: { identifier: 'fictional.mail.owner', password },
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

test('the business is stored once and reaches documents and mails', async () => {
  const signed = await signedIn(),
    headers = { ...signed.headers, ...signed.csrf };
  const get = async (url: string) => app.inject({ url, headers }),
    put = (payload: Record<string, unknown>, url = '/api/v1/company') =>
      app.inject({ method: 'PUT', url, headers, payload });
  const values = async () =>
    mailPlaceholderValues(
      await loadMailValueSources(pool, tenantId, '', {
        id: null,
        grossMinor: 0,
        contactId: null,
        eventId: null,
      }),
    );
  expect((await app.inject({ url: '/api/v1/company' })).statusCode).toBe(401);
  const empty = (await get('/api/v1/company')).json();
  expect(empty).toMatchObject({ name: '', mailAddress: '', version: 0 });
  expect(await values()).toEqual({});
  const { mailAddress: _unused, ...input } = {
    ...empty,
    name: ' Fiktive Fotobox ',
    street: 'Fiktivweg 1',
    postalCode: '00000',
    city: 'Fiktivstadt',
    phone: '+49 000 1234',
    websiteUrl: 'https://example.invalid',
    reviewUrl: 'https://example.invalid/bewerten',
    taxNumber: 'DE000000000',
    bankAccount: 'Fiktivbank\nIBAN DE00 0000',
  };
  expect(_unused).toBe('');
  for (const wrong of [
    { name: ' ' },
    { phone: 'abends' },
    { email: 'fictional@invalid' },
    { websiteUrl: 'http://example.invalid' },
    { bankAccount: 'x'.repeat(49) },
  ])
    expect((await put({ ...input, ...wrong })).statusCode).toBe(400);
  // The first save creates the document layout with its neutral values.
  const saved = await put(input);
  expect(saved.statusCode).toBe(200);
  expect(saved.json()).toMatchObject({ name: 'Fiktive Fotobox', version: 1 });
  const layout = (await get('/api/v1/document-layout')).json();
  expect(layout).toMatchObject({
    senderName: 'Fiktive Fotobox',
    senderCity: 'Fiktivstadt',
    taxNumber: 'DE000000000',
    bankAccount: 'Fiktivbank\nIBAN DE00 0000',
    primaryColor: '#2f6f4f',
    version: 1,
  });
  // An address of its own goes before the one of the mail account.
  expect(await values()).toEqual({
    companyName: 'Fiktive Fotobox',
    companyPhone: '+49 000 1234',
    companyWebsite: 'https://example.invalid',
    reviewLink: 'https://example.invalid/bewerten',
  });
  // A change of the layout moves the shared version; a stale page conflicts.
  await pool.query(
    `UPDATE document_layouts SET primary_color = '#123456', version = version + 1
      WHERE tenant_id = $1`,
    [tenantId],
  );
  expect((await put({ ...input, version: 1 })).json()).toEqual({
    error: 'conflict',
  });
  const next = await put({
    ...input,
    email: 'hallo@example.invalid',
    taxNumber: '',
    version: 2,
  });
  expect(next.json()).toMatchObject({ version: 3, taxNumber: '' });
  expect((await get('/api/v1/document-layout')).json()).toMatchObject({
    primaryColor: '#123456',
    taxNumber: null,
  });
  expect((await values()).companyEmail).toBe('hallo@example.invalid');
});
