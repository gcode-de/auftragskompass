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
  documentLayoutRepository,
  registerDocumentLayoutRoutes,
  renderDocumentHtml,
  logoLimit,
  type DocumentLayoutInput,
} from '../../packages/core/src/document-layouts.js';
import type { DocumentTemplateInput } from '../../packages/core/src/document-templates.js';
import type { PdfRenderer } from '../../packages/core/src/document-pdf.js';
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

let container: StartedPostgreSqlContainer,
  pool: Pool,
  actorId: string,
  otherActorId: string;
const tenantId = randomUUID(),
  otherTenantId = randomUUID();

function memoryStore() {
  const files = new Map<string, Buffer>();
  const adapter: StorageAdapter = {
    async put(key, bytes) {
      files.set(key, Buffer.from(bytes));
    },
    async read(key) {
      const bytes = files.get(key);
      if (!bytes) throw new Error('missing');
      return bytes;
    },
    async remove(key) {
      files.delete(key);
    },
  };
  return { files, adapter };
}
const store = memoryStore(),
  otherStore = memoryStore();
const layout: DocumentLayoutInput = {
  senderName: 'Fictional Studio',
  senderStreet: 'Synthetic Street 1',
  senderPostalCode: '12345',
  senderCity: 'Fictional Town',
  primaryColor: '#2f6f4f',
  textColor: '#1b1b1b',
  fontFamily: 'serif',
  showPageNumbers: false,
  showPositionNumbers: true,
};
const testPdfRenderer: PdfRenderer = async () =>
  Buffer.from('%PDF-1.4 synthetic layout PDF');
beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:17.6-alpine').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await migrate(pool);
  await bootstrapAccess(
    pool,
    tenantId,
    'layout@example.invalid',
    'Synthetic layout',
    'Europe/Berlin',
  );
  await accessRepository(pool, tenantId).issueSession(
    { subject: 'layout', email: 'layout@example.invalid' },
    digest('synthetic-layout'),
  );
  actorId = (await accessRepository(pool, tenantId).list())[0]!.userId!;
  await bootstrapAccess(
    pool,
    otherTenantId,
    'other-layout@example.invalid',
    'Synthetic other',
    'Europe/Berlin',
  );
  // An allowed account only has a user id once it has actually signed in.
  await accessRepository(pool, otherTenantId).issueSession(
    { subject: 'other-layout', email: 'other-layout@example.invalid' },
    digest('synthetic-other-layout'),
  );
  otherActorId = (await accessRepository(pool, otherTenantId).list())[0]!
    .userId!;
});
afterAll(async () => {
  await pool?.end();
  await container?.stop();
});
test('a layout is stored per tenant, versioned and rendered deterministically', async () => {
  const repo = documentLayoutRepository(pool, tenantId, store.adapter);
  expect(await repo.get()).toBeNull();
  const created = await repo.save(actorId, layout);
  expect(created.version).toBe(1);
  expect(created.senderName).toBe('Fictional Studio');
  const updated = await repo.save(
    actorId,
    { ...layout, senderCity: 'Other Town' },
    1,
  );
  expect(updated.version).toBe(2);
  await expect(repo.save(actorId, layout, 1)).rejects.toMatchObject({
    reason: 'conflict',
  });
  const html = renderDocumentHtml({
    layout: {
      ...updated,
      fontFamily: updated.fontFamily as DocumentLayoutInput['fontFamily'],
    },
    documentNumber: 'RE-2030-0001',
    issuedAt: new Date('2030-10-26T10:00:00Z'),
    timeZone: 'Europe/Berlin',
    recipientName: 'Fictional Customer',
    recipientAddress: 'Example Street 2',
    subject: 'Rechnung {{contact}}',
    introText: 'Hallo {{contact}},',
    outroText: 'Zahlbar innerhalb von 14 Tagen.',
    lines: [
      {
        description: 'Fictional box',
        unit: 'Stück',
        quantity: 1,
        unitPriceMinor: 19900,
        taxBasisPoints: 1900,
        discountBasisPoints: 0,
        priceBasis: 'gross',
      },
    ],
    values: { contact: 'Fictional Customer' },
  });
  expect(html).toContain('Other Town');
  expect(html).toContain('Georgia, "Times New Roman", serif');
  expect(html).not.toContain('@page');
  expect(html).toContain('199,00');
});
test('layouts stay inside their tenant', async () => {
  const other = documentLayoutRepository(
    pool,
    otherTenantId,
    otherStore.adapter,
  );
  expect(await other.get()).toBeNull();
  const created = await other.save(otherActorId, {
    ...layout,
    senderName: 'Other Studio',
  });
  expect(created.senderName).toBe('Other Studio');
  expect(
    (await documentLayoutRepository(pool, tenantId, store.adapter).get())
      ?.senderName,
  ).toBe('Fictional Studio');
});
test('the layout API requires auth, validates colours and reports conflicts', async () => {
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
  registerDocumentLayoutRoutes(
    app,
    pool,
    tenantId,
    store.adapter,
    testPdfRenderer,
  );
  const cookies = { '__Host-ak-session': 'synthetic-layout' },
    headers = {
      origin: config.origin,
      'x-csrf-token': digest('csrf:synthetic-layout'),
    };
  try {
    expect((await app.inject('/api/v1/document-layout')).statusCode).toBe(401);
    const invalid = await app.inject({
      method: 'PUT',
      url: '/api/v1/document-layout',
      cookies,
      headers,
      payload: { ...layout, primaryColor: 'green', version: 2 },
    });
    expect(invalid.statusCode).toBe(400);
    const stale = await app.inject({
      method: 'PUT',
      url: '/api/v1/document-layout',
      cookies,
      headers,
      payload: { ...layout, version: 1 },
    });
    expect(stale.statusCode).toBe(409);
    const footer = {
      footerLeft:
        'Fictional Studio\nSynthetic Street\n12345 Fictional Town\nFictional contact',
      footerCenter: 'Fictional details',
      footerRight: 'Fictional account',
    };
    const invalidFooter = await app.inject({
      method: 'PUT',
      url: '/api/v1/document-layout',
      cookies,
      headers,
      payload: { ...layout, version: 2, footerLeft: 'a'.repeat(49) },
    });
    expect(invalidFooter.statusCode).toBe(400);
    const current = await app.inject({
      method: 'PUT',
      url: '/api/v1/document-layout',
      cookies,
      headers,
      payload: { ...layout, ...footer, version: 2 },
    });
    expect(current.statusCode).toBe(200);
    expect(current.json()).toMatchObject({ ...footer, version: 3 });
    const read = await app.inject({
      method: 'GET',
      url: '/api/v1/document-layout',
      cookies,
    });
    expect(read.statusCode).toBe(200);
    expect(read.json()).toMatchObject({
      ...footer,
      senderName: 'Fictional Studio',
    });
    const cleared = await app.inject({
      method: 'PUT',
      url: '/api/v1/document-layout',
      cookies,
      headers,
      payload: { ...layout, version: 3, footerCenter: '' },
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json()).toMatchObject({
      ...footer,
      footerCenter: '',
      version: 4,
    });

    await pool.query('DELETE FROM document_layouts WHERE tenant_id=$1', [
      tenantId,
    ]);
    const auditBefore = await pool.query<{ count: string }>(
        'SELECT count(*)::text AS count FROM audit_events WHERE tenant_id=$1',
        [tenantId],
      ),
      rejectedUpdate = await app.inject({
        method: 'PUT',
        url: '/api/v1/document-layout',
        cookies,
        headers,
        payload: { ...layout, version: read.json().version },
      });
    expect(rejectedUpdate.statusCode).toBe(404);
    expect(rejectedUpdate.json()).toEqual({ error: 'not_found' });
    expect(
      await documentLayoutRepository(pool, tenantId, store.adapter).get(),
    ).toBeNull();
    expect(
      (
        await pool.query<{ count: string }>(
          'SELECT count(*)::text AS count FROM audit_events WHERE tenant_id=$1',
          [tenantId],
        )
      ).rows[0]!.count,
    ).toBe(auditBefore.rows[0]!.count);
    const createdAgain = await app.inject({
      method: 'POST',
      url: '/api/v1/document-layout',
      cookies,
      headers,
      payload: layout,
    });
    expect(createdAgain.statusCode).toBe(201);
    expect(createdAgain.json().version).toBe(1);
  } finally {
    await app.close();
  }
});

const logoPng = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from('synthetic png body'),
  ]),
  logoJpeg = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    Buffer.from('synthetic jpeg body'),
  ]);
