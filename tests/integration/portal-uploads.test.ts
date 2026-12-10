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
  registerPortalRoutes,
  type PortalView,
} from '../../packages/core/src/portal.js';
import { deliverPortals } from '../../packages/core/src/portal-delivery.js';
import {
  collectPortalUploads,
  registerPortalUploadRoutes,
} from '../../packages/core/src/portal-uploads.js';
import { createInquiryGateway } from '../../packages/core/src/inquiry-gateway.js';
import { migrateGateway } from '../../packages/core/src/gateway-operations.js';
import type { GatewayKey } from '../../packages/core/src/gateway-message.js';
import { artifactKey } from '../../packages/core/src/document-artifacts.js';
import {
  StorageError,
  type StorageAdapter,
} from '../../packages/core/src/storage.js';

// PORTAL-02: the customer sends files through the portal link. The gateway
// keeps them sealed until the worker fetches, verifies and stores them; the
// administration downloads them as attachments only.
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
  await pool.query('CREATE DATABASE fictional_upload_gateway');
  gatewayPool = new Pool({
    connectionString: container
      .getConnectionUri()
      .replace(/\/[^/]+$/, '/fictional_upload_gateway'),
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
  registerPortalUploadRoutes(app, pool, tenantId, store);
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
const tokenOf = (view: PortalView) => view.link!.url.split('/').at(-1)!;

const collect = () =>
  collectPortalUploads(
    pool,
    tenantId,
    null,
    { origin: gatewayOrigin, requestKey: core, responseKeys: [gateway] },
    store,
  );
function form(
  fields: [string, string][],
  uploads: { filename: string; data: Buffer }[],
) {
  const boundary = '----fictional' + randomUUID().replace(/-/g, '');
  const parts: Buffer[] = [];
  for (const [name, value] of fields)
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
      ),
    );
  for (const upload of uploads)
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="files"; filename="${upload.filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`,
      ),
      upload.data,
      Buffer.from('\r\n'),
    );
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    payload: Buffer.concat(parts),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}
const send = (
  token: string,
  fields: [string, string][],
  uploads: { filename: string; data: Buffer }[],
) =>
  gatewayApp.inject({
    method: 'POST',
    url: `/kundenportal/${token}/uploads`,
    ...form(fields, uploads),
  });
const view = async () => (await portal('GET')).json() as PortalView;
let token: string;
// 5 MiB with a recognizable pattern: two chunks at the gateway.
const large = Buffer.alloc(5 * 1024 * 1024, 'Fictional large layout photo ');
const small = Buffer.from('Fictional schedule for the evening');

