import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import Fastify, { type FastifyInstance } from 'fastify';
import { Pool } from 'pg';
import { createHash, randomUUID } from 'node:crypto';
import { migrate } from '../../packages/core/src/identity.js';
import { bootstrapAccess } from '../../packages/core/src/access.js';
import { bootstrapPassword } from '../../packages/core/src/password-access.js';
import { registerAuth } from '../../packages/core/src/auth.js';
import {
  portalExpiry,
  registerPortalRoutes,
  type PortalView,
} from '../../packages/core/src/portal.js';
import { deliverPortals } from '../../packages/core/src/portal-delivery.js';
import { createInquiryGateway } from '../../packages/core/src/inquiry-gateway.js';
import { migrateGateway } from '../../packages/core/src/gateway-operations.js';
import type { GatewayKey } from '../../packages/core/src/gateway-message.js';
import { artifactKey } from '../../packages/core/src/document-artifacts.js';
import {
  StorageError,
  type StorageAdapter,
} from '../../packages/core/src/storage.js';

// PORTAL-01: a customer link per event. The administration creates, renews
// and revokes it and releases finalized documents; the worker publishes the
// sealed content to the public gateway, which serves a page and the PDFs to
// the link's holder only.
const tenantId = randomUUID(),
  otherTenant = randomUUID(),
  email = 'portal.owner@example.invalid',
  password = 'Fictional password 123!';
const config = {
  mode: 'password' as const,
  origin: 'https://admin.example.invalid',
  tenantId,
};
const epoch = Math.floor(Date.now() / 1000),
  gatewayOrigin = 'https://fictional-gateway.example.invalid';