test('logo uploads are referenced by new immutable keys and retain old bytes', async () => {
  const repo = documentLayoutRepository(pool, tenantId, store.adapter),
    before = (await repo.get())!.version,
    saved = await repo.saveLogo(actorId, logoPng, 'image/png');
  expect(saved).toMatchObject({
    logoMediaType: 'image/png',
    version: before + 1,
  });
  expect(saved.logoKey).toMatch(
    new RegExp(`^logo-${tenantId}-[0-9a-f-]{36}[.]png$`),
  );
  const oldKey = saved.logoKey!;
  expect(store.files.get(oldKey)).toEqual(logoPng);
  const replaced = await repo.saveLogo(actorId, logoJpeg, 'image/jpeg');
  expect(replaced.logoKey).toMatch(
    new RegExp(`^logo-${tenantId}-[0-9a-f-]{36}[.]jpg$`),
  );
  expect(replaced.logoKey).not.toBe(oldKey);
  expect(store.files.get(oldKey)).toEqual(logoPng);
  expect(store.files.get(replaced.logoKey!)).toEqual(logoJpeg);
  expect(
    (
      await documentLayoutRepository(
        pool,
        otherTenantId,
        otherStore.adapter,
      ).get()
    )?.logoKey,
  ).toBeNull();
});
test('logo uploads reject the wrong bytes and oversized bodies', async () => {
  const repo = documentLayoutRepository(pool, tenantId, store.adapter),
    before = (await repo.get())!.logoKey;
  await expect(
    repo.saveLogo(actorId, Buffer.from('%PDF-1.4'), 'image/png'),
  ).rejects.toMatchObject({ reason: 'invalid_logo' });
  await expect(
    repo.saveLogo(actorId, logoPng, 'image/jpeg'),
  ).rejects.toMatchObject({ reason: 'invalid_logo' });
  await expect(
    repo.saveLogo(actorId, Buffer.from('plain text'), 'text/plain'),
  ).rejects.toMatchObject({ reason: 'invalid_logo' });
  await expect(
    repo.saveLogo(actorId, Buffer.alloc(0), 'image/png'),
  ).rejects.toMatchObject({ reason: 'invalid_logo' });
  await expect(
    repo.saveLogo(
      actorId,
      Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        Buffer.alloc(logoLimit),
      ]),
      'image/png',
    ),
  ).rejects.toMatchObject({ reason: 'logo_too_large' });
  expect((await repo.get())!.logoKey).toBe(before);
});

test('a rejected logo upload cannot overwrite an existing logo before authorization', async () => {
  const repo = documentLayoutRepository(pool, tenantId, store.adapter),
    original = await repo.saveLogo(actorId, logoPng, 'image/png'),
    originalBytes = store.files.get(original.logoKey!)!,
    auditBefore = await pool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM audit_events WHERE tenant_id=$1 AND action='document_layout.updated'",
      [tenantId],
    ),
    writes: string[] = [],
    trackedStore: StorageAdapter = {
      ...store.adapter,
      async put(key, bytes) {
        writes.push(key);
        await store.adapter.put(key, bytes);
      },
    };
  await expect(
    documentLayoutRepository(pool, tenantId, trackedStore).saveLogo(
      otherActorId,
      Buffer.concat([logoPng, Buffer.from('unauthorized replacement')]),
      'image/png',
    ),
  ).rejects.toBeInstanceOf(AccessError);
  expect(writes).toEqual([]);
  expect(store.files.get(original.logoKey!)).toEqual(originalBytes);
  expect(await repo.get()).toMatchObject({
    logoKey: original.logoKey,
    logoMediaType: original.logoMediaType,
    version: original.version,
  });
  expect(
    (
      await pool.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM audit_events WHERE tenant_id=$1 AND action='document_layout.updated'",
        [tenantId],
      )
    ).rows[0]!.count,
  ).toBe(auditBefore.rows[0]!.count);
});

test('storage failure cannot replace the active logo bytes or row', async () => {
  const repo = documentLayoutRepository(pool, tenantId, store.adapter),
    original = await repo.saveLogo(actorId, logoPng, 'image/png'),
    originalBytes = store.files.get(original.logoKey!)!,
    unreliableStore: StorageAdapter = {
      ...store.adapter,
      async put(key, bytes) {
        await store.adapter.put(key, bytes);
        throw new Error('synthetic storage failure after write');
      },
    };
  await expect(
    documentLayoutRepository(pool, tenantId, unreliableStore).saveLogo(
      actorId,
      Buffer.concat([logoPng, Buffer.from('new upload')]),
      'image/png',
    ),
  ).rejects.toThrow('synthetic storage failure after write');
  expect(store.files.get(original.logoKey!)).toEqual(originalBytes);
  expect(await repo.get()).toMatchObject({
    logoKey: original.logoKey,
    logoMediaType: original.logoMediaType,
    version: original.version,
  });
});

test('a database failure leaves the active logo immutable and rolls back metadata', async () => {
  const repo = documentLayoutRepository(pool, tenantId, store.adapter),
    original = await repo.saveLogo(actorId, logoPng, 'image/png'),
    originalBytes = store.files.get(original.logoKey!)!,
    auditBefore = await pool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM audit_events WHERE tenant_id=$1 AND action='document_layout.updated'",
      [tenantId],
    );
  await pool.query(`
    CREATE FUNCTION reject_document_layout_audit() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.action = 'document_layout.updated' THEN
        RAISE EXCEPTION 'synthetic layout audit failure';
      END IF;
      RETURN NEW;
    END $$;
  `);
  await pool.query(`
    CREATE TRIGGER reject_document_layout_audit
    BEFORE INSERT ON audit_events FOR EACH ROW
    EXECUTE FUNCTION reject_document_layout_audit()
  `);
  try {
    await expect(
      repo.saveLogo(
        actorId,
        Buffer.concat([logoPng, Buffer.from('database failure')]),
        'image/png',
      ),
    ).rejects.toThrow();
  } finally {
    await pool.query(
      'DROP TRIGGER reject_document_layout_audit ON audit_events',
    );
    await pool.query('DROP FUNCTION reject_document_layout_audit()');
  }
  expect(store.files.get(original.logoKey!)).toEqual(originalBytes);
  expect(await repo.get()).toMatchObject({
    logoKey: original.logoKey,
    logoMediaType: original.logoMediaType,
    version: original.version,
  });
  expect(
    (
      await pool.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM audit_events WHERE tenant_id=$1 AND action='document_layout.updated'",
        [tenantId],
      )
    ).rows[0]!.count,
  ).toBe(auditBefore.rows[0]!.count);
});

