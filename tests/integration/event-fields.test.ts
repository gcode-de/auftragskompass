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
import { eventRepository } from '../../packages/core/src/events.js';
import {
  eventFieldRepository,
  eventFieldValue,
  registerEventFieldRoutes,
} from '../../packages/core/src/event-fields.js';
import {
  createHealthServer,
  loadRuntimeConfig,
} from '../../packages/core/src/runtime.js';
import { registerAuth, digest } from '../../packages/core/src/auth.js';
import { syntheticGoogle } from '../helpers/oidc.js';

// FIELDS-01: tenant-defined event fields and their values.
let container: StartedPostgreSqlContainer;
let pool: Pool;
const tenantId = randomUUID(),
  otherTenantId = randomUUID();
let actorId: string;

const input = {
  name: 'Synthetic field event',
  status: 'inquiry' as 'inquiry' | 'option' | 'booked' | 'cancelled',
  eventTypeId: null,
  packageId: null,
  locationId: null,
  primaryContactId: null,
  additionalContactIds: [],
  source: 'Manual synthetic fixture',
  eventDate: null,
  startsAt: null,
  endsAt: null,
  description: 'Fictional event',
  notesHtml: '',
};

async function createTenant(id: string, email: string) {
  await bootstrapAccess(pool, id, email, 'Synthetic tenant', 'Europe/Berlin');
  await accessRepository(pool, id).issueSession(
    { subject: email, email },
    digest(email + '-session'),
  );
  return (await accessRepository(pool, id).list())[0]!.userId!;
}

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  actorId = await createTenant(tenantId, 'fields@example.invalid');
  await createTenant(otherTenantId, 'other-fields@example.invalid');
});
afterAll(async () => {
  await pool?.end();
  await container?.stop();
});

test('values are judged by the kind of their field', () => {
  const pick = { kind: 'select' as const, options: ['Rot', 'Blau'] };
  expect(eventFieldValue({ kind: 'text', options: [] }, '  Hallo ')).toBe(
    'Hallo',
  );
  expect(eventFieldValue({ kind: 'text', options: [] }, '   ')).toBeNull();
  expect(eventFieldValue({ kind: 'text', options: [] }, '')).toBeNull();
  expect(eventFieldValue({ kind: 'number', options: [] }, 12.5)).toBe(12.5);
  expect(eventFieldValue({ kind: 'date', options: [] }, '2027-02-28')).toBe(
    '2027-02-28',
  );
  expect(eventFieldValue({ kind: 'checkbox', options: [] }, false)).toBe(false);
  expect(eventFieldValue(pick, 'Blau')).toBe('Blau');
  expect(eventFieldValue(pick, null)).toBeNull();
  for (const [field, value] of [
    [{ kind: 'text', options: [] }, 5],
    [{ kind: 'text', options: [] }, 'x'.repeat(501)],
    [{ kind: 'textarea', options: [] }, 'x'.repeat(4001)],
    [{ kind: 'number', options: [] }, '12'],
    [{ kind: 'number', options: [] }, Number.NaN],
    [{ kind: 'number', options: [] }, 1e13],
    [{ kind: 'date', options: [] }, '2027-02-30'],
    [{ kind: 'date', options: [] }, '28.02.2027'],
    [{ kind: 'date', options: [] }, 20270228],
    [pick, 'Grün'],
    [{ kind: 'checkbox', options: [] }, 'true'],
  ] as const)
    expect(() => eventFieldValue(field, value)).toThrow('invalid_value');
});

