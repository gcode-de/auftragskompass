import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';

// C031.1: the embeddable availability calendar in a real browser (WK-01,
// WK-05, WK-06, WK-13, WK-14). The snapshot endpoint is stubbed with fixed,
// synthetic data, so the render is deterministic. The stub deliberately carries
// personal-data sentinels the widget must never show (WK-06).
const origin = 'https://fictional-site.example.invalid';
const availabilityOrigin = 'https://fictional-gateway.example.invalid';
const endpoint = availabilityOrigin + '/public/v1/availability';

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

async function openPage(
  page: import('@playwright/test').Page,
  mode: string | null,
  settings?: object | string,
  // C036.1: the degradation tests steer the gateway themselves (offline,
  // delayed, out of order); the default answers with the fixed snapshot.
  gateway?: (route: import('@playwright/test').Route) => Promise<unknown>,
) {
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
    `<ak-availability-calendar data-endpoint="${endpoint}" ` +
    (mode !== null ? `mode="${mode}" ` : '') +
    'inquiry-url="https://fictional-site.example.invalid/anfrage"' +
    (settings
      ? ` data-settings="${(typeof settings === 'string'
          ? settings
          : JSON.stringify(settings)
        ).replace(/"/g, '&quot;')}"`
      : '') +
    '>' +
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
  await page.route(
    availabilityOrigin + '/**',
    gateway ??
      ((route) =>
        route.fulfill({
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': origin },
          body: JSON.stringify(snapshot()),
        })),
  );
  await page.goto(origin);
  await expect(page.locator('ak-availability-calendar')).toBeVisible();
  return errors;
}

test('the month calendar is accessible in both themes and isolates its styles', async ({
  page,
}) => {
  const errors = await openPage(page, 'month', { theme: 'auto' });
  await expect(page.getByText('Dezember 2026')).toBeVisible();
  // WIDGET-02: both months of the stub fit side by side.
  await expect(page.locator('.ak-day')).toHaveCount(62);
  // The legend names all four display levels (WK-05).
  for (const label of [
    'Mehrere Fotoboxen verfügbar',
    'Nur noch eine Fotobox verfügbar',
    'Auf Anfrage',
    'Keine Fotobox verfügbar',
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
    // The calendar changes its number of months one frame after a resize.
    await expect(page.locator('.ak-months')).toHaveAttribute(
      'data-columns',
      page.viewportSize()!.width > 640 ? '2' : '1',
    );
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
  await page.setViewportSize({ width: 390, height: 844 });
  await openPage(page, 'month');
  // Keyboard: arrow keys move the roving day focus.
  await page.locator('.ak-day').first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.ak-day').nth(1)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.ak-day').nth(8)).toBeFocused();
  // Month navigation stays inside the horizon.
  const month = page.getByLabel('Monat wählen');
  await page.locator('.ak-next').click();
  await expect(month).toHaveValue('1');
  await expect(page.locator('.ak-day')).toHaveCount(31);
  await expect(page.locator('.ak-next')).toBeDisabled();
  await month.selectOption({ label: 'Dezember 2026' });
  await expect(page.locator('.ak-prev')).toBeDisabled();
});

test('WIDGET-02: a day explains itself on hover and leads on after a click', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  const errors = await openPage(page, 'month', {
    configuratorUrl: 'https://fictional-site.example.invalid/#konfigurator',
    style: { accent: '#dc1200' },
  });
  const day = page.locator('[data-date="2026-12-04"]');
  const tip = page.locator('.ak-tip');
  await day.hover();
  await expect(tip).toContainText('Keine Fotobox verfügbar');
  // The bubble stays inside the calendar.
  const [bubble, widget] = await Promise.all([
    tip.boundingBox(),
    page.locator('.ak-widget').boundingBox(),
  ]);
  expect(bubble!.x).toBeGreaterThanOrEqual(widget!.x);
  expect(bubble!.x + bubble!.width).toBeLessThanOrEqual(
    widget!.x + widget!.width,
  );
  await day.click();
  await expect(tip).toBeHidden();
  const ask = page.getByRole('link', { name: 'Sonderlösung anfragen' });
  await expect(ask).toBeInViewport({ ratio: 1 });
  await expect(ask).toHaveCSS('background-color', 'rgb(220, 18, 0)');
  await expect(ask).toHaveAttribute('href', /eventDate=2026-12-04/);
  await expect(
    page.getByRole('link', { name: 'Fotobox konfigurieren' }),
  ).toBeVisible();
  await page.screenshot({
    path: 'tests/test-results/availability-widget-chosen.png',
    fullPage: true,
    animations: 'disabled',
  });
  expect(errors).toEqual([]);
});

