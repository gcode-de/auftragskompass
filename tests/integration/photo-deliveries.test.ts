import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import Fastify, { type FastifyInstance } from 'fastify';
import { Pool } from 'pg';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  rm,
  unlink,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { migrate } from '../../packages/core/src/identity.js';
import { bootstrapAccess } from '../../packages/core/src/access.js';
import { bootstrapPassword } from '../../packages/core/src/password-access.js';
import { registerAuth } from '../../packages/core/src/auth.js';
import {
  registerPortalRoutes,
  type PortalView,
} from '../../packages/core/src/portal.js';
import { deliverPortals } from '../../packages/core/src/portal-delivery.js';
import { galleryContent } from '../../packages/core/src/portal.js';
import { createInquiryGateway } from '../../packages/core/src/inquiry-gateway.js';
import { migrateGateway } from '../../packages/core/src/gateway-operations.js';
import type { GatewayKey } from '../../packages/core/src/gateway-message.js';
import {
  openPhoto,
  photoKey,
  photoTimeline,
  registerPhotoDeliveryRoutes,
  runPhotoDeliveryPass,
} from '../../packages/core/src/photo-deliveries.js';
import {
  receivePhotoExtension,
  registerPhotoRetentionRoutes,
  runPhotoRetentionPass,
} from '../../packages/core/src/photo-retention.js';
import { collectPortalUploads } from '../../packages/core/src/portal-uploads.js';
import {
  orderRootMarker,
  startOrderFolders,
} from '../../packages/core/src/order-folders.js';
import {
  localStorageAdapter,
  type StorageAdapter,
} from '../../packages/core/src/storage.js';

// PORTAL-04a: the operator releases the "Fotos" folder of an event; the
// worker stores sealed copies, the portal shows a gallery and a ZIP.
const tenantId = randomUUID(),
  email = 'photo.owner@example.invalid',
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
  secret: Buffer.alloc(32, 82),
  notBefore: epoch - 3600,
  expiresAt: epoch + 3600,
};
const gateway: GatewayKey = {
  ...core,
  id: 'fictional-gateway',
  direction: 'gateway-to-core',
  secret: Buffer.alloc(32, 83),
};
const eventId = randomUUID(),
  folderless = randomUUID(),
  formalTemplate = randomUUID(),
  informalTemplate = randomUUID(),
  archivedTemplate = randomUUID(),
  path = '2031/FB 2031-06-14 Fictional Customer';
let container: StartedPostgreSqlContainer,
  pool: Pool,
  gatewayPool: Pool,
  app: FastifyInstance,
  gatewayApp: FastifyInstance,
  headers: Record<string, string>,
  root: string,
  photoRoot: string,
  photoStore: StorageAdapter,
  token: string;
let jpeg: Buffer, png: Buffer;
const photos = () => join(root, path, 'Fotos');

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  await pool.query('CREATE DATABASE fictional_photo_gateway');
  gatewayPool = new Pool({
    connectionString: container
      .getConnectionUri()
      .replace(/\/[^/]+$/, '/fictional_photo_gateway'),
  });
  await migrateGateway(gatewayPool);
  await bootstrapAccess(pool, tenantId, email, 'Fictional', 'Europe/Berlin');
  await bootstrapPassword(
    pool,
    tenantId,
    email,
    'fictional.photo',
    () => password,
  );
  for (const id of [eventId, folderless])
    await pool.query(
      `INSERT INTO events(tenant_id,id,name,status,source,time_zone,description,notes_html,event_date)
       VALUES($1,$2,'Fictional photo event','booked','Fictional source','Europe/Berlin','','','2031-06-14')`,
      [tenantId, id],
    );
  await pool.query(
    `INSERT INTO order_folders (tenant_id, event_id, path) VALUES ($1, $2, $3)`,
    [tenantId, eventId, path],
  );
  root = await mkdtemp(join(tmpdir(), 'ak-photo-orders-'));
  photoRoot = await mkdtemp(join(tmpdir(), 'ak-photo-store-'));
  photoStore = localStorageAdapter({ root: photoRoot, maxBytes: 50_000_000 });
  await mkdir(photos(), { recursive: true });
  jpeg = await sharp({
    create: { width: 3000, height: 2000, channels: 3, background: '#c0392b' },
  })
    .jpeg()
    .toBuffer();
  png = await sharp({
    create: { width: 400, height: 600, channels: 3, background: '#2c3e50' },
  })
    .png()
    .toBuffer();
  app = Fastify();
  await registerAuth(app, pool, config);
  registerPortalRoutes(app, pool, tenantId, { gatewayOrigin });
  registerPhotoDeliveryRoutes(app, pool, tenantId);
  registerPhotoRetentionRoutes(app, pool, tenantId);
  const logged = await app.inject({
    method: 'POST',
    url: '/auth/login',
    headers: { origin: config.origin },
    payload: { identifier: 'fictional.photo', password },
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
      keys: [{ id: 'fictional-storage', secret: Buffer.alloc(32, 81) }],
      activeKeyId: 'fictional-storage',
      retentionHours: 24,
      maxStored: 100,
    },
    syncKeys: [core, gateway],
    responseKeyId: gateway.id,
    allowedOrigins: ['https://fictional-site.example.invalid'],
    photoStore,
  });
  const created = await app.inject({
    method: 'POST',
    url: `/api/v1/events/${eventId}/portal`,
    headers,
  });
  token = (created.json() as PortalView).link!.url.split('/').at(-1)!;
});
afterAll(async () => {
  await app?.close();
  await gatewayApp?.close();
  await gatewayPool?.end();
  await pool?.end();
  await container?.stop();
  await rm(root, { recursive: true, force: true });
  await rm(photoRoot, { recursive: true, force: true });
});
afterEach(() => vi.unstubAllGlobals());