test('fields are defined, filled, renamed and deleted with or without moving values', async () => {
  const fields = eventFieldRepository(pool, tenantId),
    events = eventRepository(pool, tenantId);
  expect(await fields.list()).toEqual([]);
  const guests = await fields.create(actorId, {
    label: ' Gäste ',
    kind: 'number',
    options: [],
    position: 1,
  });
  expect(guests).toMatchObject({ label: 'Gäste', valueCount: 0, version: 1 });
  const people = await fields.create(actorId, {
    label: 'Personen',
    kind: 'number',
    options: [],
    position: 2,
  });
  const color = await fields.create(actorId, {
    label: 'Farbe',
    kind: 'select',
    options: ['Rot', ' Blau '],
    position: 0,
  });
  expect(color.options).toEqual(['Rot', 'Blau']);
  expect((await fields.list()).map((field) => field.label)).toEqual([
    'Farbe',
    'Gäste',
    'Personen',
  ]);
  for (const [kind, options, label] of [
    ['select', [], 'Leer'],
    ['select', ['A', 'a'], 'Doppelt'],
    ['select', [''], 'Leer2'],
    ['text', ['A'], 'Text mit Optionen'],
  ] as const)
    await expect(
      fields.create(actorId, {
        label,
        kind,
        options: [...options],
        position: 0,
      }),
    ).rejects.toThrow('invalid_options');
  await expect(
    fields.create(actorId, {
      label: '  ',
      kind: 'text',
      options: [],
      position: 0,
    }),
  ).rejects.toThrow('invalid_fields');
  await expect(
    fields.create(actorId, {
      label: 'gäste',
      kind: 'text',
      options: [],
      position: 0,
    }),
  ).rejects.toThrow('label_exists');

  const one = await events.save(actorId, input),
    two = await events.save(actorId, { ...input, name: 'Second field event' });
  expect((await fields.eventFields(one.id)).values).toEqual({});
  await fields.setValue(actorId, one.id, guests.id, 80);
  await fields.setValue(actorId, one.id, color.id, 'Blau');
  await fields.setValue(actorId, two.id, guests.id, 40);
  const filled = await fields.setValue(actorId, two.id, people.id, 45);
  expect(filled.values).toEqual({ [guests.id]: 40, [people.id]: 45 });
  await expect(
    fields.setValue(actorId, one.id, color.id, 'Grün'),
  ).rejects.toThrow('invalid_value');
  await expect(
    fields.setValue(actorId, one.id, randomUUID(), 'x'),
  ).rejects.toThrow('not_found');
  await expect(
    fields.setValue(actorId, randomUUID(), guests.id, 1),
  ).rejects.toThrow('not_found');
  // Values live beside the versioned event: saving the event keeps them.
  const saved = await events.save(
    actorId,
    { ...input, name: 'Renamed field event' },
    one.id,
    one.version,
  );
  expect(saved.version).toBe(one.version + 1);
  expect((await fields.eventFields(one.id)).values).toEqual({
    [guests.id]: 80,
    [color.id]: 'Blau',
  });
  expect(
    (await fields.setValue(actorId, one.id, color.id, null)).values,
  ).toEqual({ [guests.id]: 80 });

  // A rename keeps kind and values; a removed option is refused while unused
  // values stay readable.
  const renamed = await fields.update(actorId, guests.id, {
    label: 'Gästezahl',
    options: [],
    position: 1,
    version: 1,
  });
  expect(renamed).toMatchObject({
    label: 'Gästezahl',
    version: 2,
    valueCount: 2,
  });
  await expect(
    fields.update(actorId, guests.id, {
      label: 'Alt',
      options: [],
      position: 1,
      version: 1,
    }),
  ).rejects.toThrow('conflict');
  await expect(
    fields.update(actorId, randomUUID(), {
      label: 'X',
      options: [],
      position: 1,
      version: 1,
    }),
  ).rejects.toThrow('not_found');
  await expect(
    fields.update(actorId, color.id, {
      label: 'Farbe',
      options: [],
      position: 0,
      version: 1,
    }),
  ).rejects.toThrow('invalid_options');

  // Moving keeps an existing target value; the source disappears everywhere.
  await expect(fields.remove(actorId, guests.id, 2, color.id)).rejects.toThrow(
    'invalid_target',
  );
  await expect(fields.remove(actorId, guests.id, 2, guests.id)).rejects.toThrow(
    'invalid_target',
  );
  await expect(fields.remove(actorId, guests.id, 1, null)).rejects.toThrow(
    'conflict',
  );
  await expect(fields.remove(actorId, randomUUID(), 1, null)).rejects.toThrow(
    'not_found',
  );
  await fields.remove(actorId, guests.id, 2, people.id);
  expect((await fields.eventFields(one.id)).values).toEqual({
    [people.id]: 80,
  });
  expect((await fields.eventFields(two.id)).values).toEqual({
    [people.id]: 45,
  });
  await fields.remove(actorId, people.id, 1, null);
  expect((await fields.eventFields(two.id)).values).toEqual({});
  expect((await fields.list()).map((field) => field.label)).toEqual(['Farbe']);

  // Other tenants see nothing; members without admin rights cannot write.
  expect(await eventFieldRepository(pool, otherTenantId).list()).toEqual([]);
  await expect(
    eventFieldRepository(pool, otherTenantId).setValue(
      actorId,
      one.id,
      color.id,
      'Rot',
    ),
  ).rejects.toThrow();
  await expect(
    fields.create(randomUUID(), {
      label: 'Nope',
      kind: 'text',
      options: [],
      position: 0,
    }),
  ).rejects.toThrow('forbidden');
  const audit = await pool.query<{ action: string }>(
    `SELECT action FROM audit_events WHERE tenant_id=$1 AND action LIKE 'event%field%'`,
    [tenantId],
  );
  expect(new Set(audit.rows.map((row) => row.action))).toEqual(
    new Set([
      'event_field.created',
      'event_field.updated',
      'event_field.deleted',
      'event.fields_updated',
    ]),
  );
});

