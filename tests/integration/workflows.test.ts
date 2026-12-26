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
  AccessError,
} from '../../packages/core/src/access.js';
import {
  workflowRepository,
  registerWorkflowRoutes,
  type WorkflowInput,
  type WorkflowStepInput,
} from '../../packages/core/src/workflows.js';
import { taskRepository } from '../../packages/core/src/tasks.js';
import { documentTemplateRepository } from '../../packages/core/src/document-templates.js';
import { documentLayoutRepository } from '../../packages/core/src/document-layouts.js';
import { documentNumberRepository } from '../../packages/core/src/document-numbers.js';
import { documentRepository } from '../../packages/core/src/documents.js';
import {
  documentPaymentRepository,
  paymentBalance,
} from '../../packages/core/src/document-payments.js';
import {
  StorageError,
  type StorageAdapter,
} from '../../packages/core/src/storage.js';
import {
  createHealthServer,
  loadRuntimeConfig,
} from '../../packages/core/src/runtime.js';
import { registerAuth, digest } from '../../packages/core/src/auth.js';
import { syntheticGoogle } from '../helpers/oidc.js';

// TASKS-02: workflow templates, their anchors and how applied steps follow
// the event. Every name, date and amount below is fictional.
let container: StartedPostgreSqlContainer;
let pool: Pool;
const tenantId = randomUUID();
const otherTenant = randomUUID();
let userId: string;
let otherUser: string;
let account: string;

const step = (
  title: string,
  anchor: WorkflowStepInput['anchor'],
  offsetAmount: number,
  offsetUnit: WorkflowStepInput['offsetUnit'] = 'days',
  direction: WorkflowStepInput['direction'] = 'before',
  dueTime: string | null = null,
): WorkflowStepInput => ({
  title,
  description: '',
  anchor,
  offsetAmount,
  offsetUnit,
  direction,
  dueTime,
  action: null,
  statuses: [],
  untilAnchor: null,
  repeatDays: null,
  repeatMax: null,
});
const workflow = (
  name: string,
  steps: WorkflowStepInput[],
  extra: Partial<WorkflowInput> = {},
): WorkflowInput => ({
  name,
  trigger: 'manual',
  eventTypeId: null,
  packageId: null,
  state: 'inactive',
  steps,
  ...extra,
});