test('concurrent logo uploads use distinct immutable storage keys', async () => {
  const originalRepo = documentLayoutRepository(pool, tenantId, store.adapter),
    original = await originalRepo.saveLogo(actorId, logoPng, 'image/png'),
    auditBefore = await pool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM audit_events WHERE tenant_id=$1 AND action='document_layout.updated'",
      [tenantId],
    );
  let entered = 0,
    signalFirst!: () => void,
    signalSecond!: () => void,
    release!: () => void;
  const firstEntered = new Promise<void>((resolve) => (signalFirst = resolve)),
    secondEntered = new Promise<void>((resolve) => (signalSecond = resolve)),
    gate = new Promise<void>((resolve) => (release = resolve)),
    delayedStore: StorageAdapter = {
      ...store.adapter,
      async put(key, bytes) {
        await store.adapter.put(key, bytes);
        entered++;
        if (entered === 1) signalFirst();
        if (entered === 2) signalSecond();
        if (entered === 1) await gate;
      },
    },
    repo = documentLayoutRepository(pool, tenantId, delayedStore),
    firstBytes = Buffer.concat([
      logoPng,
      Buffer.from('first concurrent upload'),
    ]),
    secondBytes = Buffer.concat([
      logoPng,
      Buffer.from('second concurrent upload'),
    ]);
  const firstPending = repo.saveLogo(actorId, firstBytes, 'image/png');
  await firstEntered;
  const secondPending = repo.saveLogo(actorId, secondBytes, 'image/png');
  const secondEnteredWhileFirstBlocked = await Promise.race([
    secondEntered.then(() => true),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 50)),
  ]);
  release();
  const [first, second] = await Promise.all([firstPending, secondPending]);
  expect(secondEnteredWhileFirstBlocked).toBe(false);
  expect(first.logoKey).not.toBe(second.logoKey);
  expect(first.version).toBe(original.version + 1);
  expect(second.version).toBe(original.version + 2);
  expect(store.files.get(first.logoKey!)).toEqual(firstBytes);
  expect(store.files.get(second.logoKey!)).toEqual(secondBytes);
  expect(store.files.has(original.logoKey!)).toBe(true);
  expect(await originalRepo.get()).toMatchObject({
    logoKey: second.logoKey,
    logoMediaType: 'image/png',
    version: original.version + 2,
  });
  expect(
    (
      await pool.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM audit_events WHERE tenant_id=$1 AND action='document_layout.updated'",
        [tenantId],
      )
    ).rows[0]!.count,
  ).toBe(String(Number(auditBefore.rows[0]!.count) + 2));
});

test('logo key constraints retain legacy keys and scope new UUID keys to the tenant', async () => {
  const repo = documentLayoutRepository(pool, tenantId, store.adapter);
  if (!(await repo.get())) await repo.save(actorId, layout);
  await pool.query(
    'UPDATE document_layouts SET logo_key=$1,logo_media_type=$2 WHERE tenant_id=$3',
    [`logo-${tenantId}.png`, 'image/png', tenantId],
  );
  const uploadId = randomUUID(),
    validKey = `logo-${tenantId}-${uploadId}.png`;
  await expect(
    pool.query(
      'UPDATE document_layouts SET logo_key=$1,logo_media_type=$2 WHERE tenant_id=$3',
      [validKey, 'image/png', tenantId],
    ),
  ).resolves.toBeDefined();
  await expect(
    pool.query('UPDATE document_layouts SET logo_key=$1 WHERE tenant_id=$2', [
      `logo-${otherTenantId}-${randomUUID()}.png`,
      tenantId,
    ]),
  ).rejects.toMatchObject({
    code: '23514',
    constraint: 'document_layouts_logo_key_scope',
  });
  await expect(
    pool.query('UPDATE document_layouts SET logo_key=$1 WHERE tenant_id=$2', [
      `logo-${tenantId}-${randomUUID()}.gif`,
      tenantId,
    ]),
  ).rejects.toMatchObject({
    code: '23514',
    constraint: 'document_layouts_logo_key_scope',
  });
  await expect(
    pool.query(
      'UPDATE document_layouts SET logo_key=$1,logo_media_type=$2 WHERE tenant_id=$3',
      [validKey, 'image/jpeg', tenantId],
    ),
  ).rejects.toMatchObject({
    code: '23514',
    constraint: 'document_layouts_logo_key_scope',
  });
});
test('the logo endpoint enforces auth, csrf, type and size', async () => {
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
  registerDocumentLayoutRoutes(
    app,
    pool,
    tenantId,
    store.adapter,
    testPdfRenderer,
  );
  const cookies = { '__Host-ak-session': 'synthetic-layout' },
    headers = {
      origin: config.origin,
      'x-csrf-token': digest('csrf:synthetic-layout'),
      'content-type': 'image/png',
    };
  try {
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/api/v1/document-layout/logo',
          cookies,
          headers: { 'content-type': 'image/png' },
          payload: logoPng,
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/api/v1/document-layout/logo',
          headers,
          payload: logoPng,
        })
      ).statusCode,
    ).toBe(401);
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/api/v1/document-layout/logo',
          cookies,
          headers: { ...headers, 'content-type': 'image/gif' },
          payload: Buffer.from('GIF89a'),
        })
      ).statusCode,
    ).toBe(415);
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/api/v1/document-layout/logo',
          cookies,
          headers,
          payload: Buffer.from('not a png'),
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/api/v1/document-layout/logo',
          cookies,
          headers,
          payload: Buffer.concat([
            Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
            Buffer.alloc(logoLimit + 1),
          ]),
        })
      ).statusCode,
    ).toBe(413);
    const saved = await app.inject({
      method: 'PUT',
      url: '/api/v1/document-layout/logo',
      cookies,
      headers,
      payload: logoPng,
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json().logoMediaType).toBe('image/png');
    expect(saved.json().logoKey).toMatch(
      new RegExp(`^logo-${tenantId}-[0-9a-f-]{36}\\.png$`),
    );
    await pool.query('DELETE FROM document_layouts WHERE tenant_id=$1', [
      tenantId,
    ]);
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/api/v1/document-layout/logo',
          cookies,
          headers,
          payload: logoPng,
        })
      ).statusCode,
    ).toBe(404);
  } finally {
    await app.close();
  }
});