test('the HTTP routes validate fields and values', async () => {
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
  registerEventFieldRoutes(app, pool, tenantId);
  const session = 'fields@example.invalid-session',
    cookies = { '__Host-ak-session': session },
    headers = {
      origin: config.origin,
      'x-csrf-token': digest('csrf:' + session),
    };
  try {
    expect((await app.inject('/api/v1/event-fields')).statusCode).toBe(401);
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/event-fields',
      cookies,
      headers,
      payload: { label: 'Motto', kind: 'text', options: [], position: 0 },
    });
    expect(created.statusCode).toBe(201);
    const field = created.json() as { id: string; version: number };
    for (const payload of [
      { label: 'Motto', kind: 'text', options: [], position: 0 },
      { label: 'Kaputt', kind: 'color', options: [], position: 0 },
      { label: 'Optionen', kind: 'select', options: [], position: 0 },
    ]) {
      const refused = await app.inject({
        method: 'POST',
        url: '/api/v1/event-fields',
        cookies,
        headers,
        payload,
      });
      expect([400, 409]).toContain(refused.statusCode);
    }
    expect(
      (
        (await app.inject({ url: '/api/v1/event-fields', cookies })).json() as {
          label: string;
        }[]
      ).filter((row) => row.label === 'Motto'),
    ).toHaveLength(1);
    const event = await eventRepository(pool, tenantId).save(actorId, input);
    const patch = (value: unknown, fieldId = field.id) =>
      app.inject({
        method: 'PATCH',
        url: '/api/v1/events/' + event.id + '/fields',
        cookies,
        headers,
        payload: { fieldId, value },
      });
    expect((await patch('Wilder Westen')).json()).toEqual({
      values: { [field.id]: 'Wilder Westen' },
    });
    // A number is not coerced into text or the other way round.
    expect((await patch(5)).statusCode).toBe(400);
    expect((await patch('x', randomUUID())).statusCode).toBe(404);
    const read = await app.inject({
      url: '/api/v1/events/' + event.id + '/fields',
      cookies,
    });
    expect(read.json().fields).toContainEqual(
      expect.objectContaining({ id: field.id, label: 'Motto', valueCount: 1 }),
    );
    expect(read.json()).toMatchObject({
      values: { [field.id]: 'Wilder Westen' },
    });
    expect(
      (
        await app.inject({
          url: '/api/v1/events/' + randomUUID() + '/fields',
          cookies,
        })
      ).statusCode,
    ).toBe(404);
    const updated = await app.inject({
      method: 'PUT',
      url: '/api/v1/event-fields/' + field.id,
      cookies,
      headers,
      payload: { label: 'Thema', options: [], position: 3, version: 1 },
    });
    expect(updated.json()).toMatchObject({ label: 'Thema', version: 2 });
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/api/v1/event-fields/' + field.id,
          cookies,
          headers,
          payload: { label: 'Thema', options: [], position: 3, version: 1 },
        })
      ).statusCode,
    ).toBe(409);
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url:
            '/api/v1/event-fields/' +
            field.id +
            '?version=2&targetId=' +
            randomUUID(),
          cookies,
          headers,
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: '/api/v1/event-fields/' + field.id + '?version=2',
          cookies,
          headers,
        })
      ).statusCode,
    ).toBe(204);
    expect((await patch('x')).statusCode).toBe(404);
    const other = await eventFieldRepository(pool, tenantId)
      .create(randomUUID(), {
        label: 'X',
        kind: 'text',
        options: [],
        position: 0,
      })
      .catch((error: Error) => error.message);
    expect(other).toBe('forbidden');
  } finally {
    await app.close();
  }
});

