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
  eventStateRepository,
  registerEventStateRoutes,
} from '../../packages/core/src/event-states.js';
import { registerMasterDataRoutes } from '../../packages/core/src/master-data.js';
import { calendarRepository } from '../../packages/core/src/calendar.js';
import {
  createHealthServer,
  loadRuntimeConfig,
} from '../../packages/core/src/runtime.js';
import { registerAuth, digest } from '../../packages/core/src/auth.js';
import { syntheticGoogle } from '../helpers/oidc.js';

// STATUS-01: tenant statuses on top of the five base statuses.
let container: StartedPostgreSqlContainer;
let pool: Pool;
const tenantId = randomUUID(),
  otherTenantId = randomUUID();
let actorId: string;

const input = {
  name: 'Synthetic status event',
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

async function stateOf(eventId: string) {
  return (
    await pool.query<{ state_id: string | null }>(
      'SELECT state_id FROM events WHERE tenant_id=$1 AND id=$2',
      [tenantId, eventId],
    )
  ).rows[0]!.state_id;
}

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  actorId = await createTenant(tenantId, 'states@example.invalid');
  await createTenant(otherTenantId, 'other-states@example.invalid');
});
afterAll(async () => {
  await pool?.end();
  await container?.stop();
});

test('every tenant starts with the five statuses as editable rows', async () => {
  const states = await eventStateRepository(pool, tenantId).list();
  expect(states.map((s) => [s.baseStatus, s.name])).toEqual([
    ['inquiry', 'Anfrage'],
    ['option', 'Option'],
    ['booked', 'Gebucht'],
    ['unavailable', 'Nicht verfügbar'],
    ['cancelled', 'Annulliert'],
  ]);
});

test('an own status rests on its base, follows renames and survives other edits', async () => {
  const states = eventStateRepository(pool, tenantId),
    events = eventRepository(pool, tenantId);
  const waiting = await states.create(actorId, {
    baseStatus: 'option',
    name: 'Warte auf Vertrag',
    emoji: '📝',
    position: 5,
  });
  expect(waiting).toMatchObject({ baseStatus: 'option', eventCount: 0 });
  await expect(
    states.create(actorId, {
      baseStatus: 'booked',
      name: 'warte auf vertrag',
      emoji: '',
      position: 0,
    }),
  ).rejects.toMatchObject({ message: 'name_exists' });
  await expect(
    states.create(actorId, {
      baseStatus: 'booked',
      name: '  ',
      emoji: '',
      position: 0,
    }),
  ).rejects.toMatchObject({ message: 'invalid_fields' });

  const created = await events.save(actorId, input);
  expect(created.stateId).toBeNull();
  // The status must rest on the event's base.
  await expect(
    events.save(
      actorId,
      { ...input, stateId: waiting.id },
      created.id,
      created.version,
    ),
  ).rejects.toMatchObject({ message: 'invalid_reference' });
  const [foreign] = await eventStateRepository(pool, otherTenantId).list();
  await expect(
    events.save(
      actorId,
      { ...input, stateId: foreign!.id },
      created.id,
      created.version,
    ),
  ).rejects.toMatchObject({ message: 'invalid_reference' });
  const chosen = await events.save(
    actorId,
    { ...input, status: 'option', stateId: waiting.id },
    created.id,
    created.version,
  );
  expect(chosen).toMatchObject({ status: 'option', stateId: waiting.id });
  // A writer without the field keeps it while the base stays ...
  const renamed = await events.save(
    actorId,
    { ...input, status: 'option', name: 'Synthetic renamed' },
    chosen.id,
    chosen.version,
  );
  expect(renamed.stateId).toBe(waiting.id);
  // ... and a new base without it falls back to that base's first status.
  const booked = await events.save(
    actorId,
    { ...input, status: 'booked' },
    renamed.id,
    renamed.version,
  );
  expect(booked.stateId).toBeNull();
  // The database keeps a status on its own base.
  await expect(
    pool.query('UPDATE events SET state_id=$3 WHERE tenant_id=$1 AND id=$2', [
      tenantId,
      booked.id,
      waiting.id,
    ]),
  ).rejects.toMatchObject({ code: '23503' });

  const [inquiry] = await states.list();
  const relabelled = await states.update(actorId, inquiry!.id, {
    name: 'Neue Anfrage',
    emoji: '✨',
    position: 0,
    version: inquiry!.version,
  });
  expect(relabelled).toMatchObject({ name: 'Neue Anfrage', emoji: '✨' });
  expect((await states.labels())[0]).toEqual({
    code: 'inquiry',
    label: 'Neue Anfrage',
  });
  await expect(
    states.update(actorId, inquiry!.id, {
      name: 'Stale',
      emoji: '',
      position: 0,
      version: inquiry!.version,
    }),
  ).rejects.toMatchObject({ message: 'conflict' });
  await expect(
    states.update(actorId, randomUUID(), {
      name: 'Missing',
      emoji: '',
      position: 0,
      version: 1,
    }),
  ).rejects.toMatchObject({ message: 'not_found' });
});

