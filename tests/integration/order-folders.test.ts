import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import Fastify, { type FastifyInstance } from 'fastify';
import { Pool } from 'pg';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from '../../packages/core/src/identity.js';
import { bootstrapAccess } from '../../packages/core/src/access.js';
import { bootstrapPassword } from '../../packages/core/src/password-access.js';
import { registerAuth } from '../../packages/core/src/auth.js';
import {
  orderFolderPath,
  orderRootMarker,
  registerOrderFolderRoutes,
  runOrderFolderPass,
  safeName,
  startOrderFolders,
} from '../../packages/core/src/order-folders.js';
import { localStorageAdapter } from '../../packages/core/src/storage.js';
import { portalUploadKey } from '../../packages/core/src/portal-uploads.js';

// NAS-01: every booked event gets "<year>/FB <date> <customer>" with four
// subfolders; finalized documents and customer uploads are copied in once.
const tenantId = randomUUID(),
  otherTenant = randomUUID(),
  email = 'folder.owner@example.invalid',
  password = 'Fictional password 123!';
const config = {
  mode: 'password' as const,
  origin: 'https://admin.example.invalid',
  tenantId,
};
let container: StartedPostgreSqlContainer,
  pool: Pool,
  app: FastifyInstance,
  headers: Record<string, string>,
  root: string,
  storeRoot: string;
const booked = randomUUID(),
  twin = randomUUID(),
  option = randomUUID(),
  undated = randomUUID(),
  past = randomUUID(),
  removed = randomUUID(),
  foreign = randomUUID(),
  contact = randomUUID(),
  templateId = randomUUID(),
  invoice = randomUUID(),
  draft = randomUUID(),
  layoutUpload = randomUUID(),
  otherUpload = randomUUID();
const pdf = Buffer.from('%PDF-1.7\nFictional order folder invoice\n%%EOF');
const pdfHash = createHash('sha256').update(pdf).digest('hex');
const upload = randomBytes(5000);

async function insertEvent(
  tenant: string,
  id: string,
  status: string,
  date: string | null,
  deleted = false,
) {
  await pool.query(
    `INSERT INTO events(tenant_id,id,name,status,source,time_zone,description,notes_html,event_date,
       deleted_at,deleted_by)
     VALUES($1,$2,'Fictional event name',$3,'Fictional source','Europe/Berlin','','',$4,
            CASE WHEN $5 THEN now() END,
            CASE WHEN $5 THEN (SELECT id FROM users WHERE tenant_id = $1 LIMIT 1) END)`,
    [tenant, id, status, date, deleted],
  );
}

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  await bootstrapAccess(pool, tenantId, email, 'Fictional', 'Europe/Berlin');
  await bootstrapAccess(
    pool,
    otherTenant,
    'other.folder@example.invalid',
    'Fictional other',
    'Europe/Berlin',
  );
  await bootstrapPassword(
    pool,
    tenantId,
    email,
    'fictional.folder',
    () => password,
  );
  root = await mkdtemp(join(tmpdir(), 'ak-orders-'));
  storeRoot = await mkdtemp(join(tmpdir(), 'ak-store-'));
  await insertEvent(tenantId, booked, 'booked', '2031-06-14');
  await insertEvent(tenantId, twin, 'booked', '2031-06-14');
  await insertEvent(tenantId, option, 'option', '2031-06-15');
  await insertEvent(tenantId, undated, 'booked', null);
  await insertEvent(tenantId, past, 'booked', '2020-06-14');
  await insertEvent(tenantId, removed, 'booked', '2031-06-16', true);
  await insertEvent(otherTenant, foreign, 'booked', '2031-07-01');
  await pool.query(
    `INSERT INTO contacts(tenant_id,id,kind,name,contact_person,street,postal_code,city,country,email,phone,mobile,phone_key,mobile_key,state)
     VALUES ($1,$2,'company','Fictional Company GmbH / Co.','','','','','DE','','','','','','active')`,
    [tenantId, contact],
  );
  for (const event of [booked, twin])
    await pool.query(
      `INSERT INTO event_contacts (tenant_id,event_id,contact_id,role) VALUES ($1,$2,$3,'primary')`,
      [tenantId, event, contact],
    );
  await pool.query(
    `INSERT INTO document_templates (tenant_id,id,kind,name,subject,intro_text,outro_text,validity_days,state,version)
     VALUES ($1,$2,'invoice','Fictional template','','','',14,'active',1)`,
    [tenantId, templateId],
  );
  for (const [id, state, number] of [
    [invoice, 'final', 'RE-SYN-1'],
    [draft, 'draft', null],
  ] as const)
    await pool.query(
      `INSERT INTO documents (tenant_id,id,kind,template_id,event_id,state,number,issued_at,
         finalized_at,snapshot_hash,pdf_hash)
       VALUES ($1,$2,'invoice',$3,$4,$5,$6,now(),CASE WHEN $5 = 'final' THEN now() END,
               CASE WHEN $5 = 'final' THEN $7 END, CASE WHEN $5 = 'final' THEN $7 END)`,
      [tenantId, id, templateId, booked, state, number, pdfHash],
    );
  const store = localStorageAdapter({ root: storeRoot });
  await store.put(pdfHash + '.pdf', pdf);
  const linkId = randomUUID();
  await pool.query(
    `INSERT INTO portal_links (tenant_id,id,event_id,token,expires_at)
     VALUES ($1,$2,$3,$4,now() + interval '90 days')`,
    [tenantId, linkId, booked, 'C'.repeat(43)],
  );
  for (const [id, area, name] of [
    [layoutUpload, 'layout', 'logo/../final.png'],
    [otherUpload, 'other', 'Ablaufplan.pdf'],
  ] as const) {
    await pool.query(
      `INSERT INTO portal_uploads (tenant_id,id,event_id,link_id,area,file_name,note,size_bytes,
         sha256,chunk_count,received_at,stored_at)
       VALUES ($1,$2,$3,$4,$5,$6,NULL,$7,$8,2,now(),now())`,
      [
        tenantId,
        id,
        booked,
        linkId,
        area,
        name,
        upload.length,
        createHash('sha256').update(upload).digest('hex'),
      ],
    );
    await store.put(portalUploadKey(id, 0), upload.subarray(0, 3000));
    await store.put(portalUploadKey(id, 1), upload.subarray(3000));
  }
  app = Fastify();
  await registerAuth(app, pool, config);
  registerOrderFolderRoutes(app, pool, tenantId);
  const logged = await app.inject({
    method: 'POST',
    url: '/auth/login',
    headers: { origin: config.origin },
    payload: { identifier: 'fictional.folder', password },
  });
  const cookie = logged.cookies[0]!;
  headers = {
    cookie: `${cookie.name}=${cookie.value}`,
    origin: config.origin,
  };
});
afterAll(async () => {
  await app?.close();
  await pool?.end();
  await container?.stop();
  if (root) await rm(root, { recursive: true, force: true });
  if (storeRoot) await rm(storeRoot, { recursive: true, force: true });
});