test('layout preview is authenticated, synthetic, read-only and returns a no-store PDF', async () => {
  const config = {
      origin: 'https://admin.example.invalid',
      tenantId,
      clientId: 'synthetic',
      clientSecret: 'synthetic',
    },
    repo = documentLayoutRepository(pool, tenantId, store.adapter),
    writes: string[] = [],
    readCount = { value: 0 };
  if (!(await repo.get())) await repo.save(actorId, layout);
  const savedLogo = await repo.saveLogo(actorId, logoPng, 'image/png'),
    savedLayout = await repo.get(),
    previewStore: StorageAdapter = {
      ...store.adapter,
      async put(key, bytes) {
        writes.push(key);
        await store.adapter.put(key, bytes);
      },
      async read(key) {
        readCount.value++;
        if (readFailure) throw readFailure;
        const bytes = store.files.get(key);
        if (!bytes) throw new StorageError('missing');
        return bytes;
      },
    };
  let renderFailure: Error | null = null,
    readFailure: Error | null = null,
    renderBytes = Buffer.from('%PDF-1.4 synthetic layout preview');
  const rendered: string[] = [],
    render: PdfRenderer = async (html) => {
      rendered.push(html);
      if (renderFailure) throw renderFailure;
      return renderBytes;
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
  registerDocumentLayoutRoutes(app, pool, tenantId, previewStore, render);
  const cookies = { '__Host-ak-session': 'synthetic-layout' },
    headers = {
      origin: config.origin,
      'x-csrf-token': digest('csrf:synthetic-layout'),
    },
    input = {
      ...layout,
      senderName: 'Unsaved <Studio>',
      footerLeft: 'Example <Footer>\nFictional details',
    };
  try {
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/document-layout/preview',
          payload: input,
        })
      ).statusCode,
    ).toBe(401);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/document-layout/preview',
          cookies,
          headers: { origin: config.origin },
          payload: input,
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/document-layout/preview',
          cookies,
          headers,
          payload: { ...input, version: savedLayout!.version },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/document-layout/preview',
          cookies,
          headers,
          payload: { ...input, primaryColor: 'green' },
        })
      ).statusCode,
    ).toBe(400);
    expect(readCount.value).toBe(0);

    const auditBefore = await pool.query<{ count: string }>(
        'SELECT count(*)::text AS count FROM audit_events WHERE tenant_id=$1',
        [tenantId],
      ),
      documentsBefore = await pool.query<{ count: string }>(
        'SELECT count(*)::text AS count FROM documents WHERE tenant_id=$1',
        [tenantId],
      ),
      numbersBefore = await pool.query<{ count: string }>(
        'SELECT count(*)::text AS count FROM document_number_sequences WHERE tenant_id=$1',
        [tenantId],
      ),
      storageFileCountBefore = store.files.size,
      writesBefore = writes.length,
      response = await app.inject({
        method: 'POST',
        url: '/api/v1/document-layout/preview',
        cookies,
        headers,
        payload: input,
      });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('application/pdf');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['content-disposition']).toContain('VORSCHAU.pdf');
    expect(response.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
    expect(readCount.value).toBe(1);
    expect(rendered[0]).toContain('Unsaved &lt;Studio&gt;');
    expect(rendered[0]).toContain(
      'Example &lt;Footer&gt;<br>Fictional details',
    );
    expect(rendered[0]).toContain('<h1>Angebot Nr. VORSCHAU</h1>');
    expect(rendered[0]).toContain('Beispielposition');
    // DOC-EVENTINFO-01: the preview shows the event line with its own fictional
    // event day, never the document day that the heading prints.
    expect(rendered[0]).toContain(
      'für das Event am 14.11.2030 (Fiktives Sommerfest - Beispielsaal)',
    );
    expect(rendered[0]).toContain(
      'data:image/png;base64,' + logoPng.toString('base64'),
    );
    expect(rendered[0]).not.toContain('layout@example.invalid');
    expect(await repo.get()).toEqual(savedLayout);
    expect(
      (
        await pool.query<{ count: string }>(
          'SELECT count(*)::text AS count FROM audit_events WHERE tenant_id=$1',
          [tenantId],
        )
      ).rows[0]!.count,
    ).toBe(auditBefore.rows[0]!.count);
    expect(
      (
        await pool.query<{ count: string }>(
          'SELECT count(*)::text AS count FROM documents WHERE tenant_id=$1',
          [tenantId],
        )
      ).rows[0]!.count,
    ).toBe(documentsBefore.rows[0]!.count);
    expect(
      (
        await pool.query<{ count: string }>(
          'SELECT count(*)::text AS count FROM document_number_sequences WHERE tenant_id=$1',
          [tenantId],
        )
      ).rows[0]!.count,
    ).toBe(numbersBefore.rows[0]!.count);
    expect(store.files.size).toBe(storageFileCountBefore);
    expect(writes).toHaveLength(writesBefore);

    store.files.delete(savedLogo.logoKey!);
    const missingLogo = await app.inject({
      method: 'POST',
      url: '/api/v1/document-layout/preview',
      cookies,
      headers,
      payload: input,
    });
    expect(missingLogo.statusCode).toBe(404);
    expect(missingLogo.json()).toEqual({ error: 'missing_reference' });
    expect(readCount.value).toBe(2);
    store.files.set(savedLogo.logoKey!, Buffer.from(logoPng));

    readFailure = new StorageError('failed');
    const failedStorageRead = await app.inject({
      method: 'POST',
      url: '/api/v1/document-layout/preview',
      cookies,
      headers,
      payload: input,
    });
    expect(failedStorageRead.statusCode).toBe(500);
    expect(failedStorageRead.json()).toEqual({ error: 'preview_failed' });
    expect(readCount.value).toBe(3);
    readFailure = null;

    renderFailure = new Error('synthetic renderer detail');
    const failedRender = await app.inject({
      method: 'POST',
      url: '/api/v1/document-layout/preview',
      cookies,
      headers,
      payload: input,
    });
    expect(failedRender.statusCode).toBe(500);
    expect(failedRender.json()).toEqual({ error: 'preview_failed' });
    expect(failedRender.body).not.toContain('synthetic renderer detail');
    expect(readCount.value).toBe(4);
    renderFailure = null;
    renderBytes = Buffer.alloc(0);
    const emptyRender = await app.inject({
      method: 'POST',
      url: '/api/v1/document-layout/preview',
      cookies,
      headers,
      payload: input,
    });
    expect(emptyRender.statusCode).toBe(500);
    expect(emptyRender.json()).toEqual({ error: 'preview_failed' });
    expect(readCount.value).toBe(5);

    renderBytes = Buffer.from('%PDF-1.4 preview without saved layout');
    await pool.query('DELETE FROM document_layouts WHERE tenant_id=$1', [
      tenantId,
    ]);
    const withoutSavedLayout = await app.inject({
      method: 'POST',
      url: '/api/v1/document-layout/preview',
      cookies,
      headers,
      payload: input,
    });
    expect(withoutSavedLayout.statusCode).toBe(200);
    expect(rendered.at(-1)).not.toContain('data:image/');
    expect(readCount.value).toBe(5);
    expect(await repo.get()).toBeNull();

    const unauthorizedReads = { value: 0 },
      unauthorizedStore: StorageAdapter = {
        ...store.adapter,
        async read(key) {
          unauthorizedReads.value++;
          return store.adapter.read(key);
        },
      };
    await expect(
      documentLayoutRepository(pool, tenantId, unauthorizedStore).preview(
        otherActorId,
        input,
        render,
      ),
    ).rejects.toBeInstanceOf(AccessError);
    expect(unauthorizedReads.value).toBe(0);
  } finally {
    await app.close();
  }
});

