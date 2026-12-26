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
  mailRepository,
  registerMailRoutes,
} from '../../packages/core/src/mail.js';
import {
  runMailboxSyncPass,
  type MailboxMessage,
} from '../../packages/core/src/mail-inbox.js';

// IMAP-03a: header-only assignment like Bookitup, plus the operator's
// suggestion and "Event zuweisen". Every person, event and address is fictional.
const tenantId = randomUUID(),
  email = 'assign.owner@example.invalid',
  password = 'Fictional password 123!',
  key = Buffer.alloc(32, 7),
  now = new Date('2030-06-15T10:00:00Z');
let container: StartedPostgreSqlContainer,
  pool: Pool,
  app: FastifyInstance,
  cookie: string,
  csrf: string,
  accountId: string;
const ids = {
  single: randomUUID(),
  several: randomUUID(),
  past: randomUUID(),
  twin1: randomUUID(),
  twin2: randomUUID(),
  replied: randomUUID(),
  singleOpen: randomUUID(),
  singlePast: randomUUID(),
  severalLater: randomUUID(),
  severalSoon: randomUUID(),
  pastOnly: randomUUID(),
  removed: randomUUID(),
};

async function contact(id: string, address: string, state = 'active') {
  await pool.query(
    `INSERT INTO contacts (tenant_id,id,kind,name,contact_person,street,postal_code,
       city,country,email,phone,mobile,phone_key,mobile_key,state,version)
     VALUES ($1,$2,'private','Fiktive Person','','','','','DE',$3,'','','','',$4,1)`,
    [tenantId, id, address, state],
  );
}
async function event(
  id: string,
  date: string | null,
  contactId: string | null,
  status = 'option',
) {
  await pool.query(
    `INSERT INTO events (tenant_id,id,name,status,source,event_date,time_zone,
       description,notes_html)
     VALUES ($1,$2,$3,$4,'Fiktiv',$5,'Europe/Berlin','','')`,
    [tenantId, id, 'Fiktives Event ' + id.slice(0, 4), status, date],
  );
  if (contactId)
    await pool.query(
      `INSERT INTO event_contacts (tenant_id,event_id,contact_id,role)
       VALUES ($1,$2,$3,'primary')`,
      [tenantId, id, contactId],
    );
}

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  await bootstrapAccess(pool, tenantId, email, 'Fictional assign', 'UTC');
  await bootstrapPassword(
    pool,
    tenantId,
    email,
    'fictional.assign',
    () => password,
  );
  const actorId = (
    await pool.query<{ user_id: string }>(
      'SELECT user_id FROM allowed_accounts WHERE tenant_id=$1',
      [tenantId],
    )
  ).rows[0]!.user_id;
  accountId = (
    await mailRepository(pool, tenantId, key).saveAccount(actorId, {
      name: 'Fictional inbox',
      fromAddress: 'info@example.invalid',
      smtpHost: 'smtp.example.invalid',
      smtpPort: 587,
      imapHost: 'imap.example.invalid',
      imapPort: 993,
      username: 'info@example.invalid',
      secret: 'synthetic-imap-secret',
    })
  ).id;
  await contact(ids.single, 'single@example.invalid');
  await contact(ids.several, 'several@example.invalid');
  await contact(ids.past, 'past@example.invalid');
  await contact(ids.twin1, 'twin@example.invalid');
  await contact(ids.twin2, 'twin@example.invalid');
  await event(ids.singleOpen, '2030-07-01', ids.single);
  await event(ids.singlePast, '2030-06-14', ids.single);
  await event(ids.severalLater, '2030-09-01', ids.several, 'booked');
  await event(ids.severalSoon, '2030-06-15', ids.several, 'inquiry');
  await event(ids.pastOnly, '2030-06-01', ids.past);
  await event(ids.replied, null, null, 'cancelled');
  await event(ids.removed, '2030-08-01', ids.past);
  await pool.query(
    `UPDATE events SET deleted_at=now(), deleted_by=$2 WHERE tenant_id=$1 AND id=$3`,
    [tenantId, actorId, ids.removed],
  );
  // A mail we sent at an event (even a cancelled one) answers with its event.
  await pool.query(
    `INSERT INTO mail_messages (tenant_id,id,account_id,direction,folder,
       send_state,sent_at,message_id,event_id,contact_id)
     VALUES ($1,$2,$3,'out','sent','sent',now(),'<sent-1@example.invalid>',$4,$5)`,
    [tenantId, randomUUID(), accountId, ids.replied, ids.single],
  );
  app = Fastify();
  await registerAuth(app, pool, {
    mode: 'password',
    origin: 'https://admin.example.invalid',
    tenantId,
  });
  registerMailRoutes(app, pool, tenantId, { key });
  const login = await app.inject({
    method: 'POST',
    url: '/auth/login',
    headers: { origin: 'https://admin.example.invalid' },
    payload: { identifier: 'fictional.assign', password },
  });
  const session = login.cookies[0]!;
  cookie = `${session.name}=${session.value}`;
  csrf = (
    await app.inject({
      url: '/auth/me',
      headers: { cookie, origin: 'https://admin.example.invalid' },
    })
  ).json().csrfToken;
}, 120000);

