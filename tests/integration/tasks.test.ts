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
  taskRepository,
  registerTaskRoutes,
} from '../../packages/core/src/tasks.js';
import {
  createHealthServer,
  loadRuntimeConfig,
} from '../../packages/core/src/runtime.js';
import { registerAuth, digest } from '../../packages/core/src/auth.js';
import { syntheticGoogle } from '../helpers/oidc.js';

let container: StartedPostgreSqlContainer;
let pool: Pool;
const tenantId = randomUUID();
const otherTenant = randomUUID();
let userId: string;
let otherUser: string;

async function event(
  tenant: string,
  name: string,
  extra: { date?: string; deleted?: boolean; typeName?: string } = {},
) {
  const id = randomUUID();
  const type = extra.typeName
    ? (
        await pool.query(
          `SELECT id FROM master_data WHERE tenant_id=$1 AND kind='event_type'
            AND name=$2`,
          [tenant, extra.typeName],
        )
      ).rows[0]?.id
    : null;
  await pool.query(
    `INSERT INTO events (tenant_id,id,name,status,source,time_zone,description,
       notes_html,event_date,event_type_id,deleted_at,deleted_by)
     VALUES ($1,$2,$3,'inquiry','','Europe/Berlin','','',$4,$5,$6,$7)`,
    [
      tenant,
      id,
      name,
      extra.date ?? null,
      type,
      extra.deleted ? new Date() : null,
      extra.deleted ? (tenant === tenantId ? userId : otherUser) : null,
    ],
  );
  return id;
}

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  for (const [tenant, email] of [
    [tenantId, 'tasks@example.invalid'],
    [otherTenant, 'other.tasks@example.invalid'],
  ] as const)
    await bootstrapAccess(
      pool,
      tenant,
      email,
      'Synthetic tasks',
      'Europe/Berlin',
    );
  await accessRepository(pool, tenantId).issueSession(
    { subject: 'tasks', email: 'tasks@example.invalid' },
    digest('synthetic-task-session'),
  );
  userId = (await accessRepository(pool, tenantId).list())[0]!.userId!;
  await accessRepository(pool, otherTenant).issueSession(
    { subject: 'other-tasks', email: 'other.tasks@example.invalid' },
    digest('synthetic-other-task-session'),
  );
  otherUser = (await accessRepository(pool, otherTenant).list())[0]!.userId!;
});
afterAll(async () => {
  await pool?.end();
  await container?.stop();
});

test('tasks belong to an event or stand alone and list in due order', async () => {
  const repo = taskRepository(pool, tenantId);
  const types = await pool.query(
    `SELECT name FROM master_data WHERE tenant_id=$1 AND kind='event_type'
      ORDER BY position LIMIT 1`,
    [tenantId],
  );
  const typeName = types.rows[0]!.name as string;
  const fair = await event(tenantId, 'Fictional fair', {
    date: '2031-07-19',
    typeName,
  });
  const later = await repo.create(userId, {
    title: 'Fotobox vorbereiten',
    description: 'Accessoires einpacken',
    eventId: fair,
    dueDate: '2031-07-18',
    dueTime: null,
  });
  expect(later).toMatchObject({
    eventId: fair,
    eventName: 'Fictional fair',
    eventDate: '2031-07-19',
    eventTypeName: typeName,
    title: 'Fotobox vorbereiten',
    description: 'Accessoires einpacken',
    dueDate: '2031-07-18',
    dueTime: null,
    status: 'open',
    resolvedAt: null,
    version: 1,
  });
  const timed = await repo.create(userId, {
    title: '  Druckerpatronen bestellen  ',
    description: '',
    eventId: null,
    dueDate: '2031-07-10',
    dueTime: '09:30',
  });
  expect(timed).toMatchObject({
    eventId: null,
    eventName: null,
    eventDate: null,
    eventTypeName: null,
    title: 'Druckerpatronen bestellen',
    dueTime: '09:30',
  });
  const sameDayUntimed = await repo.create(userId, {
    title: 'Ablage',
    description: '',
    eventId: null,
    dueDate: '2031-07-10',
    dueTime: null,
  });
  // Due date first; on the same day the untimed one leads, then by time.
  expect((await repo.list({ status: 'open' })).map((t) => t.id)).toEqual([
    sameDayUntimed.id,
    timed.id,
    later.id,
  ]);
  expect(
    (await repo.list({ status: 'open', eventId: fair })).map((t) => t.id),
  ).toEqual([later.id]);
  // Another tenant sees nothing and cannot attach to this tenant's event.
  expect(
    await taskRepository(pool, otherTenant).list({ status: 'all' }),
  ).toEqual([]);
  await expect(
    taskRepository(pool, otherTenant).create(otherUser, {
      title: 'Fremd',
      description: '',
      eventId: fair,
      dueDate: '2031-07-10',
      dueTime: null,
    }),
  ).rejects.toThrow('event_not_found');
  // A deleted event takes its tasks out of the lists and refuses new ones.
  const gone = await event(tenantId, 'Fictional deleted', { deleted: true });
  await expect(
    repo.create(userId, {
      title: 'Zu spät',
      description: '',
      eventId: gone,
      dueDate: '2031-07-10',
      dueTime: null,
    }),
  ).rejects.toThrow('event_not_found');
  const soon = await event(tenantId, 'Fictional soon deleted');
  const orphan = await repo.create(userId, {
    title: 'Verschwindet',
    description: '',
    eventId: soon,
    dueDate: '2031-07-11',
    dueTime: null,
  });
  await pool.query(
    'UPDATE events SET deleted_at=now(), deleted_by=$3 WHERE tenant_id=$1 AND id=$2',
    [tenantId, soon, userId],
  );
  expect((await repo.list({ status: 'all' })).map((t) => t.id)).not.toContain(
    orphan.id,
  );
});