test('document template preview uses fixed fictional data and does not write business state', async () => {
  const config = {
      origin: 'https://admin.example.invalid',
      tenantId,
      clientId: 'synthetic',
      clientSecret: 'synthetic',
    },
    writes: string[] = [],
    reads: string[] = [],
    rendered: string[] = [];
  let renderFailure: Error | null = null;
  const previewStore: StorageAdapter = {
    async put(key, bytes) {
      writes.push(key);
      await store.adapter.put(key, bytes);
    },
    async read(key) {
      reads.push(key);
      return store.adapter.read(key);
    },
    async remove(key) {
      await store.adapter.remove(key);
    },
  };
  const render: PdfRenderer = async (html) => {
    rendered.push(html);
    if (renderFailure) throw renderFailure;
    return Buffer.from('%PDF-1.4 synthetic template preview');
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
  registerDocumentLayoutRoutes(app, pool, tenantId, previewStore, render);
  const cookies = { '__Host-ak-session': 'synthetic-layout' },
    headers = {
      origin: config.origin,
      'x-csrf-token': digest('csrf:synthetic-layout'),
    },
    input: DocumentTemplateInput = {
      kind: 'offer',
      name: 'Fictional preview template',
      subject: 'Angebot für {{contact}} <script>',
      introText:
        'Hallo {{contact}} — {{event}} am {{date}} in {{location}} ({{eventType}})',
      outroText: '{{package}} / {{total}} / {{documentLink}}',
      validityDays: 14,
      state: 'active',
      positions: [
        {
          productId: null,
          description: 'Fictional box & light',
          quantity: 2,
          unit: 'Stück',
          unitPriceMinor: 19900,
          taxBasisPoints: 1900,
          discountBasisPoints: 500,
        },
      ],
    };
  async function businessCounts() {
    return (
      await pool.query(
        `SELECT
        (SELECT count(*) FROM document_templates WHERE tenant_id=$1) AS templates,
        (SELECT count(*) FROM document_template_positions WHERE tenant_id=$1) AS positions,
        (SELECT count(*) FROM documents WHERE tenant_id=$1) AS documents,
        (SELECT count(*) FROM document_number_sequences WHERE tenant_id=$1) AS numbers,
        (SELECT count(*) FROM audit_events WHERE tenant_id=$1) AS audits`,
        [tenantId],
      )
    ).rows;
  }
  try {
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/document-templates/preview',
          payload: input,
        })
      ).statusCode,
    ).toBe(401);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/document-templates/preview',
          cookies: { '__Host-ak-session': 'synthetic-other-layout' },
          headers,
          payload: input,
        })
      ).statusCode,
    ).toBe(401);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/document-templates/preview',
          cookies,
          headers: { origin: config.origin },
          payload: input,
        })
      ).statusCode,
    ).toBe(403);
    for (const extra of [
      { requestId: randomUUID() },
      { version: 1 },
      { contactId: randomUUID() },
      { eventId: randomUUID() },
      { tenantId: otherTenantId },
    ]) {
      const rejected = await app.inject({
        method: 'POST',
        url: '/api/v1/document-templates/preview',
        cookies,
        headers,
        payload: { ...input, ...extra },
      });
      expect(rejected.statusCode).toBe(400);
    }
    for (const payload of [
      {
        ...input,
        positions: [{ ...input.positions[0]!, tenantId }],
      },
      { ...input, validityDays: '14' },
      {
        ...input,
        positions: [{ ...input.positions[0]!, unitPriceMinor: '19900' }],
      },
    ]) {
      const rejected = await app.inject({
        method: 'POST',
        url: '/api/v1/document-templates/preview',
        cookies,
        headers,
        payload,
      });
      expect(rejected.statusCode).toBe(400);
    }
    const countsBefore = await businessCounts(),
      storageFilesBefore = store.files.size,
      foreignConfig = { ...config, tenantId: otherTenantId },
      foreignApp = createHealthServer(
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
      foreignApp,
      pool,
      foreignConfig,
      (await syntheticGoogle(foreignConfig)).provider,
    );
    registerDocumentLayoutRoutes(
      foreignApp,
      pool,
      tenantId,
      previewStore,
      render,
    );
    try {
      const forbidden = await foreignApp.inject({
        method: 'POST',
        url: '/api/v1/document-templates/preview',
        cookies: { '__Host-ak-session': 'synthetic-other-layout' },
        headers: {
          origin: foreignConfig.origin,
          'x-csrf-token': digest('csrf:synthetic-other-layout'),
        },
        payload: input,
      });
      expect(forbidden.statusCode).toBe(403);
      expect(forbidden.json()).toEqual({ error: 'forbidden' });
      expect(rendered).toHaveLength(0);
      expect(await businessCounts()).toEqual(countsBefore);
      expect(store.files.size).toBe(storageFilesBefore);
      expect(reads).toEqual([]);
      expect(writes).toEqual([]);
    } finally {
      await foreignApp.close();
    }

    const firstPreview = await app.inject({
      method: 'POST',
      url: '/api/v1/document-templates/preview',
      cookies,
      headers,
      payload: input,
    });
    expect(firstPreview.statusCode).toBe(200);
    expect(firstPreview.headers['content-type']).toContain('application/pdf');
    expect(firstPreview.headers['cache-control']).toBe('no-store');
    expect(firstPreview.headers['content-disposition']).toContain(
      'VORSCHAU.pdf',
    );
    expect(firstPreview.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
    expect(rendered).toHaveLength(1);
    expect(rendered[0]).toContain('<title>VORSCHAU</title>');
    expect(rendered[0]).toContain('Fiktive Inhaltsvorschau');
    expect(rendered[0]).not.toContain(
      'Angebot für Alex Beispiel &lt;script&gt;',
    );
    expect(rendered[0]).toContain(
      'Hallo Alex Beispiel — Fiktives Sommerfest am 26.10.2030 in Beispielsaal (Feier)',
    );
    expect(rendered[0]).toContain('Paket Beispiel / 378,10 € /');
    expect(rendered[0]).toContain('https://example.invalid/vorschau');
    expect(rendered[0]).toContain('Gültig bis 09.11.2030');
    // DOC-EVENTINFO-01: the same fictional event as the placeholder line.
    expect(rendered[0]).toContain(
      'für das Event am 26.10.2030 (Fiktives Sommerfest - Beispielsaal)',
    );
    expect(rendered[0]).toContain('Fictional box &amp; light');
    expect(rendered[0]).not.toContain('<script>');
    expect(rendered[0]).not.toContain('layout@example.invalid');
    const secondPreview = await app.inject({
      method: 'POST',
      url: '/api/v1/document-templates/preview',
      cookies,
      headers,
      payload: input,
    });
    expect(secondPreview.statusCode).toBe(200);
    expect(rendered[1]).toBe(rendered[0]);

    const emptyPreview = await app.inject({
      method: 'POST',
      url: '/api/v1/document-templates/preview',
      cookies,
      headers,
      payload: { ...input, positions: [] },
    });
    expect(emptyPreview.statusCode).toBe(200);
    expect(rendered[2]).toContain('<tbody>\n\n      </tbody>');
    expect(rendered[2]).toContain('<td>Netto</td><td>0,00 €</td>');
    expect(rendered[2]).toContain('<td>Umsatzsteuer 0 %</td><td>0,00 €</td>');
    expect(rendered[2]).toContain('<td>Brutto</td><td>0,00 €</td>');

    const maximumExactPreview = await app.inject({
      method: 'POST',
      url: '/api/v1/document-templates/preview',
      cookies,
      headers,
      payload: {
        ...input,
        outroText: '{{total}}',
        positions: [
          {
            ...input.positions[0]!,
            quantity: 1,
            unitPriceMinor: Number.MAX_SAFE_INTEGER,
            taxBasisPoints: 0,
            discountBasisPoints: 0,
          },
        ],
      },
    });
    expect(maximumExactPreview.statusCode).toBe(200);
    expect(rendered[3]).toContain('90.071.992.547.409,91 €');

    const nonOfferPreview = await app.inject({
      method: 'POST',
      url: '/api/v1/document-templates/preview',
      cookies,
      headers,
      payload: { ...input, kind: 'invoice' },
    });
    expect(nonOfferPreview.statusCode).toBe(200);
    expect(rendered[4]).not.toContain('Gültig bis');

    // DOC-PRODUCT-01.3 regression: the editor sends its stored basis with the
    // position, so the preview must accept it and compute from it.
    const netBasisPreview = await app.inject({
      method: 'POST',
      url: '/api/v1/document-templates/preview',
      cookies,
      headers,
      payload: {
        ...input,
        positions: [
          {
            ...input.positions[0]!,
            quantity: 1,
            unitPriceMinor: 10000,
            taxBasisPoints: 1900,
            discountBasisPoints: 0,
            priceBasis: 'net',
          },
        ],
      },
    });
    expect(netBasisPreview.statusCode).toBe(200);
    expect(rendered[5]).toContain('<td>Netto</td><td>100,00 €</td>');
    expect(rendered[5]).toContain('<td>Umsatzsteuer 19 %</td><td>19,00 €</td>');
    expect(rendered[5]).toContain('<td>Brutto</td><td>119,00 €</td>');

    const unknownToken = await app.inject({
      method: 'POST',
      url: '/api/v1/document-templates/preview',
      cookies,
      headers,
      payload: { ...input, subject: 'Fictional {{unknownToken}}' },
    });
    expect(unknownToken.statusCode).toBe(400);
    expect(unknownToken.json()).toEqual({ error: 'unknown_placeholder' });
    const invalidMoney = await app.inject({
      method: 'POST',
      url: '/api/v1/document-templates/preview',
      cookies,
      headers,
      payload: {
        ...input,
        positions: [
          {
            ...input.positions[0]!,
            unitPriceMinor: Number.MAX_SAFE_INTEGER + 1,
          },
        ],
      },
    });
    expect(invalidMoney.statusCode).toBe(400);
    expect(rendered).toHaveLength(6);

    const overflowTotal = await app.inject({
      method: 'POST',
      url: '/api/v1/document-templates/preview',
      cookies,
      headers,
      payload: {
        ...input,
        positions: [
          {
            ...input.positions[0]!,
            quantity: 2,
            unitPriceMinor: Number.MAX_SAFE_INTEGER,
            taxBasisPoints: 0,
            discountBasisPoints: 0,
          },
        ],
      },
    });
    expect(overflowTotal.statusCode).toBe(400);
    expect(overflowTotal.json()).toEqual({ error: 'invalid_template' });
    expect(rendered).toHaveLength(6);

    renderFailure = new Error('synthetic renderer detail');
    const failedPreview = await app.inject({
      method: 'POST',
      url: '/api/v1/document-templates/preview',
      cookies,
      headers,
      payload: input,
    });
    expect(failedPreview.statusCode).toBe(500);
    expect(failedPreview.json()).toEqual({ error: 'preview_failed' });
    expect(failedPreview.body).not.toContain('synthetic renderer detail');
    expect(rendered).toHaveLength(7);

    expect(await businessCounts()).toEqual(countsBefore);
    expect(store.files.size).toBe(storageFilesBefore);
    expect(reads).toEqual([]);
    expect(writes).toEqual([]);
  } finally {
    await app.close();
  }
});