afterAll(async () => {
  await app?.close();
  await pool?.end();
  await container?.stop();
});

const raw = (uid: number, from: string, extra: string[] = []) =>
  ({
    uid,
    receivedAt: now,
    source: Buffer.from(
      [
        `From: ${from}`,
        'To: info@example.invalid',
        `Subject: Fiktiv ${uid}`,
        `Message-ID: <in-${uid}@example.invalid>`,
        ...extra,
        '',
        'Synthetischer Text',
      ].join('\r\n'),
    ),
  }) satisfies MailboxMessage;

const rows = async () =>
  Object.fromEntries(
    (
      await pool.query<{
        id: string;
        subject: string;
        event_id: string | null;
        contact_id: string | null;
        suggested_event_id: string | null;
      }>(
        `SELECT id::text, subject, event_id::text, contact_id::text, suggested_event_id::text
           FROM mail_messages WHERE tenant_id=$1 AND direction='in'`,
        [tenantId],
      )
    ).rows.map((row) => [row.subject, row]),
  );

test('the sync assigns by reply headers and only suggests address matches', async () => {
  const messages = [
    // A reply to our mail follows that mail's event, whatever the sender.
    raw(1, 'several@example.invalid', [
      'In-Reply-To: <unknown@example.invalid>',
      'References: <sent-1@example.invalid> <unknown@example.invalid>',
    ]),
    raw(2, 'Single <Single@Example.invalid>'),
    raw(3, 'several@example.invalid'),
    raw(4, 'past@example.invalid'),
    raw(5, 'twin@example.invalid'),
    raw(6, 'stranger@example.invalid'),
  ];
  const imported = await runMailboxSyncPass(pool, () => undefined, {
    createReader: () => ({
      read: async () => ({ uidValidity: 1n, messages }),
    }),
    key,
    now: () => now,
  });
  expect(imported).toBe(6);
  const found = await rows();
  expect(found['Fiktiv 1']).toMatchObject({
    event_id: ids.replied,
    contact_id: ids.single,
    suggested_event_id: null,
  });
  // A single open event is suggested for manual selection.
  expect(found['Fiktiv 2']).toMatchObject({
    event_id: null,
    contact_id: ids.single,
    suggested_event_id: ids.singleOpen,
  });
  // Several open events: the contact is known, the next event is suggested.
  expect(found['Fiktiv 3']).toMatchObject({
    event_id: null,
    contact_id: ids.several,
    suggested_event_id: ids.severalSoon,
  });
  expect(found['Fiktiv 4']).toMatchObject({
    event_id: null,
    contact_id: ids.past,
    suggested_event_id: null,
  });
  // Two contacts share the address: nobody is guessed.
  expect(found['Fiktiv 5']).toMatchObject({ event_id: null, contact_id: null });
  expect(found['Fiktiv 6']).toMatchObject({ event_id: null, contact_id: null });
});