// FIELDS-02: package and source keep working while renamed or hidden.
test('the built-in fields are renamed and hidden per tenant', async () => {
  const fields = eventFieldRepository(pool, tenantId);
  expect(await fields.builtins()).toEqual([
    { key: 'package', label: 'Fotobox-Paket', hidden: false, version: 0 },
    { key: 'source', label: 'Anfragequelle', hidden: false, version: 0 },
  ]);
  expect(
    await fields.updateBuiltin(actorId, 'package', {
      label: ' Paket ',
      hidden: false,
      version: 0,
    }),
  ).toEqual({ key: 'package', label: 'Paket', hidden: false, version: 1 });
  expect(
    await fields.updateBuiltin(actorId, 'package', {
      label: 'Paket',
      hidden: true,
      version: 1,
    }),
  ).toMatchObject({ hidden: true, version: 2 });
  await expect(
    fields.updateBuiltin(actorId, 'package', {
      label: 'Paket',
      hidden: false,
      version: 1,
    }),
  ).rejects.toThrow('conflict');
  await expect(
    fields.updateBuiltin(actorId, 'source', {
      label: ' ',
      hidden: false,
      version: 0,
    }),
  ).rejects.toThrow('invalid_fields');
  await expect(
    fields.updateBuiltin(randomUUID(), 'source', {
      label: 'Quelle',
      hidden: false,
      version: 0,
    }),
  ).rejects.toThrow('forbidden');
  expect(
    (await eventFieldRepository(pool, otherTenantId).builtins())[0],
  ).toEqual({
    key: 'package',
    label: 'Fotobox-Paket',
    hidden: false,
    version: 0,
  });
});

test('the built-in field routes validate keys and versions', async () => {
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
  registerEventFieldRoutes(app, pool, tenantId);
  const session = 'fields@example.invalid-session',
    cookies = { '__Host-ak-session': session },
    headers = {
      origin: config.origin,
      'x-csrf-token': digest('csrf:' + session),
    };
  try {
    expect((await app.inject('/api/v1/event-builtin-fields')).statusCode).toBe(
      401,
    );
    const list = await app.inject({
      url: '/api/v1/event-builtin-fields',
      cookies,
    });
    expect(list.json()[1]).toEqual({
      key: 'source',
      label: 'Anfragequelle',
      hidden: false,
      version: 0,
    });
    const put = (key: string, payload: Record<string, unknown>) =>
      app.inject({
        method: 'PUT',
        url: '/api/v1/event-builtin-fields/' + key,
        cookies,
        headers,
        payload,
      });
    expect(
      (
        await put('source', { label: 'Kanal', hidden: true, version: 0 })
      ).json(),
    ).toEqual({ key: 'source', label: 'Kanal', hidden: true, version: 1 });
    expect(
      (await put('source', { label: 'Kanal', hidden: true, version: 0 }))
        .statusCode,
    ).toBe(409);
    expect(
      (await put('location', { label: 'Ort', hidden: true, version: 0 }))
        .statusCode,
    ).toBe(400);
    expect(
      (await put('source', { label: 'Kanal', hidden: 'ja', version: 1 }))
        .statusCode,
    ).toBe(400);
  } finally {
    await app.close();
  }
});
