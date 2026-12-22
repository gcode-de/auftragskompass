import { chromium, expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { testDatabase } from './test-database.js';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:https';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import Fastify from 'fastify';
import { migrate } from '../../packages/core/src/identity.js';
import { bootstrapAccess } from '../../packages/core/src/access.js';
import { bootstrapPassword } from '../../packages/core/src/password-access.js';
import { registerAuth } from '../../packages/core/src/auth.js';
import { registerAccessRoutes } from '../../packages/core/src/access-routes.js';
import {
  documentLayoutRepository,
  registerDocumentLayoutRoutes,
  type DocumentLayoutInput,
} from '../../packages/core/src/document-layouts.js';
import { chromiumPdfRenderer } from '../../packages/core/src/document-pdf.js';
import { nginxHeaders } from '../helpers/nginx-headers.js';

const login = 'fictional.layout@example.invalid';
const username = 'fictional.layout';
const password = 'Fictional layout password 123!';

async function syntheticLogo(page: Page, mimeType: 'image/png' | 'image/jpeg') {
  const dataUrl = await page.evaluate((type) => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 48;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('synthetic canvas is unavailable');
    context.fillStyle = '#3d6b58';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#fff';
    context.fillRect(8, 8, 30, 30);
    context.fillStyle = '#20211f';
    context.font = 'bold 24px sans-serif';
    context.fillText('AK', 46, 33);
    return canvas.toDataURL(type, 0.92);
  }, mimeType);
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
}