const release = (event = eventId) =>
  app.inject({
    method: 'POST',
    url: `/api/v1/events/${event}/photos`,
    headers,
  });
const state = async () =>
  (
    await app.inject({ url: `/api/v1/events/${eventId}/photos`, headers })
  ).json().delivery;
const pass = (limitBytes?: number) =>
  runPhotoDeliveryPass(pool, {
    root,
    store: photoStore,
    ...(limitBytes ? { limitBytes } : {}),
  });
async function publish() {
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
  await deliverPortals(
    pool,
    tenantId,
    { origin: gatewayOrigin, requestKey: core, responseKeys: [gateway] },
    photoStore,
  );
}
async function galleryToken() {
  const { rows } = await pool.query<{ token: string }>(
    `SELECT token FROM portal_links
      WHERE tenant_id = $1 AND event_id = $2 AND scope = 'gallery'
        AND revoked_at IS NULL`,
    [tenantId, eventId],
  );
  expect(rows).toHaveLength(1);
  return rows[0]!.token;
}
async function files() {
  const { rows } = await pool.query<{
    id: string;
    name: string;
    width: number;
    height: number;
  }>(
    `SELECT id, name, width, height FROM photo_delivery_files
      WHERE tenant_id = $1 AND event_id = $2 ORDER BY name`,
    [tenantId, eventId],
  );
  return rows;
}

test('a release needs an event with an order folder and an administrator', async () => {
  expect((await release(randomUUID())).statusCode).toBe(404);
  const missing = await release(folderless);
  expect(missing.statusCode).toBe(409);
  expect(missing.json()).toEqual({ error: 'no_folder' });
  expect(await state()).toBeNull();
  const started = await release();
  expect(started.statusCode).toBe(200);
  expect(started.json().delivery).toMatchObject({
    state: 'scanning',
    problem: null,
    files: 0,
  });
  const { rows } = await pool.query(
    `SELECT count(*)::int AS n FROM audit_events WHERE tenant_id = $1 AND action = 'photo.released'`,
    [tenantId],
  );
  expect(rows[0].n).toBe(1);
});

test('an empty folder fails visibly and a later release reads the photos', async () => {
  expect(await pass()).toBe(1);
  expect(await state()).toMatchObject({
    state: 'failed',
    problem: 'no_photos',
  });
  await writeFile(join(photos(), 'IMG_0001.jpg'), jpeg);
  await writeFile(join(photos(), 'IMG_0002.PNG'), png);
  await writeFile(join(photos(), 'Notizen.txt'), 'not a photo');
  await writeFile(join(photos(), '.DS_Store'), randomBytes(64));
  await writeFile(join(photos(), 'kaputt.jpg'), randomBytes(2048));
  await release();
  expect(await pass()).toBe(1);
  expect(await state()).toMatchObject({
    state: 'released',
    problem: null,
    files: 2,
    bytes: jpeg.byteLength + png.byteLength,
  });
  const [big, small] = await files();
  expect(big).toMatchObject({
    name: 'IMG_0001.jpg',
    width: 2048,
    height: 1365,
  });
  expect(small).toMatchObject({
    name: 'IMG_0002.PNG',
    width: 400,
    height: 600,
  });
  // Stored sealed: the original bytes never appear in the photo store.
  const sealed = await photoStore.read(photoKey(big!.id, 'original'));
  expect(sealed.includes(jpeg.subarray(200, 264))).toBe(false);
  const { rows } = await pool.query<{ file_key: Buffer }>(
    `SELECT file_key FROM photo_deliveries WHERE tenant_id = $1 AND event_id = $2`,
    [tenantId, eventId],
  );
  const key = rows[0]!.file_key;
  expect(openPhoto(key, big!.id, 'original', sealed)).toEqual(jpeg);
  // A copy under another id or variant does not open.
  expect(openPhoto(key, small!.id, 'original', sealed)).toBeNull();
  expect(openPhoto(key, big!.id, 'view', sealed)).toBeNull();
  const thumb = openPhoto(
    key,
    big!.id,
    'thumb',
    await photoStore.read(photoKey(big!.id, 'thumb')),
  )!;
  expect((await sharp(thumb).metadata()).width).toBe(480);
});

