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
import { registerProductRoutes } from '../../packages/core/src/products.js';
import { registerPrintLayoutRoutes } from '../../packages/core/src/print-layout.js';

// PRINT-01: a product marks that it includes an individual print layout; an
// event follows its newest finalized offer, confirmation or invoice unless
// its own switch says yes or no.
const tenantId = randomUUID(),
  otherTenant = randomUUID(),
  email = 'print.owner@example.invalid',
  password = 'Fictional password 123!';
const config = {
  mode: 'password' as const,
  origin: 'https://admin.example.invalid',
  tenantId,
};
let container: StartedPostgreSqlContainer,
  pool: Pool,
  app: FastifyInstance,
  headers: Record<string, string>;
const eventId = randomUUID(),
  foreignEventId = randomUUID(),
  templateId = randomUUID();
const product = {
  description: '',
  unit: 'Stück',
  priceMinor: 39900,
  priceBasis: 'gross',
  taxBasisPoints: 1900,
  state: 'active',
  position: 0,
};
let layoutProduct: string, plainProduct: string;

async function insertDocument(
  kind: string,
  state: 'final' | 'draft',
  number: string | null,
  finalizedAt: string | null,
  lines: { product: string; optional?: boolean }[],
) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO documents (tenant_id,id,kind,template_id,event_id,state,number,issued_at,
       finalized_at,snapshot_hash,pdf_hash)
     VALUES ($1,$2,$3,$4,$5,$6,$7,now(),$8,$9,$9)`,
    [
      tenantId,
      id,
      kind,
      templateId,
      eventId,
      state,
      number,
      finalizedAt,
      state === 'final' ? 'a'.repeat(64) : null,
    ],
  );
  for (const [position, line] of lines.entries())
    await pool.query(
      `INSERT INTO document_lines
         (tenant_id,document_id,id,position,description,quantity,unit,unit_price_minor,
          tax_basis_points,discount_basis_points,product_id,is_optional)
       VALUES ($1,$2,$3,$4,'Fictional line',1,'Stück',39900,1900,0,$5,$6)`,
      [
        tenantId,
        id,
        randomUUID(),
        position,
        line.product,
        line.optional ?? false,
      ],
    );
  return id;
}

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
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
    'other.print@example.invalid',
    'Fictional other tenant',
    'Europe/Berlin',
  );
  await bootstrapPassword(
    pool,
    tenantId,
    email,
    'fictional.print',
    () => password,
  );
  for (const [tenant, id] of [
    [tenantId, eventId],
    [otherTenant, foreignEventId],
  ] as const)
    await pool.query(
      `INSERT INTO events(tenant_id,id,name,status,source,time_zone,description,notes_html)
       VALUES($1,$2,'Fictional print event','booked','Fictional source','Europe/Berlin','','')`,
      [tenant, id],
    );
  await pool.query(
    `INSERT INTO document_templates (tenant_id,id,kind,name,subject,intro_text,outro_text,validity_days,state,version)
     VALUES ($1,$2,'offer','Fictional print template','','','',14,'active',1)`,
    [tenantId, templateId],
  );
  app = Fastify();
  await registerAuth(app, pool, config);
  registerProductRoutes(app, pool, tenantId);
  registerPrintLayoutRoutes(app, pool, tenantId);
  const logged = await app.inject({
    method: 'POST',
    url: '/auth/login',
    headers: { origin: config.origin },
    payload: { identifier: 'fictional.print', password },
  });
  const cookie = logged.cookies[0]!;
  const session = {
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

const state = (event = eventId) =>
  app.inject({ url: `/api/v1/events/${event}/print-layout`, headers });
const setMode = (mode: string, event = eventId) =>
  app.inject({
    method: 'PUT',
    url: `/api/v1/events/${event}/print-layout`,
    headers,
    payload: { mode },
  });

test('a product carries the print layout mark; omitting it keeps the stored value', async () => {
  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/products',
    headers,
    payload: { ...product, name: 'Fictional Print Plus', printLayout: true },
  });
  expect(created.json()).toMatchObject({ printLayout: true, version: 1 });
  layoutProduct = created.json().id;
  const plain = await app.inject({
    method: 'POST',
    url: '/api/v1/products',
    headers,
    payload: { ...product, name: 'Fictional Print' },
  });
  expect(plain.json()).toMatchObject({ printLayout: false });
  plainProduct = plain.json().id;
  const renamed = await app.inject({
    method: 'PUT',
    url: '/api/v1/products/' + layoutProduct,
    headers,
    payload: { ...product, name: 'Fictional Print Plus 2', version: 1 },
  });
  expect(renamed.json()).toMatchObject({ printLayout: true, version: 2 });
  const listed = (
    await app.inject({ url: '/api/v1/products', headers })
  ).json() as { name: string; printLayout: boolean }[];
  expect(listed.map((row) => [row.name, row.printLayout])).toEqual([
    ['Fictional Print', false],
    ['Fictional Print Plus 2', true],
  ]);
  const invalid = await app.inject({
    method: 'POST',
    url: '/api/v1/products',
    headers,
    payload: { ...product, name: 'Broken', printLayout: 'yes' },
  });
  expect(invalid.statusCode).toBe(400);
});

test('automatic: the newest finalized document decides, with its source', async () => {
  expect((await state()).json()).toEqual({
    mode: 'auto',
    included: false,
    source: null,
  });
  // A draft never decides; an optional position is not booked.
  await insertDocument('offer', 'draft', null, null, [
    { product: layoutProduct },
  ]);
  await insertDocument('offer', 'final', 'AN-SYN-1', '2031-01-01T10:00:00Z', [
    { product: plainProduct },
    { product: layoutProduct, optional: true },
  ]);
  expect((await state()).json()).toMatchObject({
    included: false,
    source: { kind: 'offer', number: 'AN-SYN-1', products: [] },
  });
  const confirmation = await insertDocument(
    'order_confirmation',
    'final',
    'AB-SYN-1',
    '2031-01-02T10:00:00Z',
    [{ product: plainProduct }, { product: layoutProduct }],
  );
  expect((await state()).json()).toEqual({
    mode: 'auto',
    included: true,
    source: {
      documentId: confirmation,
      kind: 'order_confirmation',
      number: 'AB-SYN-1',
      products: ['Fictional Print Plus 2'],
    },
  });
  // A newer invoice without the product takes it away again.
  await insertDocument('invoice', 'final', 'RE-SYN-1', '2031-01-03T10:00:00Z', [
    { product: plainProduct },
  ]);
  expect((await state()).json()).toMatchObject({
    included: false,
    source: { number: 'RE-SYN-1' },
  });
});

test('yes and no override the documents and are recorded once', async () => {
  expect((await setMode('yes')).json()).toMatchObject({
    mode: 'yes',
    included: true,
    source: { number: 'RE-SYN-1' },
  });
  await setMode('yes');
  expect((await setMode('no')).json()).toMatchObject({
    mode: 'no',
    included: false,
  });
  expect((await setMode('auto')).json()).toMatchObject({
    mode: 'auto',
    included: false,
  });
  const audit = await pool.query(
    `SELECT count(*)::int AS n FROM audit_events
      WHERE tenant_id = $1 AND action = 'event.updated' AND record_id = $2`,
    [tenantId, eventId],
  );
  expect(audit.rows[0].n).toBe(3);
  expect((await setMode('maybe')).statusCode).toBe(400);
});

test('another tenant’s or an unknown event is not found', async () => {
  expect((await state(foreignEventId)).statusCode).toBe(404);
  expect((await setMode('yes', foreignEventId)).statusCode).toBe(404);
  expect((await state(randomUUID())).statusCode).toBe(404);
  const foreign = await pool.query(
    'SELECT print_layout FROM events WHERE id = $1',
    [foreignEventId],
  );
  expect(foreign.rows[0].print_layout).toBe('auto');
});
