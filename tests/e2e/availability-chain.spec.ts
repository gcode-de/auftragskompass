import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { testDatabase, type TestDatabase } from './test-database.js';
import { migrate } from '../../packages/core/src/identity.js';
import { bootstrapAccess } from '../../packages/core/src/access.js';
import { migrateGateway } from '../../packages/core/src/gateway-operations.js';
import { createInquiryGateway } from '../../packages/core/src/inquiry-gateway.js';
import { availabilitySnapshot } from '../../packages/core/src/availability.js';
import {
  availabilityWidgetPublication,
  availabilityWidgetSettingsDrafts,
} from '../../packages/core/src/availability-widget.js';
import {
  deliverAvailabilityPush,
  enqueueAvailabilityPush,
} from '../../packages/core/src/availability-outbox.js';
import type { GatewayKey } from '../../packages/core/src/gateway-message.js';

// AVAIL-01 to AVAIL-06 together: a booking in the core changes the calendar on
// a fictional website, and a chosen day arrives in the inquiry form there.
// Database, gateway and both widgets are real; only the network is routed.
const site = 'https://fictional-site.example.invalid',
  gatewayOrigin = 'https://fictional-gateway.example.invalid',
  tenantId = randomUUID(),
  embedKey = 'akw_0123456789abcdef',
  seconds = Math.floor(Date.now() / 1000);
const requestKey: GatewayKey = {
  id: 'fictional-request',
  tenantId,
  direction: 'core-to-gateway',
  secret: Buffer.alloc(32, 91),
  notBefore: seconds - 3600,
  expiresAt: seconds + 7200,
};
const responseKey: GatewayKey = {
  ...requestKey,
  id: 'fictional-response',
  direction: 'gateway-to-core',
  secret: Buffer.alloc(32, 92),
};
const databases: TestDatabase[] = [],
  pools: Pool[] = [];
let core: Pool, gateway: Awaited<ReturnType<typeof createInquiryGateway>>;
const realFetch = globalThis.fetch;