test('the list offers "ohne Eventbezug" with the suggestion, and assigning settles it', async () => {
  const get = async (url: string) => app.inject({ url, headers: { cookie } });
  const unassigned = await get(
    '/api/v1/mail/messages?folder=inbox&unassigned=true',
  );
  expect(unassigned.statusCode).toBe(200);
  const list = unassigned.json() as {
    id: string;
    subject: string;
    suggestedEventId: string | null;
    suggestedEventName: string | null;
  }[];
  expect(list.map((row) => row.subject).sort()).toEqual([
    'Fiktiv 2',
    'Fiktiv 3',
    'Fiktiv 4',
    'Fiktiv 5',
    'Fiktiv 6',
  ]);
  const suggested = list.find((row) => row.subject === 'Fiktiv 3')!;
  expect(suggested).toMatchObject({
    suggestedEventId: ids.severalSoon,
    suggestedEventName: 'Fiktives Event ' + ids.severalSoon.slice(0, 4),
  });
  // MAIL-THREAD-02: the event asks for its own mails and the suggested ones.
  const inEvent = async (extra: string) =>
    (
      (
        await get(`/api/v1/mail/messages?eventId=${ids.severalSoon}${extra}`)
      ).json() as { subject: string }[]
    ).map((row) => row.subject);
  expect(await inEvent('')).toEqual([]);
  expect(await inEvent('&includeSuggested=true')).toEqual(['Fiktiv 3']);
  const assign = (id: string, eventId: unknown, withCookie = true) =>
    app.inject({
      method: 'POST',
      url: `/api/v1/mail/messages/${id}/assign`,
      headers: {
        ...(withCookie ? { cookie } : {}),
        origin: 'https://admin.example.invalid',
        'x-csrf-token': csrf,
      },
      payload: { eventId },
    });
  expect((await assign(suggested.id, ids.severalSoon, false)).statusCode).toBe(
    401,
  );
  expect((await assign(suggested.id, 'not-a-uuid')).statusCode).toBe(400);
  expect((await assign(suggested.id, ids.removed)).statusCode).toBe(404);
  expect((await assign(randomUUID(), ids.severalSoon)).statusCode).toBe(404);
  expect((await assign(suggested.id, ids.severalLater)).statusCode).toBe(204);
  expect((await rows())['Fiktiv 3']).toMatchObject({
    event_id: ids.severalLater,
    suggested_event_id: null,
  });
  // The event's mail list now shows it; taking it off returns it to the folder.
  const atEvent = await get(
    `/api/v1/mail/messages?eventId=${ids.severalLater}`,
  );
  expect(
    (atEvent.json() as { subject: string }[]).map((r) => r.subject),
  ).toEqual(['Fiktiv 3']);
  expect((await assign(suggested.id, null)).statusCode).toBe(204);
  expect((await rows())['Fiktiv 3']!.event_id).toBeNull();
  const audit = await pool.query(
    `SELECT count(*)::int AS n FROM audit_events
      WHERE tenant_id=$1 AND action='mail.message_assigned' AND record_id=$2`,
    [tenantId, suggested.id],
  );
  expect(audit.rows[0].n).toBe(2);
});

// MAIL-UI-01: each list row names the contact, the event with its date and
// whether the mail carries attachments, so the list reads like Bookitup's.
test('list rows carry contact name, event and an attachment flag', async () => {
  const found = await rows();
  const placed = found['Fiktiv 2']!,
    unknown = found['Fiktiv 6']!;
  await pool.query(
    `INSERT INTO mail_inbound_attachments (tenant_id,message_id,id,position,
       filename,size_bytes,state)
     VALUES ($1,$2,$3,0,'fiktiv.zip',10,'blocked_type')`,
    [tenantId, placed.id, randomUUID()],
  );
  const list = (
    await app.inject({
      url: '/api/v1/mail/messages?folder=inbox',
      headers: { cookie },
    })
  ).json() as Record<string, unknown>[];
  const byId = Object.fromEntries(list.map((row) => [row.id, row]));
  expect(byId[placed.id]).toMatchObject({
    contactName: 'Fiktive Person',
    eventName: null,
    eventDate: null,
    hasAttachments: true,
  });
  expect(byId[unknown.id]).toMatchObject({
    contactName: null,
    eventName: null,
    eventDate: null,
    hasAttachments: false,
  });
});

