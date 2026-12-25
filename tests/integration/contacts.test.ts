import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../packages/core/src/identity.js';
import {
  bootstrapAccess,
  accessRepository,
} from '../../packages/core/src/access.js';
import {
  contactRepository,
  registerContactRoutes,
} from '../../packages/core/src/contacts.js';
import {
  createHealthServer,
  loadRuntimeConfig,
} from '../../packages/core/src/runtime.js';
import { registerAuth, digest } from '../../packages/core/src/auth.js';
import { syntheticGoogle } from '../helpers/oidc.js';
let container: StartedPostgreSqlContainer;
let pool: Pool;
const tenantId = randomUUID();
let actorId: string;
const input = {
  kind: 'company' as const,
  name: 'Synthetic Company',
  contactPerson: 'Fictional contact',
  street: 'Synthetic street',
  postalCode: '00000',
  city: 'Fictional city',
  country: 'DE',
  email: ' Synthetic@Example.Invalid ',
  phone: '030 000000',
  mobile: '',
  state: 'active' as const,
};
beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  await bootstrapAccess(
    pool,
    tenantId,
    'contacts@example.invalid',
    'Synthetic contacts',
    'Europe/Berlin',
  );
  await accessRepository(pool, tenantId).issueSession(
    { subject: 'contacts', email: 'contacts@example.invalid' },
    digest('synthetic-contacts'),
  );
  actorId = (await accessRepository(pool, tenantId).list())[0]!.userId!;
});
afterAll(async () => {
  await pool?.end();
  await container?.stop();
});
test('contacts normalize, suggest duplicates across phone fields and keep archive references', async () => {
  const repo = contactRepository(pool, tenantId);
  const row = await repo.save(actorId, input);
  expect(row.email).toBe('synthetic@example.invalid');
  expect(
    await repo.duplicates({
      email: 'SYNTHETIC@example.invalid',
      phone: '',
      mobile: '',
      country: 'DE',
    }),
  ).toHaveLength(1);
  expect(
    await repo.duplicates({
      ...input,
      email: '',
      phone: '',
      mobile: '+49 (0)30 000000',
    }),
  ).toHaveLength(1);
  expect(
    await repo.duplicates({ ...input, email: '', phone: '', mobile: '' }),
  ).toEqual([]);
  expect(await repo.duplicates(input, row.id)).toEqual([]);
  expect(await repo.list('Synthetic')).toHaveLength(1);
  expect(await repo.list('%')).toEqual([]);
  expect(await repo.list('absent')).toEqual([]);
  await pool.query(
    'CREATE TABLE synthetic_contact_history(tenant_id uuid, contact_id uuid, FOREIGN KEY(tenant_id,contact_id) REFERENCES contacts(tenant_id,id))',
  );
  await pool.query('INSERT INTO synthetic_contact_history VALUES($1,$2)', [
    tenantId,
    row.id,
  ]);
  await repo.save(actorId, { ...input, state: 'archived' }, row.id, 1);
  expect((await repo.list())[0]!.state).toBe('archived');
  await expect(repo.save(actorId, input, row.id, 1)).rejects.toThrow(
    'conflict',
  );
  await expect(repo.save(actorId, input, randomUUID(), 1)).rejects.toThrow(
    'not_found',
  );
  await expect(repo.save(randomUUID(), input)).rejects.toThrow('forbidden');
  expect(await contactRepository(pool, randomUUID()).list()).toEqual([]);
  expect(await contactRepository(pool, randomUUID()).duplicates(input)).toEqual(
    [],
  );
  await expect(
    pool.query('DELETE FROM contacts WHERE tenant_id=$1 AND id=$2', [
      tenantId,
      row.id,
    ]),
  ).rejects.toMatchObject({ code: '23503' });
});
test('the contact first name is its own structured field and never guessed', async () => {
  const repo = contactRepository(pool, tenantId);
  // Distinct addresses and no phones keep the duplicate suggestions of the
  // other tests untouched.
  const distinct = {
    ...input,
    phone: '',
    mobile: '',
  };
  // A legacy write without the field keeps working and stores no guessed name.
  const legacy = await repo.save(actorId, {
    ...distinct,
    name: 'Legacy Names',
    email: 'legacy-names@example.invalid',
  });
  expect(legacy.firstName).toBe('');
  const named = await repo.save(actorId, {
    ...distinct,
    name: 'First Name Holder',
    email: 'erika-first-name@example.invalid',
    firstName: ' Erika ',
  });
  expect(named.firstName).toBe('Erika');
  // An update without the field keeps the stored one; only an explicit value
  // changes it (H034 keep-on-absent pattern).
  const kept = await repo.save(
    actorId,
    {
      ...distinct,
      name: 'First Name Holder',
      email: 'erika-first-name@example.invalid',
    },
    named.id,
    named.version,
  );
  expect(kept.firstName).toBe('Erika');
  const cleared = await repo.save(
    actorId,
    {
      ...distinct,
      name: 'First Name Holder',
      email: 'erika-first-name@example.invalid',
      firstName: '',
    },
    kept.id,
    kept.version,
  );
  expect(cleared.firstName).toBe('');
});
test('the directory names the next live event of a contact and nothing else', async () => {
  const repo = contactRepository(pool, tenantId);
  const contact = await repo.save(actorId, {
    ...input,
    name: 'Directory Holder',
    email: 'directory@example.invalid',
    phone: '',
  });
  const add = async (
    name: string,
    days: number | null,
    status = 'inquiry',
    deleted = false,
  ) => {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO events(tenant_id,id,name,status,source,time_zone,description,
        notes_html,event_date,deleted_at,deleted_by)
       VALUES($1,$2,$3,$4,'','Europe/Berlin','','',
        (now() AT TIME ZONE 'Europe/Berlin')::date + $5::int,
        CASE WHEN $6 THEN now() END, CASE WHEN $6 THEN $7::uuid END)`,
      [tenantId, id, name, status, days, deleted, actorId],
    );
    await pool.query("INSERT INTO event_contacts VALUES($1,$2,$3,'primary')", [
      tenantId,
      id,
      contact.id,
    ]);
    return id;
  };
  const next = async () =>
    (await repo.directory('Directory Holder'))[0]!.nextEvent;
  expect(await next()).toBeNull();
  await add('Synthetic past', -1);
  await add('Synthetic undated', null);
  await add('Synthetic cancelled', 1, 'cancelled');
  await add('Synthetic removed', 1, 'inquiry', true);
  expect(await next()).toBeNull();
  await add('Synthetic later', 20);
  const today = await add('Synthetic today', 0, 'option');
  expect(await next()).toMatchObject({
    id: today,
    name: 'Synthetic today',
    status: 'option',
  });
  expect(await repo.directory('no such contact')).toEqual([]);
  // Another tenant never sees the link.
  expect(await contactRepository(pool, randomUUID()).directory()).toEqual([]);
});
test('contact API authorizes reads, export and writes, validates and rolls back unaudited changes', async () => {
  const config = {
    origin: 'https://admin.example.invalid',
    tenantId,
    clientId: 'synthetic',
    clientSecret: 'synthetic',
  };
  const app = createHealthServer(
    loadRuntimeConfig(
      {
        AK_DB_HOST: 'synthetic',
        AK_DB_NAME: 'synthetic',
        AK_DB_USER: 'synthetic',
        AK_DB_PASSWORD_FILE: 'synthetic',
        AK_LOG_LEVEL: 'silent',
      },
      () => 'synthetic-long-secret',
    ),
    { database: async () => true, worker: async () => true },
  );
  await registerAuth(
    app,
    pool,
    config,
    (await syntheticGoogle(config)).provider,
  );
  registerContactRoutes(app, pool, tenantId);
  const cookies = { '__Host-ak-session': 'synthetic-contacts' },
    headers = {
      origin: config.origin,
      'x-csrf-token': digest('csrf:synthetic-contacts'),
    };
  const create = (payload: unknown) =>
    app.inject({
      method: 'POST',
      url: '/api/v1/contacts',
      cookies,
      headers,
      payload: payload as Record<string, unknown>,
    });
  try {
    for (const url of ['/api/v1/contacts', '/api/v1/contacts/export.csv'])
      expect((await app.inject(url)).statusCode).toBe(401);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/contacts',
          cookies,
          payload: input,
        })
      ).statusCode,
    ).toBe(403);
    for (const bad of [
      { name: ' ' },
      { email: 'bad' },
      { phone: 'javascript:bad' },
      { kind: 'unknown' },
      { country: 'Germany' },
      { state: 'deleted' },
      { firstName: 'x'.repeat(201) },
    ])
      expect((await create({ ...input, ...bad })).statusCode).toBe(400);
    const created = await create({ ...input, name: '=Synthetic formula' });
    expect(created.statusCode).toBe(201);
    expect(created.json()).not.toHaveProperty('tenantId');
    expect(created.json()).not.toHaveProperty('phoneKey');
    // The first name travels as its own field: a write without it answers the
    // empty string, an explicit value is stored, and an update without it
    // keeps the stored value.
    expect(created.json()).toHaveProperty('firstName', '');
    // A distinct address and no phone keep the duplicate suggestions below
    // untouched.
    const named = await create({
      ...input,
      email: 'named@example.invalid',
      phone: '',
      firstName: 'Erika',
    });
    expect(named.statusCode).toBe(201);
    expect(named.json()).toHaveProperty('firstName', 'Erika');
    const namedUrl = '/api/v1/contacts/' + named.json().id;
    const namedRest = {
      ...input,
      email: 'named@example.invalid',
      phone: '',
    };
    const keptPut = await app.inject({
      method: 'PUT',
      url: namedUrl,
      cookies,
      headers,
      payload: { ...namedRest, version: 1 },
    });
    expect(keptPut.statusCode).toBe(200);
    expect(keptPut.json()).toHaveProperty('firstName', 'Erika');
    const clearedPut = await app.inject({
      method: 'PUT',
      url: namedUrl,
      cookies,
      headers,
      payload: { ...namedRest, firstName: '', version: 2 },
    });
    expect(clearedPut.statusCode).toBe(200);
    expect(clearedPut.json()).toHaveProperty('firstName', '');
    const contactUrl = '/api/v1/contacts/' + created.json().id;
    expect(
      (await app.inject({ url: contactUrl, cookies })).json(),
    ).toMatchObject({
      id: created.json().id,
      version: 1,
      email: 'synthetic@example.invalid',
    });
    expect(
      (await app.inject({ url: '/api/v1/contacts/' + randomUUID(), cookies }))
        .statusCode,
    ).toBe(404);
    expect(
      (await app.inject({ url: '/api/v1/contacts/invalid', cookies }))
        .statusCode,
    ).toBe(400);
    expect((await app.inject(contactUrl)).statusCode).toBe(401);
    const otherTenant = randomUUID();
    await bootstrapAccess(
      pool,
      otherTenant,
      'other@example.invalid',
      'Synthetic other',
      'Europe/Berlin',
    );
    await accessRepository(pool, otherTenant).issueSession(
      { subject: 'other', email: 'other@example.invalid' },
      digest('synthetic-other'),
    );
    const otherActor = (await accessRepository(pool, otherTenant).list())[0]!
      .userId!;
    const otherContact = await contactRepository(pool, otherTenant).save(
      otherActor,
      input,
    );
    expect(
      (
        await app.inject({
          url: '/api/v1/contacts/' + otherContact.id,
          cookies,
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({ url: '/api/v1/contacts?q=%3DSynthetic', cookies })
      ).json(),
    ).toMatchObject([{ id: created.json().id, nextEvent: null }]);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/contacts/duplicates',
          cookies,
          headers,
          payload: {
            email: 'synthetic@example.invalid',
            phone: '',
            mobile: '',
            country: 'DE',
            excludeId: created.json().id,
          },
        })
      ).json(),
    ).toHaveLength(1);
    const exported = await app.inject({
      url: '/api/v1/contacts/export.csv',
      cookies,
    });
    expect(exported.headers['content-type']).toContain('text/csv');
    expect(exported.body).toContain("'=Synthetic formula");
    expect(exported.body).not.toContain('tenant_id');
    const update = (id: string, version: number) =>
      app.inject({
        method: 'PUT',
        url: '/api/v1/contacts/' + id,
        cookies,
        headers,
        payload: { ...input, state: 'archived', version },
      });
    expect((await update(created.json().id, 1)).statusCode).toBe(200);
    expect((await update(created.json().id, 1)).statusCode).toBe(409);
    expect((await update(randomUUID(), 1)).statusCode).toBe(404);
    const contactId = created.json().id as string;
    const eventId = randomUUID();
    await pool.query(
      `INSERT INTO events (tenant_id,id,name,status,source,time_zone,description,notes_html)
       VALUES ($1,$2,'Synthetic historical event','option','','UTC','','')`,
      [tenantId, eventId],
    );
    await pool.query(
      "INSERT INTO event_contacts (tenant_id,event_id,contact_id,role) VALUES ($1,$2,$3,'primary')",
      [tenantId, eventId, contactId],
    );
    const remove = (id: string, version: number, csrf = true) =>
      app.inject({
        method: 'DELETE',
        url: '/api/v1/contacts/' + id,
        cookies,
        headers: csrf ? headers : {},
        payload: { version },
      });
    expect((await remove(contactId, 2, false)).statusCode).toBe(403);
    expect((await remove(otherContact.id, 1)).statusCode).toBe(404);
    expect((await remove(contactId, 1)).statusCode).toBe(409);
    expect((await remove(contactId, 2)).statusCode).toBe(204);
    expect((await remove(contactId, 3)).statusCode).toBe(404);
    expect((await app.inject({ url: contactUrl, cookies })).statusCode).toBe(
      404,
    );
    const historical = await pool.query(
      `SELECT role,contacts.deleted_at FROM event_contacts
       JOIN contacts ON contacts.tenant_id=event_contacts.tenant_id AND contacts.id=contact_id
       WHERE event_contacts.tenant_id=$1 AND event_id=$2`,
      [tenantId, eventId],
    );
    expect(historical.rows).toEqual([
      { role: 'primary', deleted_at: expect.any(Date) },
    ]);
    await pool.query(
      'ALTER TABLE audit_events RENAME TO temporarily_missing_audit',
    );
    try {
      expect(
        (await create({ ...input, name: 'Must roll back' })).statusCode,
      ).toBe(500);
    } finally {
      await pool.query(
        'ALTER TABLE temporarily_missing_audit RENAME TO audit_events',
      );
    }
    expect(
      await contactRepository(pool, tenantId).list('Must roll back'),
    ).toEqual([]);
  } finally {
    await app.close();
  }
});