test.setTimeout(120000);
test.use({ locale: 'de-DE' });
test.beforeAll(async () => {
  for (let index = 0; index < 2; index++) {
    const database = await testDatabase();
    const pool = new Pool({ connectionString: database.getConnectionUri() });
    pool.on('error', () => undefined);
    databases.push(database);
    pools.push(pool);
  }
  core = pools[0]!;
  await migrate(core);
  await bootstrapAccess(
    core,
    tenantId,
    'fictional.chain@example.invalid',
    'Fictional tenant',
    'Europe/Berlin',
  );
  await migrateGateway(pools[1]!);
  gateway = await createInquiryGateway({
    pool: pools[1]!,
    storage: {
      tenantId,
      keys: [{ id: 'fictional-storage', secret: Buffer.alloc(32, 93) }],
      activeKeyId: 'fictional-storage',
      retentionHours: 24,
      maxStored: 100,
    },
    syncKeys: [requestKey, responseKey],
    responseKeyId: responseKey.id,
    allowedOrigins: [site],
  });
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const result = await gateway.inject({
      method: 'POST',
      url: new URL(url).pathname,
      headers: { 'content-type': 'application/json' },
      payload: String(init.body),
    });
    return new Response(result.body, {
      status: result.statusCode,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
});
test.afterAll(async () => {
  globalThis.fetch = realFetch;
  await gateway?.close();
  for (const pool of pools) await pool.end().catch(() => undefined);
  for (const database of databases)
    await database.stop().catch(() => undefined);
});

async function synchronize() {
  await enqueueAvailabilityPush(
    core,
    tenantId,
    await availabilitySnapshot(core, tenantId),
    await availabilityWidgetPublication(core, tenantId),
  );
  expect(
    await deliverAvailabilityPush(core, tenantId, {
      origin: gatewayOrigin,
      requestKey,
      responseKeys: [responseKey],
    }),
  ).toEqual({ delivered: 1, failed: 0 });
}

test('a booking reaches the website and a chosen day reaches the inquiry', async ({
  page,
}) => {
  await core.query(
    `INSERT INTO availability_widget_settings (tenant_id, settings, embed_key)
     VALUES ($1, $2::jsonb, $3)`,
    [
      tenantId,
      JSON.stringify({
        ...availabilityWidgetSettingsDrafts,
        levels: {
          ...availabilityWidgetSettingsDrafts.levels,
          available: { label: 'Noch frei', color: '#166534' },
        },
        inquiryUrl: site + '/anfrage#formular',
        allowedDomains: ['fictional-site.example.invalid'],
      }),
      embedKey,
    ],
  );
  await synchronize();

  await page.route(site + '/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const html = (body: string) =>
      route.fulfill({
        contentType: 'text/html',
        body:
          '<!doctype html><html lang="de"><head><meta charset="utf-8">' +
          '<title>Fictional site</title></head><body>' +
          body +
          '</body></html>',
      });
    // Exactly the embed code of the settings panel.
    if (path === '/')
      return html(
        `<ak-availability-calendar data-embed-key="${embedKey}" ` +
          `data-endpoint="${gatewayOrigin}/api/v1/public/availability"></ak-availability-calendar>` +
          '<script type="module" src="/availability-widget.js"></script>',
      );
    // AVAIL-08: calendar and form together, under any address.
    if (path === '/hochzeit')
      return html(
        `<ak-availability-calendar data-embed-key="${embedKey}" ` +
          `data-endpoint="${gatewayOrigin}/api/v1/public/availability"></ak-availability-calendar>` +
          '<script type="module" src="/availability-widget.js"></script>' +
          '<div style="height:1500px"></div>' +
          '<div id="formular"></div><script type="module">' +
          'import { mountInquiryForm } from "/inquiry-widget.js";' +
          `mountInquiryForm(document.getElementById("formular"), { gatewayOrigin: "${gatewayOrigin}" });` +
          '</script>',
      );
    if (path === '/anfrage')
      return html(
        '<div id="formular"></div><script type="module">' +
          'import { mountInquiryForm } from "/inquiry-widget.js";' +
          `mountInquiryForm(document.getElementById("formular"), { gatewayOrigin: "${gatewayOrigin}" });` +
          '</script>',
      );
    const file = {
      '/availability-widget.js':
        'apps/availability-widget/dist/availability-widget.js',
      '/inquiry-widget.js': 'apps/widget/dist/inquiry-widget.js',
      '/inquiry-widget.css': 'apps/widget/dist/inquiry-widget.css',
    }[path];
    if (!file) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({
      contentType: path.endsWith('.css') ? 'text/css' : 'text/javascript',
      body: await readFile(file),
    });
  });
  await page.route(gatewayOrigin + '/**', async (route) => {
    const url = new URL(route.request().url());
    const answer = await gateway.inject({
      url: url.pathname + url.search,
      headers: { origin: site },
    });
    await route.fulfill({
      status: answer.statusCode,
      headers: answer.headers as Record<string, string>,
      body: answer.body,
    });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(site + '/');
  const legend = page.locator('.ak-legend');
  await expect(legend).toContainText('Noch frei');
  await page.locator('.ak-next').click();
  const day = page.locator('.ak-day').nth(14);
  await expect(day).toHaveAttribute('data-level', 'available');
  const date = (await day.getAttribute('data-date'))!;

  // Two bookings without any assigned box fill both seeded photo boxes.
  await core.query(
    `INSERT INTO events(tenant_id,id,name,status,source,event_date,time_zone,description,notes_html)
     SELECT $1, gen_random_uuid(), 'Fictional booking', 'booked', '', $2, 'Europe/Berlin', '', ''
       FROM generate_series(1, 2)`,
    [tenantId, date],
  );
  await synchronize();
  await page.reload();
  await page.locator('.ak-next').click();
  await expect(day).toHaveAttribute('data-level', 'booked');

  // Keyboard and pointer lead to the same place; the free neighbour is asked.
  const free = page.locator('.ak-day[data-level="available"]').last();
  const wanted = (await free.getAttribute('data-date'))!;
  await free.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.ak-result')).toContainText('Noch frei');
  await page.screenshot({
    path: 'tests/test-results/availability-chain-390.png',
    fullPage: true,
  });
  await page.getByRole('link', { name: 'Für diesen Tag anfragen' }).click();
  await expect(page).toHaveURL(`${site}/anfrage?eventDate=${wanted}#formular`);
  await expect(page.locator('input[name="eventDate"]')).toHaveValue(wanted);

  // The same embed code jumps to the form when the page has one.
  await page.goto(site + '/hochzeit');
  await expect(page.locator('input[name="eventDate"]')).toBeAttached();
  await page.locator('.ak-next').click();
  await page.locator('.ak-day[data-level="available"]').last().click();
  await page.getByRole('link', { name: 'Für diesen Tag anfragen' }).click();
  await expect(page).toHaveURL(site + '/hochzeit');
  await expect(page.locator('input[name="eventDate"]')).toHaveValue(wanted);
  await expect(page.locator('#formular')).toBeInViewport();

  // Revoking the key closes the calendar for every embedding.
  await core.query(
    'UPDATE availability_widget_settings SET embed_key_revoked_at = now()',
  );
  await synchronize();
  await page.goto(site + '/');
  await expect(page.locator('.ak-error')).toBeVisible();
  await expect(page.locator('.ak-day')).toHaveCount(0);
});