const core: GatewayKey = {
  id: 'fictional-core',
  tenantId,
  direction: 'core-to-gateway',
  secret: Buffer.alloc(32, 72),
  notBefore: epoch - 3600,
  expiresAt: epoch + 3600,
};
const gateway: GatewayKey = {
  ...core,
  id: 'fictional-gateway',
  direction: 'gateway-to-core',
  secret: Buffer.alloc(32, 73),
};
const files = new Map<string, Buffer>();
const store: StorageAdapter = {
  async put(key, bytes) {
    files.set(key, bytes);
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
let container: StartedPostgreSqlContainer,
  pool: Pool,
  gatewayPool: Pool,
  app: FastifyInstance,
  gatewayApp: FastifyInstance,
  headers: Record<string, string>;
const eventId = randomUUID(),
  otherEventId = randomUUID(),
  foreignEventId = randomUUID(),
  locationId = randomUUID(),
  invoiceId = randomUUID(),
  draftId = randomUUID(),
  otherInvoiceId = randomUUID(),
  templateId = randomUUID();
const pdf = Buffer.from('%PDF-1.7\nFictional invoice for a portal test\n%%EOF');
const pdfHash = createHash('sha256').update(pdf).digest('hex');

async function insertEvent(tenant: string, id: string) {
  await pool.query(
    `INSERT INTO events(tenant_id,id,name,status,source,time_zone,description,notes_html,
       event_date,starts_at,ends_at,location_id)
     VALUES($1,$2,'Fictional portal event','booked','Fictional source','Europe/Berlin','','',
       DATE '2031-06-14', TIMESTAMPTZ '2031-06-14 16:00:00+00', TIMESTAMPTZ '2031-06-14 22:00:00+00',
       $3)`,
    [tenant, id, tenant === tenantId ? locationId : null],
  );
}
async function insertDocument(
  id: string,
  event: string,
  state: 'final' | 'draft',
  number: string | null,
) {
  await pool.query(
    `INSERT INTO documents (tenant_id,id,kind,template_id,event_id,state,number,issued_at,finalized_at,
       snapshot_hash,pdf_hash,net_minor,tax_minor,gross_minor)
     VALUES ($1,$2,'invoice',$7,$3,$4,$5,TIMESTAMPTZ '2031-05-02 10:00:00+00',
       CASE WHEN $4 = 'final' THEN now() END,
       CASE WHEN $4 = 'final' THEN $6 END, CASE WHEN $4 = 'final' THEN $6 END,
       50000,9500,59500)`,
    [tenantId, id, event, state, number, pdfHash, templateId],
  );
}

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  await pool.query('CREATE DATABASE fictional_portal_gateway');
  gatewayPool = new Pool({
    connectionString: container
      .getConnectionUri()
      .replace(/\/[^/]+$/, '/fictional_portal_gateway'),
  });
  await migrateGateway(gatewayPool);
  await bootstrapAccess(
    pool,
    tenantId,
    email,
    'Fictional tenant',
    'Europe/Berlin',
  );
  await bootstrapAccess(
    pool,
    otherTenant,
    'other.portal@example.invalid',
    'Fictional other tenant',
    'Europe/Berlin',
  );
  await bootstrapPassword(
    pool,
    tenantId,
    email,
    'fictional.portal',
    () => password,
  );
  await pool.query(
    `INSERT INTO locations(tenant_id,id,name,street,postal_code,city,country,state)
     VALUES($1,$2,'Fictional Hall','Example Road 1','12345','Sampletown','DE','active')`,
    [tenantId, locationId],
  );
  await pool.query(
    `INSERT INTO document_layouts(tenant_id,sender_name,sender_street,sender_postal_code,
       sender_city,primary_color,text_color,font_family)
     VALUES($1,'Fictional Photo Booth','Example Road 2','12345','Sampletown','#1d5191','#282828','sans')`,
    [tenantId],
  );
  await pool.query(
    `INSERT INTO document_templates (tenant_id,id,kind,name,subject,intro_text,outro_text,validity_days,state,version)
     VALUES ($1,$2,'invoice','Fictional portal template','','','',14,'active',1)`,
    [tenantId, templateId],
  );
  await insertEvent(tenantId, eventId);
  await insertEvent(tenantId, otherEventId);
  await insertEvent(otherTenant, foreignEventId);
  await insertDocument(invoiceId, eventId, 'final', 'RE-SYN-7');
  await insertDocument(draftId, eventId, 'draft', null);
  await insertDocument(otherInvoiceId, otherEventId, 'final', 'RE-SYN-8');
  await store.put(artifactKey(pdfHash), pdf);
  app = Fastify();
  await registerAuth(app, pool, config);
  registerPortalRoutes(app, pool, tenantId, { gatewayOrigin });
  const logged = await app.inject({
    method: 'POST',
    url: '/auth/login',
    headers: { origin: config.origin },
    payload: { identifier: 'fictional.portal', password },
  });
  const cookie = logged.cookies[0]!;
  const session = {
    cookie: `${cookie.name}=${cookie.value}`,
    origin: config.origin,
  };
  const me = await app.inject({ url: '/auth/me', headers: session });
  headers = { ...session, 'x-csrf-token': me.json().csrfToken };
  gatewayApp = await createInquiryGateway({
    pool: gatewayPool,
    storage: {
      tenantId,
      keys: [{ id: 'fictional-storage', secret: Buffer.alloc(32, 71) }],
      activeKeyId: 'fictional-storage',
      retentionHours: 24,
      maxStored: 100,
    },
    syncKeys: [core, gateway],
    responseKeyId: gateway.id,
    allowedOrigins: ['https://fictional-site.example.invalid'],
  });
});
afterAll(async () => {
  await app?.close();
  await gatewayApp?.close();
  await gatewayPool?.end();
  await pool?.end();
  await container?.stop();
});
afterEach(() => vi.unstubAllGlobals());