const pass = () =>
  runOrderFolderPass(pool, {
    root,
    store: localStorageAdapter({ root: storeRoot }),
  });
const folderOf = async (event: string) =>
  (
    await app.inject({
      url: `/api/v1/events/${event}/order-folder`,
      headers,
    })
  ).json().path as string | null;

test('names are safe on the NAS and keep umlauts', () => {
  expect(safeName('  ..Müller/Söhne: "Fest" <2031>  ', 'x')).toBe(
    'Müller Söhne Fest 2031',
  );
  expect(safeName('\u0000/\\', 'Datei')).toBe('Datei');
  expect(safeName('a'.repeat(300), 'x', 10)).toBe('a'.repeat(10));
  expect(orderFolderPath('2031-06-14', 'Fictional Company GmbH / Co.')).toBe(
    '2031/FB 2031-06-14 Fictional Company GmbH Co',
  );
});

test('without the marker the root counts as not mounted and nothing is written', async () => {
  await expect(pass()).rejects.toThrow('Order folder root unavailable');
  expect(await readdir(root)).toEqual([]);
  expect(await folderOf(booked)).toBeNull();
});

test('booked events get a folder with four subfolders and their files once', async () => {
  await writeFile(join(root, orderRootMarker), '');
  // Two booked events here, one of the other tenant (one root per install).
  expect(await pass()).toEqual({ folders: 3, files: 3 });
  const path = await folderOf(booked);
  // Same date and customer: the second folder is numbered.
  expect([path, await folderOf(twin)].sort()).toEqual([
    '2031/FB 2031-06-14 Fictional Company GmbH Co',
    '2031/FB 2031-06-14 Fictional Company GmbH Co (2)',
  ]);
  for (const event of [option, undated, removed, past])
    expect(await folderOf(event)).toBeNull();
  // A foreign tenant's folder is not visible through this tenant's route.
  expect(await folderOf(foreign)).toBeNull();
  const folder = join(root, path!);
  expect((await readdir(folder)).sort()).toEqual([
    'Dokumente',
    'Drucklayout',
    'Fotos',
    'Uploads',
  ]);
  expect(await readdir(join(folder, 'Dokumente'))).toEqual([
    'Rechnung RE-SYN-1.pdf',
  ]);
  expect(
    await readFile(join(folder, 'Dokumente', 'Rechnung RE-SYN-1.pdf')),
  ).toEqual(pdf);
  expect(await readdir(join(folder, 'Drucklayout'))).toEqual([
    'logo .. final.png',
  ]);
  expect(await readFile(join(folder, 'Uploads', 'Ablaufplan.pdf'))).toEqual(
    upload,
  );
  // Nothing is written twice, even when the operator deleted the copy.
  await rm(join(folder, 'Uploads', 'Ablaufplan.pdf'));
  expect(await pass()).toEqual({ folders: 0, files: 0 });
  expect(await readdir(join(folder, 'Uploads'))).toEqual([]);
});

