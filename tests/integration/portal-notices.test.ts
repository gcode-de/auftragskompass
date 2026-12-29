import { afterAll, beforeAll, expect, test, vi } from 'vitest';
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
  addPortalNotice,
  portalNoticeMessage,
  registerPortalNoticeRoutes,
  type PortalNotice,
} from '../../packages/core/src/portal-notices.js';
import {
  encryptTelegramToken,
  startTelegramNotifications,
} from '../../packages/core/src/telegram.js';

// PORTAL-08: what a customer did reaches the operator twice: by Telegram and
// on the start page, where it stays until ticked off.
const tenantId = randomUUID(),
  eventId = randomUUID(),
  password = 'Fictional password 123!',
  key = Buffer.alloc(32, 7);
const config = {
  mode: 'password' as const,
  origin: 'https://admin.example.invalid',
  tenantId,
};
let container: StartedPostgreSqlContainer,
  pool: Pool,
  app: FastifyInstance,
  headers: Record<string, string>;
beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  const email = 'notice.owner@example.invalid';
  await bootstrapAccess(pool, tenantId, email, 'Fictional', 'Europe/Berlin');
  await bootstrapPassword(
    pool,
    tenantId,
    email,
    'fictional.notice',
    () => password,
  );
  await pool.query(
    `INSERT INTO events(tenant_id,id,name,status,source,time_zone,description,notes_html,event_date)
     VALUES($1,$2,'Fictional notice event','booked','Fictional source','Europe/Berlin','','','2031-06-14')`,
    [tenantId, eventId],
  );
  app = Fastify();
  await registerAuth(app, pool, config);
  registerPortalNoticeRoutes(app, pool, tenantId);
  const logged = await app.inject({
    method: 'POST',
    url: '/auth/login',
    headers: { origin: config.origin },
    payload: { identifier: 'fictional.notice', password },
  });
  const cookie = logged.cookies[0]!,
    session = {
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
const list = async () =>
  (
    await app.inject({ url: '/api/v1/portal-notices', headers })
  ).json() as PortalNotice[];
const see = (id: string, seen: boolean) =>
  app.inject({
    method: 'PUT',
    url: '/api/v1/portal-notices/' + id,
    headers,
    payload: { seen },
  });

test('files are gathered, a refused booking comes first, ticking off is undoable', async () => {
  for (let count = 0; count < 3; count += 1)
    await addPortalNotice(pool, tenantId, eventId, 'files');
  await addPortalNotice(
    pool,
    tenantId,
    eventId,
    'booking_review',
    'resource_conflict',
  );
  expect((await app.inject('/api/v1/portal-notices')).statusCode).toBe(401);
  const rows = await list();
  expect(rows.map(({ kind, amount }) => [kind, amount])).toEqual([
    ['booking_review', 1],
    ['files', 3],
  ]);
  expect(rows[0]).toMatchObject({
    eventId,
    eventName: 'Fictional notice event',
    eventDate: '2031-06-14',
  });
  const files = rows[1]!.id;
  expect((await see(files, true)).statusCode).toBe(204);
  expect(await list()).toHaveLength(1);
  expect((await see(files, false)).statusCode).toBe(204);
  expect(await list()).toHaveLength(2);
  // A newer sending keeps its own row; the old one cannot come back beside it.
  await see(files, true);
  await addPortalNotice(pool, tenantId, eventId, 'files');
  expect((await see(files, false)).statusCode).toBe(404);
  expect((await see(randomUUID(), true)).statusCode).toBe(404);
  expect(await list()).toHaveLength(2);
});

test('Telegram names the event and its link, once, and never old news', async () => {
  await pool.query('DELETE FROM portal_notices');
  const token = encryptTelegramToken('123456:fictional', key);
  await pool.query(
    `INSERT INTO telegram_settings(tenant_id, token_ciphertext, token_nonce, token_tag, chat_id, topic_id, enabled)
     VALUES($1,$2,$3,$4,'fictional-chat',NULL,true)`,
    [tenantId, token.ciphertext, token.nonce, token.tag],
  );
  await addPortalNotice(pool, tenantId, eventId, 'photos_extended');
  await pool.query(
    `UPDATE portal_notices SET created_at = now() - interval '2 days'`,
  );
  await addPortalNotice(
    pool,
    tenantId,
    eventId,
    'booking_confirmed',
    'Angebot SYN-1, Fictional Booker',
  );
  const sent: { chat_id: string; text: string }[] = [];
  const run = async () => {
    const loop = startTelegramNotifications(
      pool,
      key,
      () => {},
      async (_url, init) => {
        sent.push(JSON.parse(String(init?.body)));
        return Response.json({ ok: true });
      },
      'https://admin.example.invalid/',
    );
    await loop.stop();
  };
  await run();
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  await run();
  expect(sent).toEqual([
    {
      chat_id: 'fictional-chat',
      text: `✅ Buchung online bestätigt: Angebot SYN-1, Fictional Booker\nFictional notice event · 14.06.2031\nhttps://admin.example.invalid/#event-${eventId}`,
    },
  ]);
  // Delivered is not seen: it stays on the start page.
  expect(await list()).toHaveLength(2);
});

test('every kind has its words', () => {
  const words = (kind: PortalNotice['kind'], amount = 1, detail = '') =>
    portalNoticeMessage(
      { eventId, eventName: 'X', eventDate: null, kind, amount, detail },
      '',
    );
  expect(words('files')).toMatch(/^📎 Neue Datei oder Nachricht.*\nX$/);
  expect(words('files', 4)).toContain('4 neue Dateien');
  expect(words('booking_review', 1, 'resource_conflict')).toContain('belegt');
  expect(words('booking_review', 1, 'anders')).toContain('von Hand buchen');
  expect(words('photos_extended')).toContain('30 Tage');
  expect(words('layout_approved', 1, 'v2')).toContain('freigegeben: v2');
  expect(words('layout_changes', 1, 'Größer')).toContain('wunsch');
});