function viaGateway() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const result = await gatewayApp.inject({
        method: 'POST',
        url: url.slice(gatewayOrigin.length),
        headers: { 'content-type': 'application/json' },
        payload: init.body as string,
      });
      return new Response(result.body, {
        status: result.statusCode,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
}
const deliver = () =>
  deliverPortals(
    pool,
    tenantId,
    { origin: gatewayOrigin, requestKey: core, responseKeys: [gateway] },
    store,
  );
const portal = (method: 'GET' | 'POST' | 'DELETE', event = eventId) =>
  app.inject({ method, url: `/api/v1/events/${event}/portal`, headers });
const release = (document: string, released: boolean, event = eventId) =>
  app.inject({
    method: 'PUT',
    url: `/api/v1/events/${event}/portal/documents/${document}`,
    headers,
    payload: { released },
  });
const tokenOf = (view: PortalView) => view.link!.url.split('/').at(-1)!;
const publicPath = (view: PortalView) => new URL(view.link!.url).pathname;

test('a link is created, lists finalized documents and is renewed or revoked', async () => {
  const empty = await portal('GET');
  expect(empty.json()).toEqual({
    link: null,
    documents: [
      {
        id: invoiceId,
        kind: 'invoice',
        number: 'RE-SYN-7',
        issuedAt: '2031-05-02T10:00:00.000Z',
        grossMinor: 59500,
        released: false,
      },
    ],
    uploads: [],
    booking: { request: null, confirmation: null, withdrawal: null },
  });
  const created = (await portal('POST')).json() as PortalView;
  expect(created.link).toMatchObject({ published: false });
  expect(created.link!.url).toMatch(
    /^https:\/\/fictional-gateway\.example\.invalid\/kundenportal\/[A-Za-z0-9_-]{43}$/,
  );
  const renewed = (await portal('POST')).json() as PortalView;
  expect(tokenOf(renewed)).not.toBe(tokenOf(created));
  const { rows } = await pool.query(
    `SELECT count(*)::int AS active FROM portal_links
      WHERE tenant_id = $1 AND event_id = $2 AND revoked_at IS NULL`,
    [tenantId, eventId],
  );
  expect(rows[0].active).toBe(1);
  expect((await portal('DELETE')).json()).toMatchObject({ link: null });
  const audit = await pool.query(
    `SELECT action FROM audit_events WHERE tenant_id = $1 AND action LIKE 'portal.%' ORDER BY id`,
    [tenantId],
  );
  expect(audit.rows.map((row) => row.action)).toEqual([
    'portal.created',
    'portal.revoked',
    'portal.created',
    'portal.revoked',
  ]);
});

test('only a finalized document of the same event can be released', async () => {
  expect((await release(draftId, true)).statusCode).toBe(404);
  expect((await release(otherInvoiceId, true)).statusCode).toBe(404);
  expect((await portal('GET', foreignEventId)).statusCode).toBe(404);
  expect((await portal('POST', foreignEventId)).statusCode).toBe(404);
  const released = (await release(invoiceId, true)).json() as PortalView;
  expect(released.documents[0]!.released).toBe(true);
  // Releasing twice records one release only.
  await release(invoiceId, true);
  const audit = await pool.query(
    `SELECT count(*)::int AS n FROM audit_events
      WHERE tenant_id = $1 AND action = 'portal.document_released'`,
    [tenantId],
  );
  expect(audit.rows[0].n).toBe(1);
});

test('the worker publishes sealed content; the link shows the event and its PDF', async () => {
  viaGateway();
  const view = (await portal('POST')).json() as PortalView;
  expect(await deliver()).toBe(1);
  expect(await deliver()).toBe(0);
  expect(((await portal('GET')).json() as PortalView).link!.published).toBe(
    true,
  );
  const page = await gatewayApp.inject({ url: publicPath(view) });
  expect(page.statusCode).toBe(200);
  expect(page.headers['content-type']).toContain('text/html');
  expect(page.headers['content-security-policy']).toContain(
    "default-src 'none'",
  );
  expect(page.headers['cache-control']).toBe('no-store');
  expect(page.body).toContain('Fictional Photo Booth');
  expect(page.body).toContain('Samstag, 14. Juni 2031');
  expect(page.body).toContain('18:00–00:00 Uhr');
  expect(page.body).toContain(
    'Fictional Hall, Example Road 1, 12345 Sampletown',
  );
  expect(page.body).toContain('Rechnung RE-SYN-7');
  expect(page.body).toContain('595,00');
  expect(page.body).not.toContain('<script');
  const download = await gatewayApp.inject({
    url: `${publicPath(view)}/files/${invoiceId}`,
  });
  expect(download.statusCode).toBe(200);
  expect(download.headers['content-type']).toBe('application/pdf');
  expect(download.headers['content-disposition']).toBe(
    'attachment; filename="Rechnung-RE-SYN-7.pdf"',
  );
  expect(download.rawPayload.equals(pdf)).toBe(true);
  // At rest the gateway holds neither the token nor readable content.
  const stored = await gatewayPool.query(
    `SELECT p.token_hash, p.data, f.data AS file
       FROM ak_gateway_portals p JOIN ak_gateway_portal_files f USING (tenant_id, link_id)`,
  );
  expect(stored.rows).toHaveLength(1);
  const row = stored.rows[0];
  expect(row.token_hash).not.toContain(tokenOf(view));
  expect(Buffer.from(row.data).includes('Fictional Hall')).toBe(false);
  expect(Buffer.from(row.file).includes('%PDF')).toBe(false);
});

test('a wrong or tampered token sees nothing', async () => {
  const view = (await portal('GET')).json() as PortalView;
  const token = tokenOf(view);
  const wrong = (token[0] === 'A' ? 'B' : 'A') + token.slice(1);
  for (const url of [
    `/kundenportal/${wrong}`,
    `/kundenportal/short`,
    `/kundenportal/${wrong}/files/${invoiceId}`,
    `/kundenportal/${token}/files/${otherInvoiceId}`,
    `/kundenportal/${token}/files/not-a-uuid`,
  ]) {
    const response = await gatewayApp.inject({ url });
    expect([url, response.statusCode]).toEqual([url, 404]);
    expect(response.body).not.toContain('RE-SYN');
  }
});

test('withdrawing a document republishes without it and drops its file', async () => {
  viaGateway();
  const view = (await release(invoiceId, false)).json() as PortalView;
  expect(view.link!.published).toBe(false);
  expect(await deliver()).toBe(1);
  const page = await gatewayApp.inject({ url: publicPath(view) });
  expect(page.body).toContain('Noch keine Dokumente freigegeben.');
  const download = await gatewayApp.inject({
    url: `${publicPath(view)}/files/${invoiceId}`,
  });
  expect(download.statusCode).toBe(404);
  const left = await gatewayPool.query(
    'SELECT count(*)::int AS n FROM ak_gateway_portal_files',
  );
  expect(left.rows[0].n).toBe(0);
});

test('revoking a link removes it from the gateway', async () => {
  viaGateway();
  const view = (await portal('GET')).json() as PortalView;
  await portal('DELETE');
  expect(await deliver()).toBe(1);
  expect(await deliver()).toBe(0);
  const page = await gatewayApp.inject({ url: publicPath(view) });
  expect(page.statusCode).toBe(404);
  expect(page.body).toContain('nicht (mehr) gültig');
  const left = await gatewayPool.query(
    'SELECT count(*)::int AS n FROM ak_gateway_portals',
  );
  expect(left.rows[0].n).toBe(0);
});

test('an expired portal link leaves the view and the gateway page', async () => {
  viaGateway();
  const view = (await portal('POST')).json() as PortalView;
  expect(view.link).toMatchObject({ published: false });
  expect(await deliver()).toBe(1);
  // The published page works until the link expires.
  expect((await gatewayApp.inject({ url: publicPath(view) })).statusCode).toBe(
    200,
  );
  // When the expiry arrives, both copies age together: the administration
  // no longer sees a link (so nothing is a copy option), and the gateway
  // stops serving the page.
  await pool.query(
    `UPDATE portal_links SET expires_at = now() - interval '1 minute'
      WHERE tenant_id = $1 AND event_id = $2 AND scope = 'portal'`,
    [tenantId, eventId],
  );
  await gatewayPool.query(
    `UPDATE ak_gateway_portals SET expires_at = now() - interval '1 minute'`,
  );
  expect((await portal('GET')).json()).toMatchObject({ link: null });
  expect((await gatewayApp.inject({ url: publicPath(view) })).statusCode).toBe(
    404,
  );
});

test('a link expires ninety days after the event, at least thirty days ahead', () => {
  const now = new Date('2031-01-01T00:00:00Z');
  expect(
    portalExpiry(now, { eventDate: '2031-06-14', endsAt: null }).toISOString(),
  ).toBe('2031-09-12T23:59:59.000Z');
  expect(
    portalExpiry(now, {
      eventDate: '2031-06-14',
      endsAt: new Date('2031-06-14T22:00:00Z'),
    }).toISOString(),
  ).toBe('2031-09-12T22:00:00.000Z');
  expect(
    portalExpiry(now, { eventDate: '2030-01-01', endsAt: null }).toISOString(),
  ).toBe('2031-01-31T00:00:00.000Z');
  expect(
    portalExpiry(now, { eventDate: null, endsAt: null }).toISOString(),
  ).toBe('2032-01-01T00:00:00.000Z');
});

test('without a configured gateway no link can be created', async () => {
  const bare = Fastify();
  await registerAuth(bare, pool, config);
  registerPortalRoutes(bare, pool, tenantId, { gatewayOrigin: '' });
  const response = await bare.inject({
    method: 'POST',
    url: `/api/v1/events/${otherEventId}/portal`,
    headers,
  });
  expect([response.statusCode, response.json()]).toEqual([
    503,
    { error: 'portal_unavailable' },
  ]);
  await bare.close();
});