test('deleting a status moves its events and the last of a base stays', async () => {
  const states = eventStateRepository(pool, tenantId),
    events = eventRepository(pool, tenantId);
  const first = await states.create(actorId, {
      baseStatus: 'cancelled',
      name: 'Kunde abgesprungen',
      emoji: '',
      position: 7,
    }),
    second = await states.create(actorId, {
      baseStatus: 'cancelled',
      name: 'Doppelt angefragt',
      emoji: '',
      position: 8,
    });
  const created = await events.save(actorId, input),
    cancelled = await events.save(
      actorId,
      { ...input, status: 'cancelled', stateId: first.id },
      created.id,
      created.version,
    );
  const option = (await states.list()).find((s) => s.baseStatus === 'option')!;
  await expect(
    states.remove(actorId, first.id, first.version, option.id),
  ).rejects.toMatchObject({ message: 'invalid_replacement' });
  await expect(
    states.remove(actorId, first.id, first.version + 1, null),
  ).rejects.toMatchObject({ message: 'conflict' });
  await states.remove(actorId, first.id, first.version, second.id);
  expect(await stateOf(cancelled.id)).toBe(second.id);
  await states.remove(actorId, second.id, second.version, null);
  expect(await stateOf(cancelled.id)).toBeNull();

  const remaining = (await states.list()).filter(
    (s) => s.baseStatus === 'cancelled',
  );
  expect(remaining).toHaveLength(1);
  await expect(
    states.remove(actorId, remaining[0]!.id, remaining[0]!.version, null),
  ).rejects.toMatchObject({ message: 'last_of_base' });
  await expect(
    states.remove(actorId, randomUUID(), 1, null),
  ).rejects.toMatchObject({ message: 'not_found' });
});

test('the HTTP routes are for members, write for administrators and validate', async () => {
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
  registerEventStateRoutes(app, pool, tenantId);
  registerMasterDataRoutes(app, pool, tenantId);
  const session = 'states@example.invalid-session',
    cookies = { '__Host-ak-session': session },
    headers = {
      origin: config.origin,
      'x-csrf-token': digest('csrf:' + session),
    };
  try {
    expect((await app.inject('/api/v1/event-states')).statusCode).toBe(401);
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/event-states',
      cookies,
      headers,
      payload: {
        baseStatus: 'booked',
        name: 'Vertrag da',
        emoji: '✅',
        position: 9,
      },
    });
    expect(created.statusCode).toBe(201);
    const row = created.json() as { id: string; version: number };
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/event-states',
          cookies,
          headers,
          payload: { baseStatus: 'unknown', name: 'X', emoji: '', position: 0 },
        })
      ).statusCode,
    ).toBe(400);
    const listed = (
      await app.inject({ url: '/api/v1/event-states', cookies })
    ).json() as { name: string }[];
    expect(listed.map((s) => s.name)).toContain('Vertrag da');
    const updated = await app.inject({
      method: 'PUT',
      url: '/api/v1/event-states/' + row.id,
      cookies,
      headers,
      payload: {
        name: 'Vertrag unterschrieben',
        emoji: '✅',
        position: 9,
        version: row.version,
      },
    });
    expect(updated.json()).toMatchObject({
      name: 'Vertrag unterschrieben',
      version: 2,
    });
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/api/v1/event-states/' + row.id,
          cookies,
          headers,
          payload: { name: 'Stale', emoji: '', position: 9, version: 1 },
        })
      ).statusCode,
    ).toBe(409);
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: '/api/v1/event-states/' + row.id + '?version=1',
          cookies,
          headers,
        })
      ).statusCode,
    ).toBe(409);
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url:
            '/api/v1/event-states/' +
            row.id +
            '?version=2&replacementId=' +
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
          url: '/api/v1/event-states/' + randomUUID() + '?version=1',
          cookies,
          headers,
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: '/api/v1/event-states/' + row.id + '?version=2',
          cookies,
          headers,
        })
      ).statusCode,
    ).toBe(204);
    // The base labels follow the tenant's first status of each base.
    expect(
      (await app.inject({ url: '/api/v1/statuses', cookies })).json()[0],
    ).toEqual({ code: 'inquiry', label: 'Neue Anfrage' });
    const forbidden = await eventStateRepository(pool, tenantId)
      .create(randomUUID(), {
        baseStatus: 'booked',
        name: 'Nope',
        emoji: '',
        position: 0,
      })
      .catch((error: Error) => error.message);
    expect(forbidden).toBe('forbidden');
  } finally {
    await app.close();
  }
});

test('STATUS-02: calendar and logbook speak the tenant names', async () => {
  const states = eventStateRepository(pool, tenantId),
    events = eventRepository(pool, tenantId);
  // A new first status of "booked" names the base; an own option status
  // names its event.
  await states.create(actorId, {
    baseStatus: 'booked',
    name: 'Fest zugesagt',
    emoji: '🎉',
    position: 0,
  });
  const contract = await states.create(actorId, {
    baseStatus: 'option',
    name: 'Vertrag offen',
    emoji: '',
    position: 90,
  });
  const day = { ...input, eventDate: '2031-05-10' };
  const own = await events.save(actorId, {
    ...day,
    name: 'Synthetic own status',
    status: 'option',
    stateId: contract.id,
  });
  const based = await events.save(actorId, {
    ...day,
    name: 'Synthetic base status',
  });
  await events.save(
    actorId,
    { ...day, name: 'Synthetic base status', status: 'booked' },
    based.id,
    based.version,
  );
  const calendar = await calendarRepository(pool, tenantId).read(
    '2031-05-10',
    'month',
  );
  const label = (id: string) =>
    calendar.events.find((event) => event.id === id)?.statusLabel;
  expect(label(own.id)).toBe('Vertrag offen');
  expect(label(based.id)).toBe('🎉 Fest zugesagt');
  const detail = await events.detail(based.id);
  expect(detail.activities.at(-1)!.description).toMatch(
    / auf 🎉 Fest zugesagt geändert\.$/,
  );
});
