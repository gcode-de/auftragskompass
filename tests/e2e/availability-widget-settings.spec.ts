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
import { registerAvailabilityRoutes } from '../../packages/core/src/availability.js';
import { registerAvailabilityWidgetRoutes } from '../../packages/core/src/availability-widget.js';
import { nginxHeaders } from '../helpers/nginx-headers.js';

// C032.1: the availability widget settings in real Chromium against the real
// routes (Muster FORM-01) - open the panel, restyle a level label, watch the
// preview follow, save, manage the revocable widget key and stay axe clean in
// both themes at 1280 and 390 px. Synthetic data only.
const login = 'fictional.widgetsettings@example.invalid';
const password = 'Fictional widget password 123!';

test('widget settings are edited, saved and keyed in Chromium', async ({
  browser,
}) => {
  test.setTimeout(180000);
  const dir = await mkdtemp(join(tmpdir(), 'ak-widget-settings-e2e-'));
  const container = await testDatabase();
  const pool = new Pool({ connectionString: container.getConnectionUri() });
  // A stopping test container can still deliver one last error on an idle
  // connection; that is teardown noise, never a test result.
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
      'Synthetic widget settings E2E',
      'Europe/Berlin',
    );
    await bootstrapPassword(
      pool,
      tenantId,
      login,
      'fictional.widget',
      () => password,
    );
    await registerAuth(app, pool, {
      origin,
      tenantId,
      mode: 'password' as const,
    });
    registerAvailabilityRoutes(app, pool, tenantId);
    registerAvailabilityWidgetRoutes(app, pool, tenantId);

    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(origin);
    await page.getByLabel('E-Mail oder Benutzername').fill('fictional.widget');
    await page.getByLabel('Passwort', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
    await expect(page.getByText(login, { exact: true })).toBeAttached();
    await page
      .getByRole('navigation', { name: 'Hauptnavigation' })
      .getByRole('link', { name: 'Einstellungen', exact: true })
      .click();
    await page
      .getByRole('navigation', { name: 'Einstellungen', exact: true })
      .getByRole('link', { name: 'Verfügbarkeit', exact: true })
      .click();

    // The panel loads the defaults and previews the synthetic sample month.
    const panel = page.getByRole('region', { name: 'Verfügbarkeits-Widget' });
    await expect(panel.getByText('Kalender auf der Website')).toBeVisible();
    // DESIGN-100: the look is folded until it is wanted.
    await expect(panel.getByLabel('Darstellungsart')).toBeHidden();
    await panel.getByText('Aussehen', { exact: true }).click();
    await expect(panel.getByLabel('Darstellungsart')).toHaveValue('month');
    await expect(panel.getByLabel('Text: verfügbar')).toHaveValue(
      'Mehrere Fotoboxen verfügbar',
    );
    await expect(panel.locator('.ak-month-block').first()).toHaveAttribute(
      'aria-label',
      'Januar 2027',
    );
    await expect(
      panel.locator('.ak-month-block').first().locator('.ak-day'),
    ).toHaveCount(31);
    await expect(panel.locator('.ak-legend')).toContainText('Mehrere');
    // No widget key exists yet.
    await expect(panel.getByText('Noch keine Kennung erzeugt.')).toBeVisible();

    // A restyled level label follows into the preview before saving (WK-05).
    await panel.getByLabel('Text: verfügbar').fill('Frei');
    await expect(panel.locator('.ak-legend')).toContainText('Frei');
    // The presentation variant swaps the preview between grid and date field.
    await panel.getByLabel('Darstellungsart').selectOption('compact');
    await expect(panel.locator('.ak-date')).toBeVisible();
    await expect(panel.locator('.ak-month')).toHaveCount(0);
    await panel.getByLabel('Darstellungsart').selectOption('month');
    await expect(panel.locator('.ak-month')).toBeVisible();

    // Saving persists the label and lifts the version.
    await panel.getByRole('button', { name: 'Speichern' }).click();
    await expect(
      panel.getByText('Widget-Einstellungen gespeichert.'),
    ).toBeVisible();
    let rows = await pool.query(
      "SELECT settings->'levels'->'available'->>'label' AS label, version FROM availability_widget_settings WHERE tenant_id=$1",
      [tenantId],
    );
    expect(rows.rows).toEqual([{ label: 'Frei', version: 1 }]);

    // The widget key is a public marker: create, then revoke.
    await panel.getByRole('button', { name: 'Kennung erzeugen' }).click();
    await expect(panel.getByText('Neue Widget-Kennung erzeugt.')).toBeVisible();
    const key = (await panel.locator('.widget-key-value code').textContent())!;
    expect(key).toMatch(/^akw_[a-z0-9]{16}$/);
    rows = await pool.query(
      'SELECT embed_key, embed_key_revoked_at, version FROM availability_widget_settings WHERE tenant_id=$1',
      [tenantId],
    );
    expect(rows.rows).toEqual([
      {
        embed_key: key,
        embed_key_revoked_at: null,
        version: 2,
      },
    ]);
    await panel.getByRole('button', { name: 'Kennung widerrufen' }).click();
    await expect(panel.getByText('Widget-Kennung widerrufen.')).toBeVisible();
    await expect(panel.locator('.widget-key-revoked')).toBeVisible();
    await expect(
      panel.getByRole('button', { name: 'Kennung widerrufen' }),
    ).toBeDisabled();
    rows = await pool.query(
      'SELECT embed_key_revoked_at IS NOT NULL AS revoked, version FROM availability_widget_settings WHERE tenant_id=$1',
      [tenantId],
    );
    expect(rows.rows).toEqual([{ revoked: true, version: 3 }]);

    // Both themes at desktop and mobile width stay accessible and overflow-free.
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
      expect(
        (await new AxeBuilder({ page }).include('#settings').analyze())
          .violations,
      ).toEqual([]);
      expect(await overflow()).toBe(true);
      await page.screenshot({
        path: `tests/test-results/availability-widget-settings-${width}-${theme}.png`,
        fullPage: true,
        animations: 'disabled',
      });
    }
  } finally {
    await context.close();
    await app.close();
    await pool?.end().catch(() => undefined);
    await container?.stop().catch(() => undefined);
    await rm(dir, { recursive: true, force: true });
  }
});