// DOC-RG04-01: an invoice must name a tax number or a VAT ID. The layout keeps
// one optional field for it; this can *print* what an operator typed, it cannot
// judge a tax number.
const taxDocument = (
  input: Omit<DocumentLayoutInput, 'fontFamily'> & { fontFamily: string },
) =>
  renderDocumentHtml({
    layout: {
      ...input,
      fontFamily: input.fontFamily as DocumentLayoutInput['fontFamily'],
    },
    documentNumber: 'RE-2030-0007',
    issuedAt: new Date('2030-10-26T10:00:00Z'),
    timeZone: 'Europe/Berlin',
    recipientName: 'Fictional Customer',
    recipientAddress: 'Example Street 2',
    subject: 'Rechnung',
    introText: 'Hallo,',
    outroText: 'Danke.',
    lines: [
      {
        description: 'Fictional box',
        unit: 'Stück',
        quantity: 1,
        unitPriceMinor: 19900,
        taxBasisPoints: 1900,
        discountBasisPoints: 0,
        priceBasis: 'gross',
      },
    ],
    values: {},
  });

// A fresh tenant per test keeps the version numbers of the shared layouts above
// untouched - those tests pin exact versions.
async function taxScenario() {
  const scope = randomUUID();
  await bootstrapAccess(
    pool,
    scope,
    'tax@example.invalid',
    'Synthetic tax',
    'Europe/Berlin',
  );
  await accessRepository(pool, scope).issueSession(
    { subject: 'tax', email: 'tax@example.invalid' },
    digest('synthetic-tax'),
  );
  return {
    scope,
    actor: (await accessRepository(pool, scope).list())[0]!.userId!,
    repo: documentLayoutRepository(pool, scope, memoryStore().adapter),
  };
}

test('a tax number is optional, printed only when set and byte-identical without one', async () => {
  const s = await taxScenario();
  const created = await s.repo.save(s.actor, {
    ...layout,
    taxNumber: '  DE123456789  ',
  });
  expect(created.taxNumber).toBe('DE123456789');
  expect(taxDocument(created)).toContain(
    'Steuernummer / USt-IdNr: DE123456789',
  );
  // Without a value not one byte moves - not even one style rule.
  const without = taxDocument(layout);
  expect(without).not.toContain('Steuernummer');
  expect(taxDocument({ ...layout, taxNumber: null })).toBe(without);
  expect(taxDocument({ ...layout, taxNumber: '' })).toBe(without);
  // undefined keeps the stored value, like the footer columns.
  const kept = await s.repo.save(s.actor, layout, created.version);
  expect(kept).toMatchObject({ taxNumber: 'DE123456789', version: 2 });
  // null and a blank text both clear it.
  const cleared = await s.repo.save(
    s.actor,
    { ...layout, taxNumber: null },
    kept.version,
  );
  expect(cleared).toMatchObject({ taxNumber: null, version: 3 });
  const blanked = await s.repo.save(
    s.actor,
    { ...layout, taxNumber: '   ' },
    cleared.version,
  );
  expect(blanked).toMatchObject({ taxNumber: null, version: 4 });
  // A second tenant never sees it.
  const other = await taxScenario();
  const otherCreated = await other.repo.save(other.actor, layout);
  expect(otherCreated.taxNumber).toBeNull();
});

test('a tax number is trimmed, bounded, line-broken and refuses control characters', async () => {
  const s = await taxScenario();
  const created = await s.repo.save(s.actor, {
    ...layout,
    taxNumber: 'DE 123/456',
  });
  const multi = await s.repo.save(
    s.actor,
    { ...layout, taxNumber: 'St.Nr. 123/456\r\nUSt-IdNr. DE123456789' },
    created.version,
  );
  // A real line break prints as one, exactly like the printed account.
  expect(multi.taxNumber).toBe('St.Nr. 123/456\nUSt-IdNr. DE123456789');
  expect(taxDocument(multi)).toContain(
    'Steuernummer / USt-IdNr: St.Nr. 123/456<br>USt-IdNr. DE123456789',
  );
  // Free text is escaped before it reaches markup.
  expect(taxDocument({ ...layout, taxNumber: '<Steuer> & Nr.' })).toContain(
    'Steuernummer / USt-IdNr: &lt;Steuer&gt; &amp; Nr.',
  );
  // Over the bound is refused, the exact bound is not.
  await expect(
    s.repo.save(
      s.actor,
      { ...layout, taxNumber: 'x'.repeat(101) },
      multi.version,
    ),
  ).rejects.toMatchObject({ reason: 'invalid_tax_number' });
  const exact = await s.repo.save(
    s.actor,
    { ...layout, taxNumber: 'x'.repeat(100) },
    multi.version,
  );
  expect(exact.taxNumber).toHaveLength(100);
  // Every control character except the line break is refused.
  await expect(
    s.repo.save(
      s.actor,
      { ...layout, taxNumber: 'DE\u0007123' },
      exact.version,
    ),
  ).rejects.toMatchObject({ reason: 'invalid_tax_number' });
  // The database keeps the same rule for every other path.
  for (const invalid of ['x'.repeat(101), ' DE123', '', 'DE\u0007123']) {
    await expect(
      pool.query(
        'UPDATE document_layouts SET tax_number=$1 WHERE tenant_id=$2',
        [invalid, s.scope],
      ),
    ).rejects.toMatchObject({
      code: '23514',
      constraint: 'document_layouts_tax_number_check',
    });
  }
});

test('the layout API stores, previews and clears the tax number', async () => {
  const s = await taxScenario(),
    config = {
      origin: 'https://admin.example.invalid',
      tenantId: s.scope,
      clientId: 'synthetic',
      clientSecret: 'synthetic',
    },
    rendered: string[] = [],
    render: PdfRenderer = async (html) => {
      rendered.push(html);
      return Buffer.from('%PDF-1.4 synthetic tax preview');
    },
    app = createHealthServer(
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
  registerDocumentLayoutRoutes(
    app,
    pool,
    s.scope,
    memoryStore().adapter,
    render,
  );
  const cookies = { '__Host-ak-session': 'synthetic-tax' },
    headers = {
      origin: config.origin,
      'x-csrf-token': digest('csrf:synthetic-tax'),
    };
  try {
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/document-layout',
      cookies,
      headers,
      payload: { ...layout, taxNumber: 'DE123456789' },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      taxNumber: 'DE123456789',
      version: 1,
    });

    const read = await app.inject({
      method: 'GET',
      url: '/api/v1/document-layout',
      cookies,
    });
    expect(read.json()).toMatchObject({ taxNumber: 'DE123456789' });

    // The preview whitelist accepts the field and prints it like the document.
    const preview = await app.inject({
      method: 'POST',
      url: '/api/v1/document-layout/preview',
      cookies,
      headers,
      payload: { ...layout, taxNumber: 'DE123456789' },
    });
    expect(preview.statusCode).toBe(200);
    expect(rendered[0]).toContain('Steuernummer / USt-IdNr: DE123456789');

    // The same free text rules as the repository: bounded, no control characters.
    for (const invalid of ['x'.repeat(101), 'DE\u0007123']) {
      const rejected = await app.inject({
        method: 'PUT',
        url: '/api/v1/document-layout',
        cookies,
        headers,
        payload: {
          ...layout,
          taxNumber: invalid,
          version: read.json().version,
        },
      });
      expect(rejected.statusCode).toBe(400);
    }
    // The preview whitelist accepts the field with a null value and stays silent.
    const nullPreview = await app.inject({
      method: 'POST',
      url: '/api/v1/document-layout/preview',
      cookies,
      headers,
      payload: { ...layout, taxNumber: null },
    });
    expect(nullPreview.statusCode).toBe(200);
    expect(rendered[1]).not.toContain('Steuernummer');
    // And it refuses the same overlong value as the save.
    const overlongPreview = await app.inject({
      method: 'POST',
      url: '/api/v1/document-layout/preview',
      cookies,
      headers,
      payload: { ...layout, taxNumber: 'x'.repeat(101) },
    });
    expect(overlongPreview.statusCode).toBe(400);

    const cleared = await app.inject({
      method: 'PUT',
      url: '/api/v1/document-layout',
      cookies,
      headers,
      payload: { ...layout, taxNumber: null, version: read.json().version },
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json()).toMatchObject({
      taxNumber: null,
      version: read.json().version + 1,
    });
    expect(await s.repo.get()).toMatchObject({ taxNumber: null });
  } finally {
    await app.close();
  }
});