test('the compact mode answers a chosen date and flags unknown days', async ({
  page,
}) => {
  const errors = await openPage(page, 'compact');
  const input = page.locator('input[type="date"]');
  await expect(input).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Wunschtermin');
  // December 4, 2026 cycles to "booked".
  await input.fill('2026-12-04');
  await expect(page.getByRole('status')).toContainText('Keine Fotobox');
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

// C032.1: the data-settings attribute configures labels and colours in the
// real browser. The level backgrounds derive from the single configured level
// colour via color-mix, so this test proves the derivation actually renders.
const STYLED_SETTINGS = {
  mode: 'month',
  design: 'tiles',
  arrows: { shape: 'triangle', frame: 'circle' },
  levels: {
    available: { label: 'Frei', color: '#166534' },
    one_left: { label: 'Kaum noch frei', color: '#b45309' },
    on_request: { label: 'Auf Anfragen', color: '#1d5191' },
    booked: { label: 'Voll', color: '#b3261e' },
  },
  legend: { visible: true, placement: 'above' },
  style: {
    background: '#ffffff',
    ink: '#191e28',
    surface: '#eef1f5',
    border: '#dce1e8',
    fontFamily: '',
    fontSize: 15,
    radius: 12,
    padding: 16,
  },
};

test('the data-settings attribute configures labels, colours and presentation', async ({
  page,
}) => {
  const errors = await openPage(page, null, STYLED_SETTINGS);
  // The custom labels replace the built-in ones in the legend (WK-05).
  await expect(page.getByText('Frei', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Voll', { exact: true }).first()).toBeVisible();
  await expect(
    page.getByText('Mehrere Fotoboxen verfügbar', { exact: true }),
  ).toHaveCount(0);
  // The day's accessible name uses the configured label too.
  await expect(page.locator('.ak-day').first()).toHaveAttribute(
    'aria-label',
    /Frei/,
  );
  // DESIGN-104: both arrows always show; the settings change their look.
  await expect(page.locator('.ak-prev')).toBeVisible();
  await expect(page.locator('.ak-next')).toHaveCSS('border-radius', '50%');
  await expect(page.getByText('Dezember 2026')).toBeVisible();
  // The legend sits above the grid.
  const order = await page
    .locator('.ak-month')
    .evaluate((element) =>
      Array.from(element.children).map((child) => child.className),
    );
  expect(order.indexOf('ak-legend')).toBeLessThan(order.indexOf('ak-months'));
  // The configured colours land as custom properties and as real paint.
  const swatch = page.locator('.ak-legend-item').nth(3).locator('.ak-swatch');
  await expect(swatch).toHaveCSS('background-color', 'rgb(179, 38, 30)');
  // December 4, 2026 cycles to "booked"; its background is the configured
  // colour mixed into the configured background, not the theme surface. The
  // probe uses the same color-mix derivation, so Chrome serialises both
  // identically - an exact match pins colour, base and the 22% mix.
  const day = page.locator('.ak-day').nth(3);
  const rendered = await day.evaluate((element) => {
    const probe = document.createElement('span');
    probe.style.backgroundColor = 'color-mix(in srgb, #b3261e 22%, #ffffff)';
    document.body.append(probe);
    const value = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { day: getComputedStyle(element).backgroundColor, probe: value };
  });
  expect(rendered.day).toBe(rendered.probe);
  // The mix is visibly different from the plain theme surface.
  expect(rendered.day).not.toBe('rgb(238, 241, 245)');
  // The configured palette must stay accessible too.
  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(axe.violations).toEqual([]);
  await page.screenshot({
    path: 'tests/test-results/availability-widget-styled.png',
    fullPage: true,
    animations: 'disabled',
  });
  expect(errors).toEqual([]);
});

test('every day design stays readable and accessible', async ({ page }) => {
  for (const [design, frame] of [
    ['tiles', 'none'],
    ['solid', 'box'],
    ['dots', 'circle'],
  ] as const)
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await openPage(page, null, {
        theme: 'auto',
        design,
        arrows: { shape: 'arrow', frame },
      });
      const day = page.locator('.ak-day').nth(3);
      await expect(day).toBeVisible();
      expect((await day.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      // A chosen day stands out in every design.
      await day.click();
      const [chosen, other] = await Promise.all(
        [day, page.locator('.ak-day').nth(4)].map((item) =>
          item.evaluate((element) => getComputedStyle(element).borderColor),
        ),
      );
      expect(chosen).not.toBe(other);
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(axe.violations).toEqual([]);
      await page.screenshot({
        path: `tests/test-results/availability-design-${design}-${scheme}.png`,
        fullPage: true,
        animations: 'disabled',
      });
    }
});

test('the data-settings attribute chooses the compact mode and survives junk', async ({
  page,
}) => {
  // Without a mode attribute the settings decide: compact shows a date field.
  await openPage(page, null, { ...STYLED_SETTINGS, mode: 'compact' });
  await expect(page.locator('input[type="date"]')).toBeVisible();
  await expect(page.locator('.ak-month')).toHaveCount(0);

  // A malformed settings blob cannot distort the calendar (WK-14 resilience).
  await openPage(page, null, '{not json');
  await expect(page.locator('.ak-month')).toBeVisible();
  await expect(
    page.getByText('Mehrere Fotoboxen verfügbar', { exact: true }).first(),
  ).toBeVisible();
});

// C036.1: safe degradation while availability is stale (WK-16, NF-19). The
// gateway goes offline or answers late, and the widget must never turn an
// unverifiable stand into a firm promise.

test('offers an alternative when the gateway is offline at load', async ({
  page,
}) => {
  const errors = await openPage(page, null, undefined, (route) =>
    route.fulfill({ status: 503, body: '' }),
  );
  // WK-16: no firm promise without a current stand - the widget says so,
  // offers the retry, and the inquiry stays as the understandable
  // alternative.
  await expect(
    page.getByText('Die Verfügbarkeit konnte nicht geladen werden.'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Erneut laden' }),
  ).toBeVisible();
  await expect(page.locator('.ak-day')).toHaveCount(0);
  await expect(page.locator('.ak-inquiry')).toBeVisible();
  expect(errors).toEqual([]);
});

test('marks the stand as possibly stale when refreshes stop arriving', async ({
  page,
}) => {
  // The fake clock lets the test live through the 60 second window.
  await page.clock.install({ time: new Date('2026-12-22T10:00:00Z') });
  let online = true;
  const errors = await openPage(page, null, undefined, async (route) =>
    online
      ? route.fulfill({
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': origin },
          body: JSON.stringify(snapshot()),
        })
      : route.fulfill({ status: 503, body: '' }),
  );
  await expect(page.locator('.ak-day')).toHaveCount(62);
  await expect(page.locator('.ak-stale')).toHaveCount(0);
  online = false;
  // Two 30 s pulls fail; the second one passes the 60 second window.
  await page.clock.runFor(60_000);
  await expect(page.locator('.ak-stale')).toBeVisible();
  await expect(page.locator('.ak-stale')).toContainText(
    'möglicherweise veraltet',
  );
  // The last stand stays on screen and the inquiry is the alternative.
  await expect(page.locator('.ak-day')).toHaveCount(62);
  await expect(page.locator('.ak-inquiry')).toBeVisible();
  expect(errors).toEqual([]);
});

test('refuses a late snapshot that rolls the version back', async ({
  page,
}) => {
  // The first pull answers slowly with an older stand; the second pull
  // (triggered by the endpoint change) is fast and newer. The slow, older
  // answer lands last and must not win.
  const older = {
    ...snapshot(),
    generatedAt: '2026-11-01T09:00:00.000Z',
    days: Array.from({ length: 30 }, (_, index) => ({
      date: `2026-11-${String(index + 1).padStart(2, '0')}`,
      freeUnits: 0,
      level: 'booked' as Level,
    })),
  };
  const errors = await openPage(page, null, undefined, async (route) => {
    const url = new URL(route.request().url());
    if (!url.searchParams.has('fast')) {
      // The late answer travels for 700 ms - past the newer render.
      await new Promise((resolve) => setTimeout(resolve, 700));
      return route.fulfill({
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': origin },
        body: JSON.stringify(older),
      });
    }
    return route.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': origin },
      body: JSON.stringify(snapshot()),
    });
  });
  // Switch while the slow, older pull is still travelling.
  await page.evaluate((url) => {
    document
      .querySelector('ak-availability-calendar')!
      .setAttribute('data-endpoint', url);
  }, `${endpoint}?fast=1`);
  await expect(page.locator('.ak-month-title').first()).toContainText(
    'Dezember 2026',
  );
  await expect(page.locator('.ak-day')).toHaveCount(62);
  // The delayed, older answer arrives last and must not roll the stand back.
  await page.waitForTimeout(1000);
  await expect(page.locator('.ak-month-title').first()).toContainText(
    'Dezember 2026',
  );
  await expect(page.getByText('November 2026')).toHaveCount(0);
  expect(errors).toEqual([]);
});