test('an incoming mail can be moved to the trash and restored to the inbox', async () => {
  const id = (
    await pool.query<{ id: string }>(
      `SELECT id::text FROM mail_messages WHERE tenant_id=$1 AND subject='Fiktiv 6'`,
      [tenantId],
    )
  ).rows[0]!.id;
  const move = (restore: boolean) =>
    app.inject({
      method: 'POST',
      url: `/api/v1/mail/messages/${id}/trash`,
      headers: {
        cookie,
        origin: 'https://admin.example.invalid',
        'x-csrf-token': csrf,
      },
      payload: { restore },
    });
  expect((await move(false)).statusCode).toBe(204);
  const folder = async () =>
    (await pool.query(`SELECT folder FROM mail_messages WHERE id=$1`, [id]))
      .rows[0].folder;
  expect(await folder()).toBe('trash');
  expect((await move(false)).statusCode).toBe(409);
  expect((await move(true)).statusCode).toBe(204);
  expect(await folder()).toBe('inbox');
});

test('"Kontakt anlegen" links the sender, then "Event daraus erstellen" places the mail', async () => {
  const post = (url: string, payload?: object) =>
    app.inject({
      method: 'POST',
      url,
      headers: {
        cookie,
        origin: 'https://admin.example.invalid',
        'x-csrf-token': csrf,
      },
      ...(payload ? { payload } : {}),
    });
  // A second mail of the unknown sender, still without a contact.
  await runMailboxSyncPass(pool, () => undefined, {
    createReader: () => ({
      read: async () => ({
        uidValidity: 1n,
        messages: [raw(7, 'stranger@example.invalid')],
      }),
    }),
    key,
    now: () => now,
  });
  const idOf = async (subject: string) =>
    (
      await pool.query<{ id: string }>(
        `SELECT id::text FROM mail_messages WHERE tenant_id=$1 AND subject=$2`,
        [tenantId, subject],
      )
    ).rows[0]!.id;
  const mail = await idOf('Fiktiv 7');
  // Without a contact there is no event to create.
  const early = await post(`/api/v1/mail/messages/${mail}/create-event`);
  expect(early.statusCode).toBe(409);
  expect(early.json()).toEqual({ error: 'contact_required' });
  const stranger = randomUUID();
  await contact(stranger, 'stranger@example.invalid');
  expect(
    (await post(`/api/v1/mail/messages/${mail}/contact`, {})).statusCode,
  ).toBe(400);
  expect(
    (
      await post(`/api/v1/mail/messages/${mail}/contact`, {
        contactId: randomUUID(),
      })
    ).statusCode,
  ).toBe(404);
  expect(
    (
      await post(`/api/v1/mail/messages/${randomUUID()}/contact`, {
        contactId: stranger,
      })
    ).statusCode,
  ).toBe(404);
  expect(
    (
      await post(`/api/v1/mail/messages/${mail}/contact`, {
        contactId: stranger,
      })
    ).statusCode,
  ).toBe(204);
  // Both mails of that address now name the contact; other senders do not.
  const found = await rows();
  expect(found['Fiktiv 6']!.contact_id).toBe(stranger);
  expect(found['Fiktiv 7']!.contact_id).toBe(stranger);
  expect(found['Fiktiv 5']!.contact_id).toBeNull();
  const created = await post(`/api/v1/mail/messages/${mail}/create-event`);
  expect(created.statusCode).toBe(201);
  const { eventId } = created.json() as { eventId: string };
  expect((await rows())['Fiktiv 7']!.event_id).toBe(eventId);
  const event = (
    await pool.query(
      `SELECT e.name, e.status, e.source, e.description, c.contact_id::text, c.role
         FROM events e JOIN event_contacts c
           ON c.tenant_id=e.tenant_id AND c.event_id=e.id
        WHERE e.tenant_id=$1 AND e.id=$2`,
      [tenantId, eventId],
    )
  ).rows;
  expect(event).toEqual([
    {
      name: 'Fiktive Person',
      status: 'inquiry',
      source: 'E-Mail',
      description: 'Aus der Mail: Fiktiv 7',
      contact_id: stranger,
      role: 'primary',
    },
  ]);
  // Once placed, a second press creates nothing.
  const again = await post(`/api/v1/mail/messages/${mail}/create-event`);
  expect(again.statusCode).toBe(409);
  expect(again.json()).toEqual({ error: 'already_exists' });
  expect(
    (await post(`/api/v1/mail/messages/${randomUUID()}/create-event`))
      .statusCode,
  ).toBe(404);
});