test('a customer sends files; the worker stores them verified and the gateway forgets them', async () => {
  viaGateway();
  token = tokenOf((await portal('POST')).json() as PortalView);
  await deliver();
  const page = await gatewayApp.inject({ url: `/kundenportal/${token}` });
  expect(page.body).toContain('Dateien senden');
  expect(page.body).not.toContain('Material für Ihr Drucklayout');
  expect(page.headers['content-security-policy']).toContain(
    "form-action 'self'",
  );
  expect(page.body).not.toContain('<script');
  const sent = await send(
    token,
    [['area', 'other']],
    [
      { filename: 'C:\\Users\\fictional\\Ablauf ä.txt', data: small },
      { filename: 'foto.jpg', data: large },
    ],
  );
  expect(sent.statusCode).toBe(303);
  expect(sent.headers.location).toBe(
    `/kundenportal/${token}?gesendet=2#dateien`,
  );
  const after = await gatewayApp.inject({
    url: `/kundenportal/${token}?gesendet=2`,
  });
  expect(after.body).toContain('Vielen Dank, Ihre Sendung ist angekommen.');
  expect(after.body).toContain('Ablauf ä.txt');
  expect(after.body).toContain('5 MB');
  // At rest the gateway holds neither names nor bytes in the clear.
  const rows = await gatewayPool.query(
    `SELECT u.meta, c.data FROM ak_gateway_portal_uploads u
       JOIN ak_gateway_portal_upload_chunks c USING (tenant_id, upload_id)`,
  );
  expect(rows.rows).toHaveLength(3);
  for (const row of rows.rows) {
    expect(Buffer.from(row.meta).includes('Ablauf')).toBe(false);
    expect(Buffer.from(row.data).includes('Fictional')).toBe(false);
  }
  expect(await collect()).toBe(2);
  expect(await collect()).toBe(0);
  expect(
    (
      await gatewayPool.query(
        'SELECT count(*)::int AS n FROM ak_gateway_portal_uploads',
      )
    ).rows[0].n,
  ).toBe(0);
  const uploads = (await view()).uploads;
  expect(uploads.map((upload) => [upload.fileName, upload.sizeBytes])).toEqual(
    expect.arrayContaining([
      ['Ablauf ä.txt', small.byteLength],
      ['foto.jpg', large.byteLength],
    ]),
  );
  const photo = uploads.find((upload) => upload.fileName === 'foto.jpg')!;
  const download = await app.inject({
    url: `/api/v1/events/${eventId}/portal/uploads/${photo.id}/file`,
    headers,
  });
  expect(download.statusCode).toBe(200);
  expect(download.headers['content-type']).toBe('application/octet-stream');
  expect(download.headers['x-content-type-options']).toBe('nosniff');
  expect(download.headers['content-disposition']).toBe(
    `attachment; filename="foto.jpg"; filename*=UTF-8''foto.jpg`,
  );
  expect(download.rawPayload.equals(large)).toBe(true);
  const text = uploads.find((upload) => upload.fileName === 'Ablauf ä.txt')!;
  expect(
    (
      await app.inject({
        url: `/api/v1/events/${eventId}/portal/uploads/${text.id}/file`,
        headers,
      })
    ).headers['content-disposition'],
  ).toBe(
    `attachment; filename="Ablauf a.txt"; filename*=UTF-8''Ablauf%20a%CC%88.txt`.replace(
      'a%CC%88',
      encodeURIComponent('ä'),
    ),
  );
  // Another event's id never reaches the file.
  expect(
    (
      await app.inject({
        url: `/api/v1/events/${otherEventId}/portal/uploads/${photo.id}/file`,
        headers,
      })
    ).statusCode,
  ).toBe(404);
  const audit = await pool.query(
    `SELECT count(*)::int AS n FROM audit_events WHERE tenant_id = $1 AND action = 'portal.upload_received'`,
    [tenantId],
  );
  expect(audit.rows[0].n).toBe(2);
  // The next publication lists what arrived for the customer.
  await deliver();
  const listed = await gatewayApp.inject({ url: `/kundenportal/${token}` });
  expect(listed.body).toContain('Bereits gesendet');
  expect(listed.body).toContain('foto.jpg');
});

test('the print layout area takes a note and files only when a layout is booked', async () => {
  viaGateway();
  const refused = await send(
    token,
    [
      ['area', 'layout'],
      ['note', 'Fictional wish'],
    ],
    [{ filename: 'logo.png', data: small }],
  );
  expect(refused.headers.location).toContain('fehler=fehler');
  await pool.query(
    `UPDATE events SET print_layout = 'yes' WHERE tenant_id = $1 AND id = $2`,
    [tenantId, eventId],
  );
  await deliver();
  const page = await gatewayApp.inject({ url: `/kundenportal/${token}` });
  expect(page.body).toContain('Material für Ihr Drucklayout');
  expect(page.body).toContain('Weitere Dateien');
  const noteOnly = await send(
    token,
    [
      ['area', 'layout'],
      ['note', '  Fictional gold lettering, names in script  '],
    ],
    [{ filename: '', data: Buffer.alloc(0) }],
  );
  expect(noteOnly.headers.location).toContain('gesendet=1');
  const withFile = await send(
    token,
    [
      ['area', 'layout'],
      ['note', 'Fictional logo in the corner'],
    ],
    [
      { filename: 'logo.png', data: small },
      { filename: 'font.otf', data: small },
    ],
  );
  expect(withFile.headers.location).toContain('gesendet=2');
  expect(await collect()).toBe(3);
  const layout = (await view()).uploads.filter(
    (upload) => upload.area === 'layout',
  );
  expect(layout.map((upload) => [upload.fileName, upload.note]).sort()).toEqual(
    [
      [null, 'Fictional gold lettering, names in script'],
      ['font.otf', null],
      ['logo.png', 'Fictional logo in the corner'],
    ].sort(),
  );
  const note = layout.find((upload) => upload.fileName === null)!;
  expect(
    (
      await app.inject({
        url: `/api/v1/events/${eventId}/portal/uploads/${note.id}/file`,
        headers,
      })
    ).statusCode,
  ).toBe(404);
});