// DESIGN-62 (Nr. 27): the route names the folder state beside the path,
// using the same eligibility rule as the worker's pass.
const folderView = async (event: string) =>
  (
    await app.inject({
      url: `/api/v1/events/${event}/order-folder`,
      headers,
    })
  ).json() as { path: string | null; state: string };

test('the route names the folder state beside the path', async () => {
  // A booked, eligible event without a folder yet is pending.
  const waiting = randomUUID();
  await insertEvent(tenantId, waiting, 'booked', '2031-08-01');
  expect(await folderView(waiting)).toEqual({ path: null, state: 'pending' });
  // Created folders are ready; every other case stays none.
  expect(await folderView(booked)).toMatchObject({ state: 'ready' });
  for (const event of [option, undated, past, removed])
    expect((await folderView(event)).state).toBe('none');
  // A foreign tenant's event is invisible: none, never its path.
  expect(await folderView(foreign)).toEqual({ path: null, state: 'none' });
  // The next pass creates the pending folder exactly once, and repeated
  // reads never create anything again.
  expect(await pass()).toEqual({ folders: 1, files: 0 });
  expect(await folderView(waiting)).toMatchObject({ state: 'ready' });
  // Without a session the route answers 401 and names no state.
  const bare = await app.inject({
    url: `/api/v1/events/${booked}/order-folder`,
  });
  expect(bare.statusCode).toBe(401);
});

test('a new document never overwrites a file of the same name', async () => {
  const path = (await folderOf(booked))!;
  const second = randomUUID();
  await writeFile(
    join(root, path, 'Dokumente', 'Rechnung RE-SYN-2.pdf'),
    'operator file',
  );
  await pool.query(
    `INSERT INTO documents (tenant_id,id,kind,template_id,event_id,state,number,issued_at,
       finalized_at,snapshot_hash,pdf_hash)
     VALUES ($1,$2,'invoice',$3,$4,'final','RE-SYN-2',now(),now(),$5,$5)`,
    [tenantId, second, templateId, booked, pdfHash],
  );
  expect(await pass()).toEqual({ folders: 0, files: 1 });
  expect((await readdir(join(root, path, 'Dokumente'))).sort()).toEqual([
    'Rechnung RE-SYN-1.pdf',
    'Rechnung RE-SYN-2 (2).pdf',
    'Rechnung RE-SYN-2.pdf',
  ]);
  expect(
    await readFile(
      join(root, path, 'Dokumente', 'Rechnung RE-SYN-2.pdf'),
      'utf8',
    ),
  ).toBe('operator file');
});

test('a later change of date or customer keeps the folder where it is', async () => {
  await pool.query(
    `UPDATE contacts SET name = 'Renamed Fictional Company' WHERE id = $1`,
    [contact],
  );
  const before = await folderOf(booked);
  await pass();
  expect(await folderOf(booked)).toBe(before);
});

test('the loop reports a missing mount and keeps the worker ready', async () => {
  const reasons: string[] = [];
  const loop = startOrderFolders(pool, (reason) => reasons.push(reason), {
    root: join(root, 'missing'),
    store: localStorageAdapter({ root: storeRoot }),
    intervalMs: 60_000,
  });
  await loop.stop();
  expect(reasons).toEqual(['order_folder_root_unavailable']);
  expect(loop.ready()).toBe(true);
  await pool.query(
    `INSERT INTO documents (tenant_id,id,kind,template_id,event_id,state,number,issued_at,
       finalized_at,snapshot_hash,pdf_hash)
     VALUES ($1,$2,'offer',$3,$4,'final','AN-SYN-9',now(),now(),$5,$5)`,
    [tenantId, randomUUID(), templateId, twin, pdfHash],
  );
  const failing: string[] = [];
  const broken = startOrderFolders(pool, (reason) => failing.push(reason), {
    root,
    store: {
      put: async () => {},
      read: async () => {
        throw new Error('fictional storage failure');
      },
      remove: async () => {},
    },
  });
  await broken.stop();
  expect(failing).toEqual(['order_folder_failed']);
  // The half-written file was removed; only the subfolders remain.
  const twinPath = (await folderOf(twin))!;
  expect(await readdir(join(root, twinPath, 'Dokumente'))).toEqual([]);
});