// IMAP-04: the logbook names placed mail; "erledigt" goes back as \Seen.
test('placed mail appears in the event logbook, from the sync and by hand', async () => {
  const logbook = async (eventId: string) =>
    (
      await pool.query<{ source: string; occurred_at: Date }>(
        `SELECT source, occurred_at FROM event_activities
          WHERE tenant_id=$1 AND event_id=$2 AND kind='mail_received'
          ORDER BY id`,
        [tenantId, eventId],
      )
    ).rows.map((row) => row.source);
  // Only the reply header assigns automatically.
  expect(await logbook(ids.replied)).toEqual(['Fiktiv 1']);
  expect(await logbook(ids.singleOpen)).toEqual([]);
  // By hand: the earlier assignment of Fiktiv 3 to severalLater.
  expect(await logbook(ids.severalLater)).toEqual(['Fiktiv 3']);
  // "Event daraus erstellen" of Fiktiv 7.
  const created = (
    await pool.query<{ event_id: string }>(
      `SELECT event_id::text FROM mail_messages WHERE tenant_id=$1 AND subject='Fiktiv 7'`,
      [tenantId],
    )
  ).rows[0]!.event_id;
  expect(await logbook(created)).toEqual(['Fiktiv 7']);
  const { readEventActivities } =
    await import('../../packages/core/src/event-activity.js');
  const { database } = await import('../../packages/core/src/database.js');
  const entries = await readEventActivities(
    database(pool),
    tenantId,
    ids.singleOpen,
  );
  expect(entries.filter((entry) => entry.kind === 'mail_received')).toEqual([]);
});

