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
  type TaskSource,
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
    action: null,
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
    action: null,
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
    action: null,
  });
  expect(timed).toMatchObject({
    eventId: null,
    eventName: null,
    eventDate: null,
    eventTypeName: null,
    title: 'Druckerpatronen bestellen',
    dueTime: '09:30',
    action: null,
  });
  const sameDayUntimed = await repo.create(userId, {
    title: 'Ablage',
    description: '',
    eventId: null,
    dueDate: '2031-07-10',
    dueTime: null,
    action: null,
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
      action: null,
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
      action: null,
    }),
  ).rejects.toThrow('event_not_found');
  const soon = await event(tenantId, 'Fictional soon deleted');
  const orphan = await repo.create(userId, {
    title: 'Verschwindet',
    description: '',
    eventId: soon,
    dueDate: '2031-07-11',
    dueTime: null,
    action: null,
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
    action: null,
  });
  const edited = await repo.update(userId, task.id, {
    title: 'Letzte Absprachen: Liefertermin',
    description: 'Drucklayout klären',
    eventId: null,
    dueDate: '2031-07-13',
    dueTime: '10:00',
    action: null,
    status: 'open',
    version: 1,
  });
  expect(edited).toMatchObject({
    title: 'Letzte Absprachen: Liefertermin',
    dueDate: '2031-07-13',
    dueTime: '10:00',
    action: null,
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

// DESIGN-58 (Nr. 23): a task opened from a note or a message keeps its source
// so the agreement stays traceable. The source never replaces the event and
// stays fixed once the task exists.
test('a task keeps the note or message it came from', async () => {
  const repo = taskRepository(pool, tenantId);
  const fair = await event(tenantId, 'Fictional source fair');
  const note = { kind: 'note' as const, id: randomUUID() };
  const mail = { kind: 'mail' as const, id: randomUUID() };
  const fromNote = await repo.create(userId, {
    title: 'Rückruf zur Abholung',
    description: '',
    eventId: fair,
    dueDate: '2031-07-12',
    dueTime: null,
    action: null,
    source: note,
  });
  expect(fromNote.source).toEqual(note);
  expect(
    (await repo.list({ status: 'open' })).find((t) => t.id === fromNote.id)
      ?.source,
  ).toEqual(note);
  const fromMail = await repo.create(userId, {
    title: 'Antwort zur Musikwunsch',
    description: '',
    eventId: fair,
    dueDate: '2031-07-13',
    dueTime: null,
    action: null,
    source: mail,
  });
  expect(fromMail.source).toEqual(mail);
  // A source always belongs to an event.
  await expect(
    repo.create(userId, {
      title: 'Ohne Event',
      description: '',
      eventId: null,
      dueDate: '2031-07-13',
      dueTime: null,
      action: null,
      source: note,
    }),
  ).rejects.toThrow('source_needs_event');
  // Only known kinds and real identifiers pass.
  for (const source of [
    { kind: 'chat', id: randomUUID() },
    { kind: 'note', id: 'not-a-uuid' },
  ])
    await expect(
      repo.create(userId, {
        title: 'Falsche Quelle',
        description: '',
        eventId: fair,
        dueDate: '2031-07-13',
        dueTime: null,
        action: null,
        source: source as unknown as TaskSource,
      }),
    ).rejects.toThrow('invalid_source');
  // Editing keeps the source; the event of a sourced task stays fixed.
  const edited = await repo.update(userId, fromNote.id, {
    title: 'Rückruf zur Abholung: geklärt',
    description: '',
    eventId: fair,
    dueDate: '2031-07-12',
    dueTime: null,
    action: null,
    status: 'open',
    version: 1,
  });
  expect(edited.source).toEqual(note);
  await expect(
    repo.update(userId, fromNote.id, {
      title: 'Rückruf zur Abholung: geklärt',
      description: '',
      eventId: null,
      dueDate: '2031-07-12',
      dueTime: null,
      action: null,
      status: 'open',
      version: 2,
    }),
  ).rejects.toThrow('source_event_fixed');
  // The database keeps the shape closed.
  for (const source of [{ kind: 'chat', id: randomUUID() }, { kind: 'note' }])
    await expect(
      pool.query(
        `INSERT INTO tasks (tenant_id,title,due_date,created_by,event_id,source)
         VALUES ($1,'Direkt','2031-01-01',$2,$3,$4::jsonb)`,
        [tenantId, userId, fair, JSON.stringify(source)],
      ),
    ).rejects.toThrow();
});

// TASKS-03: every kind keeps only its own fields; event-bound kinds need an
// event; a checklist keeps its ticks; "action done" closes only when asked.
test('task actions are validated, stored and can close their task', async () => {
  const repo = taskRepository(pool, tenantId);
  const fair = await event(tenantId, 'Fictional action fair');
  const contactId = randomUUID();
  await pool.query(
    `INSERT INTO contacts (tenant_id,id,kind,name,contact_person,street,postal_code,city,country,
      email,phone,mobile,phone_key,mobile_key,state,version)
     VALUES ($1,$2,'private','Fictional Action Customer','','','','','DE',
      'action@example.invalid','+49 30 000000','','4930000000','','active',1)`,
    [tenantId, contactId],
  );
  await pool.query(
    `INSERT INTO event_contacts (tenant_id,event_id,contact_id,role)
     VALUES ($1,$2,$3,'primary')`,
    [tenantId, fair, contactId],
  );
  const base = {
    title: 'Aktion',
    description: '',
    eventId: fair,
    dueDate: '2031-08-01',
    dueTime: null,
  };
  const template = randomUUID();
  const cases = [
    [
      { kind: 'mail', completes: true, mailTemplateId: template, url: 'x' },
      { kind: 'mail', completes: true, mailTemplateId: template },
    ],
    [
      { kind: 'mail', completes: false },
      { kind: 'mail', completes: false, mailTemplateId: null },
    ],
    [
      { kind: 'document', completes: true, documentKind: 'invoice' },
      { kind: 'document', completes: true, documentKind: 'invoice' },
    ],
    [
      { kind: 'area', completes: false, area: 'resources' },
      { kind: 'area', completes: false, area: 'resources' },
    ],
    [
      { kind: 'status', completes: true, status: 'booked' },
      { kind: 'status', completes: true, status: 'booked' },
    ],
    [
      { kind: 'call', completes: false, status: 'booked' },
      { kind: 'call', completes: false },
    ],
    [
      {
        kind: 'checklist',
        completes: true,
        items: [{ text: ' Akku laden ', done: true }],
      },
      {
        kind: 'checklist',
        completes: true,
        items: [{ text: 'Akku laden', done: true }],
      },
    ],
    [
      { kind: 'link', completes: false, url: ' https://example.invalid/a ' },
      { kind: 'link', completes: false, url: 'https://example.invalid/a' },
    ],
  ] as const;
  for (const [input, stored] of cases) {
    const task = await repo.create(userId, {
      ...base,
      action: input as never,
    });
    expect(task.action).toEqual(stored);
    expect(task.contactPhone).toBe('+49 30 000000');
  }
  for (const [invalid, error] of [
    [{ kind: 'document', completes: true }, 'invalid_action'],
    [{ kind: 'area', completes: true }, 'invalid_action'],
    [{ kind: 'status', completes: true }, 'invalid_action'],
    [{ kind: 'checklist', completes: true, items: [] }, 'invalid_action'],
    [
      { kind: 'link', completes: true, url: 'javascript:alert(1)' },
      'invalid_action',
    ],
    [{ kind: 'link', completes: true }, 'invalid_action'],
  ] as const)
    await expect(
      repo.create(userId, { ...base, action: invalid as never }),
    ).rejects.toThrow(error);
  // Without an event only a checklist or a link makes sense.
  await expect(
    repo.create(userId, {
      ...base,
      eventId: null,
      action: { kind: 'call', completes: false },
    }),
  ).rejects.toThrow('action_needs_event');
  const alone = await repo.create(userId, {
    ...base,
    eventId: null,
    action: { kind: 'link', completes: true, url: 'https://example.invalid' },
  });
  expect(alone.contactPhone).toBeNull();
  // The database refuses an event-bound action on a task without event.
  await expect(
    pool.query(
      `UPDATE tasks SET action = '{"kind":"call","completes":false}'
                 WHERE tenant_id = $1 AND id = $2`,
      [tenantId, alone.id],
    ),
  ).rejects.toThrow();
  await expect(
    pool.query(
      `UPDATE tasks SET action = '{"kind":"fax","completes":false}'
                 WHERE tenant_id = $1 AND id = $2`,
      [tenantId, alone.id],
    ),
  ).rejects.toThrow();

  // "Action done" closes a task that asks for it, exactly once.
  expect(await repo.actionDone(userId, alone.id)).toBe(true);
  expect(await repo.actionDone(userId, alone.id)).toBe(false);
  const closed = (await repo.list({ status: 'done' })).find(
    (task) => task.id === alone.id,
  );
  expect(closed).toMatchObject({ status: 'done', version: 2 });
  const keeps = await repo.create(userId, {
    ...base,
    action: { kind: 'area', completes: false, area: 'files' },
  });
  expect(await repo.actionDone(userId, keeps.id)).toBe(false);
  const plain = await repo.create(userId, { ...base, action: null });
  expect(await repo.actionDone(userId, plain.id)).toBe(false);
  await expect(repo.actionDone(userId, randomUUID())).rejects.toThrow(
    'not_found',
  );
  await expect(
    taskRepository(pool, otherTenant).actionDone(otherUser, keeps.id),
  ).rejects.toThrow('not_found');
  // Ticking a checklist is an ordinary update that keeps the list.
  const list = await repo.create(userId, {
    ...base,
    action: {
      kind: 'checklist',
      completes: false,
      items: [
        { text: 'Akku', done: false },
        { text: 'Papier', done: false },
      ],
    },
  });
  const ticked = await repo.update(userId, list.id, {
    ...list,
    action: {
      kind: 'checklist',
      completes: false,
      items: [
        { text: 'Akku', done: true },
        { text: 'Papier', done: false },
      ],
    },
  });
  expect(ticked.action?.items?.map((item) => item.done)).toEqual([true, false]);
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
    action: null,
  };
  try {
    expect((await app.inject('/api/v1/tasks')).statusCode).toBe(401);
    const defaults = await app.inject({ url: '/api/v1/tasks', cookies });
    expect(defaults.statusCode).toBe(200);
    expect(defaults.headers['x-tenant-time-zone']).toBe('Europe/Berlin');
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
    expect(listed.headers['x-tenant-time-zone']).toBe('Europe/Berlin');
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
    expect(
      (
        await send('POST', '/api/v1/tasks', {
          ...body,
          action: { kind: 'document', completes: true },
        })
      ).json(),
    ).toEqual({ error: 'invalid_action' });
    expect(
      (
        await send('POST', '/api/v1/tasks', {
          ...body,
          eventId: null,
          action: { kind: 'mail', completes: true },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await send('POST', '/api/v1/tasks', {
          ...body,
          action: { kind: 'fax', completes: true },
        })
      ).statusCode,
    ).toBe(400);
    const withAction = await send('POST', '/api/v1/tasks', {
      ...body,
      action: { kind: 'call', completes: true },
    });
    expect(withAction.statusCode).toBe(201);
    const actionUrl = `/api/v1/tasks/${withAction.json().id}/action-done`;
    expect((await send('POST', actionUrl, undefined, false)).statusCode).toBe(
      403,
    );
    expect((await send('POST', actionUrl, undefined)).statusCode).toBe(204);
    expect(
      (
        await send(
          'POST',
          `/api/v1/tasks/${randomUUID()}/action-done`,
          undefined,
        )
      ).statusCode,
    ).toBe(404);
    expect(
      (await send('POST', '/api/v1/tasks/not-a-uuid/action-done', undefined))
        .statusCode,
    ).toBe(400);
    // DESIGN-58: the source is optional, shape-checked and bound to the event.
    const noteSource = { kind: 'note', id: randomUUID() };
    const sourced = await send('POST', '/api/v1/tasks', {
      ...body,
      source: noteSource,
    });
    expect(sourced.statusCode).toBe(201);
    expect(sourced.json()).toMatchObject({ source: noteSource });
    for (const invalid of [
      { ...body, eventId: null, source: noteSource },
      { ...body, source: { kind: 'chat', id: randomUUID() } },
      { ...body, source: { kind: 'note', id: 'nope' } },
      { ...body, source: { kind: 'note' } },
    ])
      expect((await send('POST', '/api/v1/tasks', invalid)).statusCode).toBe(
        400,
      );
    const sourcedId = sourced.json().id as string;
    const kept = await send('PUT', `/api/v1/tasks/${sourcedId}`, {
      ...body,
      status: 'done',
      version: 1,
    });
    expect(kept.statusCode).toBe(200);
    expect(kept.json()).toMatchObject({ source: noteSource });
    const moved = await send('PUT', `/api/v1/tasks/${sourcedId}`, {
      ...body,
      eventId: null,
      status: 'open',
      version: 2,
    });
    expect(moved.statusCode).toBe(400);
    expect(moved.json()).toEqual({ error: 'source_event_fixed' });
  } finally {
    await app.close();
  }
});