test('empty, oversized and over-quota sendings store nothing', async () => {
  viaGateway();
  const empty = await send(token, [['area', 'other']], []);
  expect(empty.headers.location).toContain('fehler=leer');
  const oversized = await send(
    token,
    [['area', 'other']],
    [
      { filename: 'ok.txt', data: small },
      { filename: 'huge.bin', data: Buffer.alloc(50 * 1024 * 1024 + 1) },
    ],
  );
  expect(oversized.headers.location).toContain('fehler=zu-gross');
  // Fill the event up to 10 bytes below 1 GB, then publish the total.
  for (let index = 0; index < 21; index += 1)
    await pool.query(
      `INSERT INTO portal_uploads (tenant_id,id,event_id,link_id,area,file_name,size_bytes,sha256,chunk_count,received_at)
       VALUES ($1,$2,$3,$4,'other','filler.bin',$5,$6,0,now())`,
      [
        tenantId,
        randomUUID(),
        eventId,
        randomUUID(),
        index < 20
          ? 50 * 1024 * 1024
          : 1024 * 1024 * 1024 - 20 * 50 * 1024 * 1024 - 10,
        'b'.repeat(64),
      ],
    );
  await deliver();
  const full = await send(
    token,
    [['area', 'other']],
    [{ filename: 'one-more.txt', data: small }],
  );
  expect(full.headers.location).toContain('fehler=voll');
  const message = await gatewayApp.inject({
    url: `/kundenportal/${token}?fehler=voll`,
  });
  expect(message.body).toContain('Speicherplatz von 1 GB');
  expect(
    (
      await gatewayPool.query(
        'SELECT count(*)::int AS n FROM ak_gateway_portal_uploads',
      )
    ).rows[0].n,
  ).toBe(0);
  await pool.query(
    `DELETE FROM portal_uploads WHERE tenant_id = $1 AND file_name = 'filler.bin'`,
    [tenantId],
  );
  await deliver();
});

test('a tampered upload is dropped and an unknown link accepts nothing', async () => {
  viaGateway();
  await send(token, [['area', 'other']], [{ filename: 'x.txt', data: small }]);
  await gatewayPool.query(
    `UPDATE ak_gateway_portal_upload_chunks SET data = decode(repeat('00', octet_length(data)), 'hex')`,
  );
  const before = (await view()).uploads.length,
    chunkKeys = () =>
      [...files.keys()].filter((key) => key.startsWith('portal-upload-'))
        .length,
    stored = chunkKeys();
  // Dropped and acknowledged: nothing stored, nothing left at the gateway.
  expect(await collect()).toBe(1);
  expect((await view()).uploads).toHaveLength(before);
  expect(chunkKeys()).toBe(stored);
  expect(
    (
      await gatewayPool.query(
        'SELECT count(*)::int AS n FROM ak_gateway_portal_uploads',
      )
    ).rows[0].n,
  ).toBe(0);
  const unknown = await gatewayApp.inject({
    method: 'POST',
    url: `/kundenportal/${'A'.repeat(43)}/uploads`,
    ...form([['area', 'other']], [{ filename: 'x.txt', data: small }]),
  });
  expect(unknown.statusCode).toBe(404);
  await portal('DELETE');
  await deliver();
  const revoked = await send(
    token,
    [['area', 'other']],
    [{ filename: 'x.txt', data: small }],
  );
  expect(revoked.statusCode).toBe(404);
});