test('"erledigt" feeds "Unerledigt", the bell and the \\Seen write-back', async () => {
  const send = (method: 'GET' | 'POST', url: string, payload?: object) =>
    app.inject({
      method,
      url,
      headers: {
        cookie,
        origin: 'https://admin.example.invalid',
        'x-csrf-token': csrf,
      },
      ...(payload ? { payload } : {}),
    });
  const id = async (subject: string) =>
    (
      await pool.query<{ id: string }>(
        `SELECT id::text FROM mail_messages WHERE tenant_id=$1 AND subject=$2`,
        [tenantId, subject],
      )
    ).rows[0]!.id;
  const bell = async () =>
    (await send('GET', '/api/v1/mail/open-inbound')).json() as {
      count: number;
      items: { subject: string; eventId: string | null }[];
    };
  expect(
    (await app.inject({ url: '/api/v1/mail/open-inbound' })).statusCode,
  ).toBe(401);
  // MAIL-SORT-01: mail nobody can place (no contact, event, suggestion or
  // answer to our own mail) waits in "Sonstige" and stays out of the bell.
  const other = (
    await send('GET', '/api/v1/mail/messages?folder=inbox&other=true')
  ).json() as { subject: string }[];
  const customer = (
    await send('GET', '/api/v1/mail/messages?folder=inbox&customer=true')
  ).json() as { subject: string }[];
  expect(other.map((row) => row.subject)).toEqual(['Fiktiv 5']);
  expect(customer.map((row) => row.subject)).not.toContain('Fiktiv 5');
  const before = await bell();
  expect(before.count).toBe(6);
  expect(before.items).toHaveLength(6);
  expect(before.items.map((item) => item.subject)).not.toContain('Fiktiv 5');
  expect(
    before.items.find((item) => item.subject === 'Fiktiv 2'),
  ).toMatchObject({
    eventId: null,
  });
  const one = await id('Fiktiv 1'),
    two = await id('Fiktiv 2');
  expect(
    (await send('POST', `/api/v1/mail/messages/${one}/done`, {})).statusCode,
  ).toBe(400);
  expect(
    (
      await send('POST', `/api/v1/mail/messages/${randomUUID()}/done`, {
        done: true,
      })
    ).statusCode,
  ).toBe(404);
  for (const mail of [one, two])
    expect(
      (await send('POST', `/api/v1/mail/messages/${mail}/done`, { done: true }))
        .statusCode,
    ).toBe(204);
  expect((await bell()).count).toBe(4);
  const open = (
    await send('GET', '/api/v1/mail/messages?folder=inbox&open=true')
  ).json() as {
    subject: string;
  }[];
  expect(open.map((row) => row.subject)).not.toContain('Fiktiv 1');
  expect(open).toHaveLength(5);
  // The next pass writes \Seen for both; a failed write keeps them pending.
  const calls: unknown[] = [];
  let written = false;
  const pass = () =>
    runMailboxSyncPass(pool, () => undefined, {
      createReader: () => ({
        read: async (_cursor, _since, _limit, seen) => {
          calls.push(seen);
          return { uidValidity: 1n, messages: [], seenWritten: written };
        },
      }),
      key,
      now: () => now,
    });
  await pass();
  expect(calls.at(-1)).toEqual({ uidValidity: 1n, add: [1, 2], remove: [] });
  written = true;
  await pass();
  await pass();
  // Written once, nothing left to write.
  expect(calls.at(-1)).toBeUndefined();
  // Reopened: the flag is taken back on the next pass.
  await send('POST', `/api/v1/mail/messages/${one}/done`, { done: false });
  await pass();
  expect(calls.at(-1)).toEqual({ uidValidity: 1n, add: [], remove: [1] });
  await pass();
  expect(calls.at(-1)).toBeUndefined();
  const audit = await pool.query(
    `SELECT count(*)::int AS n FROM audit_events
      WHERE tenant_id=$1 AND action='mail.message_done'`,
    [tenantId],
  );
  expect(audit.rows[0].n).toBe(3);
});

// MAIL-SORT-01: an answer to one of our own mails is customer mail even when
// neither the sender nor an event is known.
test('an answer to our own mail counts as customer mail', async () => {
  await pool.query(
    `INSERT INTO mail_messages (tenant_id,id,account_id,direction,folder,
       subject,from_address,in_reply_to)
     VALUES ($1,$2,$3,'in','inbox','Fiktive Rückfrage','neu@example.invalid',
             '<sent-1@example.invalid>'),
            ($1,$4,$3,'in','inbox','Fiktiver Newsletter','news@example.invalid',
             '<fremd@example.invalid>')`,
    [tenantId, randomUUID(), accountId, randomUUID()],
  );
  const listed = async (query: string) =>
    (
      (
        await app.inject({
          url: '/api/v1/mail/messages?folder=inbox&' + query,
          headers: { cookie, origin: 'https://admin.example.invalid' },
        })
      ).json() as { subject: string }[]
    ).map((row) => row.subject);
  expect(await listed('customer=true')).toContain('Fiktive Rückfrage');
  expect(await listed('other=true')).not.toContain('Fiktive Rückfrage');
  expect(await listed('other=true')).toContain('Fiktiver Newsletter');
});

