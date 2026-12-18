import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { testDatabase } from './test-database.js';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:https';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import Fastify from 'fastify';
import { migrate } from '../../packages/core/src/identity.js';
import { bootstrapAccess } from '../../packages/core/src/access.js';
import { bootstrapPassword } from '../../packages/core/src/password-access.js';
import { registerAuth } from '../../packages/core/src/auth.js';
import { registerWebsiteInquiryRoutes } from '../../packages/core/src/website-inquiry-routes.js';
import { registerInquiryPreviewRoute } from '../../packages/core/src/inquiry-gateway.js';
import { nginxHeaders } from '../helpers/nginx-headers.js';

// FORM-01: the Kontaktformulare settings in real Chromium against the real
// routes - open the form, restyle it, save, axe clean in both themes at 1280
// and 390 px. Synthetic data only; nothing is published or sent.
const login = 'fictional.formsettings@example.invalid';
const password = 'Fictional form password 123!';

test('contact form settings are edited and previewed in Chromium', async ({
  browser,
}) => {
  test.setTimeout(180000);
  const dir = await mkdtemp(join(tmpdir(), 'ak-inquiry-forms-e2e-'));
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
      'Synthetic form settings E2E',
      'Europe/Berlin',
    );
    await bootstrapPassword(
      pool,
      tenantId,
      login,
      'fictional.forms',
      () => password,
    );
    await registerAuth(app, pool, {
      origin,
      tenantId,
      mode: 'password' as const,
    });
    registerWebsiteInquiryRoutes(app, pool, tenantId);
    registerInquiryPreviewRoute(app);

    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(origin);
    await page.getByLabel('E-Mail oder Benutzername').fill('fictional.forms');
    await page.getByLabel('Passwort', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
    await expect(page.getByText(login, { exact: true })).toBeAttached();
    await page
      .getByRole('navigation', { name: 'Hauptnavigation' })
      .getByRole('link', { name: 'Einstellungen', exact: true })
      .click();
    await page
      .getByRole('navigation', { name: 'Einstellungen', exact: true })
      .getByRole('link', { name: 'Kontaktformulare', exact: true })
      .click();
    await page.getByRole('link', { name: 'Website-Anfrage' }).click();
    await page
      .getByLabel('Absende-Button-Beschriftung *')
      .fill('Jetzt unverbindlich anfragen');
    await page
      .getByLabel('Vorlagen für oft verwendete Farben')
      .selectOption('nature');
    await page.getByLabel('Ausrichtung').selectOption('center');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByText('Gespeichert.')).toBeVisible();
    const { rows } = await pool.query(
      "SELECT settings->'style'->'button'->>'align' AS align FROM inquiry_forms WHERE tenant_id=$1",
      [tenantId],
    );
    expect(rows[0].align).toBe('center');
    const record = page.getByRole('region', { name: 'Kontaktformular' });
    const toggle = page.getByRole('button', { name: /modus aktivieren/ });
    const overflow = () =>
      page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth + 1,
      );
    for (const [width, theme] of [
      [1280, 'light'],
      [1280, 'dark'],
      [390, 'dark'],
      [390, 'light'],
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      if (
        (await toggle.getAttribute('aria-pressed')) !== String(theme === 'dark')
      )
        await toggle.click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      for (const area of ['Einstellungen', 'Webseitenansicht'] as const) {
        await page
          .getByRole('navigation', { name: 'Formular-Bereiche' })
          .getByRole('button', { name: area })
          .click();
        if (area === 'Webseitenansicht')
          await expect(
            record.getByRole('button', {
              name: 'Jetzt unverbindlich anfragen',
            }),
          ).toBeVisible();
        expect(
          (await new AxeBuilder({ page }).include('#settings').analyze())
            .violations,
        ).toEqual([]);
        expect(await overflow()).toBe(true);
        await page.screenshot({
          path: `tests/test-results/inquiry-forms-${area}-${width}-${theme}.png`,
          fullPage: true,
          animations: 'disabled',
        });
      }
    }
    // FORM-02: publishing freezes the saved state as revision 1.
    await page
      .getByRole('navigation', { name: 'Formular-Bereiche' })
      .getByRole('button', { name: 'Einstellungen' })
      .click();
    await expect(page.getByText(/Noch nicht veröffentlicht/)).toBeVisible();
    await page.getByRole('button', { name: 'Veröffentlichen' }).click();
    // DESIGN-66 (Nr. 31): the publish act confirms inside the changes dialog.
    const changes = page.getByRole('dialog', {
      name: 'Änderungen vor der Veröffentlichung',
    });
    await expect(changes).toBeVisible();
    await changes.getByRole('button', { name: 'Veröffentlichen' }).click();
    await expect(page.getByText(/Stand 1 veröffentlicht/)).toBeVisible();
    const published = await pool.query(
      "SELECT revision, settings->>'submitLabel' AS label FROM inquiry_form_publications WHERE tenant_id=$1",
      [tenantId],
    );
    expect(published.rows).toEqual([
      { revision: 1, label: 'Jetzt unverbindlich anfragen' },
    ]);
    expect(
      (await new AxeBuilder({ page }).include('#settings').analyze())
        .violations,
    ).toEqual([]);
    await page.screenshot({
      path: 'tests/test-results/inquiry-forms-veroeffentlicht-390-light.png',
      animations: 'disabled',
    });
    // FORM-03: the Formular area reorders by keyboard and adds a heading.
    await page.setViewportSize({ width: 1280, height: 900 });
    const areas = page.getByRole('navigation', { name: 'Formular-Bereiche' });
    await areas.getByRole('button', { name: 'Formular' }).click();
    const up = page.getByRole('button', { name: 'Telefonnummer nach oben' });
    await up.focus();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('button', { name: 'Telefonnummer nach oben' }),
    ).toBeFocused();
    await page
      .getByRole('button', { name: 'Veranstaltungsort entfernen' })
      .click();
    // FORM-04: an own multiple choice with its own options.
    await page.getByLabel('Element hinzufügen').selectOption('own-multiselect');
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await page.getByLabel('Beschriftung *').fill('Extras');
    await page.getByLabel('Möglichkeiten *').fill('Requisiten\nGästebuch');
    await page.getByLabel('Element hinzufügen').selectOption('heading');
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await page.getByLabel('Text *').fill('Erzähl uns mehr');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByText('Gespeichert.')).toBeVisible();
    const built = await pool.query(
      "SELECT jsonb_path_query_array(settings->'layout', '$[*].name') AS names, settings->'layout'->-1->>'text' AS heading FROM inquiry_forms WHERE tenant_id=$1",
      [tenantId],
    );
    expect(built.rows[0]).toEqual({
      names: [
        'firstName',
        'lastName',
        'email',
        'phone',
        'eventDate',
        'package',
        'comment',
      ],
      heading: 'Erzähl uns mehr',
    });
    for (const [width, theme] of [
      [1280, 'light'],
      [1280, 'dark'],
      [390, 'dark'],
      [390, 'light'],
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      if (
        (await toggle.getAttribute('aria-pressed')) !== String(theme === 'dark')
      )
        await toggle.click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      expect(
        (await new AxeBuilder({ page }).include('#settings').analyze())
          .violations,
      ).toEqual([]);
      expect(await overflow()).toBe(true);
      await page.screenshot({
        path: `tests/test-results/inquiry-forms-Formular-${width}-${theme}.png`,
        fullPage: true,
        animations: 'disabled',
      });
    }
    await areas.getByRole('button', { name: 'Webseitenansicht' }).click();
    await expect(
      record.getByRole('heading', { name: 'Erzähl uns mehr' }),
    ).toBeVisible();
    await expect(record.getByLabel(/Veranstaltungsort/)).toHaveCount(0);
    await expect(
      record.getByRole('group', { name: 'Extras (optional)' }),
    ).toBeVisible();
    await expect(
      record.getByRole('checkbox', { name: 'Gästebuch' }),
    ).toBeVisible();
    expect(
      (await new AxeBuilder({ page }).include('#settings').analyze())
        .violations,
    ).toEqual([]);
    await page.screenshot({
      path: 'tests/test-results/inquiry-forms-eigene-felder-390-light.png',
      fullPage: true,
      animations: 'disabled',
    });
    // FORM-05a: the Code area, a new form and its archive.
    await areas.getByRole('button', { name: 'Code' }).click();
    await expect(record.getByLabel('Code für Website-Anfrage')).toHaveValue(
      /formId: 'fotobox-bw-main'/,
    );
    for (const [width, theme] of [
      [1280, 'light'],
      [1280, 'dark'],
      [390, 'dark'],
      [390, 'light'],
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      if (
        (await toggle.getAttribute('aria-pressed')) !== String(theme === 'dark')
      )
        await toggle.click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      expect(
        (await new AxeBuilder({ page }).include('#settings').analyze())
          .violations,
      ).toEqual([]);
      expect(await overflow()).toBe(true);
      await page.screenshot({
        path: `tests/test-results/inquiry-forms-Code-${width}-${theme}.png`,
        fullPage: true,
        animations: 'disabled',
      });
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await page
      .getByRole('button', { name: 'Kontaktformulare – Formular schließen' })
      .click();
    await page.getByRole('button', { name: 'Neues Kontaktformular' }).click();
    await page.getByLabel('Bezeichnung *').fill('Hochzeit Ü');
    await page.getByRole('button', { name: 'Anlegen' }).click();
    await expect(
      record.getByRole('heading', { name: 'Hochzeit Ü' }),
    ).toBeAttached();
    await record.getByRole('button', { name: 'Archivieren' }).click();
    await expect(record.getByText(/Archiviert\. Das Formular/)).toBeVisible();
    await page
      .getByRole('button', { name: 'Kontaktformulare – Formular schließen' })
      .click();
    await expect(page.getByRole('link', { name: 'Hochzeit Ü' })).toHaveCount(0);
    await page.getByLabel('Archivierte Formulare anzeigen').check();
    await expect(page.getByRole('link', { name: 'Hochzeit Ü' })).toBeVisible();
    expect(
      (await new AxeBuilder({ page }).include('#settings').analyze())
        .violations,
    ).toEqual([]);
    await page.screenshot({
      path: 'tests/test-results/inquiry-forms-liste-archiviert-1280-light.png',
      fullPage: true,
      animations: 'disabled',
    });
    // FORM-05b: a step row in the builder; a step without a field is flagged.
    await page.getByRole('link', { name: 'Website-Anfrage' }).click();
    await areas.getByRole('button', { name: 'Formular' }).click();
    await page.getByLabel('Element hinzufügen').selectOption('step');
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await expect(record.getByRole('alert')).toContainText(
      'Jeder Schritt braucht mindestens ein Feld.',
    );
    await page.getByLabel('Titel des Schritts *').fill('Deine Veranstaltung');
    const stepUp = record.getByRole('button', {
      name: 'Deine Veranstaltung nach oben',
    });
    for (let i = 0; i < 4; i += 1) await stepUp.click();
    await expect(record.getByRole('alert')).toHaveCount(0);
    for (const theme of ['light', 'dark'] as const) {
      await page.setViewportSize({ width: 390, height: 900 });
      if (
        (await toggle.getAttribute('aria-pressed')) !== String(theme === 'dark')
      )
        await toggle.click();
      expect(
        (await new AxeBuilder({ page }).include('#settings').analyze())
          .violations,
      ).toEqual([]);
      expect(await overflow()).toBe(true);
      await page.screenshot({
        path: `tests/test-results/inquiry-forms-schritt-390-${theme}.png`,
        fullPage: true,
        animations: 'disabled',
      });
    }
    // FORM-05c: the comment shows only when the guest book is chosen.
    await page.setViewportSize({ width: 1280, height: 900 });
    if ((await toggle.getAttribute('aria-pressed')) === 'true')
      await toggle.click();
    const comment = record.getByRole('button', {
      name: 'Details zur Veranstaltung bearbeiten',
    });
    for (let i = 0; i < 2; i += 1)
      await record
        .getByRole('button', { name: 'Details zur Veranstaltung nach unten' })
        .click();
    await comment.click();
    await record
      .getByLabel('Anzeigen')
      .selectOption({ label: 'Nur wenn „Extras“ …' });
    await record.getByLabel('… diese Antwort hat').selectOption('Gästebuch');
    await expect(record.getByText(/Optional · Bedingt/)).toBeVisible();
    expect(
      (await new AxeBuilder({ page }).include('#settings').analyze())
        .violations,
    ).toEqual([]);
    await page.screenshot({
      path: 'tests/test-results/inquiry-forms-bedingt-1280-light.png',
      fullPage: true,
      animations: 'disabled',
    });
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByText('Gespeichert.')).toBeVisible();
    await areas.getByRole('button', { name: 'Code' }).click();
    await expect(record.getByRole('table')).toContainText('c_');
    await page.screenshot({
      path: 'tests/test-results/inquiry-forms-Code-parameter-1280-light.png',
      fullPage: true,
      animations: 'disabled',
    });
  } finally {
    await context.close();
    await app.close();
    await pool?.end().catch(() => undefined);
    await container?.stop().catch(() => undefined);
    await rm(dir, { recursive: true, force: true });
  }
});