test('the portal shows a gallery, single photos and a streamed ZIP', async () => {
  await publish();
  const page = await gatewayApp.inject({ url: `/kundenportal/${token}` });
  expect(page.statusCode).toBe(200);
  expect(page.body).toContain('Alle Fotos herunterladen (ZIP)');
  expect(page.body).toContain('2 Fotos');
  expect(page.body).toContain('/kundenportal/assets/galerie.js');
  expect(page.headers['content-security-policy']).toContain(
    "script-src 'self'",
  );
  const [big, small] = await files();
  const view = await gatewayApp.inject({
    url: `/kundenportal/${token}/fotos/${big!.id}/gross`,
  });
  expect(view.statusCode).toBe(200);
  expect(view.headers['content-type']).toBe('image/jpeg');
  expect((await sharp(view.rawPayload).metadata()).width).toBe(2048);
  const original = await gatewayApp.inject({
    url: `/kundenportal/${token}/fotos/${small!.id}/original`,
  });
  expect(original.headers['content-type']).toBe('image/png');
  expect(original.headers['content-disposition']).toContain('IMG_0002.PNG');
  expect(original.rawPayload).toEqual(png);
  // No logo stored yet.
  expect(
    (await gatewayApp.inject({ url: `/kundenportal/${token}/logo` }))
      .statusCode,
  ).toBe(404);
  const zip = await gatewayApp.inject({
    url: `/kundenportal/${token}/fotos.zip`,
  });
  expect(zip.statusCode).toBe(200);
  expect(zip.headers['content-type']).toBe('application/zip');
  expect(Number(zip.headers['content-length'])).toBe(zip.rawPayload.byteLength);
  expect(zip.rawPayload.subarray(0, 4)).toEqual(Buffer.from('PK\x03\x04'));
  expect(zip.rawPayload.includes(jpeg)).toBe(true);
  expect(zip.rawPayload.includes(png)).toBe(true);
  expect(zip.rawPayload.includes(Buffer.from('PK\x05\x06'))).toBe(true);
  const asset = await gatewayApp.inject({
    url: '/kundenportal/assets/photoswipe.esm.min.js',
  });
  expect(asset.statusCode).toBe(200);
  expect(asset.headers['content-type']).toContain('text/javascript');
  // Module scripts are fetched with this host's origin; a foreign one is refused.
  const module = (origin: string) =>
    gatewayApp.inject({
      url: '/kundenportal/assets/galerie.js',
      headers: { host: 'portal.example.invalid', origin },
    });
  expect((await module('https://portal.example.invalid')).statusCode).toBe(200);
  expect((await module('https://evil.example.invalid')).statusCode).toBe(403);
});

test('a wrong token, a foreign id or an unknown variant reaches no photo', async () => {
  const [big] = await files();
  for (const url of [
    `/kundenportal/${'x'.repeat(43)}/fotos/${big!.id}/gross`,
    `/kundenportal/${token}/fotos/${randomUUID()}/gross`,
    `/kundenportal/${'x'.repeat(43)}/fotos.zip`,
  ])
    expect((await gatewayApp.inject({ url })).statusCode).toBe(404);
  expect(
    (
      await gatewayApp.inject({
        url: `/kundenportal/${token}/fotos/${big!.id}/riesig`,
      })
    ).statusCode,
  ).toBe(400);
  expect(
    (await gatewayApp.inject({ url: '/kundenportal/assets/package.json' }))
      .statusCode,
  ).toBe(400);
});

test('the gallery link shows only the photos and opens nothing else', async () => {
  const gallery = await galleryToken();
  await publish();
  // The customer portal offers the guest link beside the photos.
  const portal = await gatewayApp.inject({ url: `/kundenportal/${token}` });
  expect(portal.body).toContain('Mit Gästen teilen');
  expect(portal.body).toContain(`href="/galerie/${gallery}" data-share-link`);
  const page = await gatewayApp.inject({ url: `/galerie/${gallery}` });
  expect(page.statusCode).toBe(200);
  expect(page.body).toContain('Fotos vom 14. Juni 2031');
  expect(page.body).toContain(`/galerie/${gallery}/fotos.zip`);
  expect(page.body).toContain('/kundenportal/assets/galerie.js');
  for (const hidden of ['Dokumente', 'Dateien', 'verlaengern', 'Mit Gästen'])
    expect(page.body).not.toContain(hidden);
  expect(page.headers['content-security-policy']).toContain(
    "frame-ancestors 'none'",
  );
  const [big] = await files();
  const view = await gatewayApp.inject({
    url: `/galerie/${gallery}/fotos/${big!.id}/gross`,
  });
  expect(view.statusCode).toBe(200);
  const zip = await gatewayApp.inject({ url: `/galerie/${gallery}/fotos.zip` });
  expect(zip.statusCode).toBe(200);
  expect(zip.rawPayload.includes(jpeg)).toBe(true);
  // The sealed gallery content holds no documents, place, times or booking.
  const content = (await galleryContent(pool, tenantId, eventId))!;
  expect(content).toMatchObject({
    gallery: true,
    documents: [],
    uploads: [],
    event: { place: null, startsAt: null, endsAt: null },
  });
  expect(content.booking).toBeUndefined();
  expect(content.galleryToken).toBeUndefined();
  expect(content.photos?.extendable).toBeUndefined();
  // Neither token opens the other's pages, files or actions.
  for (const url of [
    `/kundenportal/${gallery}`,
    `/kundenportal/${gallery}/fotos.zip`,
    `/kundenportal/${gallery}/fotos/${big!.id}/gross`,
    `/kundenportal/${gallery}/files/${randomUUID()}`,
    `/galerie/${token}`,
    `/galerie/${token}/fotos.zip`,
    `/galerie/${'x'.repeat(43)}`,
  ])
    expect((await gatewayApp.inject({ url })).statusCode, url).toBe(404);
  // Releasing again keeps the one gallery link.
  await release();
  expect(await galleryToken()).toBe(gallery);
  // An expired gallery link is replaced on the next publication.
  await pool.query(
    `UPDATE portal_links SET expires_at = now() - interval '1 minute'
      WHERE tenant_id = $1 AND event_id = $2 AND scope = 'gallery'`,
    [tenantId, eventId],
  );
  await publish();
  const renewed = await galleryToken();
  expect(renewed).not.toBe(gallery);
  expect(
    (await gatewayApp.inject({ url: `/galerie/${gallery}` })).statusCode,
  ).toBe(404);
  expect(
    (await gatewayApp.inject({ url: `/galerie/${renewed}` })).statusCode,
  ).toBe(200);
  await pass();
});