async function event(
  tenant: string,
  extra: {
    date?: string;
    startsAt?: string;
    endsAt?: string;
    createdAt?: string;
    typeId?: string | null;
    deleted?: boolean;
  } = {},
) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO events (tenant_id,id,name,status,source,time_zone,description,
       notes_html,event_date,starts_at,ends_at,event_type_id,deleted_at,
       deleted_by)
     VALUES ($1,$2,'Fictional workflow party','inquiry','','Europe/Berlin','',
       '',$3,$4,$5,$6,$7,$8)`,
    [
      tenant,
      id,
      extra.date ?? null,
      extra.startsAt ?? null,
      extra.endsAt ?? null,
      extra.typeId ?? null,
      extra.deleted ? new Date() : null,
      extra.deleted ? userId : null,
    ],
  );
  await pool.query(
    `INSERT INTO event_activities (tenant_id,event_id,kind,next_status,occurred_at)
     VALUES ($1,$2,'created','inquiry',coalesce($3::timestamptz, clock_timestamp()))`,
    [tenant, id, extra.createdAt ?? null],
  );
  return id;
}
async function booked(eventId: string, at?: string) {
  await pool.query(
    `INSERT INTO event_activities (tenant_id,event_id,kind,previous_status,
       next_status,occurred_at)
     VALUES ($1,$2,'status_changed','inquiry','booked',
       coalesce($3::timestamptz, clock_timestamp()))`,
    [tenantId, eventId, at ?? null],
  );
}
async function eventTasks(tenant: string, eventId: string) {
  const tasks = await taskRepository(pool, tenant).list({
    status: 'all',
    eventId,
  });
  return Object.fromEntries(
    tasks.map((task) => [task.title, [task.dueDate, task.dueTime]]),
  );
}

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  for (const [tenant, email] of [
    [tenantId, 'workflows@example.invalid'],
    [otherTenant, 'other.workflows@example.invalid'],
  ] as const)
    await bootstrapAccess(
      pool,
      tenant,
      email,
      'Synthetic workflows',
      'Europe/Berlin',
    );
  await accessRepository(pool, tenantId).issueSession(
    { subject: 'workflows', email: 'workflows@example.invalid' },
    digest('synthetic-workflow-session'),
  );
  userId = (await accessRepository(pool, tenantId).list())[0]!.userId!;
  await accessRepository(pool, otherTenant).issueSession(
    { subject: 'other-workflows', email: 'other.workflows@example.invalid' },
    digest('synthetic-other-workflow-session'),
  );
  otherUser = (await accessRepository(pool, otherTenant).list())[0]!.userId!;
  account = randomUUID();
  await pool.query(
    `INSERT INTO mail_accounts (tenant_id,id,name,enabled)
     VALUES ($1,$2,'Fictional mailbox',false)`,
    [tenantId, account],
  );
});
afterAll(async () => {
  await pool?.end();
  await container?.stop();
});

test('templates are created, edited with a version, duplicated and archived', async () => {
  const repo = workflowRepository(pool, tenantId);
  const created = await repo.create(
    userId,
    workflow('  Standardablauf  ', [
      step('Layout anfordern', 'event_start', 3, 'weeks'),
      { ...step('Fotobox testen', 'event_start', 1), dueTime: '09:00' },
    ]),
  );
  expect(created).toMatchObject({
    name: 'Standardablauf',
    trigger: 'manual',
    state: 'inactive',
    version: 1,
    steps: [
      { title: 'Layout anfordern', offsetUnit: 'weeks', dueTime: null },
      { title: 'Fotobox testen', dueTime: '09:00' },
    ],
  });
  const [layout, tested] = created.steps;
  // Reorder, edit one step, drop one and add one in a single save.
  const edited = await repo.update(userId, created.id, {
    ...created,
    trigger: 'booked',
    state: 'active',
    steps: [
      step('Rechnung nachbereiten', 'event_end', 2, 'days', 'after'),
      { ...layout!, offsetAmount: 2 },
    ],
  });
  expect(edited.version).toBe(2);
  expect(edited.steps.map((s) => [s.title, s.offsetAmount])).toEqual([
    ['Rechnung nachbereiten', 2],
    ['Layout anfordern', 2],
  ]);
  expect(edited.steps[1]!.id).toBe(layout!.id);
  expect(edited.steps.map((s) => s.id)).not.toContain(tested!.id);
  await expect(
    repo.update(userId, created.id, { ...edited, version: 1 }),
  ).rejects.toThrow('conflict');
  await expect(
    repo.update(userId, randomUUID(), { ...edited }),
  ).rejects.toThrow('not_found');
  await expect(
    repo.update(userId, created.id, {
      ...edited,
      steps: [{ ...edited.steps[0]!, id: randomUUID() }],
    }),
  ).rejects.toThrow('not_found');
  // A copy starts inactive with steps of its own.
  const copy = await repo.duplicate(userId, created.id);
  expect(copy).toMatchObject({
    name: 'Standardablauf (Kopie)',
    trigger: 'booked',
    state: 'inactive',
  });
  expect(copy.steps.map((s) => s.title)).toEqual([
    'Rechnung nachbereiten',
    'Layout anfordern',
  ]);
  expect(copy.steps[0]!.id).not.toBe(edited.steps[0]!.id);
  const long = await repo.create(userId, workflow('x'.repeat(120), [layout!]));
  expect((await repo.duplicate(userId, long.id)).name).toBe(
    'x'.repeat(112) + ' (Kopie)',
  );
  await expect(repo.duplicate(userId, randomUUID())).rejects.toThrow(
    'not_found',
  );
  // An archived template stays listed for the settings, not for an event.
  await repo.update(userId, copy.id, { ...copy, state: 'archived' });
  const party = await event(tenantId);
  expect((await repo.list()).map((w) => w.id)).toContain(copy.id);
  const forEvent = await repo.list(party);
  expect(forEvent.map((w) => w.id)).not.toContain(copy.id);
  expect(forEvent.find((w) => w.id === created.id)?.applied).toBe(false);
  // Only an administrator of this tenant edits templates.
  await expect(
    repo.create(randomUUID(), workflow('Fremd', [layout!])),
  ).rejects.toThrow(AccessError);
  expect(await workflowRepository(pool, otherTenant).list()).toEqual([]);
  await expect(
    workflowRepository(pool, otherTenant).update(otherUser, created.id, {
      ...edited,
    }),
  ).rejects.toThrow('not_found');
  // The database refuses a clock time on an hour offset.
  await expect(
    pool.query(
      `INSERT INTO workflow_steps (tenant_id,workflow_id,position,title,anchor,
         offset_amount,offset_unit,direction,due_time)
       VALUES ($1,$2,9,'Stunden','event_start',2,'hours','before','09:00')`,
      [tenantId, created.id],
    ),
  ).rejects.toThrow();
  // Archived, the active booking template no longer applies to later events.
  await repo.update(userId, created.id, { ...edited, state: 'archived' });
});

test('an applied workflow creates due tasks, follows a moved event and keeps pinned dates', async () => {
  const repo = workflowRepository(pool, tenantId);
  const tasks = taskRepository(pool, tenantId);
  const party = await event(tenantId, {
    date: '2031-07-19',
    startsAt: '2031-07-19T16:00:00Z',
    endsAt: '2031-07-20T00:00:00Z',
    createdAt: '2031-05-01T08:00:00Z',
  });
  await booked(party, '2031-05-10T10:00:00Z');
  await pool.query(
    `INSERT INTO mail_messages (tenant_id,id,account_id,direction,folder,
       send_state,sent_at,event_id)
     VALUES ($1,$2,$3,'out','sent','sent','2031-05-02T10:00:00Z',$4)`,
    [tenantId, randomUUID(), account, party],
  );
  const flow = await repo.create(
    userId,
    workflow('Hochzeit', [
      step('Fotobox vorbereiten', 'event_start', 1, 'days', 'before', '09:00'),
      step('Letzte Absprachen', 'event_start', 1, 'weeks'),
      step('Bilder übermitteln', 'event_end', 1, 'days', 'after'),
      step('Aufbau', 'event_start', 2, 'hours'),
      step('Auf Anfrage antworten', 'inquiry_received', 1, 'days', 'after'),
      step('Anzahlung prüfen', 'booked', 0),
      step('Nachfassen', 'first_reply', 3, 'days', 'after'),
      step('Layout anfordern', 'event_start', 1, 'months'),
      // No offer yet: this step waits for its anchor.
      step('Angebot nachhaken', 'offer_sent', 1, 'weeks', 'after'),
    ]),
  );
  await repo.apply(userId, party, flow.id);
  await repo.apply(userId, party, flow.id);
  expect(await eventTasks(tenantId, party)).toEqual({
    'Fotobox vorbereiten': ['2031-07-18', '09:00'],
    'Letzte Absprachen': ['2031-07-12', null],
    'Bilder übermitteln': ['2031-07-21', null],
    Aufbau: ['2031-07-19', '16:00'],
    'Auf Anfrage antworten': ['2031-05-02', null],
    'Anzahlung prüfen': ['2031-05-10', null],
    Nachfassen: ['2031-05-05', null],
    'Layout anfordern': ['2031-06-19', null],
  });
  expect((await repo.list(party)).find((w) => w.id === flow.id)?.applied).toBe(
    true,
  );
  const listed = await tasks.list({ status: 'open', eventId: party });
  expect(listed[0]).toMatchObject({ workflowName: 'Hochzeit', pinned: false });
  const byTitle = (title: string) => listed.find((t) => t.title === title)!;
  // A date set by hand stays; a finished task stays where it was done.
  const pinned = await tasks.update(userId, byTitle('Letzte Absprachen').id, {
    ...byTitle('Letzte Absprachen'),
    dueDate: '2031-07-11',
  });
  expect(pinned.pinned).toBe(true);
  const retitled = await tasks.update(userId, byTitle('Aufbau').id, {
    ...byTitle('Aufbau'),
    title: 'Aufbau mit Hintergrund',
  });
  expect(retitled.pinned).toBe(false);
  await tasks.update(userId, byTitle('Fotobox vorbereiten').id, {
    ...byTitle('Fotobox vorbereiten'),
    status: 'done',
  });
  // A step removed from the template leaves its task, which no longer moves.
  const current = (await repo.list()).find((w) => w.id === flow.id)!;
  await repo.update(userId, flow.id, {
    ...current,
    steps: current.steps.filter((s) => s.title !== 'Bilder übermitteln'),
  });
  await pool.query(
    `UPDATE events SET event_date='2031-08-02', starts_at='2031-08-02T16:00:00Z',
       ends_at='2031-08-03T00:00:00Z' WHERE tenant_id=$1 AND id=$2`,
    [tenantId, party],
  );
  expect(await eventTasks(tenantId, party)).toMatchObject({
    'Fotobox vorbereiten': ['2031-07-18', '09:00'],
    'Letzte Absprachen': ['2031-07-11', null],
    'Bilder übermitteln': ['2031-07-21', null],
    'Aufbau mit Hintergrund': ['2031-08-02', '16:00'],
    'Layout anfordern': ['2031-07-02', null],
    'Anzahlung prüfen': ['2031-05-10', null],
  });
  // An event day without a clock time counts from local midnight.
  const allDay = await event(tenantId, { date: '2031-09-06' });
  await repo.apply(userId, allDay, flow.id);
  expect(await eventTasks(tenantId, allDay)).toMatchObject({
    Aufbau: ['2031-09-05', '22:00'],
    'Fotobox vorbereiten': ['2031-09-05', '09:00'],
  });
  // Unknown, deleted or foreign events and archived templates refuse.
  const gone = await event(tenantId, { deleted: true });
  await expect(repo.apply(userId, gone, flow.id)).rejects.toThrow('not_found');
  await expect(repo.apply(userId, party, randomUUID())).rejects.toThrow(
    'not_found',
  );
  await expect(
    workflowRepository(pool, otherTenant).apply(otherUser, party, flow.id),
  ).rejects.toThrow('not_found');
  const archived = await repo.create(
    userId,
    workflow('Alt', [step('Alt', 'event_start', 1)], { state: 'archived' }),
  );
  await expect(repo.apply(userId, party, archived.id)).rejects.toThrow(
    'not_found',
  );
});

// TASKS-03: a step carries its action into every task it creates; the
// template keeps a checklist unticked and refuses an incomplete action.
test('step actions are stored unticked and copied into the created tasks', async () => {
  const repo = workflowRepository(pool, tenantId);
  const party = await event(tenantId, { date: '2031-09-20' });
  const flow = await repo.create(
    userId,
    workflow('Aktionen', [
      {
        ...step('Layout anfordern', 'event_start', 3, 'weeks'),
        action: { kind: 'mail', completes: true },
      },
      {
        ...step('Packen', 'event_start', 1),
        action: {
          kind: 'checklist',
          completes: true,
          items: [{ text: 'Akku', done: true }],
        },
      },
    ]),
  );
  expect(flow.steps.map((s) => s.action)).toEqual([
    { kind: 'mail', completes: true, mailTemplateId: null },
    {
      kind: 'checklist',
      completes: true,
      items: [{ text: 'Akku', done: false }],
    },
  ]);
  await repo.apply(userId, party, flow.id);
  const tasks = await taskRepository(pool, tenantId).list({
    status: 'open',
    eventId: party,
  });
  expect(
    Object.fromEntries(tasks.map((task) => [task.title, task.action])),
  ).toEqual({
    'Layout anfordern': { kind: 'mail', completes: true, mailTemplateId: null },
    Packen: {
      kind: 'checklist',
      completes: true,
      items: [{ text: 'Akku', done: false }],
    },
  });
  await expect(
    repo.update(userId, flow.id, {
      ...flow,
      steps: [
        { ...flow.steps[0]!, action: { kind: 'area', completes: false } },
      ],
    }),
  ).rejects.toThrow('invalid_action');
  const cleared = await repo.update(userId, flow.id, {
    ...flow,
    steps: [{ ...flow.steps[0]!, action: null }],
  });
  expect(cleared.steps[0]!.action).toBeNull();
});

// TASKS-04: a step may need an event state, lapse at an anchor and repeat
// after each completion. ER-01 and ER-02 read as such steps.
test('step rules: only in a state, lapse at an anchor, repeat after completion', async () => {
  const repo = workflowRepository(pool, tenantId);
  const tasks = taskRepository(pool, tenantId);
  const party = await event(tenantId, {
    date: '2031-10-20',
    createdAt: '2031-06-01T08:00:00Z',
  });
  const flow = await repo.create(
    userId,
    workflow('Regeln', [
      {
        ...step(
          'Auf Anfrage antworten',
          'inquiry_received',
          2,
          'days',
          'after',
        ),
        statuses: ['inquiry'],
        untilAnchor: 'first_reply',
      },
      {
        ...step('Angebot nachfassen', 'created', 7, 'days', 'after'),
        statuses: ['inquiry', 'option', 'inquiry'],
        untilAnchor: 'customer_reply',
        repeatDays: 7,
        repeatMax: 3,
      },
      {
        ...step('Fotobox vorbereiten', 'event_start', 1),
        statuses: ['booked'],
      },
    ]),
  );
  expect(flow.steps[1]).toMatchObject({
    statuses: ['inquiry', 'option'],
    untilAnchor: 'customer_reply',
    repeatDays: 7,
    repeatMax: 3,
  });
  await repo.apply(userId, party, flow.id);
  const list = async () =>
    (await tasks.list({ status: 'all', eventId: party })).map((task) => [
      task.title,
      task.occurrence,
      task.status,
      task.lapsed,
      task.dueDate,
    ]);
  // Not booked: the booking step waits; nothing lapsed yet.
  expect(await list()).toEqual([
    ['Auf Anfrage antworten', 0, 'open', false, '2031-06-03'],
    ['Angebot nachfassen', 0, 'open', false, '2031-06-08'],
  ]);
  // Rounds: each completion brings the next, at most three in all.
  const round = async (occurrence: number, on: string) => {
    const open = (await tasks.list({ status: 'open', eventId: party })).find(
      (task) => task.title === 'Angebot nachfassen',
    )!;
    expect(open).toMatchObject({ occurrence, repeatMax: 3 });
    await tasks.update(userId, open.id, { ...open, status: 'done' });
    await pool.query(
      'UPDATE tasks SET resolved_at = $1 WHERE tenant_id = $2 AND id = $3',
      [on, tenantId, open.id],
    );
  };
  await round(0, '2031-06-09T10:00:00Z');
  await round(1, '2031-06-17T10:00:00Z');
  await round(2, '2031-06-25T10:00:00Z');
  const rounds = (await list()).filter(
    ([title]) => title === 'Angebot nachfassen',
  );
  expect(rounds).toEqual([
    ['Angebot nachfassen', 0, 'done', false, '2031-06-08'],
    ['Angebot nachfassen', 1, 'done', false, '2031-06-16'],
    ['Angebot nachfassen', 2, 'done', false, '2031-06-24'],
  ]);
  // A reply ends the inquiry step: the system closes it as lapsed.
  await pool.query(
    `INSERT INTO mail_messages (tenant_id,id,account_id,direction,folder,
       send_state,sent_at,event_id)
     VALUES ($1,$2,$3,'out','sent','sent','2031-06-02T10:00:00Z',$4)`,
    [tenantId, randomUUID(), account, party],
  );
  const lapsed = (await tasks.list({ status: 'all', eventId: party })).find(
    (task) => task.title === 'Auf Anfrage antworten',
  )!;
  expect(lapsed).toMatchObject({
    status: 'dismissed',
    lapsed: true,
    resolvedAt: expect.any(String),
  });
  // Reopening by hand clears the reason; the rule closes it again.
  await tasks.update(userId, lapsed.id, { ...lapsed, status: 'done' });
  const reopened = (await tasks.list({ status: 'done', eventId: party })).find(
    (task) => task.id === lapsed.id,
  )!;
  expect(reopened.lapsed).toBe(false);
  // Booked: the booking step appears; a reply before the anchor of a step
  // never ends it.
  await booked(party, '2031-07-01T10:00:00Z');
  await pool.query(
    "UPDATE events SET status = 'booked' WHERE tenant_id = $1 AND id = $2",
    [tenantId, party],
  );
  expect(
    (await tasks.list({ status: 'open', eventId: party })).map((t) => t.title),
  ).toEqual(['Fotobox vorbereiten']);
  // Leaving the asked state lets the open booking step lapse.
  await pool.query(
    "UPDATE events SET status = 'option' WHERE tenant_id = $1 AND id = $2",
    [tenantId, party],
  );
  const preparing = (await tasks.list({ status: 'all', eventId: party })).find(
    (task) => task.title === 'Fotobox vorbereiten',
  )!;
  expect(preparing).toMatchObject({ status: 'dismissed', lapsed: true });
  // An incoming customer mail after the anchor ends a repeating step; one
  // before the anchor does not.
  const quiet = await event(tenantId, {
    date: '2031-10-21',
    createdAt: '2031-06-01T08:00:00Z',
  });
  await repo.apply(userId, quiet, flow.id);
  const reply = (at: string) =>
    pool.query(
      `INSERT INTO mail_messages (tenant_id,id,account_id,direction,folder,
         send_state,event_id,created_at)
       VALUES ($1,$2,$3,'in','inbox','none',$4,$5)`,
      [tenantId, randomUUID(), account, quiet, at],
    );
  const chase = async () =>
    (await tasks.list({ status: 'all', eventId: quiet })).find(
      (task) => task.title === 'Angebot nachfassen',
    )!;
  await reply('2031-05-30T10:00:00Z');
  expect(await chase()).toMatchObject({ status: 'open', lapsed: false });
  await reply('2031-06-05T10:00:00Z');
  expect(await chase()).toMatchObject({ status: 'dismissed', lapsed: true });
  // Database rules: a lapse names no person but a reason, only on dismissed.
  await expect(
    pool.query(
      `UPDATE tasks SET status = 'done', resolved_reason = 'lapsed'
        WHERE tenant_id = $1 AND id = $2`,
      [tenantId, preparing.id],
    ),
  ).rejects.toThrow();
  await expect(
    pool.query(
      `UPDATE tasks SET resolved_reason = NULL
        WHERE tenant_id = $1 AND id = $2`,
      [tenantId, preparing.id],
    ),
  ).rejects.toThrow();
  await expect(
    repo.update(userId, flow.id, {
      ...flow,
      steps: [{ ...flow.steps[0]!, repeatDays: 7, repeatMax: null }],
    }),
  ).rejects.toThrow('invalid_repeat');
  await repo.update(userId, flow.id, { ...flow, state: 'archived' });
});

test('active workflows apply by themselves only to later arrivals and bookings', async () => {
  const repo = workflowRepository(pool, tenantId);
  const types = (
    await pool.query(
      `SELECT id FROM master_data WHERE tenant_id=$1 AND kind='event_type'
        ORDER BY position LIMIT 2`,
      [tenantId],
    )
  ).rows.map((row) => row.id as string);
  const old = await event(tenantId, {
    date: '2031-10-01',
    createdAt: '2020-01-01T09:00:00Z',
    typeId: types[0]!,
  });
  const bookedEarly = await event(tenantId, {
    date: '2031-10-02',
    createdAt: '2020-01-01T09:00:00Z',
  });
  await booked(bookedEarly, '2020-02-01T09:00:00Z');
  const arrival = await repo.create(
    userId,
    workflow('Bei Anfrage', [step('Antworten', 'inquiry_received', 0)], {
      trigger: 'inquiry',
      state: 'active',
      eventTypeId: types[0]!,
    }),
  );
  const booking = await repo.create(
    userId,
    workflow('Bei Buchung', [step('Vorbereiten', 'event_start', 1)], {
      trigger: 'booked',
      state: 'active',
    }),
  );
  const resting = await repo.create(
    userId,
    workflow('Inaktiv', [step('Nie', 'event_start', 1)], {
      trigger: 'inquiry',
    }),
  );
  const fresh = await event(tenantId, {
    date: '2031-10-03',
    typeId: types[0]!,
  });
  const otherType = await event(tenantId, {
    date: '2031-10-04',
    typeId: types[1]!,
  });
  await booked(old);
  const applied = async (eventId: string) => {
    await taskRepository(pool, tenantId).list({ status: 'open' });
    return (
      await pool.query(
        `SELECT workflow_id FROM workflow_applications
          WHERE tenant_id=$1 AND event_id=$2 ORDER BY workflow_id`,
        [tenantId, eventId],
      )
    ).rows.map((row) => row.workflow_id as string);
  };
  expect(await applied(fresh)).toEqual([arrival.id]);
  expect(await applied(otherType)).toEqual([]);
  expect(await applied(old)).toEqual([booking.id]);
  expect(await applied(bookedEarly)).toEqual([]);
  expect(await eventTasks(tenantId, old)).toEqual({
    Vorbereiten: ['2031-09-30', null],
  });
  // Reactivating counts from the new activation, not the first one.
  const paused = await repo.update(userId, resting.id, {
    ...resting,
    state: 'active',
  });
  const stamp = async () =>
    (
      await pool.query(
        'SELECT activated_at FROM workflows WHERE tenant_id=$1 AND id=$2',
        [tenantId, resting.id],
      )
    ).rows[0]!.activated_at as Date;
  const first = await stamp();
  const kept = await repo.update(userId, resting.id, {
    ...paused,
    name: 'Inaktiv umbenannt',
  });
  expect(await stamp()).toEqual(first);
  const off = await repo.update(userId, resting.id, {
    ...kept,
    state: 'inactive',
  });
  await repo.update(userId, resting.id, { ...off, state: 'active' });
  expect((await stamp()).getTime()).toBeGreaterThan(first.getTime());
});

function memoryStore(): StorageAdapter {
  const files = new Map<string, Buffer>();
  return {
    async put(key, bytes) {
      files.set(key, Buffer.from(bytes));
    },
    async read(key) {
      const bytes = files.get(key);
      if (!bytes) throw new StorageError('missing');
      return bytes;
    },
    async remove(key) {
      files.delete(key);
    },
  };
}
function tenantDay(offsetDays = 0): string {
  const [day, month, year] = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
    .format(new Date(Date.now() + offsetDays * 86_400_000))
    .split('/');
  return `${year}-${month}-${day}`;
}

test('document anchors: offer sent and accepted, invoice sent and paid', async () => {
  const scope = randomUUID();
  await bootstrapAccess(
    pool,
    scope,
    'workflow-docs@example.invalid',
    'Synthetic workflow documents',
    'Europe/Berlin',
  );
  await accessRepository(pool, scope).issueSession(
    { subject: 'workflow-docs', email: 'workflow-docs@example.invalid' },
    digest('synthetic-workflow-docs'),
  );
  const actor = (await accessRepository(pool, scope).list())[0]!.userId!,
    contact = randomUUID(),
    party = randomUUID();
  await pool.query(
    `INSERT INTO contacts (tenant_id,id,kind,name,contact_person,street,
       postal_code,city,country,email,phone,mobile,phone_key,mobile_key,state,
       version)
     VALUES ($1,$2,'private','Fictional Workflow Customer','Robin Example',
       'Example Street 2','12345','Fictional Town','DE',
       'workflow-customer@example.invalid','','','','','active',1)`,
    [scope, contact],
  );
  await pool.query(
    `INSERT INTO events (tenant_id,id,name,status,source,event_date,time_zone,
       description,notes_html,version)
     VALUES ($1,$2,'Fictional Workflow Wedding','option','synthetic',
       '2030-11-14','Europe/Berlin','','',1)`,
    [scope, party],
  );
  const templateId = (
    await documentTemplateRepository(pool, scope).save(actor, {
      kind: 'offer',
      name: 'Fictional workflow offer',
      subject: 'Angebot',
      introText: 'Fiktiv.',
      outroText: 'Gesamt {{total}}.',
      validityDays: 14,
      state: 'active',
      positions: [
        {
          productId: null,
          description: 'Fictional photo box',
          quantity: 1,
          unit: 'Stück',
          unitPriceMinor: 24900,
          taxBasisPoints: 1900,
          discountBasisPoints: 0,
        },
      ],
    })
  ).id as string;
  for (const [kind, pattern] of [
    ['offer', 'AN-{YYYY}-{SEQ}'],
    ['order_confirmation', 'AB-{YYYY}-{SEQ}'],
    ['deposit_invoice', 'AZ-{YYYY}-{SEQ}'],
    ['invoice', 'RE-{YYYY}-{SEQ}'],
  ] as const)
    await documentNumberRepository(pool, scope).save(actor, kind, {
      pattern,
      minLength: 4,
      nextValue: 1,
    });
  const store = memoryStore();
  await documentLayoutRepository(pool, scope, store).save(actor, {
    senderName: 'Fictional Studio',
    senderStreet: 'Example Street 1',
    senderPostalCode: '12345',
    senderCity: 'Fictional Town',
    primaryColor: '#2f6f4f',
    textColor: '#1b1b1b',
    fontFamily: 'sans',
    showPageNumbers: true,
    showPositionNumbers: true,
  });
  const docs = documentRepository(pool, scope, {
    origin: 'https://admin.example.invalid',
    store,
    now: () => new Date('2030-10-26T10:00:00Z'),
    render: async (html: string) =>
      Buffer.from('%PDF-1.4 synthetic ' + html.length),
  });
  const draft = await docs.createDraft(actor, {
    templateId,
    eventId: party,
    contactId: contact,
  });
  const offer = await docs.finalize(actor, draft.id, draft.version);
  const sent = await docs.changeOfferStatus(actor, offer.id, {
    status: 'sent',
    version: offer.version,
  });
  const accepted = await docs.changeOfferStatus(actor, offer.id, {
    status: 'accepted',
    version: sent.version,
    channel: 'email',
  });
  const confirmationDraft = await docs.createOrderConfirmation(
    actor,
    accepted.id,
    accepted.version,
  );
  const confirmation = await docs.finalize(
    actor,
    confirmationDraft.id,
    confirmationDraft.version,
  );
  const depositDraft = await docs.createDepositInvoice(
    actor,
    confirmation.id,
    confirmation.version,
  );
  const deposit = await docs.finalize(
    actor,
    depositDraft.id,
    depositDraft.version,
  );
  const invoiceDraft = await docs.createInvoice(
    actor,
    confirmation.id,
    confirmation.version,
  );
  const invoice = await docs.finalize(
    actor,
    invoiceDraft.id,
    invoiceDraft.version,
  );
  await pool.query(
    `UPDATE documents SET mail_sent_at='2030-10-28T10:00:00Z'
      WHERE tenant_id=$1 AND id=$2`,
    [scope, invoice.id],
  );
  const payments = documentPaymentRepository(pool, scope);
  await payments.record(actor, deposit.id, {
    receivedOn: tenantDay(),
    amountMinor: 100,
    method: 'bank_transfer',
    note: null,
  });
  const open = (await paymentBalance(pool, scope, invoice.id)).openMinor;
  await payments.record(actor, invoice.id, {
    receivedOn: tenantDay(),
    amountMinor: open,
    method: 'cash',
    note: null,
  });
  const repo = workflowRepository(pool, scope);
  const flow = await repo.create(
    actor,
    workflow('Dokumente', [
      step('Angebot nachhaken', 'offer_sent', 1, 'weeks', 'after'),
      step('Danke sagen', 'offer_accepted', 0),
      step('AB nachfassen', 'order_confirmation_sent', 1, 'days', 'after'),
      step('Zahlung prüfen', 'invoice_sent', 14, 'days', 'after'),
      step('Beleg ablegen', 'invoice_paid', 2, 'days', 'after'),
      step('Anzahlung verbuchen', 'deposit_invoice_paid', 0),
    ]),
  );
  // PAY-CANCEL-01: a cancelled payment is no payment, so the step that waits
  // for the money does not start.
  const cancelled = (at: string | null) =>
    pool.query(
      `UPDATE document_payments SET cancelled_at=$2::timestamptz,
              cancelled_by=CASE WHEN $2::text IS NULL THEN NULL ELSE $3::uuid END
        WHERE tenant_id=$1`,
      [scope, at, actor],
    );
  await cancelled('2030-10-29T10:00:00Z');
  await repo.apply(actor, party, flow.id);
  expect(await eventTasks(scope, party)).not.toHaveProperty('Beleg ablegen');
  await cancelled(null);
  // The confirmation was never mailed and the deposit is only part-paid.
  expect(await eventTasks(scope, party)).toEqual({
    'Angebot nachhaken': ['2030-11-02', null],
    'Danke sagen': ['2030-10-26', null],
    'Zahlung prüfen': ['2030-11-11', null],
    'Beleg ablegen': [tenantDay(2), null],
  });
});

test('the workflow routes need a session, CSRF and valid input', async () => {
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
  registerWorkflowRoutes(app, pool, tenantId);
  const cookies = { '__Host-ak-session': 'synthetic-workflow-session' },
    headers = {
      origin: config.origin,
      'x-csrf-token': digest('csrf:synthetic-workflow-session'),
    };
  const send = (
    method: 'POST' | 'PUT',
    url: string,
    payload?: unknown,
    withCsrf = true,
  ) =>
    app.inject({
      method,
      url,
      cookies,
      headers: withCsrf ? headers : { origin: config.origin },
      ...(payload === undefined
        ? {}
        : { payload: payload as Record<string, unknown> }),
    });
  const body = workflow('Route', [step('Vorbereiten', 'event_start', 1)]);
  const party = await event(tenantId, { date: '2031-12-12' });
  try {
    expect((await app.inject('/api/v1/workflows')).statusCode).toBe(401);
    expect(
      (await app.inject({ url: '/api/v1/workflows?eventId=x', cookies }))
        .statusCode,
    ).toBe(400);
    expect(
      (await send('POST', '/api/v1/workflows', body, false)).statusCode,
    ).toBe(403);
    for (const invalid of [
      { ...body, name: ' ' },
      { ...body, steps: [] },
      { ...body, trigger: 'daily' },
      { ...body, steps: [{ ...body.steps[0], anchor: 'birthday' }] },
      { ...body, steps: [{ ...body.steps[0], offsetAmount: 1000 }] },
      { ...body, steps: [{ ...body.steps[0], offsetUnit: 'years' }] },
      { ...body, steps: [{ ...body.steps[0], dueTime: '9 Uhr' }] },
      {
        ...body,
        steps: [
          { ...body.steps[0], action: { kind: 'status', completes: true } },
        ],
      },
      { ...body, steps: [{ ...body.steps[0], statuses: ['lost'] }] },
      { ...body, steps: [{ ...body.steps[0], untilAnchor: 'birthday' }] },
      { ...body, steps: [{ ...body.steps[0], repeatDays: 0, repeatMax: 2 }] },
      { ...body, steps: [{ ...body.steps[0], repeatDays: 7, repeatMax: 11 }] },
      {
        ...body,
        steps: [{ ...body.steps[0], repeatDays: 7, repeatMax: null }],
      },
    ])
      expect(
        (await send('POST', '/api/v1/workflows', invalid)).statusCode,
      ).toBe(400);
    // An hour offset ignores a clock time instead of failing.
    const created = await send('POST', '/api/v1/workflows', {
      ...body,
      steps: [
        { ...step('Aufbau', 'event_start', 2, 'hours'), dueTime: '09:00' },
      ],
    });
    expect(created.statusCode).toBe(201);
    const saved = created.json();
    expect(saved.steps[0]).toMatchObject({
      offsetUnit: 'hours',
      dueTime: null,
    });
    const listed = await app.inject({
      url: `/api/v1/workflows?eventId=${party}`,
      cookies,
    });
    expect(listed.statusCode).toBe(200);
    expect(
      listed.json().find((w: { id: string }) => w.id === saved.id),
    ).toMatchObject({ applied: false });
    const preview = { ...body, version: 1 };
    expect(
      (
        await send(
          'POST',
          `/api/v1/workflows/${saved.id}/preview`,
          preview,
          false,
        )
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await send('POST', `/api/v1/workflows/${saved.id}/preview`, {
          ...preview,
          version: 0,
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (await send('POST', `/api/v1/workflows/${randomUUID()}/preview`, preview))
        .statusCode,
    ).toBe(404);
    expect(
      (
        await send('POST', `/api/v1/workflows/${saved.id}/preview`, preview)
      ).json(),
    ).toEqual({ count: 0, examples: [] });
    const update = { ...body, version: 1 };
    expect(
      (await send('PUT', `/api/v1/workflows/${randomUUID()}`, update))
        .statusCode,
    ).toBe(404);
    expect(
      (await send('PUT', `/api/v1/workflows/${saved.id}`, update)).statusCode,
    ).toBe(200);
    expect(
      (await send('PUT', `/api/v1/workflows/${saved.id}`, update)).statusCode,
    ).toBe(409);
    expect(
      (await send('POST', `/api/v1/workflows/${saved.id}/duplicate`))
        .statusCode,
    ).toBe(201);
    expect(
      (await send('POST', `/api/v1/workflows/${randomUUID()}/duplicate`))
        .statusCode,
    ).toBe(404);
    expect(
      (
        await send('POST', `/api/v1/events/${party}/workflows`, {
          workflowId: saved.id,
        })
      ).statusCode,
    ).toBe(204);
    expect(
      (
        await send('POST', `/api/v1/events/${party}/workflows`, {
          workflowId: randomUUID(),
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await send('POST', `/api/v1/events/${party}/workflows`, {
          workflowId: 'x',
        })
      ).statusCode,
    ).toBe(400);
  } finally {
    await app.close();
  }
});

test('impact preview rolls back changes and respects pinned tasks, versions and tenant access', async () => {
  const repo = workflowRepository(pool, tenantId);
  const tasks = taskRepository(pool, tenantId);
  const party = await event(tenantId, { date: '2034-05-20' });
  const flow = await repo.create(
    userId,
    workflow('Fiktiver Vorschauablauf', [
      step('Fiktive Vorbereitung', 'event_start', 1, 'days', 'before', '09:00'),
      step('Fiktive Prüfung', 'event_start', 2),
      step('Fiktive Entfernung', 'event_start', 3),
    ]),
  );
  await repo.apply(userId, party, flow.id);
  const original = await tasks.list({ status: 'open', eventId: party });
  const pinned = original.find((task) => task.title === 'Fiktive Prüfung')!;
  await tasks.update(userId, pinned.id, { ...pinned, dueDate: '2034-05-10' });
  const before = await tasks.list({ status: 'all', eventId: party });
  const input = {
    ...flow,
    version: flow.version,
    steps: flow.steps.slice(0, 2).map((s) => ({ ...s, offsetAmount: 5 })),
  };
  const result = await repo.preview(userId, flow.id, input);
  expect(result.count).toBe(2);
  expect(result.examples).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        title: 'Fiktive Vorbereitung',
        change: expect.stringContaining('15.05.2034'),
      }),
      expect.objectContaining({
        title: 'Fiktive Entfernung',
        change: expect.stringContaining('bleibt bestehen'),
      }),
    ]),
  );
  expect(await tasks.list({ status: 'all', eventId: party })).toEqual(before);
  expect((await repo.list()).find((w) => w.id === flow.id)).toEqual(flow);
  await expect(repo.preview(otherUser, flow.id, input)).rejects.toThrow();
  await expect(
    workflowRepository(pool, otherTenant).preview(otherUser, flow.id, input),
  ).rejects.toThrow('not_found');
  await expect(
    repo.preview(userId, flow.id, { ...input, version: flow.version + 1 }),
  ).rejects.toThrow('conflict');
  expect((await repo.preview(userId, flow.id, { ...flow })).count).toBe(0);
  const lapsed = await repo.preview(userId, flow.id, {
    ...flow,
    steps: flow.steps.map((s, index) =>
      index === 0 ? { ...s, untilAnchor: 'event_start' } : s,
    ),
  });
  expect(lapsed).toMatchObject({
    count: 1,
    examples: [{ title: 'Fiktive Vorbereitung', change: 'Aufgabe entfällt' }],
  });
});
