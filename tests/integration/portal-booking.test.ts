import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { createHash as hashOf } from 'node:crypto';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import sharp from 'sharp';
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
import { registerMailRoutes } from '../../packages/core/src/mail.js';
import { registerLibraryFileRoutes } from '../../packages/core/src/library-files.js';
import { registerLayoutDraftRoutes } from '../../packages/core/src/print-layout-drafts.js';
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

// PORTAL-03: the customer confirms an offered document online. The proof is
// immutable and hashed over exactly what was shown; the event is booked like
// the "Gebucht" action, or marked for review when that is not possible.
const tenantId = randomUUID(),
  otherTenant = randomUUID(),
  email = 'booking.owner@example.invalid',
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
  await pool.query('CREATE DATABASE fictional_booking_gateway');
  gatewayPool = new Pool({
    connectionString: container
      .getConnectionUri()
      .replace(/\/[^/]+$/, '/fictional_booking_gateway'),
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
    'fictional.booking',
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
  registerLibraryFileRoutes(app, pool, tenantId, store);
  registerLayoutDraftRoutes(app, pool, tenantId, { store, gatewayOrigin });
  registerMailRoutes(app, pool, tenantId, { store, gatewayOrigin });
  const logged = await app.inject({
    method: 'POST',
    url: '/auth/login',
    headers: { origin: config.origin },
    payload: { identifier: 'fictional.booking', password },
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

const optionEventId = randomUUID(),
  confirmationDocId = randomUUID(),
  contactId = randomUUID();
beforeAll(async () => {
  await pool.query(
    `INSERT INTO events(tenant_id,id,name,status,source,time_zone,description,notes_html,event_date)
     VALUES($1,$2,'Fictional option event','option','Fictional source','Europe/Berlin','','',DATE '2031-07-05')`,
    [tenantId, optionEventId],
  );
  await pool.query(
    `INSERT INTO documents (tenant_id,id,kind,template_id,event_id,state,number,issued_at,finalized_at,
       snapshot_hash,pdf_hash,net_minor,tax_minor,gross_minor)
     VALUES ($1,$2,'order_confirmation',$3,$4,'final','AB-SYN-3',now(),now(),$5,$5,50000,9500,59500)`,
    [tenantId, confirmationDocId, templateId, optionEventId, pdfHash],
  );
  await pool.query(
    `INSERT INTO contacts(tenant_id,id,kind,name,contact_person,street,postal_code,city,country,email,phone,mobile,phone_key,mobile_key,state)
     VALUES ($1,$2,'private','Fictional customer','','','','','DE','fictional.customer@example.invalid','','','','','active')`,
    [tenantId, contactId],
  );
  await pool.query(
    `INSERT INTO event_contacts (tenant_id,event_id,contact_id,role) VALUES ($1,$2,$3,'primary')`,
    [tenantId, optionEventId, contactId],
  );
  await pool.query(
    `INSERT INTO mail_accounts (tenant_id,id,name,username,enabled,secret_ciphertext,secret_nonce,secret_tag)
     VALUES ($1,$2,'Fictional mailbox','office@example.invalid',true,'\\x00','\\x00','\\x00')`,
    [tenantId, randomUUID()],
  );
});
const owner = async () =>
  (
    await pool.query(
      `SELECT user_id FROM allowed_accounts WHERE tenant_id = $1 AND user_id IS NOT NULL LIMIT 1`,
      [tenantId],
    )
  ).rows[0]?.user_id as string;
const collect = async () =>
  collectPortalUploads(
    pool,
    tenantId,
    await owner(),
    { origin: gatewayOrigin, requestKey: core, responseKeys: [gateway] },
    store,
  );
function form(fields: [string, string][]) {
  const boundary = '----fictional' + randomUUID().replace(/-/g, '');
  const payload = Buffer.concat([
    ...fields.map(([name, value]) =>
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
      ),
    ),
    Buffer.from(`--${boundary}--\r\n`),
  ]);
  return {
    payload,
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}
const confirm = (token: string, fields: [string, string][]) =>
  gatewayApp.inject({
    method: 'POST',
    url: `/kundenportal/${token}/booking`,
    ...form(fields),
  });
const request = (event: string, documentId: string | null) =>
  app.inject({
    method: documentId ? 'PUT' : 'DELETE',
    url: `/api/v1/events/${event}/portal/booking`,
    headers,
    ...(documentId ? { payload: { documentId } } : {}),
  });
const viewOf = async (event: Parameters<typeof portal>[1]) =>
  (await portal('GET', event)).json() as PortalView & {
    booking: {
      request: { number: string } | null;
      confirmation: {
        signerName: string;
        proofHash: string;
        bookingState: string;
        bookingProblem: string | null;
      } | null;
    };
  };
const settings = (payload?: Record<string, unknown>) =>
  app.inject({
    method: payload ? 'PUT' : 'GET',
    url: '/api/v1/settings/portal',
    headers,
    ...(payload ? { payload } : {}),
  });

test('the legal texts start as drafts and are saved with a version', async () => {
  const drafts = (await settings()).json();
  expect(drafts).toMatchObject({ version: 0, termsUrl: '', withdrawalUrl: '' });
  expect(drafts.consentText).toContain('Wertersatz');
  expect(drafts.introText).toContain('fest reserviert');
  expect(drafts).toMatchObject({ consentMode: 'required', agreement: null });
  const saved = await settings({
    ...drafts,
    termsUrl: 'https://fictional.example.invalid/agb',
    withdrawalUrl: 'https://fictional.example.invalid/widerruf',
  });
  expect(saved.json()).toMatchObject({
    version: 1,
    termsUrl: 'https://fictional.example.invalid/agb',
  });
  expect((await settings({ ...drafts, version: 0 })).statusCode).toBe(409);
  expect(
    (
      await settings({
        ...drafts,
        version: 1,
        termsUrl: 'http://plain.example.invalid',
      })
    ).statusCode,
  ).toBe(400);
  expect(
    (await settings({ ...drafts, version: 1, termsLabel: '   ' })).statusCode,
  ).toBe(400);
});

test('a customer confirms online; the event is booked and the proof mailed', async () => {
  viaGateway();
  expect((await request(optionEventId, draftId)).statusCode).toBe(404);
  const requested = await request(optionEventId, confirmationDocId);
  expect(requested.statusCode).toBe(200);
  expect(requested.json().booking.request).toMatchObject({
    number: 'AB-SYN-3',
    kind: 'order_confirmation',
  });
  // Offering a document releases it, so the customer can open it.
  expect(
    requested
      .json()
      .documents.find(
        (document: { id: string }) => document.id === confirmationDocId,
      ).released,
  ).toBe(true);
  const token = tokenOf((await portal('POST', optionEventId)).json());
  await deliver();
  const page = await gatewayApp.inject({ url: `/kundenportal/${token}` });
  expect(page.body).toContain('Buchung bestätigen');
  expect(page.body).toContain('Auftragsbestätigung AB-SYN-3');
  expect(page.body).toContain('href="https://fictional.example.invalid/agb"');
  expect(page.body).toContain('Wertersatz');
  expect(page.body).toContain('Zahlungspflichtig bestellen');
  const missing = await confirm(token, [
    ['documentId', confirmationDocId],
    ['terms', 'ja'],
    ['name', 'Fictional Customer'],
  ]);
  expect(missing.headers.location).toContain('fehler=angaben');
  const wrong = await confirm(token, [
    ['documentId', draftId],
    ['terms', 'ja'],
    ['consent', 'ja'],
    ['name', 'Fictional Customer'],
  ]);
  expect(wrong.headers.location).toContain('fehler=fehler');
  const done = await confirm(token, [
    ['documentId', confirmationDocId],
    ['terms', 'ja'],
    ['consent', 'ja'],
    ['name', '  Fictional   Customer '],
  ]);
  expect(done.statusCode).toBe(303);
  expect(done.headers.location).toBe(
    `/kundenportal/${token}?bestaetigt=1#buchung`,
  );
  // A second click stores nothing new.
  await confirm(token, [
    ['documentId', confirmationDocId],
    ['terms', 'ja'],
    ['consent', 'ja'],
    ['name', 'Someone Else'],
  ]);
  const waiting = await gatewayApp.inject({ url: `/kundenportal/${token}` });
  expect(waiting.body).toContain('Fictional Customer hat die');
  expect(waiting.body).not.toContain('Zahlungspflichtig bestellen');
  const sealed = await gatewayPool.query(
    'SELECT data FROM ak_gateway_portal_confirmations',
  );
  expect(sealed.rows).toHaveLength(1);
  expect(Buffer.from(sealed.rows[0].data).includes('Fictional')).toBe(false);
  expect(await collect()).toBe(1);
  expect(
    (
      await gatewayPool.query(
        'SELECT count(*)::int AS n FROM ak_gateway_portal_confirmations',
      )
    ).rows[0].n,
  ).toBe(0);
  const stored = await pool.query(
    `SELECT proof, proof_hash, booking_state, signer_name FROM portal_confirmations
      WHERE tenant_id = $1 AND event_id = $2`,
    [tenantId, optionEventId],
  );
  expect(stored.rows).toHaveLength(1);
  const row = stored.rows[0];
  expect(row).toMatchObject({
    booking_state: 'booked',
    signer_name: 'Fictional Customer',
  });
  expect(row.proof).toMatchObject({
    document: { number: 'AB-SYN-3', pdfHash },
    terms: { accepted: true, url: 'https://fictional.example.invalid/agb' },
    earlyStart: { requested: true },
  });
  expect(row.proof.earlyStart.text).toContain('Wertersatz');
  // The hash covers the proof exactly as stored (key order kept by jsonb
  // reconstruction in the same order the core wrote it).
  const ordered = {
    version: row.proof.version,
    eventId: row.proof.eventId,
    linkId: row.proof.linkId,
    document: {
      id: row.proof.document.id,
      kind: row.proof.document.kind,
      number: row.proof.document.number,
      pdfHash: row.proof.document.pdfHash,
    },
    terms: {
      accepted: true,
      label: row.proof.terms.label,
      url: row.proof.terms.url,
    },
    earlyStart: {
      requested: true,
      mode: 'required',
      text: row.proof.earlyStart.text,
      agreement: null,
    },
    summary: {
      items: [],
      grossMinor: 59500,
      taxed: true,
      date: '2031-07-05',
      place: null,
    },
    withdrawalUrl: row.proof.withdrawalUrl,
    signerName: row.proof.signerName,
    confirmedAt: row.proof.confirmedAt,
    receivedAt: row.proof.receivedAt,
  };
  expect(hashOf('sha256').update(JSON.stringify(ordered)).digest('hex')).toBe(
    row.proof_hash,
  );
  const event = await pool.query('SELECT status FROM events WHERE id = $1', [
    optionEventId,
  ]);
  expect(event.rows[0].status).toBe('booked');
  const mail = await pool.query(
    `SELECT m.to_addresses, m.subject, m.body_text, m.event_id
       FROM mail_messages m JOIN mail_outbox o ON o.tenant_id = m.tenant_id AND o.message_id = m.id
      WHERE m.tenant_id = $1`,
    [tenantId],
  );
  expect(mail.rows).toHaveLength(1);
  expect(mail.rows[0]).toMatchObject({
    to_addresses: 'fictional.customer@example.invalid',
    subject: 'Ihre Buchung ist bestätigt – Auftragsbestätigung AB-SYN-3',
    event_id: optionEventId,
  });
  expect(mail.rows[0].body_text).toContain(row.proof_hash);
  await expect(
    pool.query(`UPDATE portal_confirmations SET signer_name = 'Changed'`),
  ).rejects.toThrow();
  const view = await viewOf(optionEventId);
  expect(view.booking.request).toBeNull();
  expect(view.booking.confirmation).toMatchObject({
    signerName: 'Fictional Customer',
    bookingState: 'booked',
    proofHash: row.proof_hash,
  });
  expect((await request(optionEventId, confirmationDocId)).statusCode).toBe(
    409,
  );
  expect(await collect()).toBe(0);
  await deliver();
  const published = await gatewayApp.inject({ url: `/kundenportal/${token}` });
  expect(published.body).toContain('Buchung bestätigt');
  expect(published.body).not.toContain('Zahlungspflichtig bestellen');
});

test('an already booked event stays as it is; a withdrawn offer needs review', async () => {
  viaGateway();
  await request(eventId, invoiceId);
  const token = tokenOf((await portal('POST', eventId)).json());
  await deliver();
  const fields: [string, string][] = [
    ['documentId', invoiceId],
    ['terms', 'ja'],
    ['consent', 'ja'],
    ['name', 'Fictional Booker'],
  ];
  await confirm(token, fields);
  expect(await collect()).toBe(1);
  expect((await viewOf(eventId)).booking.confirmation).toMatchObject({
    bookingState: 'already_booked',
    bookingProblem: null,
  });
  await request(otherEventId, otherInvoiceId);
  const other = tokenOf((await portal('POST', otherEventId)).json());
  await deliver();
  await confirm(other, [
    ['documentId', otherInvoiceId],
    ['terms', 'ja'],
    ['consent', 'ja'],
    ['name', 'Fictional Late'],
  ]);
  // The office withdraws the offer before the worker fetched the answer.
  expect((await request(otherEventId, null)).statusCode).toBe(200);
  expect(await collect()).toBe(1);
  expect((await viewOf(otherEventId)).booking.confirmation).toMatchObject({
    bookingState: 'needs_review',
    bookingProblem: 'document_changed',
  });
  // PORTAL-08: the operator hears of each confirmation.
  const { rows: notices } = await pool.query(
    `SELECT kind, detail FROM portal_notices ORDER BY created_at, id`,
  );
  expect(notices).toContainEqual({
    kind: 'booking_review',
    detail: 'document_changed',
  });
  expect(notices).toContainEqual({
    kind: 'booking_confirmed',
    detail: expect.stringContaining('Fictional Booker'),
  });
  // An unknown link is refused; nothing is fetched twice.
  const unknown = await gatewayApp.inject({
    method: 'POST',
    url: `/kundenportal/${'B'.repeat(43)}/booking`,
    ...form(fields),
  });
  expect(unknown.statusCode).toBe(404);
  expect(await collect()).toBe(0);
});

// PORTAL-09: from the offer to the order in one step, with the operator's own
// agreement on starting at once.
test('a mail carries the link, the page shows the order and the agreement', async () => {
  viaGateway();
  const event = randomUUID(),
    document = randomUUID(),
    informal = randomUUID();
  await insertEvent(tenantId, event);
  await pool.query(`UPDATE events SET status = 'option' WHERE id = $1`, [
    event,
  ]);
  await insertDocument(document, event, 'final', 'RE-SYN-20');
  for (const [position, text, quantity, information] of [
    [0, 'Fictional photo booth\nwith props', 1, false],
    [1, 'Fictional guest book', 2, false],
    [2, 'Fictional note', 1, true],
  ])
    await pool.query(
      `INSERT INTO document_lines(tenant_id,document_id,id,position,description,quantity,unit,
         unit_price_minor,tax_basis_points,discount_basis_points,is_information)
       VALUES($1,$2,$3,$4,$5,CASE WHEN $7 THEN NULL ELSE $6::int END,
         CASE WHEN $7 THEN NULL ELSE 'Stück' END,CASE WHEN $7 THEN NULL ELSE 100 END,
         CASE WHEN $7 THEN NULL ELSE 1900 END,CASE WHEN $7 THEN NULL ELSE 0 END,$7)`,
      [tenantId, document, randomUUID(), position, text, quantity, information],
    );
  await pool.query(
    `INSERT INTO contacts(tenant_id,id,kind,name,contact_person,street,postal_code,city,country,email,phone,mobile,phone_key,mobile_key,state,address_form)
     VALUES ($1,$2,'private','Fictional Friend','','','','','DE','friend@example.invalid','','','','','active','informal')`,
    [tenantId, informal],
  );
  await pool.query(
    `INSERT INTO event_contacts (tenant_id,event_id,contact_id,role) VALUES ($1,$2,$3,'primary')`,
    [tenantId, event, informal],
  );
  // The agreement: a text and a PDF from the file library.
  const uploaded = await app.inject({
    method: 'POST',
    url: '/api/v1/library-files',
    headers,
    payload: {
      displayName: 'Vereinbarung.pdf',
      mediaType: 'application/pdf',
      contentBase64: pdf.toString('base64'),
    },
  });
  expect(uploaded.statusCode).toBe(201);
  const current = (await settings()).json();
  const { agreement: _none, ...texts } = current;
  expect(_none).toBeNull();
  const save = (agreement: unknown, version = current.version) =>
    settings({
      ...texts,
      consentMode: 'optional',
      withdrawalForm: true,
      agreement,
      version,
    });
  expect(
    (await save({ title: 'Leer', body: ' ', fileId: null })).statusCode,
  ).toBe(400);
  expect(
    (await save({ title: 'x', body: '', fileId: randomUUID() })).json().error,
  ).toBe('agreement_file_missing');
  const saved = await save({
    title: 'Vereinbarung über den sofortigen Beginn',
    body: 'Fiktiver erster Absatz.\n\nFiktiver <zweiter> Absatz.',
    fileId: uploaded.json().id,
  });
  expect(saved.statusCode).toBe(200);
  expect(saved.json().agreement).toMatchObject({
    file: { id: uploaded.json().id, name: 'Vereinbarung.pdf' },
  });

  const send = (payload: Record<string, unknown>, path = '') =>
    app.inject({
      method: 'POST',
      url: '/api/v1/mail/document-send' + path,
      headers,
      payload: { documentId: document, confirmOnline: true, ...payload },
    });
  // The preview shows the place of the link and creates nothing.
  const preview = await send({ bodyHtml: '<p>Hallo</p>' }, '/preview');
  expect(preview.json().bodyHtml).toContain('wird-beim-Senden-erstellt');
  expect((await viewOf(event)).link).toBeNull();
  const sent = await send({
    requestId: randomUUID(),
    to: 'friend@example.invalid',
    bodyHtml: '<p>Hallo</p><p>{{closing}}</p>',
  });
  expect(sent.statusCode).toBe(201);
  const view = await viewOf(event),
    token = tokenOf(view);
  expect(view.booking.request).toMatchObject({ number: 'RE-SYN-20' });
  const { rows: mails } = await pool.query(
    'SELECT body_html, body_text FROM mail_messages WHERE id = $1',
    [sent.json().messageId],
  );
  expect(mails[0].body_html).toContain(
    `<p>Hier kannst du die Rechnung RE-SYN-20 ansehen und direkt online bestellen:<br /><a href="${view.link!.url}">`,
  );
  // The link stands before the closing words.
  expect(mails[0].body_text.indexOf(view.link!.url)).toBeGreaterThan(0);
  expect(mails[0].body_html.endsWith('</a></p>')).toBe(false);
  // Without a gateway there is no portal to link to.
  const bare = Fastify();
  await registerAuth(bare, pool, config);
  registerMailRoutes(bare, pool, tenantId, { store });
  expect(
    (
      await bare.inject({
        method: 'POST',
        url: '/api/v1/mail/document-send',
        headers,
        payload: {
          documentId: document,
          requestId: randomUUID(),
          to: 'friend@example.invalid',
          confirmOnline: true,
        },
      })
    ).json(),
  ).toEqual({ error: 'portal_unavailable' });
  await bare.close();

  await deliver();
  const page = (await gatewayApp.inject({ url: `/kundenportal/${token}` }))
    .body;
  expect(page).toContain('Deine Veranstaltung');
  expect(page).toContain('So erreichst du');
  expect(page).toContain('Fiktiver &lt;zweiter&gt; Absatz.');
  expect(page).toContain('Fictional photo booth<br>2 × Fictional guest book');
  expect(page).not.toContain('Fictional note');
  expect(page).toMatch(/595,00\s€ inkl\. MwSt\./);
  // Price, date and service come last before the button.
  expect(page.indexOf('Gesamtpreis')).toBeGreaterThan(
    page.indexOf('name="name"'),
  );
  const file = await gatewayApp.inject({
    url: `/kundenportal/${token}/files/${uploaded.json().id}`,
  });
  expect(file.rawPayload.equals(pdf)).toBe(true);
  expect(file.headers['content-disposition']).toContain('Vereinbarung.pdf');

  // An invoice that still waits to be ordered is no debt yet.
  expect(page).not.toContain('Offen:');

  // Voluntary: the order goes through without the consent as well.
  const answer: [string, string][] = [
    ['documentId', document],
    ['terms', 'ja'],
    ['name', 'Fictional Friend'],
  ];
  const agreed = await confirm(token, [...answer, ['consent', 'ja']]);
  expect(agreed.headers.location).toContain('bestaetigt=1');
  // A later version of the agreement does not change what was agreed.
  await settings({
    ...texts,
    consentMode: 'optional',
    withdrawalForm: true,
    agreement: { title: 'Neu', body: 'Neuer Text', fileId: null },
    version: current.version + 1,
  });
  expect(await collect()).toBe(1);
  const { rows: proofs } = await pool.query(
    'SELECT proof FROM portal_confirmations WHERE event_id = $1',
    [event],
  );
  expect(proofs[0].proof).toMatchObject({
    version: 2,
    earlyStart: {
      requested: true,
      mode: 'optional',
      agreement: {
        title: 'Vereinbarung über den sofortigen Beginn',
        file: { name: 'Vereinbarung.pdf' },
      },
    },
    summary: {
      grossMinor: 59500,
      items: ['Fictional photo booth', '2 × Fictional guest book'],
    },
  });
  expect((await viewOf(event)).booking.confirmation).toMatchObject({
    earlyStart: true,
  });
  const { rows: proofMails } = await pool.query(
    `SELECT m.id, m.subject, m.body_text,
            (SELECT count(*)::int FROM mail_attachments a WHERE a.message_id = m.id) AS documents,
            (SELECT array_agg(f.filename) FROM mail_file_attachments f WHERE f.message_id = m.id) AS files
       FROM mail_messages m WHERE m.event_id = $1 AND m.subject LIKE 'Deine Buchung%'`,
    [event],
  );
  expect(proofMails).toHaveLength(1);
  expect(proofMails[0]).toMatchObject({
    documents: 1,
    files: ['Vereinbarung.pdf'],
  });
  expect(proofMails[0].body_text).toContain('Hallo Fictional Friend,');
  expect(proofMails[0].body_text).toContain('Fiktiver erster Absatz.');
  // PORTAL-10: the contract can be withdrawn where it was concluded.
  await deliver();
  // PORTAL-13: ordered, the invoice shows what is still to pay.
  const shown = async () =>
    (await gatewayApp.inject({ url: `/kundenportal/${token}` })).body;
  expect(await shown()).toMatch(/Offen: 595,00\s€/);
  const pay = (amount: number) =>
    pool.query(
      `INSERT INTO document_payments(tenant_id,id,document_id,received_on,amount_minor,method,recorded_by,recorded_at)
       VALUES($1,$2,$3,DATE '2026-12-01',$4,'bank_transfer',$5,now())`,
      [tenantId, randomUUID(), document, amount, actorOf],
    );
  const actorOf = await owner();
  await pay(20000);
  await deliver();
  expect(await shown()).toMatch(/Offen: 395,00\s€/);
  await pay(39500);
  await deliver();
  expect(await shown()).toContain('Bezahlt');
  const withdraw = (fields: [string, string][]) =>
    gatewayApp.inject({
      method: 'POST',
      url: `/kundenportal/${token}/widerruf`,
      ...form(fields),
    });
  const open = await gatewayApp.inject({ url: `/kundenportal/${token}` });
  expect(open.body).toContain('Vertrag widerrufen');
  expect(open.body).toContain('Widerruf bestätigen');
  expect(
    (
      await withdraw([
        ['name', 'Fictional Friend'],
        ['email', 'keine'],
      ])
    ).headers.location,
  ).toContain('fehler=widerruf');
  const declaration: [string, string][] = [
    ['name', 'Fictional Friend'],
    ['email', 'receipt@example.invalid'],
  ];
  expect((await withdraw(declaration)).headers.location).toContain(
    'widerrufen=1',
  );
  // A second click finds the first one waiting.
  await withdraw(declaration);
  expect(
    (await gatewayApp.inject({ url: `/kundenportal/${token}` })).body,
  ).toContain('Widerruf eingegangen');
  // Blocking the link does not lose the declaration.
  await portal('DELETE', event);
  await deliver();
  expect(await collect()).toBe(1);
  expect(await collect()).toBe(0);
  const withdrawn = await viewOf(event);
  expect(withdrawn.booking).toMatchObject({
    withdrawal: { name: 'Fictional Friend', email: 'receipt@example.invalid' },
  });
  expect(
    (
      await pool.query(
        `SELECT to_addresses, body_text FROM mail_messages
          WHERE event_id = $1 AND subject = 'Eingang des Widerrufs – RE-SYN-20'`,
        [event],
      )
    ).rows,
  ).toEqual([
    {
      to_addresses: 'receipt@example.invalid',
      body_text: expect.stringMatching(/Eingegangen am .* Uhr/),
    },
  ]);
  expect(
    (
      await pool.query(
        `SELECT detail FROM portal_notices WHERE event_id = $1 AND kind = 'withdrawal'`,
        [event],
      )
    ).rows,
  ).toEqual([{ detail: 'RE-SYN-20, Fictional Friend' }]);
  // The event waits for the operator's decision.
  expect(
    (await pool.query('SELECT status FROM events WHERE id = $1', [event]))
      .rows[0].status,
  ).toBe('booked');
  expect(
    (
      await send({ requestId: randomUUID(), to: 'friend@example.invalid' })
    ).json(),
  ).toEqual({ error: 'already_confirmed' });
});

// PORTAL-11: the customer approves the print layout or says what to change.
test('a print layout draft is approved or sent back in the portal', async () => {
  viaGateway();
  const event = randomUUID();
  await insertEvent(tenantId, event);
  await pool.query(
    `INSERT INTO event_contacts (tenant_id,event_id,contact_id,role) VALUES ($1,$2,$3,'primary')`,
    [tenantId, event, contactId],
  );
  const path = `/api/v1/events/${event}/print-layout-drafts`;
  const picture = await sharp({
    create: { width: 2400, height: 3600, channels: 3, background: '#1d5191' },
  })
    .png()
    .toBuffer();
  const upload = (contentBase64: string, notify: boolean) =>
    app.inject({
      method: 'POST',
      url: path,
      headers,
      payload: {
        fileName: 'fiktiv.png',
        contentBase64,
        note: 'Fiktiver Hinweis',
        notify,
      },
    });
  expect(
    (await upload(Buffer.from('kein Bild').toString('base64'), false)).json(),
  ).toEqual({ error: 'file_unreadable' });
  const first = await upload(picture.toString('base64'), true);
  expect(first.statusCode).toBe(200);
  expect(first.json()).toMatchObject([
    { version: 1, width: 1067, height: 1600, decision: null },
  ]);
  const draftId = first.json()[0].id as string;
  // The link was missing; the draft created it and the mail names it.
  const token = tokenOf(await viewOf(event));
  expect(
    (
      await pool.query(
        `SELECT subject, body_text FROM mail_messages WHERE event_id = $1`,
        [event],
      )
    ).rows,
  ).toEqual([
    {
      subject: 'Ihr Drucklayout ist fertig zur Freigabe',
      body_text: expect.stringContaining('/kundenportal/' + token),
    },
  ]);
  for (const [kind, bytes] of [
    ['file', picture.byteLength],
    ['preview', null],
  ] as const) {
    const file = await app.inject({
      url: `${path}/${draftId}/${kind}`,
      headers,
    });
    expect(file.statusCode).toBe(200);
    if (bytes) expect(file.rawPayload.byteLength).toBe(bytes);
  }
  await deliver();
  const page = () => gatewayApp.inject({ url: `/kundenportal/${token}` });
  expect((await page()).body).toContain('Drucklayout freigeben');
  expect((await page()).body).toContain('Fiktiver Hinweis');
  const shown = await gatewayApp.inject({
    url: `/kundenportal/${token}/entwurf/${draftId}`,
  });
  expect(shown.headers['content-type']).toBe('image/jpeg');
  expect((await sharp(shown.rawPayload).metadata()).height).toBe(1600);
  const decide = (fields: [string, string][]) =>
    gatewayApp.inject({
      method: 'POST',
      url: `/kundenportal/${token}/drucklayout`,
      ...form(fields),
    });
  expect(
    (
      await decide([
        ['draft', draftId],
        ['decision', 'changes'],
        ['text', ' '],
      ])
    ).headers.location,
  ).toContain('fehler=drucklayout');
  expect(
    (
      await decide([
        ['draft', draftId],
        ['decision', 'changes'],
        ['text', 'Fiktiv: Name kleiner'],
      ])
    ).headers.location,
  ).toContain('drucklayout=1');
  expect((await page()).body).toContain('Fiktiv: Name kleiner');
  expect(await collect()).toBe(1);
  const list = async () => (await app.inject({ url: path, headers })).json();
  expect(await list()).toMatchObject([
    {
      decision: 'changes',
      decisionText: 'Fiktiv: Name kleiner',
      inPortal: true,
    },
  ]);
  // The second version starts without an answer and gets its own.
  const second = (await upload(picture.toString('base64'), false)).json();
  expect(second.map((entry: { version: number }) => entry.version)).toEqual([
    2, 1,
  ]);
  await deliver();
  expect(
    (
      await decide([
        ['draft', draftId],
        ['decision', 'approved'],
        ['name', 'Fictional Customer'],
      ])
    ).headers.location,
  ).toContain('fehler=fehler');
  await decide([
    ['draft', second[0].id],
    ['decision', 'approved'],
    ['name', 'Fictional Customer'],
  ]);
  expect(await collect()).toBe(1);
  expect(await list()).toMatchObject([
    { version: 2, decision: 'approved', decidedBy: 'Fictional Customer' },
    { version: 1, decision: 'changes' },
  ]);
  await deliver();
  expect((await page()).body).toContain('Freigegeben von Fictional Customer');
  expect(
    (
      await pool.query(
        `SELECT kind, detail FROM portal_notices WHERE event_id = $1 ORDER BY created_at`,
        [event],
      )
    ).rows,
  ).toEqual([
    { kind: 'layout_changes', detail: 'Fiktiv: Name kleiner' },
    { kind: 'layout_approved', detail: 'Entwurf 2, Fictional Customer' },
  ]);
  const change = (id: string, action: string) =>
    app.inject({
      method: 'PUT',
      url: `${path}/${id}`,
      headers,
      payload: { action },
    });
  expect((await change(second[0].id, 'approve')).statusCode).toBe(404);
  expect(
    (await change(second[0].id, 'check')).json()[0].deviceCheckedAt,
  ).toBeTruthy();
  expect(
    (await change(second[0].id, 'uncheck')).json()[0].deviceCheckedAt,
  ).toBeNull();
  // Withdrawn, the draft before it is the newest again.
  expect((await change(second[0].id, 'withdraw')).json()).toHaveLength(1);
  // An approval by phone names the operator, but not to the customer.
  expect((await change(draftId, 'approve')).json()[0]).toMatchObject({
    decision: 'approved',
    decidedBy: email,
    inPortal: false,
  });
  await deliver();
  expect((await page()).body).not.toContain(email);
  expect(
    (
      await app.inject({
        url: `/api/v1/events/${randomUUID()}/print-layout-drafts`,
        headers,
      })
    ).statusCode,
  ).toBe(404);
});