test('switching the small business rule on removes the rates of open work only', async () => {
  const s = await taxScenario(),
    other = await taxScenario(),
    template = randomUUID(),
    product = randomUUID(),
    otherProduct = randomUUID(),
    draft = randomUUID(),
    correction = randomUUID(),
    final = randomUUID(),
    hash = 'a'.repeat(64);
  for (const scope of [s.scope, other.scope])
    await pool.query(
      `INSERT INTO products (tenant_id,id,name,description,unit,price_minor,price_basis,tax_basis_points,state,position)
       VALUES ($1,$2,'Fictional box','','Stück',11900,'gross',1900,'active',0)`,
      [scope, scope === s.scope ? product : otherProduct],
    );
  await pool.query(
    `INSERT INTO document_templates (tenant_id,id,kind,name,subject,intro_text,outro_text,validity_days,state,version)
     VALUES ($1,$2,'offer','Fictional small business template','','','',14,'active',1)`,
    [s.scope, template],
  );
  await pool.query(
    `INSERT INTO document_template_positions
       (tenant_id,template_id,id,position,description,quantity,unit,unit_price_minor,tax_basis_points)
     VALUES ($1,$2,$3,0,'Fictional template line',1,'Stück',10000,1900)`,
    [s.scope, template, randomUUID()],
  );
  for (const [id, kind, state] of [
    [final, 'invoice', 'final'],
    [draft, 'offer', 'draft'],
    [correction, 'correction', 'draft'],
  ] as const) {
    await pool.query(
      state === 'final'
        ? `INSERT INTO documents (tenant_id,id,kind,template_id,state,number,issued_at,finalized_at,
             snapshot_hash,pdf_hash,net_minor,tax_minor,gross_minor)
           VALUES ($1,$2,$3,$4,'final','RE-SYN-1',now(),now(),$5,$5,10000,1900,11900)`
        : `INSERT INTO documents (tenant_id,id,kind,template_id,issued_at,net_minor,tax_minor,gross_minor,
             correction_direction,source_document_id)
           VALUES ($1,$2,$3,$4,now(),10000,1900,11900,
             CASE WHEN $3='correction' THEN 'credit' END,
             CASE WHEN $3='correction' THEN $5::uuid END)`,
      state === 'final'
        ? [s.scope, id, kind, template, hash]
        : [s.scope, id, kind, template, final],
    );
    await pool.query(
      `INSERT INTO document_lines
         (tenant_id,document_id,id,position,description,quantity,unit,unit_price_minor,tax_basis_points)
       VALUES ($1,$2,$3,0,'Fictional line',1,'Stück',10000,1900)`,
      [s.scope, id, randomUUID()],
    );
  }
  const taxes = async (scope: string) =>
    (
      await pool.query<{ source: string; tax: number }>(
        `SELECT 'product' AS source, tax_basis_points AS tax FROM products WHERE tenant_id=$1
         UNION ALL SELECT 'template', tax_basis_points FROM document_template_positions WHERE tenant_id=$1
         UNION ALL SELECT d.kind, l.tax_basis_points FROM document_lines l
           JOIN documents d ON d.tenant_id=l.tenant_id AND d.id=l.document_id WHERE l.tenant_id=$1
         ORDER BY 1`,
        [scope],
      )
    ).rows;

  // Saving without the rule changes nothing.
  const saved = await s.repo.save(s.actor, layout);
  expect(saved).toMatchObject({ smallBusiness: false });
  expect((await taxes(s.scope)).every((row) => row.tax === 1900)).toBe(true);

  const on = await s.repo.save(
    s.actor,
    {
      ...layout,
      smallBusiness: true,
      smallBusinessNote: '  Ohne USt.\r\nZweite Zeile ',
    },
    saved.version,
  );
  expect(on).toMatchObject({
    smallBusiness: true,
    smallBusinessNote: 'Ohne USt.\nZweite Zeile',
  });
  expect(await taxes(s.scope)).toEqual([
    { source: 'correction', tax: 1900 },
    { source: 'invoice', tax: 1900 },
    { source: 'offer', tax: 0 },
    { source: 'product', tax: 0 },
    { source: 'template', tax: 0 },
  ]);
  // The open draft is recomputed; the final invoice and the correction keep theirs.
  const totals = (
    await pool.query<{
      id: string;
      net: string;
      tax: string;
      gross: string;
      version: number;
    }>(
      `SELECT id, net_minor AS net, tax_minor AS tax, gross_minor AS gross, version
         FROM documents WHERE tenant_id=$1`,
      [s.scope],
    )
  ).rows;
  expect(totals.find((row) => row.id === draft)).toMatchObject({
    net: '10000',
    tax: '0',
    gross: '10000',
    version: 2,
  });
  for (const id of [final, correction])
    expect(totals.find((row) => row.id === id)).toMatchObject({
      net: '10000',
      tax: '1900',
      gross: '11900',
      version: 1,
    });
  // Another tenant is never touched.
  expect(await taxes(other.scope)).toEqual([{ source: 'product', tax: 1900 }]);

  // Saving again while on does not run the removal a second time. Switching
  // off gives 0 % positions the general rate again (KU-03); a rate set by
  // hand in between stays.
  await pool.query(
    `UPDATE products SET tax_basis_points=700 WHERE tenant_id=$1`,
    [s.scope],
  );
  const again = await s.repo.save(
    s.actor,
    { ...layout, smallBusiness: true },
    on.version,
  );
  expect(again).toMatchObject({ smallBusinessNote: 'Ohne USt.\nZweite Zeile' });
  const off = await s.repo.save(
    s.actor,
    { ...layout, smallBusiness: false },
    again.version,
  );
  expect(off).toMatchObject({ smallBusiness: false });
  expect(await taxes(s.scope)).toEqual([
    { source: 'correction', tax: 1900 },
    { source: 'invoice', tax: 1900 },
    { source: 'offer', tax: 0 },
    { source: 'product', tax: 700 },
    { source: 'template', tax: 1900 },
  ]);
});

