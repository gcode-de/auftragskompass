import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';

// C031.1: the embeddable availability calendar in a real browser (WK-01,
// WK-05, WK-06, WK-13, WK-14). The snapshot endpoint is stubbed with fixed,
// synthetic data, so the render is deterministic. The stub deliberately carries
// personal-data sentinels the widget must never show (WK-06).
const origin = 'https://fictional-site.example.invalid';
const availabilityOrigin = 'https://fictional-gateway.example.invalid';
const endpoint = availabilityOrigin + '/api/v1/public/availability';

type Level = 'available' | 'one_left' | 'on_request' | 'booked';
const CYCLE: Level[] = ['available', 'one_left', 'on_request', 'booked'];

function snapshot() {
  const days: Array<{
    date: string;
    freeUnits: number;
    level: Level;
    note: string;
  }> = [];
  for (const [month, count] of [
    ['2026-12', 31],
    ['2027-01', 31],
  ] as const)
    for (let day = 1; day <= count; day++) {
      const level = CYCLE[(day - 1) % 4]!;
      days.push({
        date: `${month}-${String(day).padStart(2, '0')}`,
        freeUnits: level === 'available' ? 3 : level === 'one_left' ? 1 : 0,
        level,
        note: 'Geheimnotiz',
      });
    }
  return {
    generatedAt: '2026-12-01T09:00:00.000Z',
    timeZone: 'Europe/Berlin',
    horizonDays: 62,
    customerName: 'Fiktionaler Kunde',
    days,
  };
}

test.use({ locale: 'de-DE' });
test.setTimeout(120000);

async function openPage(page: import('@playwright/test').Page, mode: string) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // Hostile page CSS proves the shadow root isolates the widget: the page's
  // button/a/input rules must not reach the calendar's own controls.
  const html =
    '<!doctype html><html lang="de"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Fictional Verfügbarkeit</title><style>body{margin:0;background:#e8eee9}' +
    'main{max-width:56rem;margin:auto;padding:1rem}' +
    'button,a,input{font-size:2px!important;background:red!important;color:red!important}</style>' +
    '</head><body><main aria-label="Fotobox-Verfügbarkeit">' +
    `<ak-availability-calendar data-endpoint="${endpoint}" mode="${mode}" ` +
    'inquiry-url="https://fictional-site.example.invalid/anfrage">' +
    '</ak-availability-calendar></main>' +
    '<script type="module" src="/availability-widget.js"></script></body></html>';
  await page.route(origin + '/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/')
      return route.fulfill({ contentType: 'text/html', body: html });
    if (path === '/availability-widget.js')
      return route.fulfill({
        contentType: 'application/javascript',
        body: await readFile(
          'apps/availability-widget/dist/availability-widget.js',
        ),
      });
    return route.fulfill({ status: 404, body: '' });
  });
  await page.route(availabilityOrigin + '/**', (route) =>
    route.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': origin },
      body: JSON.stringify(snapshot()),
    }),
  );
  await page.goto(origin);
  await expect(page.locator('ak-availability-calendar')).toBeVisible();
  return errors;
}

test('the month calendar is accessible in both themes and isolates its styles', async ({
  page,
}) => {
  const errors = await openPage(page, 'month');
  await expect(page.getByText('Dezember 2026')).toBeVisible();
  await expect(page.locator('.ak-day')).toHaveCount(31);
  // The legend names all four display levels (WK-05).
  for (const label of [
    'Verfügbar',
    'Nur noch eine Fotobox verfügbar',
    'Auf Anfrage',
    'Ausgebucht',
  ])
    await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
  // WK-06: the personal-data sentinels in the stub are never rendered.
  await expect(page.getByText('Fiktionaler Kunde')).toHaveCount(0);
  await expect(page.getByText('Geheimnotiz')).toHaveCount(0);
  // Style isolation: the page's red 2px button rules stay outside the shadow.
  const day = page.locator('.ak-day').first();
  await expect(day).not.toHaveCSS('background-color', 'rgb(255, 0, 0)');
  await expect(day).not.toHaveCSS('font-size', '2px');

  async function inspect(name: string) {
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(result.violations).toEqual([]);
    await page.screenshot({
      path: `tests/test-results/availability-widget-${name}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme });
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await inspect(`${theme}-${width}`);
    }
  }
  expect(errors).toEqual([]);
});

test('the month calendar navigates months and moves focus by keyboard', async ({
  page,
}) => {
  await openPage(page, 'month');
  // Keyboard: arrow keys move the roving day focus.
  await page.locator('.ak-day').first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.ak-day').nth(1)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.ak-day').nth(8)).toBeFocused();
  // Month navigation stays inside the horizon.
  await page.locator('.ak-next').click();
  await expect(page.getByText('Januar 2027')).toBeVisible();
  await expect(page.locator('.ak-day')).toHaveCount(31);
  await page.locator('.ak-prev').click();
  await expect(page.getByText('Dezember 2026')).toBeVisible();
});

test('the compact mode answers a chosen date and flags unknown days', async ({
  page,
}) => {
  const errors = await openPage(page, 'compact');
  const input = page.locator('input[type="date"]');
  await expect(input).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Wähle ein Datum');
  // December 4, 2026 cycles to "booked".
  await input.fill('2026-12-04');
  await expect(page.getByRole('status')).toContainText('Ausgebucht');
  // A day outside the snapshot says so instead of guessing.
  await input.fill('2027-06-01');
  await expect(page.getByRole('status')).toContainText('keine Angabe');
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(result.violations).toEqual([]);
  await page.screenshot({
    path: 'tests/test-results/availability-widget-compact.png',
    fullPage: true,
    animations: 'disabled',
  });
  expect(errors).toEqual([]);
});