test('editing keeps a version, closing records who and when, reopening clears it', async () => {
  const repo = taskRepository(pool, tenantId);
  const task = await repo.create(userId, {
    title: 'Letzte Absprachen',
    description: '',
    eventId: null,
    dueDate: '2031-07-12',
    dueTime: null,
  });
  const edited = await repo.update(userId, task.id, {
    title: 'Letzte Absprachen: Liefertermin',
    description: 'Drucklayout klären',
    eventId: null,
    dueDate: '2031-07-13',
    dueTime: '10:00',
    status: 'open',
    version: 1,
  });
  expect(edited).toMatchObject({
    title: 'Letzte Absprachen: Liefertermin',
    dueDate: '2031-07-13',
    dueTime: '10:00',
    version: 2,
  });
  await expect(
    repo.update(userId, task.id, { ...edited, status: 'done', version: 1 }),
  ).rejects.toThrow('conflict');
  const done = await repo.update(userId, task.id, {
    ...edited,
    status: 'done',
    version: 2,
  });
  expect(done.status).toBe('done');
  expect(done.resolvedAt).not.toBeNull();
  expect((await repo.list({ status: 'open' })).map((t) => t.id)).not.toContain(
    task.id,
  );
  expect((await repo.list({ status: 'done' })).map((t) => t.id)).toContain(
    task.id,
  );
  const dismissed = await repo.update(userId, task.id, {
    ...done,
    status: 'dismissed',
  });
  expect(dismissed.status).toBe('dismissed');
  const reopened = await repo.update(userId, task.id, {
    ...dismissed,
    status: 'open',
  });
  expect(reopened).toMatchObject({ status: 'open', resolvedAt: null });
  await expect(
    repo.update(userId, randomUUID(), { ...reopened }),
  ).rejects.toThrow('not_found');
  await expect(
    taskRepository(pool, otherTenant).update(otherUser, task.id, {
      ...reopened,
    }),
  ).rejects.toThrow('not_found');
  // The database refuses what the API would never send.
  await expect(
    pool.query(
      `INSERT INTO tasks (tenant_id,title,due_date,created_by)
       VALUES ($1,'   ','2031-01-01',$2)`,
      [tenantId, userId],
    ),
  ).rejects.toThrow();
  await expect(
    pool.query(
      `INSERT INTO tasks (tenant_id,title,due_date,created_by,status)
       VALUES ($1,'Ohne Abschluss','2031-01-01',$2,'done')`,
      [tenantId, userId],
    ),
  ).rejects.toThrow();
});

test('the task routes need a session, CSRF and valid input', async () => {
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
  registerTaskRoutes(app, pool, tenantId);
  const cookies = { '__Host-ak-session': 'synthetic-task-session' },
    headers = {
      origin: config.origin,
      'x-csrf-token': digest('csrf:synthetic-task-session'),
    };
  const send = (
    method: 'POST' | 'PUT',
    url: string,
    payload: unknown,
    withCsrf = true,
  ) =>
    app.inject({
      method,
      url,
      cookies,
      headers: withCsrf ? headers : { origin: config.origin },
      payload: payload as Record<string, unknown>,
    });
  const fair = await event(tenantId, 'Fictional route fair');
  const body = {
    title: 'Bilder übermitteln',
    description: '',
    eventId: fair,
    dueDate: '2031-07-20',
    dueTime: null,
  };
  try {
    expect((await app.inject('/api/v1/tasks')).statusCode).toBe(401);
    expect(
      (await app.inject({ url: '/api/v1/tasks?status=later', cookies }))
        .statusCode,
    ).toBe(400);
    expect((await send('POST', '/api/v1/tasks', body, false)).statusCode).toBe(
      403,
    );
    for (const invalid of [
      { ...body, title: '' },
      { ...body, title: 'x'.repeat(201) },
      { ...body, dueDate: '20.07.2031' },
      { ...body, dueTime: '25:00' },
      { ...body, eventId: 'not-a-uuid' },
      { ...body, title: '   ' },
    ])
      expect((await send('POST', '/api/v1/tasks', invalid)).statusCode).toBe(
        400,
      );
    expect(
      (await send('POST', '/api/v1/tasks', { ...body, eventId: randomUUID() }))
        .statusCode,
    ).toBe(404);
    const created = await send('POST', '/api/v1/tasks', body);
    expect(created.statusCode).toBe(201);
    const task = created.json();
    expect(task).toMatchObject({ title: 'Bilder übermitteln', version: 1 });
    const listed = await app.inject({
      url: `/api/v1/tasks?status=open&eventId=${fair}`,
      cookies,
    });
    expect(listed.statusCode).toBe(200);
    expect(listed.json().map((t: { id: string }) => t.id)).toEqual([task.id]);
    const update = { ...body, status: 'done', version: 1 };
    expect(
      (await send('PUT', `/api/v1/tasks/${randomUUID()}`, update)).statusCode,
    ).toBe(404);
    const done = await send('PUT', `/api/v1/tasks/${task.id}`, update);
    expect(done.statusCode).toBe(200);
    expect(done.json()).toMatchObject({ status: 'done', version: 2 });
    expect(
      (await send('PUT', `/api/v1/tasks/${task.id}`, update)).statusCode,
    ).toBe(409);
    expect(
      (
        await send('PUT', `/api/v1/tasks/${task.id}`, {
          ...update,
          status: 'later',
        })
      ).statusCode,
    ).toBe(400);
  } finally {
    await app.close();
  }
});