test('the small business note is validated by repository, API and database', async () => {
  const s = await taxScenario(),
    config = {
      origin: 'https://admin.example.invalid',
      tenantId: s.scope,
      clientId: 'synthetic',
      clientSecret: 'synthetic',
    },
    rendered: string[] = [],
    render: PdfRenderer = async (html) => {
      rendered.push(html);
      return Buffer.from('%PDF-1.4 synthetic small business preview');
    },
    app = createHealthServer(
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
  for (const invalid of ['   ', 'x'.repeat(501), 'Ohne\u0007USt'])
    await expect(
      s.repo.save(s.actor, {
        ...layout,
        smallBusiness: true,
        smallBusinessNote: invalid,
      }),
    ).rejects.toMatchObject({ reason: 'invalid_small_business_note' });
  await registerAuth(
    app,
    pool,
    config,
    (await syntheticGoogle(config)).provider,
  );
  registerDocumentLayoutRoutes(
    app,
    pool,
    s.scope,
    memoryStore().adapter,
    render,
  );
  const cookies = { '__Host-ak-session': 'synthetic-tax' },
    headers = {
      origin: config.origin,
      'x-csrf-token': digest('csrf:synthetic-tax'),
    };
  try {
    for (const invalid of ['   ', 'x'.repeat(501), 'Ohne\u0007USt']) {
      const rejected = await app.inject({
        method: 'POST',
        url: '/api/v1/document-layout',
        cookies,
        headers,
        payload: { ...layout, smallBusiness: true, smallBusinessNote: invalid },
      });
      expect(rejected.statusCode).toBe(400);
    }
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/document-layout',
      cookies,
      headers,
      payload: { ...layout, smallBusiness: true },
    });
    expect(created.statusCode).toBe(201);
    // The default statement is the one Bookitup proposes.
    expect(created.json()).toMatchObject({
      smallBusiness: true,
      smallBusinessNote: expect.stringContaining('§ 19 UStG'),
    });
    const preview = await app.inject({
      method: 'POST',
      url: '/api/v1/document-layout/preview',
      cookies,
      headers,
      payload: {
        ...layout,
        smallBusiness: true,
        smallBusinessNote: 'Synthetische Erklärung',
      },
    });
    expect(preview.statusCode).toBe(200);
    expect(rendered[0]).toContain(
      '<p class="small-business-note">Synthetische Erklärung</p>',
    );
    expect(rendered[0]).toContain('<td>Gesamtbetrag</td>');
    expect(rendered[0]).not.toContain('Umsatzsteuer');
  } finally {
    await app.close();
  }
  // The database refuses what the application would never write.
  await expect(
    pool.query(
      `UPDATE document_layouts SET small_business_note=$2 WHERE tenant_id=$1`,
      [s.scope, ' '],
    ),
  ).rejects.toThrow(/document_layouts_small_business_note_check/);
});

test('the VAT settings move the general rate and switch the rule like Bookitup', async () => {
  const s = await taxScenario(),
    other = await taxScenario(),
    config = {
      origin: 'https://admin.example.invalid',
      tenantId: s.scope,
      clientId: 'synthetic',
      clientSecret: 'synthetic',
    },
    app = createHealthServer(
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
  registerDocumentLayoutRoutes(
    app,
    pool,
    s.scope,
    memoryStore().adapter,
    testPdfRenderer,
  );
  const cookies = { '__Host-ak-session': 'synthetic-tax' },
    headers = {
      origin: config.origin,
      'x-csrf-token': digest('csrf:synthetic-tax'),
    },
    put = (payload: Record<string, unknown>) =>
      app.inject({
        method: 'PUT',
        url: '/api/v1/vat-settings',
        cookies,
        headers,
        payload,
      }),
    rates = async (scope: string) =>
      (
        await pool.query<{ name: string; tax: number }>(
          `SELECT name, tax_basis_points AS tax FROM products WHERE tenant_id=$1 ORDER BY name`,
          [scope],
        )
      ).rows.map((row) => `${row.name}:${row.tax}`);
  try {
    // Without a layout there is nothing to read or write.
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/v1/vat-settings',
          cookies,
        })
      ).statusCode,
    ).toBe(404);
    expect((await put({ version: 1, vatBasisPoints: 700 })).statusCode).toBe(
      404,
    );
    const created = await s.repo.save(s.actor, layout);
    for (const [scope, name, tax] of [
      [s.scope, 'Fictional a standard', 1900],
      [s.scope, 'Fictional b reduced', 700],
      [s.scope, 'Fictional c free', 0],
      [other.scope, 'Fictional other', 1900],
    ] as const)
      await pool.query(
        `INSERT INTO products (tenant_id,id,name,description,unit,price_minor,price_basis,tax_basis_points,state,position)
         VALUES ($1,$2,$3,'','Stück',100,'gross',$4,'active',0)`,
        [scope, randomUUID(), name, tax],
      );
    const read = await app.inject({
      method: 'GET',
      url: '/api/v1/vat-settings',
      cookies,
    });
    expect(read.json()).toEqual({
      vatBasisPoints: 1900,
      smallBusiness: false,
      smallBusinessNote: expect.stringContaining('§ 19 UStG'),
      version: created.version,
    });

    // A new general rate moves exactly the products with the old one.
    const moved = await put({ version: created.version, vatBasisPoints: 2000 });
    expect(moved.statusCode).toBe(200);
    expect(moved.json()).toMatchObject({
      vatBasisPoints: 2000,
      version: created.version + 1,
    });
    expect(await rates(s.scope)).toEqual([
      'Fictional a standard:2000',
      'Fictional b reduced:700',
      'Fictional c free:0',
    ]);
    expect(await rates(other.scope)).toEqual(['Fictional other:1900']);
    // A stale version conflicts and changes nothing.
    expect(
      (await put({ version: created.version, vatBasisPoints: 1900 }))
        .statusCode,
    ).toBe(409);

    // The rule removes every rate; switching it off brings the general one back.
    const on = await put({ version: created.version + 1, smallBusiness: true });
    expect(on.json()).toMatchObject({
      smallBusiness: true,
      vatBasisPoints: 2000,
    });
    expect(await rates(s.scope)).toEqual([
      'Fictional a standard:0',
      'Fictional b reduced:0',
      'Fictional c free:0',
    ]);
    const note = await put({
      version: on.json().version,
      smallBusinessNote: ' Synthetische Erklärung ',
    });
    expect(note.json()).toMatchObject({
      smallBusiness: true,
      smallBusinessNote: 'Synthetische Erklärung',
    });
    // The layout preview prints the stored rule without being told.
    const printed: string[] = [];
    await s.repo.preview(s.actor, layout, async (html) => {
      printed.push(html);
      return Buffer.from('%PDF-1.4 synthetic');
    });
    expect(printed[0]).toContain(
      '<p class="small-business-note">Synthetische Erklärung</p>',
    );
    const off = await put({
      version: note.json().version,
      smallBusiness: false,
    });
    expect(off.json()).toMatchObject({ smallBusiness: false });
    expect(await rates(s.scope)).toEqual([
      'Fictional a standard:2000',
      'Fictional b reduced:2000',
      'Fictional c free:2000',
    ]);
    // The layout row keeps its own fields untouched.
    expect(await s.repo.get()).toMatchObject({
      senderName: layout.senderName,
      vatBasisPoints: 2000,
      smallBusinessNote: 'Synthetische Erklärung',
    });

    for (const invalid of [
      { vatBasisPoints: 10001 },
      { vatBasisPoints: -1 },
      { vatBasisPoints: 19.5 },
      { smallBusinessNote: '   ' },
    ])
      expect(
        (await put({ ...invalid, version: off.json().version })).statusCode,
      ).toBe(400);
    // The version is required.
    expect((await put({ vatBasisPoints: 1900 })).statusCode).toBe(400);
    await expect(
      s.repo.saveVat(s.actor, { vatBasisPoints: 10001 }, off.json().version),
    ).rejects.toMatchObject({ reason: 'invalid_vat_rate' });
  } finally {
    await app.close();
  }
  await expect(
    pool.query(
      `UPDATE document_layouts SET vat_basis_points=10001 WHERE tenant_id=$1`,
      [s.scope],
    ),
  ).rejects.toThrow(/document_layouts_vat_basis_points_check/);
});