test('the operator copies, renews and blocks the gallery link', async () => {
  const route = `/api/v1/events/${eventId}/gallery`;
  const shown = await app.inject({ url: route, headers });
  expect(shown.statusCode).toBe(200);
  const first = shown.json().gallery;
  expect(first.url).toBe(`${gatewayOrigin}/galerie/${await galleryToken()}`);
  expect(first.published).toBe(true);
  expect(
    (
      await app.inject({
        url: `/api/v1/events/${randomUUID()}/gallery`,
        headers,
      })
    ).statusCode,
  ).toBe(404);
  const renewed = await app.inject({ method: 'POST', url: route, headers });
  expect(renewed.statusCode).toBe(200);
  expect(renewed.json().gallery.url).not.toBe(first.url);
  expect(renewed.json().gallery.published).toBe(false);
  await publish();
  expect(
    (await gatewayApp.inject({ url: first.url.slice(gatewayOrigin.length) }))
      .statusCode,
  ).toBe(404);
  const blocked = await app.inject({ method: 'DELETE', url: route, headers });
  expect(blocked.json()).toEqual({ gallery: null });
  // A blocked link stays blocked: neither publishing nor reading again
  // issues a new one, and the portal offers no guest link.
  await publish();
  await release();
  await pass();
  await publish();
  expect((await app.inject({ url: route, headers })).json()).toEqual({
    gallery: null,
  });
  expect(
    (await gatewayApp.inject({ url: `/kundenportal/${token}` })).body,
  ).not.toContain('Mit Gästen teilen');
  const again = await app.inject({ method: 'POST', url: route, headers });
  expect(again.json().gallery.url).toContain('/galerie/');
  const audit = await pool.query<{ action: string }>(
    `SELECT action FROM audit_events
      WHERE tenant_id = $1 AND action IN ('portal.created', 'portal.revoked')`,
    [tenantId],
  );
  expect(audit.rows.length).toBeGreaterThanOrEqual(5);
  await publish();
});