test('document layout setup, preview, conflict recovery, and persistence work in Chromium', async ({
  browser,
}, testInfo) => {
  test.setTimeout(180000);
  const dir = await mkdtemp(join(tmpdir(), 'ak-layout-e2e-'));
  const container = await testDatabase();
  const pool = new Pool({ connectionString: container.getConnectionUri() });
  // A stopping test container can still deliver one last error on an idle
  // connection ("terminating connection due to administrator command").
  // That is teardown noise, never a test result - awaited queries still
  // reject exactly where the tests look at them.
  pool.on('error', () => undefined);

  const app = Fastify();
  const nginx = await readFile('infrastructure/nginx.conf', 'utf8');
  const adminHeaders = nginxHeaders(nginx);
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      join(dir, 'key'),
      '-out',
      join(dir, 'cert'),
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
    ],
    { stdio: 'ignore' },
  );
  const storage = new Map<string, Buffer>();
  const store = {
    async put(key: string, bytes: Buffer) {
      storage.set(key, Buffer.from(bytes));
    },
    async read(key: string) {
      const bytes = storage.get(key);
      if (!bytes) throw new Error('synthetic E2E logo is missing');
      return Buffer.from(bytes);
    },
    async remove(key: string) {
      storage.delete(key);
    },
  };
  const chromiumRenderer = chromiumPdfRenderer({
    executablePath: chromium.executablePath(),
    timeoutMs: 30000,
  });
  let renderedPdfLength = 0;
  let relayedPdfLength = 0;
  let renderedHtml = '';
  const renderer = async (html: string) => {
    const bytes = await chromiumRenderer(html);
    renderedHtml = html;
    renderedPdfLength = bytes.length;
    return bytes;
  };
  const server = createServer(
    {
      key: await readFile(join(dir, 'key')),
      cert: await readFile(join(dir, 'cert')),
    },
    (req, res) => {
      void (async () => {
        if (req.url!.startsWith('/auth/') || req.url!.startsWith('/api/')) {
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(chunk as Buffer);
          const body = Buffer.concat(chunks);
          const result = await app.inject({
            method: req.method as 'GET' | 'POST' | 'PUT' | 'DELETE',
            url: req.url!,
            headers: { ...req.headers, 'x-forwarded-proto': 'https' },
            ...(body.length ? { payload: body } : {}),
          });
          if (req.url!.startsWith('/api/v1/document-layout/preview'))
            relayedPdfLength = result.rawPayload.length;
          res.writeHead(result.statusCode, {
            ...result.headers,
            ...adminHeaders(req.url!),
          });
          res.end(result.rawPayload);
          return;
        }
        const result = await fetch(
          'http://127.0.0.1:' + (process.env.AK_E2E_PORT ?? '14873') + req.url!,
        );
        res.writeHead(result.status, {
          'content-type': result.headers.get('content-type')!,
          ...adminHeaders(req.url!),
        });
        res.end(Buffer.from(await result.arrayBuffer()));
      })().catch(() => {
        res.writeHead(500);
        res.end();
      });
    },
  );
  const context = await browser.newContext({ ignoreHTTPSErrors: true });

  try {
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    const origin = `https://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const tenantId = randomUUID();
    await migrate(pool);
    await bootstrapAccess(
      pool,
      tenantId,
      login,
      'Synthetic document-layout E2E',
      'Europe/Berlin',
    );
    await bootstrapPassword(
      pool,
      tenantId,
      login,
      'fictional.layout',
      () => password,
    );
    const actorId = (
      await pool.query<{ user_id: string }>(
        'SELECT user_id FROM allowed_accounts WHERE tenant_id=$1::uuid',
        [tenantId],
      )
    ).rows[0]!.user_id;
    const config = { origin, tenantId, mode: 'password' as const };
    await registerAuth(app, pool, config);
    registerAccessRoutes(app, pool, tenantId, 'password');
    registerDocumentLayoutRoutes(app, pool, tenantId, store, renderer);

    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const logoRequests: {
      headers: Record<string, string>;
      body: Buffer | null;
    }[] = [];
    page.on('request', (request) => {
      if (
        request.url().endsWith('/api/v1/document-layout/logo') &&
        request.method() === 'PUT'
      )
        logoRequests.push({
          headers: request.headers(),
          body: request.postDataBuffer(),
        });
    });
    const loaded = await page.goto(origin);
    expect(loaded?.status()).toBe(200);
    await page.getByLabel('E-Mail oder Benutzername').fill(username);
    await page.getByLabel('Passwort', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
    await expect(page.getByText(login, { exact: true })).toBeAttached();
    await expect(
      page.getByRole('button', { name: 'Abmelden', exact: true }),
    ).toBeVisible();

    // A temporary read failure must offer retry, while the real initial 404
    // below leads to explicit setup instead of disguising an API outage.
    let failFirstRead = true;
    await page.route('**/api/v1/document-layout', async (route) => {
      if (failFirstRead && route.request().method() === 'GET') {
        failFirstRead = false;
        await route.fulfill({
          status: 503,
          json: { error: 'synthetic_outage' },
        });
      } else {
        await route.continue();
      }
    });
    await page
      .getByRole('navigation', { name: 'Hauptnavigation' })
      .getByRole('link', { name: 'Einstellungen', exact: true })
      .click();
    const settingsNavigation = page.getByRole('navigation', {
      name: 'Einstellungen',
      exact: true,
    });
    const settingsSelect = settingsNavigation.locator(
      'select[aria-label="Einstellungsbereich"]',
    );
    await expect(settingsSelect).toBeHidden();
    await settingsNavigation
      .getByRole('link', { name: 'Dokument-Layout', exact: true })
      .click();
    await expect(page).toHaveURL(/#settings-document-layout$/);
    const layout = page.getByRole('region', { name: 'Dokumentlayout' });

    await expect(
      layout.getByRole('button', { name: 'Dokumentlayout erneut laden' }),
    ).toBeVisible();
    const missingLayoutResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/v1/document-layout') &&
        response.request().method() === 'GET',
    );
    await layout
      .getByRole('button', { name: 'Dokumentlayout erneut laden' })
      .click();
    expect((await missingLayoutResponse).status()).toBe(404);
    await layout
      .getByRole('button', { name: 'Dokumentlayout einrichten', exact: true })
      .click();
    await layout.getByText('Darstellung', { exact: true }).click();

    await layout.getByLabel('Absendername').fill('Fictional Layout Studio');
    await layout.getByLabel('Straße').fill('Synthetic Straße 4');
    await layout.getByLabel('Postleitzahl').fill('12345');
    await layout.getByLabel('Ort').fill('Example City');
    for (const [label, color] of [
      ['Primärfarbe', '#2f6f4f'],
      ['Textfarbe', '#202020'],
    ] as const) {
      await layout.getByLabel(label).evaluate((element, value) => {
        const input = element as HTMLInputElement;
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }, color);
    }
    await layout.getByLabel('Schrift').selectOption('sans');
    await layout.getByLabel('Seitennummern anzeigen').check();
    await layout.getByLabel('Positionsnummern anzeigen').check();
    await layout.getByText('Geschäftsfußzeile', { exact: true }).click();
    const footerLeft = 'Fictional Studio\nExample City';
    const bankAccount = 'Fictional Bank\nIBAN DE00 0000';
    await layout.getByLabel('Linke Spalte').fill(footerLeft);
    await layout.getByLabel('Bankverbindung').fill(bankAccount);
    await layout
      .getByRole('button', { name: 'Dokumentlayout speichern', exact: true })
      .click();
    await expect(
      layout.getByRole('button', { name: 'Dokumentlayout bearbeiten' }),
    ).toBeVisible();

    const initialRow = await documentLayoutRepository(
      pool,
      tenantId,
      store,
    ).get();
    expect(initialRow).toMatchObject({
      senderName: 'Fictional Layout Studio',
      senderStreet: 'Synthetic Straße 4',
      senderPostalCode: '12345',
      senderCity: 'Example City',
      footerLeft,
      bankAccount,
      version: 1,
    });
    const logoButton = layout.getByRole('button', {
      name: 'Logo hinzufügen',
      exact: true,
    });
    await expect(logoButton).toBeVisible();
    const initialAuditCount = await pool.query<{ count: string }>(
      "SELECT count(*) FROM audit_events WHERE tenant_id=$1::uuid AND action LIKE 'document_layout.%'",
      [tenantId],
    );

    // File selection is local until the explicit raw upload action. A too
    // large file is rejected before the request; a bad PNG signature leaves
    // the current layout untouched when the API rejects it.
    const fileInput = layout.getByLabel('Logodatei', { exact: true });
    const uploadButton = layout.getByRole('button', {
      name: 'Logo hochladen',
      exact: true,
    });
    await logoButton.click();
    await expect(
      layout.getByRole('button', { name: 'Dokumentlayout bearbeiten' }),
    ).toHaveCount(0);
    await expect(
      layout.getByRole('button', { name: 'Vorschau erstellen' }),
    ).toHaveCount(0);
    const png = await syntheticLogo(page, 'image/png');
    await fileInput.setInputFiles({
      name: 'fictional-logo.png',
      mimeType: 'image/png',
      buffer: png,
    });
    await expect(
      layout.getByText('fictional-logo.png', { exact: true }),
    ).toBeVisible();
    await expect(uploadButton).toBeEnabled();
    expect(logoRequests).toHaveLength(0);
    expect(await documentLayoutRepository(pool, tenantId, store).get()).toEqual(
      initialRow,
    );

    await fileInput.setInputFiles({
      name: 'fictional-too-large.png',
      mimeType: 'image/png',
      buffer: Buffer.alloc(10 * 1024 * 1024 + 1),
    });
    await uploadButton.click();
    await expect(layout.getByRole('alert')).toContainText('10 MiB');
    expect(logoRequests).toHaveLength(0);
    expect(await documentLayoutRepository(pool, tenantId, store).get()).toEqual(
      initialRow,
    );

    await fileInput.setInputFiles({
      name: 'fictional-invalid.png',
      mimeType: 'image/png',
      buffer: Buffer.from('not a PNG image'),
    });
    const invalidLogoResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/v1/document-layout/logo') &&
        response.request().method() === 'PUT',
    );
    await uploadButton.click();
    expect((await invalidLogoResponse).status()).toBe(400);
    await expect(layout.getByRole('alert')).toContainText(/gültige PNG|JPEG/);
    expect(logoRequests).toHaveLength(1);
    expect(logoRequests[0]!.headers['content-type']).toBe('image/png');
    expect(logoRequests[0]!.headers['x-csrf-token']).toBeTruthy();
    expect(logoRequests[0]!.body).toEqual(Buffer.from('not a PNG image'));
    expect(await documentLayoutRepository(pool, tenantId, store).get()).toEqual(
      initialRow,
    );
    expect(storage.size).toBe(0);

    await fileInput.setInputFiles({
      name: 'fictional-logo.png',
      mimeType: 'image/png',
      buffer: png,
    });
    const pngResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/v1/document-layout/logo') &&
        response.request().method() === 'PUT',
    );
    await uploadButton.click();
    expect((await pngResponse).status()).toBe(200);
    await expect(layout.getByRole('status')).toContainText('Logo gespeichert.');
    await expect(layout.getByText('Ein Logo ist eingerichtet.')).toBeVisible();
    expect(logoRequests).toHaveLength(2);
    expect(logoRequests[1]!.headers['content-type']).toBe('image/png');
    expect(logoRequests[1]!.headers['x-csrf-token']).toBeTruthy();
    expect(logoRequests[1]!.body).toEqual(png);
    const pngRow = await documentLayoutRepository(pool, tenantId, store).get();
    expect(pngRow).toMatchObject({ version: 2, logoMediaType: 'image/png' });
    expect(pngRow?.logoKey).toMatch(/\.png$/);
    expect(storage.get(pngRow!.logoKey!)).toEqual(png);

    await page.reload();
    await expect(page).toHaveURL(/#settings-document-layout$/);
    await expect(layout.getByText('Ein Logo ist eingerichtet.')).toBeVisible();
    await layout
      .getByRole('button', { name: 'Dokumentlayout bearbeiten', exact: true })
      .click();
    await layout.getByText('Darstellung', { exact: true }).click();
    await layout.getByLabel('Ort').fill('Logo-persisted City');
    await layout
      .getByRole('button', { name: 'Dokumentlayout speichern', exact: true })
      .click();
    await expect(
      layout.getByText('Gespeichert.', { exact: true }),
    ).toBeVisible();
    const savedWithLogo = await documentLayoutRepository(
      pool,
      tenantId,
      store,
    ).get();
    expect(savedWithLogo).toMatchObject({
      senderCity: 'Logo-persisted City',
      version: 3,
      logoKey: pngRow!.logoKey,
      logoMediaType: 'image/png',
    });
    expect(storage.get(pngRow!.logoKey!)).toEqual(png);
    await page.reload();
    await expect(layout.getByText('Ein Logo ist eingerichtet.')).toBeVisible();
    await expect(layout.getByText(/Logo-persisted City/)).toBeVisible();

    // A staged replacement must leave the current version and bytes unchanged.
    const logoButtonAfterReload = layout.getByRole('button', {
      name: 'Logo ersetzen',
      exact: true,
    });
    await logoButtonAfterReload.click();
    await expect(
      layout.getByRole('button', { name: 'Dokumentlayout bearbeiten' }),
    ).toHaveCount(0);
    await expect(
      layout.getByRole('button', { name: 'Vorschau erstellen' }),
    ).toHaveCount(0);
    await expect(
      layout.getByRole('button', { name: 'Logo ersetzen', exact: true }),
    ).toHaveCount(0);
    const jpeg = await syntheticLogo(page, 'image/jpeg');
    await fileInput.setInputFiles({
      name: 'fictional-logo.jpg',
      mimeType: 'image/jpeg',
      buffer: jpeg,
    });
    const beforeReplacement = await documentLayoutRepository(
      pool,
      tenantId,
      store,
    ).get();
    expect(logoRequests).toHaveLength(2);
    expect(beforeReplacement).toEqual(savedWithLogo);
    expect(storage.get(pngRow!.logoKey!)).toEqual(png);

    for (const theme of ['light', 'dark'] as const) {
      const currentTheme = await page
        .locator('html')
        .getAttribute('data-theme');
      if (currentTheme !== theme) {
        await page
          .getByRole('button', { name: /Dunkelmodus|Hellmodus/ })
          .click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      }
      for (const width of [320, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        await expect(fileInput).toBeVisible();
        await expect(uploadButton).toBeEnabled();
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
          .toBeLessThanOrEqual(width + 1);
        if (width === 320) {
          const buttonBox = await uploadButton.boundingBox();
          expect(buttonBox).not.toBeNull();
          expect(buttonBox!.height).toBeGreaterThanOrEqual(44);
        }
        await page.screenshot({
          path: testInfo.outputPath(`layout-logo-${theme}-${width}.png`),
          fullPage: true,
        });
        if (width === 320 || width === 1280) {
          const result = await new AxeBuilder({ page })
            .include('#document-layout')
            .analyze();
          expect(result.violations, `logo ${theme} at ${width}px`).toEqual([]);
        }
      }
    }
    await page.setViewportSize({ width: 1280, height: 844 });
    const jpegResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/v1/document-layout/logo') &&
        response.request().method() === 'PUT',
    );
    await uploadButton.click();
    expect((await jpegResponse).status()).toBe(200);
    await expect(layout.getByRole('status')).toContainText('Logo gespeichert.');
    expect(logoRequests).toHaveLength(3);
    expect(logoRequests[2]!.headers['content-type']).toBe('image/jpeg');
    expect(logoRequests[2]!.headers['x-csrf-token']).toBeTruthy();
    expect(logoRequests[2]!.body).toEqual(jpeg);
    const replacedRow = await documentLayoutRepository(
      pool,
      tenantId,
      store,
    ).get();
    expect(replacedRow).toMatchObject({
      version: 4,
      logoMediaType: 'image/jpeg',
    });
    expect(replacedRow?.logoKey).toMatch(/\.jpg$/);
    expect(replacedRow?.logoKey).not.toBe(pngRow?.logoKey);
    expect(storage.get(replacedRow!.logoKey!)).toEqual(jpeg);
    expect(storage.get(pngRow!.logoKey!)).toEqual(png);
    await page.reload();
    await expect(layout.getByText('Ein Logo ist eingerichtet.')).toBeVisible();

    // Reopen the saved form before checking its responsive states and preview.
    await layout
      .getByRole('button', { name: 'Dokumentlayout bearbeiten', exact: true })
      .click();
    await expect(
      layout.getByRole('button', { name: /Logo hinzufügen|Logo ersetzen/ }),
    ).toHaveCount(0);
    await layout.getByText('Darstellung', { exact: true }).click();
    await layout.getByText('Geschäftsfußzeile', { exact: true }).click();
    await expect(layout.getByLabel('Linke Spalte')).toHaveValue(footerLeft);
    await expect(layout.getByLabel('Bankverbindung')).toHaveValue(bankAccount);
    const widths = [320, 390, 768, 1280];
    for (const theme of ['light', 'dark'] as const) {
      const currentTheme = await page
        .locator('html')
        .getAttribute('data-theme');
      if (currentTheme !== theme) {
        await page
          .getByRole('button', { name: /Dunkelmodus|Hellmodus/ })
          .click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      }
      for (const width of widths) {
        await page.setViewportSize({ width, height: 844 });
        await expect(layout.getByLabel('Mittlere Spalte')).toBeVisible();
        await expect(layout.getByLabel('Rechte Spalte')).toBeVisible();
        const [sender, street, postal, city, left, middle, right, bank] =
          await Promise.all(
            [
              'Absendername',
              'Straße',
              'Postleitzahl',
              'Ort',
              'Linke Spalte',
              'Mittlere Spalte',
              'Rechte Spalte',
              'Bankverbindung',
            ].map(async (name) => {
              const box = (await layout.getByLabel(name).boundingBox())!;
              expect(box.height).toBeGreaterThanOrEqual(44);
              return box;
            }),
          );
        const taxLabel = await layout
          .getByText('Steuernummer / USt-IdNr', { exact: true })
          .boundingBox();
        expect(taxLabel!.y - (city!.y + city!.height)).toBeGreaterThanOrEqual(
          10,
        );
        expect(postal!.y).toBeCloseTo(city!.y, 0);
        expect(postal!.x + postal!.width).toBeLessThan(city!.x);
        if (width === 1280) {
          expect(sender!.y).toBeCloseTo(street!.y, 0);
          expect(left!.y).toBeCloseTo(middle!.y, 0);
          expect(right!.y).toBeCloseTo(bank!.y, 0);
          expect(left!.y).toBeLessThan(right!.y);
        } else if (width <= 390) {
          expect(city!.width).toBeGreaterThan(postal!.width);
          expect(sender!.y).toBeLessThan(street!.y);
          expect(left!.y).toBeLessThan(middle!.y);
          await layout.getByLabel('Postleitzahl').press('Tab');
          await expect(layout.getByLabel('Ort')).toBeFocused();
          await layout.getByLabel('Ort').blur();
          await page.evaluate(() => window.scrollTo(0, 0));
        }
        if (width <= 900) {
          await expect(settingsSelect).toBeVisible();
          await expect(
            settingsNavigation.getByRole('combobox', {
              name: 'Einstellungsbereich',
              exact: true,
            }),
          ).toBeVisible();
          await expect(settingsSelect).toHaveValue('#settings-document-layout');
          // UI-PARITY-01: the areas in Bookitup's groups, since UI-BKP-09
          // the file library under Dokumente, since TASKS-02 the workflows,
          // since MAIL-SET-01 one mail page instead of three, since
          // DESIGN-89 the module switches as their own area and since C029.1
          // the availability area under Integrationen.
          await expect(settingsSelect.locator('option')).toHaveCount(19);
          await expect(
            settingsNavigation.getByRole('link', {
              name: 'Dokument-Layout',
              exact: true,
            }),
          ).toHaveCount(0);
          if (width === 320) {
            const selectBox = await settingsSelect.boundingBox();
            const navBox = await settingsNavigation.boundingBox();
            const headingBox = await layout
              .getByRole('heading', { name: 'Dokumentlayout', exact: true })
              .boundingBox();
            const senderBox = await layout
              .getByLabel('Absendername')
              .boundingBox();
            expect(selectBox).not.toBeNull();
            expect(navBox).not.toBeNull();
            expect(headingBox).not.toBeNull();
            expect(senderBox).not.toBeNull();
            expect(selectBox!.height).toBeGreaterThanOrEqual(44);
            expect(navBox!.height).toBeLessThan(110);
            expect(headingBox!.y).toBeLessThan(350);
            expect(selectBox!.y + selectBox!.height).toBeLessThanOrEqual(844);
            expect(senderBox!.y + senderBox!.height).toBeLessThanOrEqual(844);
            await testInfo.attach(`settings-navigation-${theme}-320-geometry`, {
              body: JSON.stringify(
                {
                  width,
                  theme,
                  navigationHeight: navBox!.height,
                  selectHeight: selectBox!.height,
                  headingY: headingBox!.y,
                  senderFieldBottom: senderBox!.y + senderBox!.height,
                },
                null,
                2,
              ),
              contentType: 'application/json',
            });
          }
        } else {
          await expect(settingsSelect).toBeHidden();
          await expect(
            settingsNavigation.getByRole('link', {
              name: 'Dokument-Layout',
              exact: true,
            }),
          ).toBeVisible();
        }
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
          .toBeLessThanOrEqual(width + 1);
        await page.screenshot({
          path: testInfo.outputPath(`layout-${theme}-${width}.png`),
          fullPage: true,
        });
        if (width === 320 || width === 1280) {
          const result = await new AxeBuilder({ page })
            .include('#document-layout')
            .analyze();
          expect(result.violations, `${theme} at ${width}px`).toEqual([]);
        }
      }
      await page.setViewportSize({ width: 1280, height: 660 });
      const first = settingsNavigation.getByRole('link', {
        name: 'Stammdaten',
        exact: true,
      });
      const last = settingsNavigation.getByRole('link', {
        name: 'Passwort & Account',
      });
      await page.evaluate(() =>
        window.scrollTo(0, document.documentElement.scrollHeight),
      );
      await page.screenshot({
        path: testInfo.outputPath(`settings-end-${theme}.png`),
      });
      await expect(settingsNavigation).toBeInViewport({
        ratio: 0.98,
        timeout: 1400,
      });
      await expect(
        settingsNavigation.locator('a[aria-current="page"]'),
      ).toBeInViewport({ ratio: 1, timeout: 1400 });
      const links = settingsNavigation.getByRole('link');
      await expect(links).toHaveCount(19);
      await first.focus();
      // C029.1: the availability area sits between the other integrations and
      // the resources, so the walk to the last link gains one Tab.
      for (let i = 1; i < 18; i++) await page.keyboard.press('Tab');
      await expect(last).toBeFocused();
      await expect(last).toBeInViewport({ ratio: 1 });
      await last.press('Enter');
      await expect(last).toHaveAttribute('aria-current', 'page');
      await expect(last).toBeInViewport({ ratio: 1 });
      await expect(
        page.getByRole('heading', { name: 'Einstellungen', level: 1 }),
      ).toBeInViewport();
      await page.goBack();
      await expect(layout.getByLabel('Absendername')).toHaveValue(
        'Fictional Layout Studio',
      );
      // UI-PARITY-01: the grouped link column needs 1100px; below it the
      // labeled select carries the same groups.
      await page.setViewportSize({ width: 1099, height: 844 });
      await expect(settingsSelect).toBeVisible();
      await expect(settingsNavigation.getByRole('link')).toHaveCount(0);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(1100);
      await page.setViewportSize({ width: 1100, height: 844 });
      await expect(settingsSelect).toBeHidden();
      await expect(
        settingsNavigation.getByRole('link', {
          name: 'Dokument-Layout',
          exact: true,
        }),
      ).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(1101);
    }
    await page.setViewportSize({ width: 1280, height: 844 });

    // Preview uses the real Chromium PDF renderer. The controlled GET outage
    // route is removed after setup and does not intercept its dedicated route.
    await page.unroute('**/api/v1/document-layout');
    await page.setViewportSize({ width: 390, height: 844 });
    await layout.getByLabel('Absendername').fill('Unsaved Fictional Preview');
    await settingsSelect.selectOption('#settings-products');
    await expect(page).toHaveURL(/#settings-products$/);
    await expect(page.getByRole('region', { name: 'Produkte' })).toBeVisible();
    await settingsSelect.selectOption('#settings-document-layout');
    await expect(page).toHaveURL(/#settings-document-layout$/);
    await expect(layout.getByLabel('Absendername')).toHaveValue(
      'Unsaved Fictional Preview',
    );
    const navigationDialog = page.waitForEvent('dialog');
    page.once('dialog', (event) => void event.dismiss());
    await page.setViewportSize({ width: 1280, height: 844 });
    await page
      .getByRole('link', { name: 'AK – AuftragsKompass – zur Eventübersicht' })
      .click();
    const dialog = await navigationDialog;
    expect(dialog.type()).toBe('confirm');
    expect(dialog.message()).toMatch(/Ungespeicherte Eingaben verwerfen/);
    await expect(page).toHaveURL(/#settings-document-layout$/);
    await expect(layout.getByLabel('Absendername')).toHaveValue(
      'Unsaved Fictional Preview',
    );
    const beforePreview = await documentLayoutRepository(
      pool,
      tenantId,
      store,
    ).get();
    const storageSizeBeforePreview = storage.size;
    const auditBeforePreview = await pool.query<{ count: string }>(
      "SELECT count(*) FROM audit_events WHERE tenant_id=$1::uuid AND action LIKE 'document_layout.%'",
      [tenantId],
    );
    const previewResponse = page.waitForResponse(
      (response) =>
        response.url().includes('/api/v1/document-layout/preview') &&
        response.request().method() === 'POST',
    );
    await layout
      .getByRole('button', { name: 'Vorschau erstellen', exact: true })
      .click();
    const response = await previewResponse;
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toMatch(/application\/pdf/i);
    expect(renderedPdfLength).toBeGreaterThan(5);
    expect(relayedPdfLength).toBe(renderedPdfLength);
    expect(renderedHtml).toContain(
      `data:image/jpeg;base64,${jpeg.toString('base64')}`,
    );
    expect(renderedHtml).toContain(
      '<div>Fictional Studio<br>Example City</div><div></div><div></div><div>Fictional Bank<br>IBAN DE00 0000</div>',
    );
    expect(Number(response.headers()['content-length'])).toBe(
      renderedPdfLength,
    );
    await expect(
      layout.getByRole('link', { name: 'Vorschau öffnen' }),
    ).toHaveAttribute('target', '_blank');
    await expect(
      layout.getByRole('link', { name: 'Vorschau öffnen' }),
    ).toHaveAttribute('rel', /noopener.*noreferrer|noreferrer.*noopener/);
    await expect(
      layout.getByRole('link', { name: 'Vorschau öffnen' }),
    ).toHaveAttribute('href', /^blob:/);
    await expect(page.locator('iframe')).toHaveCount(0);
    const previewTabPromise = page.waitForEvent('popup');
    const previewOpenDownloadPromise = page.waitForEvent('download');
    await layout.getByRole('link', { name: 'Vorschau öffnen' }).click();
    const previewTab = await previewTabPromise;
    const previewOpenDownload = await previewOpenDownloadPromise;
    const downloadedPdf = testInfo.outputPath('layout-preview-open.pdf');
    await previewOpenDownload.saveAs(downloadedPdf);
    expect(
      (await readFile(downloadedPdf)).subarray(0, 5).toString('ascii'),
    ).toBe('%PDF-');
    await previewTab.close();
    const downloadPromise = page.waitForEvent('download');
    await layout
      .getByRole('link', { name: 'Vorschau-PDF herunterladen' })
      .click();
    const download = await downloadPromise;
    const downloadablePdf = testInfo.outputPath('layout-logo-preview.pdf');
    await download.saveAs(downloadablePdf);
    const previewBytes = await readFile(downloadablePdf);
    expect(previewBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    await testInfo.attach('layout-preview-with-logo.pdf', {
      path: downloadablePdf,
      contentType: 'application/pdf',
    });
    expect(await documentLayoutRepository(pool, tenantId, store).get()).toEqual(
      beforePreview,
    );
    expect(
      (
        await pool.query<{ count: string }>(
          "SELECT count(*) FROM audit_events WHERE tenant_id=$1::uuid AND action LIKE 'document_layout.%'",
          [tenantId],
        )
      ).rows[0]!.count,
    ).toBe(auditBeforePreview.rows[0]!.count);
    expect(
      (
        await pool.query<{ count: string }>(
          'SELECT count(*) FROM documents WHERE tenant_id=$1::uuid',
          [tenantId],
        )
      ).rows[0]!.count,
    ).toBe('0');
    expect(
      (
        await pool.query<{ count: string }>(
          'SELECT count(*) FROM document_number_sequences WHERE tenant_id=$1::uuid',
          [tenantId],
        )
      ).rows[0]!.count,
    ).toBe('0');
    expect(storage.size).toBe(storageSizeBeforePreview);

    // A save transport failure is an uncertain outcome, so typed values stay
    // visible and an explicit reload is required before another save.
    let failSaveOnce = true;
    await page.route('**/api/v1/document-layout', async (route) => {
      if (failSaveOnce && route.request().method() === 'PUT') {
        failSaveOnce = false;
        await route.fulfill({
          status: 503,
          json: { error: 'synthetic_outage' },
        });
      } else {
        await route.continue();
      }
    });
    await layout
      .getByRole('button', { name: 'Dokumentlayout speichern', exact: true })
      .click();
    await expect(layout.getByRole('alert')).toContainText(
      /Speicherstand ist unklar/,
    );
    await expect(layout.getByLabel('Absendername')).toHaveValue(
      'Unsaved Fictional Preview',
    );
    await layout
      .getByRole('button', {
        name: 'Änderungen verwerfen und neu laden',
        exact: true,
      })
      .click();
    await expect(
      layout.getByRole('button', { name: 'Dokumentlayout bearbeiten' }),
    ).toBeVisible();
    await page.unroute('**/api/v1/document-layout');
    await layout
      .getByRole('button', { name: 'Dokumentlayout bearbeiten', exact: true })
      .click();
    await layout.getByLabel('Absendername').fill('Unsaved Fictional Preview');

    await layout
      .getByRole('button', { name: 'Dokumentlayout speichern', exact: true })
      .click();
    await expect(page.getByText('Unsaved Fictional Preview')).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(/#settings-document-layout$/);
    await expect(
      layout.getByRole('button', { name: 'Dokumentlayout bearbeiten' }),
    ).toBeVisible();
    await layout
      .getByRole('button', { name: 'Dokumentlayout bearbeiten', exact: true })
      .click();
    await expect(layout.getByLabel('Absendername')).toHaveValue(
      'Unsaved Fictional Preview',
    );

    // Simulate a second administrator saving the same synthetic tenant while
    // the browser has a dirty version-2 edit. The stale save must keep input.
    await page
      .getByLabel('Absendername')
      .fill('Browser edit kept after conflict');
    const current = await documentLayoutRepository(pool, tenantId, store).get();
    if (!current) throw new Error('synthetic layout unexpectedly missing');
    if (
      current.fontFamily !== 'system' &&
      current.fontFamily !== 'sans' &&
      current.fontFamily !== 'serif'
    )
      throw new Error('synthetic layout has an invalid font family');
    const concurrentLayout: DocumentLayoutInput = {
      senderName: 'Concurrent synthetic edit',
      senderStreet: current.senderStreet,
      senderPostalCode: current.senderPostalCode,
      senderCity: current.senderCity,
      primaryColor: current.primaryColor,
      textColor: current.textColor,
      fontFamily: current.fontFamily,
      showPageNumbers: current.showPageNumbers,
      showPositionNumbers: current.showPositionNumbers,
    };
    await documentLayoutRepository(pool, tenantId, store).save(
      actorId,
      concurrentLayout,
      current.version,
    );
    await layout
      .getByRole('button', { name: 'Dokumentlayout speichern', exact: true })
      .click();
    await expect(
      page.getByRole('button', {
        name: 'Änderungen verwerfen und neu laden',
      }),
    ).toBeVisible();
    await expect(layout.getByLabel('Absendername')).toHaveValue(
      'Browser edit kept after conflict',
    );
    await layout
      .getByRole('button', {
        name: 'Änderungen verwerfen und neu laden',
      })
      .click();
    await layout
      .getByRole('button', { name: 'Dokumentlayout bearbeiten', exact: true })
      .click();
    await expect(layout.getByLabel('Absendername')).toHaveValue(
      'Concurrent synthetic edit',
    );
    const finalRow = await documentLayoutRepository(
      pool,
      tenantId,
      store,
    ).get();
    expect(finalRow?.version).toBe(6);

    const templatePreviewInput = {
      kind: 'offer',
      name: 'Fictional renderer proof',
      subject: 'Angebot für {{contact}} <script>',
      introText: 'Hallo {{contact}} — {{event}} am {{date}}',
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
    const businessCounts = async () =>
      (
        await pool.query(
          `SELECT
          (SELECT count(*) FROM document_templates WHERE tenant_id=$1::uuid) AS templates,
          (SELECT count(*) FROM document_template_positions WHERE tenant_id=$1::uuid) AS positions,
          (SELECT count(*) FROM documents WHERE tenant_id=$1::uuid) AS documents,
          (SELECT count(*) FROM document_number_sequences WHERE tenant_id=$1::uuid) AS numbers,
          (SELECT count(*) FROM audit_events WHERE tenant_id=$1::uuid) AS audits`,
          [tenantId],
        )
      ).rows;
    const countsBeforeTemplatePreview = await businessCounts();
    const layoutBeforeTemplatePreview = await documentLayoutRepository(
      pool,
      tenantId,
      store,
    ).get();
    const storageKeysBeforeTemplatePreview = [...storage.keys()].sort();
    const templatePreview = await context.request.post(
      `${origin}/api/v1/document-templates/preview`,
      {
        headers: {
          origin,
          'x-csrf-token': logoRequests[2]!.headers['x-csrf-token']!,
        },
        data: templatePreviewInput,
      },
    );
    expect(templatePreview.status()).toBe(200);
    expect(templatePreview.headers()['content-type']).toMatch(
      /application\/pdf/i,
    );
    expect(templatePreview.headers()['cache-control']).toBe('no-store');
    expect(templatePreview.headers()['content-disposition']).toContain(
      'VORSCHAU.pdf',
    );
    const templatePreviewBytes = await templatePreview.body();
    expect(templatePreviewBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(templatePreviewBytes.length).toBeGreaterThan(5);
    expect(templatePreviewBytes.length).toBe(renderedPdfLength);
    expect(Number(templatePreview.headers()['content-length'])).toBe(
      templatePreviewBytes.length,
    );
    expect(renderedHtml).toContain('<title>VORSCHAU</title>');
    expect(renderedHtml).toContain('Fiktive Inhaltsvorschau');
    expect(renderedHtml).toContain('<h1>Angebot Nr. VORSCHAU</h1>');
    expect(renderedHtml).not.toContain(
      'Angebot für Alex Beispiel &lt;script&gt;',
    );
    expect(renderedHtml).toContain(
      'Hallo Alex Beispiel — Fiktives Sommerfest am 26.10.2030',
    );
    expect(renderedHtml).toContain('Paket Beispiel / 378,10 € /');
    expect(renderedHtml).not.toContain('<script>');
    expect(renderedHtml).not.toContain(
      `data:image/jpeg;base64,${jpeg.toString('base64')}`,
    );
    const templatePdfPath = testInfo.outputPath(
      'template-preview-real-chromium.pdf',
    );
    await writeFile(templatePdfPath, templatePreviewBytes);
    await testInfo.attach('template-preview-real-chromium.pdf', {
      path: templatePdfPath,
      contentType: 'application/pdf',
    });
    expect(await businessCounts()).toEqual(countsBeforeTemplatePreview);
    expect(await documentLayoutRepository(pool, tenantId, store).get()).toEqual(
      layoutBeforeTemplatePreview,
    );
    expect([...storage.keys()].sort()).toEqual(
      storageKeysBeforeTemplatePreview,
    );

    // The preview response uses the same headers that nginx serves in the
    // deployed admin path; a browser security error here is a test failure.
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(1281);
    expect(initialAuditCount.rows[0]!.count).toBe('1');

    // KU-03: the Mehrwertsteuer page sits under Dokumente like Bookitup's.
    // The switch warns, acts at once, locks the rate, and the layout preview
    // prints only the total with the statement.
    await page.goto(`${origin}/#settings-vat`);
    const vat = page.getByRole('region', { name: 'Mehrwertsteuer' });
    await expect(vat.getByLabel('MwSt.-Satz in Prozent')).toHaveValue('19,00');
    const warnings: string[] = [];
    page.once('dialog', (dialog) => {
      warnings.push(dialog.message());
      void dialog.accept();
    });
    // The box follows the saved state, so it is clicked rather than checked.
    await vat.getByLabel('Kleinunternehmerregelung (§ 19 UStG)').click();
    await expect(
      vat.getByText(
        'Kleinunternehmerregelung eingeschaltet. Alle Steuersätze stehen auf 0 %.',
      ),
    ).toBeVisible();
    expect(warnings).toEqual([expect.stringContaining('auf 0 % gesetzt')]);
    await expect(vat.getByLabel('MwSt.-Satz in Prozent')).toBeDisabled();
    await expect(
      vat.getByLabel('Zusatzerklärung zur Mehrwertsteuer'),
    ).toHaveValue(/§ 19 UStG/);
    expect(
      await documentLayoutRepository(pool, tenantId, store).get(),
    ).toMatchObject({ smallBusiness: true, vatBasisPoints: 1900 });
    for (const theme of ['light', 'dark'] as const) {
      if ((await page.locator('html').getAttribute('data-theme')) !== theme)
        await page
          .getByRole('button', { name: /Dunkelmodus|Hellmodus/ })
          .click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      for (const width of [320, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
          .toBeLessThanOrEqual(width + 1);
        await page.screenshot({
          path: testInfo.outputPath(`vat-settings-${theme}-${width}.png`),
          fullPage: true,
        });
        const result = await new AxeBuilder({ page })
          .include('#vat-settings')
          .analyze();
        expect(result.violations, `vat ${theme} at ${width}px`).toEqual([]);
      }
    }
    await page.setViewportSize({ width: 1280, height: 844 });
    await page.goto(`${origin}/#settings-document-layout`);
    const editLayout = layout.getByRole('button', {
      name: 'Dokumentlayout bearbeiten',
      exact: true,
    });
    await expect(
      editLayout.or(
        layout.getByRole('button', { name: 'Dokumentlayout speichern' }),
      ),
    ).toBeVisible();
    if (await editLayout.isVisible()) await editLayout.click();
    renderedHtml = '';
    await layout.getByRole('button', { name: 'Vorschau erstellen' }).click();
    await expect(layout.getByText('PDF-Vorschau erstellt.')).toBeVisible();
    expect(renderedHtml).toContain('<td>Gesamtbetrag</td>');
    expect(renderedHtml).toContain('<p class="small-business-note">');
  } finally {
    await context.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await app.close();
    await pool.end().catch(() => undefined);
    await container.stop().catch(() => undefined);
    await rm(dir, { recursive: true, force: true });
  }
});