// MAIL-UI-04: the folder numbers match the open lists and need a session.
test('the folder counts match the open folder lists', async () => {
  const get = (url: string) =>
    app.inject({
      url,
      headers: { cookie, origin: 'https://admin.example.invalid' },
    });
  expect(
    (await app.inject({ url: '/api/v1/mail/folder-counts' })).statusCode,
  ).toBe(401);
  const counts = (await get('/api/v1/mail/folder-counts')).json() as Record<
    string,
    number
  >;
  const open = async (query: string) =>
    (
      (await get('/api/v1/mail/messages?folder=inbox&' + query)).json() as {
        editState: string;
      }[]
    ).filter((row) => row.editState === 'open').length;
  expect(counts).toEqual({
    open: await open('open=true&customer=true'),
    unassigned: await open('unassigned=true&customer=true'),
    other: await open('other=true'),
    planned: 0,
    failed: 0,
  });
  expect(counts.other).toBeGreaterThan(0);
});

test('event choices distinguish matching events with effective venue and contact', async () => {
  await pool.query(
    'UPDATE events SET venue_override=true, venue=$3 WHERE tenant_id=$1 AND id=$2',
    [tenantId, ids.severalSoon, 'Fiktiver Saal Nord'],
  );
  const url = '/api/v1/mail/event-choices?q=several%40example.invalid';
  expect((await app.inject({ url })).statusCode).toBe(401);
  expect(
    (
      await app.inject({
        url: '/api/v1/mail/event-choices?q=x',
        headers: { cookie },
      })
    ).statusCode,
  ).toBe(400);
  const response = await app.inject({ url, headers: { cookie } });
  expect(response.statusCode).toBe(200);
  const body = response.json() as { total: number; events: unknown[] };
  expect(body.total).toBe(2);
  expect(body.events).toContainEqual(
    expect.objectContaining({
      id: ids.severalSoon,
      eventDate: '2030-06-15',
      locationName: 'Fiktiver Saal Nord',
      contactName: 'Fiktive Person',
    }),
  );
  expect(body.events).toContainEqual(
    expect.objectContaining({
      id: ids.severalLater,
      locationName: null,
      contactName: 'Fiktive Person',
    }),
  );
});

test('inline choices keep the suggested event beyond the limit and exclude old or cancelled events', async () => {
  await event(randomUUID(), '2035-01-01', ids.several, 'cancelled');
  await pool.query(
    `WITH inserted AS (
       INSERT INTO events (tenant_id,id,name,status,source,event_date,time_zone,description,notes_html)
       SELECT $1,gen_random_uuid(),'Fiktiver Alttermin ' || n,'option','Fiktiv','2000-01-01','Europe/Berlin','',''
       FROM generate_series(1,21) n RETURNING id
     ) INSERT INTO event_contacts (tenant_id,event_id,contact_id,role)
       SELECT $1,id,$2,'primary' FROM inserted`,
    [tenantId, ids.several],
  );
  const url =
    '/api/v1/mail/event-choices?q=several%40example.invalid&suggestedId=' +
    ids.severalLater;
  const response = await app.inject({ url, headers: { cookie } });
  expect(response.statusCode).toBe(200);
  const body = response.json() as { events: { id: string }[]; total: number };
  expect(body.events.map((event) => event.id)).toEqual([
    ids.severalLater,
    ids.severalSoon,
  ]);
  expect(body.total).toBe(2);
  const missing = await app.inject({
    url:
      '/api/v1/mail/event-choices?q=several%40example.invalid&suggestedId=' +
      randomUUID(),
    headers: { cookie },
  });
  expect(missing.json()).toEqual({ events: [], total: 0 });
  const manual = await app.inject({
    url: '/api/v1/mail/event-choices?q=several%40example.invalid',
    headers: { cookie },
  });
  expect((manual.json() as { total: number }).total).toBeGreaterThan(20);
});