// PORTAL-12: a photo the customer hides stays with them and leaves the guests.
test('the customer hides a photo from the guests and shows it again', async () => {
  const gallery = await galleryToken(),
    [first] = await files();
  const choose = (photos: string, visible: 'ja' | 'nein') => {
    const boundary = '----fictional' + randomUUID().replace(/-/g, '');
    return gatewayApp.inject({
      method: 'POST',
      url: `/kundenportal/${token}/fotos/sichtbarkeit`,
      payload: Buffer.from(
        [
          ['fotos', photos],
          ['sichtbar', visible],
        ]
          .map(
            ([name, value]) =>
              `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
          )
          .join('') + `--${boundary}--\r\n`,
      ),
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    });
  };
  const fetched = () =>
    collectPortalUploads(
      pool,
      tenantId,
      null,
      { origin: gatewayOrigin, requestKey: core, responseKeys: [gateway] },
      photoStore,
    );
  const body = async (url: string) => (await gatewayApp.inject({ url })).body;
  const ref = first!.id.slice(0, 8);
  await publish();
  // Nonsense is dropped at the gateway.
  expect((await choose("x' OR 1", 'nein')).statusCode).toBe(303);
  expect(await fetched()).toBe(0);
  await choose(ref, 'nein');
  // The customer sees it at once, also before the core has fetched it.
  expect(await body(`/kundenportal/${token}`)).toContain('data-hidden><img');
  expect(await fetched()).toBe(1);
  await publish();
  expect(await body(`/galerie/${gallery}`)).not.toContain(first!.id);
  expect(
    (
      await gatewayApp.inject({
        url: `/galerie/${gallery}/fotos/${first!.id}/original`,
      })
    ).statusCode,
  ).toBe(404);
  expect(await body(`/kundenportal/${token}`)).toContain(first!.id);
  // A chosen photo comes alone; a choice without photos is no archive.
  const zip = (choice: string) =>
    gatewayApp.inject({
      url: `/kundenportal/${token}/fotos.zip?fotos=${choice}`,
    });
  expect((await zip(ref)).statusCode).toBe(200);
  for (const nothing of ['00000000', 'alle', ''])
    expect((await zip(nothing)).statusCode).toBe(404);
  // The links below the photos: the review for the customer, the website for
  // the guests. The guest link's QR code names the host of the page.
  await pool.query(
    `INSERT INTO portal_settings(tenant_id,intro_text,terms_label,terms_url,consent_text,withdrawal_url,review_url,website_url)
     VALUES($1,'','Fiktive AGB','','Fiktive Zustimmung','','https://example.invalid/bewerten','https://example.invalid')`,
    [tenantId],
  );
  await publish();
  const customer = await gatewayApp.inject({
    url: `/kundenportal/${token}`,
    headers: { host: 'localhost:3000' },
  });
  expect(customer.body).toContain('href="https://example.invalid/bewerten"');
  expect(customer.body).toContain('QR-Code zur Galerie für Gäste');
  const guests = await body(`/galerie/${gallery}`);
  expect(guests).toContain('Fotobox von');
  expect(guests).not.toContain('bewerten');
  // Two choices in a row both arrive.
  await choose(ref, 'ja');
  await choose(ref, 'nein');
  await choose(ref, 'ja');
  while (await fetched());
  await publish();
  expect(await body(`/galerie/${gallery}`)).toContain(first!.id);
  expect(await body(`/kundenportal/${token}`)).not.toContain(
    'data-hidden><img',
  );
});

test('the customer blocks the guest link and gets a new one', async () => {
  const renew = (portalToken: string, origin?: string) => {
    const boundary = '----fictional' + randomUUID().replace(/-/g, '');
    return gatewayApp.inject({
      method: 'POST',
      url: `/kundenportal/${portalToken}/galerie/erneuern`,
      payload: Buffer.from(`--${boundary}--\r\n`),
      headers: {
        'content-type': `multipart/form-data; boundary=${boundary}`,
        ...(origin ? { origin } : {}),
      },
    });
  };
  const portal = async () =>
    (await gatewayApp.inject({ url: `/kundenportal/${token}` })).body;
  const old = await galleryToken();
  expect(await portal()).toContain(
    `action="/kundenportal/${token}/galerie/erneuern"`,
  );
  // A gallery token or a foreign site cannot block anything.
  expect((await renew(old)).statusCode).toBe(404);
  expect((await renew(token, 'https://evil.example.invalid')).statusCode).toBe(
    403,
  );
  expect((await gatewayApp.inject({ url: `/galerie/${old}` })).statusCode).toBe(
    200,
  );
  const clicked = await renew(token);
  expect(clicked.statusCode).toBe(303);
  expect(clicked.headers.location).toBe(`/kundenportal/${token}#fotos-bereich`);
  // The old gallery is gone at once; the portal says a new one is coming.
  expect((await gatewayApp.inject({ url: `/galerie/${old}` })).statusCode).toBe(
    404,
  );
  const waiting = await portal();
  expect(waiting).toContain('Der Gast-Link wird gerade erstellt.');
  expect(waiting).not.toContain(`/galerie/${old}`);
  await publish();
  expect(
    await collectPortalUploads(
      pool,
      tenantId,
      null,
      { origin: gatewayOrigin, requestKey: core, responseKeys: [gateway] },
      photoStore,
    ),
  ).toBe(1);
  expect(
    (
      await gatewayPool.query(
        'SELECT 1 FROM ak_gateway_gallery_renewals WHERE tenant_id = $1',
        [tenantId],
      )
    ).rowCount,
  ).toBe(0);
  const fresh = await galleryToken();
  expect(fresh).not.toBe(old);
  await publish();
  expect(await portal()).toContain(`href="/galerie/${fresh}" data-share-link`);
  expect(
    (await gatewayApp.inject({ url: `/galerie/${fresh}` })).statusCode,
  ).toBe(200);
});

test('reading again follows the folder: removed, replaced and added photos', async () => {
  const [big, small] = await files();
  await unlink(join(photos(), 'IMG_0002.PNG'));
  await writeFile(join(photos(), 'IMG_0003.jpg'), jpeg);
  await utimes(
    join(photos(), 'IMG_0001.jpg'),
    new Date(),
    new Date(2031, 0, 2),
  );
  await release();
  await pass();
  const after = await files();
  expect(after.map((file) => file.name)).toEqual([
    'IMG_0001.jpg',
    'IMG_0003.jpg',
  ]);
  expect(after[0]!.id).not.toBe(big!.id);
  for (const id of [big!.id, small!.id])
    await expect(photoStore.read(photoKey(id, 'thumb'))).rejects.toThrow();
  expect(await state()).toMatchObject({ state: 'released', files: 2 });
});

test('more than the limit fails without touching the released photos', async () => {
  const before = await files();
  await release();
  await pass(jpeg.byteLength);
  expect(await state()).toMatchObject({
    state: 'failed',
    problem: 'too_large',
    files: 2,
  });
  expect(await files()).toEqual(before);
});

test('the folder loop reads releases and reports a failing photo store', async () => {
  await writeFile(join(root, orderRootMarker), '');
  await writeFile(join(photos(), 'IMG_0004.jpg'), png);
  await release();
  const reasons: string[] = [];
  const broken = startOrderFolders(pool, (reason) => reasons.push(reason), {
    root,
    store: photoStore,
    photoStore: {
      put: async () => {
        throw new Error('fictional photo store failure');
      },
      read: (key) => photoStore.read(key),
      remove: (key) => photoStore.remove(key),
    },
    intervalMs: 60_000,
  });
  await broken.stop();
  expect(reasons).toEqual(['photo_delivery_failed']);
  expect(await state()).toMatchObject({ state: 'scanning', files: 2 });
  const loop = startOrderFolders(pool, (reason) => reasons.push(reason), {
    root,
    store: photoStore,
    photoStore,
    intervalMs: 60_000,
  });
  await loop.stop();
  expect(reasons).toEqual(['photo_delivery_failed']);
  expect(await state()).toMatchObject({ state: 'released', files: 3 });
});

test('the settings name one active template for Sie and one for Du', async () => {
  const settings = (method: 'GET' | 'PUT', payload?: unknown) =>
    app.inject({
      method,
      url: '/api/v1/settings/photos',
      headers,
      ...(payload ? { payload } : {}),
    });
  const retention = {
    retentionDays: 30,
    warningTemplateFormal: null,
    warningTemplateInformal: null,
    finalTemplateFormal: null,
    finalTemplateInformal: null,
  };
  expect((await settings('GET')).json()).toEqual({
    mailTemplateFormal: null,
    mailTemplateInformal: null,
    ...retention,
  });
  for (const [id, name, state, subject, body] of [
    [
      formalTemplate,
      'Fotos Sie',
      'active',
      'Ihre Fotos vom {{date}}',
      '<p>{{greeting}}</p><p>Ihre Fotos: <a href="{{portalLink}}">Galerie</a></p>',
    ],
    [
      informalTemplate,
      'Fotos Du',
      'active',
      'Deine Fotos sind da',
      '<p>{{greeting}}</p><p>Hier: {{portalLink}}</p><p>Für Gäste: {{galleryLink}}</p>',
    ],
    [archivedTemplate, 'Alt', 'archived', 'Alt', '<p>Alt</p>'],
  ] as const)
    await pool.query(
      `INSERT INTO mail_templates (tenant_id,id,name,subject,body_html,state) VALUES ($1,$2,$3,$4,$5,$6)`,
      [tenantId, id, name, subject, body, state],
    );
  const refused = await settings('PUT', {
    mailTemplateFormal: archivedTemplate,
    mailTemplateInformal: null,
    ...retention,
  });
  expect(refused.statusCode).toBe(404);
  expect(
    (
      await settings('PUT', {
        mailTemplateFormal: null,
        mailTemplateInformal: null,
        ...retention,
        retentionDays: 0,
      })
    ).statusCode,
  ).toBe(400);
  const saved = await settings('PUT', {
    mailTemplateFormal: formalTemplate,
    mailTemplateInformal: informalTemplate,
    ...retention,
  });
  expect(saved.json()).toEqual({
    mailTemplateFormal: formalTemplate,
    mailTemplateInformal: informalTemplate,
    ...retention,
  });
});

test('the first release mails the main contact once, with the portal link', async () => {
  const mails = async () =>
    (
      await pool.query<{
        subject: string;
        body_html: string;
        to_addresses: string;
      }>(
        `SELECT subject, body_html, to_addresses FROM mail_messages
          WHERE tenant_id = $1 AND event_id = $2`,
        [tenantId, eventId],
      )
    ).rows;
  const run = () =>
    runPhotoDeliveryPass(pool, {
      root,
      store: photoStore,
      portalOrigin: 'https://portal.example.invalid/',
    });
  await release();
  await run();
  expect(await state()).toMatchObject({
    state: 'released',
    mail: 'no_address',
  });
  const contact = randomUUID();
  await pool.query(
    `INSERT INTO contacts(tenant_id,id,kind,name,first_name,contact_person,street,postal_code,city,country,email,phone,mobile,phone_key,mobile_key,state,address_form)
     VALUES ($1,$2,'private','Alex Beispiel','Alex','','','','','DE','alex.beispiel@example.invalid','','','','','active','informal')`,
    [tenantId, contact],
  );
  await pool.query(
    `INSERT INTO event_contacts (tenant_id,event_id,contact_id,role) VALUES ($1,$2,$3,'primary')`,
    [tenantId, eventId, contact],
  );
  await release();
  await run();
  expect(await state()).toMatchObject({ mail: 'no_account' });
  await pool.query(
    `INSERT INTO mail_accounts (tenant_id,id,name,username,enabled,secret_ciphertext,secret_nonce,secret_tag)
     VALUES ($1,$2,'Fictional mailbox','office@example.invalid',true,'\\x00','\\x00','\\x00')`,
    [tenantId, randomUUID()],
  );
  await release();
  await run();
  expect(await state()).toMatchObject({ mail: 'queued' });
  const [mail] = await mails();
  expect(mail!.subject).toBe('Deine Fotos sind da');
  expect(mail!.to_addresses).toBe('alex.beispiel@example.invalid');
  expect(mail!.body_html).toContain(
    `https://portal.example.invalid/kundenportal/${token}`,
  );
  // PORTAL-06a: the shareable photo link travels beside the portal link.
  expect(mail!.body_html).toContain(
    `https://portal.example.invalid/galerie/${await galleryToken()}`,
  );
  expect(mail!.body_html).toContain('Alex');
  // Reading the folder again never mails twice.
  await release();
  await run();
  expect(await mails()).toHaveLength(1);
});

test('without a link or with an incomplete template no mail goes out', async () => {
  await pool.query(
    `UPDATE photo_deliveries SET mail_state = NULL WHERE tenant_id = $1 AND event_id = $2`,
    [tenantId, eventId],
  );
  await pool.query(`DELETE FROM mail_outbox WHERE tenant_id = $1`, [tenantId]);
  await release();
  await runPhotoDeliveryPass(pool, { root, store: photoStore });
  expect(await state()).toMatchObject({ mail: 'no_link' });
  await pool.query(
    `UPDATE contacts SET address_form = 'formal' WHERE tenant_id = $1`,
    [tenantId],
  );
  await pool.query(
    `UPDATE events SET event_date = NULL WHERE tenant_id = $1 AND id = $2`,
    [tenantId, eventId],
  );
  await release();
  await runPhotoDeliveryPass(pool, {
    root,
    store: photoStore,
    portalOrigin: 'https://portal.example.invalid',
  });
  // The Sie template names {{date}}, which this event no longer has.
  expect(await state()).toMatchObject({ mail: 'incomplete' });
  await pool.query(
    `UPDATE photo_settings SET mail_template_formal = NULL WHERE tenant_id = $1`,
    [tenantId],
  );
  await release();
  await runPhotoDeliveryPass(pool, {
    root,
    store: photoStore,
    portalOrigin: 'https://portal.example.invalid',
  });
  expect(await state()).toMatchObject({ mail: 'no_template' });
});

test('the portal shows the document logo, shrunk for the web', async () => {
  const logo = await sharp({
    create: { width: 1200, height: 400, channels: 4, background: '#1d5191' },
  })
    .png()
    .toBuffer();
  await photoStore.put(`logo-${tenantId}.png`, logo);
  await pool.query(
    `INSERT INTO document_layouts(tenant_id,sender_name,sender_street,sender_postal_code,
       sender_city,primary_color,text_color,font_family,logo_key,logo_media_type)
     VALUES($1,'Fictional Photo Booth','Example Road 2','12345','Sampletown','#1d5191','#282828','sans',
            $2,'image/png')`,
    [tenantId, `logo-${tenantId}.png`],
  );
  await publish();
  const page = await gatewayApp.inject({ url: `/kundenportal/${token}` });
  expect(page.body).toContain(
    `<img class="brand" src="/kundenportal/${token}/logo" alt="Fictional Photo Booth">`,
  );
  const served = await gatewayApp.inject({
    url: `/kundenportal/${token}/logo`,
  });
  expect(served.headers['content-type']).toBe('image/png');
  expect(await sharp(served.rawPayload).metadata()).toMatchObject({
    width: 480,
    height: 160,
  });
});

// PORTAL-05a: the portal copies expire after the event's period.
const day = 24 * 60 * 60 * 1000;

test('the period of a release can be changed per event', async () => {
  const days = (event: string, retentionDays: number) =>
    app.inject({
      method: 'PUT',
      url: `/api/v1/events/${event}/photos/retention`,
      headers,
      payload: { retentionDays },
    });
  expect((await days(folderless, 10)).statusCode).toBe(404);
  expect((await days(eventId, 0)).statusCode).toBe(400);
  const saved = await days(eventId, 45);
  expect(saved.statusCode).toBe(200);
  expect(saved.json().delivery).toMatchObject({ retentionDays: 45 });
  const { delivery } = saved.json();
  expect(
    new Date(delivery.deletesAt).getTime() -
      new Date(delivery.releasedAt).getTime(),
  ).toBe((45 + 14) * day);
  await publish();
  const page = await gatewayApp.inject({ url: `/kundenportal/${token}` });
  expect(page.body).toMatch(/verfügbar bis \d{1,2}\. \p{L}+ \d{4}/u);
  await days(eventId, 30);
});

test('an extension moves the final warning to 30 days after the period', () => {
  const released_at = new Date('2031-07-01T10:00:00Z');
  const base = {
    released_at,
    retention_days: 30,
    extended_at: null,
    warned_at: null,
    final_warned_at: null,
    deleted_at: null,
  };
  expect(photoTimeline({ ...base, released_at: null })).toBeNull();
  expect(
    photoTimeline({ ...base, deleted_at: new Date('2031-09-01') }),
  ).toBeNull();
  const end = released_at.getTime() + 30 * day;
  expect(photoTimeline(base)!.finalDue.getTime()).toBe(end + 7 * day);
  const extended = photoTimeline({
    ...base,
    warned_at: new Date(end),
    extended_at: new Date(end + day),
  })!;
  expect(extended.finalDue.getTime()).toBe(end + 30 * day);
  expect(extended.deletes.getTime()).toBe(end + 37 * day);
  const finalWarned = new Date(end + 40 * day);
  expect(
    photoTimeline({
      ...base,
      warned_at: new Date(end),
      final_warned_at: finalWarned,
    })!.deletes.getTime(),
  ).toBe(finalWarned.getTime() + 7 * day);
});

test('after the period a warning, a final warning and the deletion follow', async () => {
  const origin = 'https://portal.example.invalid';
  await release();
  await runPhotoDeliveryPass(pool, { root, store: photoStore });
  const stored = await files();
  expect(stored.length).toBeGreaterThan(0);
  await pool.query(
    `UPDATE photo_deliveries SET released_at = now() - interval '31 days'
      WHERE tenant_id = $1 AND event_id = $2`,
    [tenantId, eventId],
  );
  const retain = (offset = 0) =>
    runPhotoRetentionPass(pool, {
      store: photoStore,
      portalOrigin: origin,
      now: new Date(Date.now() + offset),
    });
  // Without a warning template the schedule waits and nothing is deleted.
  expect(await retain(60 * day)).toBe(1);
  expect(await state()).toMatchObject({
    retentionMail: 'no_template',
    warnedAt: null,
    deletedAt: null,
  });
  const warning = randomUUID(),
    final = randomUUID();
  for (const [id, subject, body] of [
    [
      warning,
      'Ihre Fotos werden gelöscht',
      '<p>Bis {{photoDeadline}}: {{portalLink}}</p>',
    ],
    [final, 'Letzte Erinnerung', '<p>Am {{photoDeadline}} ist Schluss.</p>'],
  ] as const)
    await pool.query(
      `INSERT INTO mail_templates (tenant_id,id,name,subject,body_html,state) VALUES ($1,$2,$3,$4,$5,'active')`,
      [tenantId, id, subject, subject, body],
    );
  await pool.query(
    `UPDATE photo_settings SET warning_template_formal = $2, final_template_formal = $3
      WHERE tenant_id = $1`,
    [tenantId, warning, final],
  );
  const sent = async () =>
    (
      await pool.query<{ subject: string; body_html: string }>(
        `SELECT subject, body_html FROM mail_messages
          WHERE tenant_id = $1 AND event_id = $2 AND subject <> 'Deine Fotos sind da'
          ORDER BY created_at`,
        [tenantId, eventId],
      )
    ).rows;
  expect(await retain()).toBe(1);
  const warned = await state();
  expect(warned).toMatchObject({
    retentionMail: 'queued',
    finalWarnedAt: null,
  });
  expect(warned.warnedAt).not.toBeNull();
  const [mail] = await sent();
  expect(mail!.subject).toBe('Ihre Fotos werden gelöscht');
  expect(mail!.body_html).toContain(`${origin}/kundenportal/${token}`);
  expect(mail!.body_html).toMatch(/Bis \d{2}\.\d{2}\.\d{4}/);
  // Nothing more is due until a week after the warning.
  expect(await retain(6 * day)).toBe(0);
  expect(await retain(8 * day)).toBe(1);
  expect((await state()).finalWarnedAt).not.toBeNull();
  expect((await sent()).map((row) => row.subject)).toEqual([
    'Ihre Fotos werden gelöscht',
    'Letzte Erinnerung',
  ]);
  expect(await retain(14 * day)).toBe(0);
  expect(await retain(16 * day)).toBe(1);
  expect(await state()).toMatchObject({ deletesAt: null, files: 0 });
  expect((await state()).deletedAt).not.toBeNull();
  expect(await files()).toEqual([]);
  for (const file of stored)
    await expect(photoStore.read(photoKey(file.id, 'thumb'))).rejects.toThrow();
  expect(await retain(30 * day)).toBe(0);
  await publish();
  const page = await gatewayApp.inject({ url: `/kundenportal/${token}` });
  expect(page.body).not.toContain('fotos.zip');
  // A new release starts a new period.
  await release();
  await runPhotoDeliveryPass(pool, { root, store: photoStore });
  expect(await state()).toMatchObject({
    deletedAt: null,
    warnedAt: null,
    retentionMail: null,
  });
  expect((await state()).files).toBe(stored.length);
});

// PORTAL-05b: after the first warning the customer extends once.
test('one click in the portal keeps the photos 30 days longer, once', async () => {
  const origin = 'https://portal.example.invalid';
  const retain = (offset = 0) =>
    runPhotoRetentionPass(pool, {
      store: photoStore,
      portalOrigin: origin,
      now: new Date(Date.now() + offset),
    });
  const page = async () => {
    await publish();
    return (await gatewayApp.inject({ url: `/kundenportal/${token}` })).body;
  };
  const finals = async () =>
    Number(
      (
        await pool.query<{ count: string }>(
          `SELECT count(*) FROM mail_messages
            WHERE tenant_id = $1 AND event_id = $2 AND subject = 'Letzte Erinnerung'`,
          [tenantId, eventId],
        )
      ).rows[0]!.count,
    );
  const extend = (origin?: string) => {
    const boundary = '----fictional' + randomUUID().replace(/-/g, '');
    return gatewayApp.inject({
      method: 'POST',
      url: `/kundenportal/${token}/fotos/verlaengern`,
      payload: Buffer.from(`--${boundary}--\r\n`),
      headers: {
        'content-type': `multipart/form-data; boundary=${boundary}`,
        ...(origin ? { origin } : {}),
      },
    });
  };
  const waiting = async () =>
    (
      await gatewayPool.query(
        'SELECT link_id FROM ak_gateway_photo_extensions WHERE tenant_id = $1',
        [tenantId],
      )
    ).rowCount;
  // Before the first warning nothing is offered and a click changes nothing.
  expect(await page()).not.toContain('/fotos/verlaengern');
  expect((await extend()).statusCode).toBe(303);
  expect(await waiting()).toBe(0);
  expect(
    (
      await gatewayApp.inject({
        method: 'POST',
        url: `/kundenportal/${'x'.repeat(43)}/fotos/verlaengern`,
      })
    ).statusCode,
  ).toBe(404);
  await pool.query(
    `UPDATE photo_deliveries SET released_at = now() - interval '31 days'
      WHERE tenant_id = $1 AND event_id = $2`,
    [tenantId, eventId],
  );
  const before = await finals();
  expect(await retain()).toBe(1);
  expect(await retain(8 * day)).toBe(1);
  expect(await finals()).toBe(before + 1);
  // Even after the final warning the customer may still extend.
  expect(await page()).toContain(
    `action="/kundenportal/${token}/fotos/verlaengern"`,
  );
  expect((await extend('https://evil.example.invalid')).statusCode).toBe(403);
  expect(await waiting()).toBe(0);
  const clicked = await extend();
  expect(clicked.statusCode).toBe(303);
  expect(clicked.headers.location).toBe(`/kundenportal/${token}#fotos-bereich`);
  await extend();
  expect(await waiting()).toBe(1);
  expect(
    (await gatewayApp.inject({ url: `/kundenportal/${token}` })).body,
  ).toContain('Verlängerung angefragt');
  expect(
    await collectPortalUploads(
      pool,
      tenantId,
      null,
      { origin: gatewayOrigin, requestKey: core, responseKeys: [gateway] },
      photoStore,
    ),
  ).toBe(1);
  expect(await waiting()).toBe(0);
  const extended = await state();
  expect(extended).toMatchObject({ finalWarnedAt: null, retentionMail: null });
  expect(extended.extendedAt).not.toBeNull();
  const end = new Date(extended.releasedAt).getTime() + 30 * day;
  expect(new Date(extended.deletesAt).getTime()).toBe(end + 37 * day);
  const after = await page();
  expect(after).not.toContain('/fotos/verlaengern');
  expect(after).not.toContain('Verlängerung angefragt');
  // A second extension of the same release is refused.
  const [link] = (
    await pool.query<{ id: string }>(
      `SELECT id FROM portal_links
        WHERE tenant_id = $1 AND event_id = $2 AND scope = 'portal'`,
      [tenantId, eventId],
    )
  ).rows;
  expect(
    await receivePhotoExtension(pool, tenantId, null, {
      linkId: link!.id,
      receivedAt: new Date().toISOString(),
    }),
  ).toBe(false);
  // The final warning comes again, 30 days after the period's end.
  expect(await retain(28 * day)).toBe(0);
  expect(await retain(30 * day)).toBe(1);
  expect(await finals()).toBe(before + 2);
});
