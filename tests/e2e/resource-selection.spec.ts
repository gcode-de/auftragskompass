import { expect, test } from '@playwright/test';

const id = '11111111-1111-4111-8111-111111111111';
const event = {
  id,
  version: 3,
  name: 'Fiktive Sommerfeier',
  status: 'option',
  eventDate: '2031-07-12',
  startsAt: '2031-07-12T16:00:00.000Z',
  endsAt: '2031-07-12T22:00:00.000Z',
  timeZone: 'Europe/Berlin',
  eventTypeId: null,
  packageId: null,
  locationId: null,
  venue: null,
  venueOverride: false,
  primaryContactId: null,
  additionalContactIds: [],
  source: 'Fiktiv',
  description: '',
  notesHtml: '',
  cancellationReasonId: null,
};
const units = [1, 2, 3, 4].map((n) => ({
  unitId: 'unit-' + n,
  resourceId: 'demo',
  name: 'Fiktive Box',
  code: 'BOX',
  category: 'Fotobox',
  ordinal: n,
  selected: false,
  periodSource: 'event',
  baseStart: event.startsAt,
  baseEnd: event.endsAt,
  beforeDays: 0,
  afterDays: 1,
  startsAt: event.startsAt,
  endsAt: '2031-07-13T22:00:00.000Z',
  available: n !== 3,
  reason: null,
  conflicts: [],
}));

test.use({ hasTouch: true });

for (const width of [320, 390, 1280]) {
  test(`resource selection remains usable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route('**/api/**', (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith('/availability')) {
        const unit = url.searchParams.get('unitId');
        return route.fulfill({
          json: unit ? units.filter((u) => u.unitId === unit) : units,
        });
      }
      if (url.pathname === '/api/v1/events/' + id)
        return route.fulfill({
          json: {
            event,
            contacts: [],
            location: null,
            eventType: null,
            package: null,
            activities: [],
          },
        });
      if (url.pathname === '/api/v1/events')
        return route.fulfill({
          json: { events: [event], timeZone: event.timeZone },
        });
      return route.fulfill({ json: [] });
    });
    await page.route('**/auth/**', (route) =>
      route.fulfill({ status: 503, json: {} }),
    );
    await page.route('**/auth/me', (route) =>
      route.fulfill({
        headers: { 'x-auth-mode': 'password' },
        json: { email: 'fictional@example.invalid', csrfToken: 'synthetic' },
      }),
    );
    await page.goto('/#event-' + id);
    await expect(
      page.getByRole('heading', { name: 'Event: Fiktive Sommerfeier' }),
    ).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Bereiche des Events' })
      .getByRole('button', { name: 'Ressourcen', exact: true })
      .click();
    const rows = page.locator('.resource-assign-unit');
    await expect(rows).toHaveCount(4);
    await rows
      .first()
      .evaluate((el) =>
        el.scrollIntoView({ block: 'start', behavior: 'instant' }),
      );
    await expect(
      rows.nth(2).getByText('Belegt oder zeitweise gesperrt.'),
    ).toBeVisible();
    const save = page.getByRole('button', { name: 'Zuweisung speichern' });
    if (process.env.AK_RESOURCE_SCREENSHOTS && width <= 390) {
      await rows
        .first()
        .evaluate((el) =>
          el.scrollIntoView({ block: 'start', behavior: 'instant' }),
        );
      await page.screenshot({ path: `/tmp/ak-resource-${width}.png` });
    }
    const hitSave = async () => {
      await expect(save).toBeInViewport();
      await expect
        .poll(() =>
          save.evaluate((el) => {
            const rect = el.getBoundingClientRect();
            const target = document.elementFromPoint(
              rect.x + rect.width / 2,
              rect.y + rect.height / 2,
            );
            return target === el || el.contains(target);
          }),
        )
        .toBe(true);
    };
    await hitSave();
    const check = rows.first().getByRole('checkbox');
    await check.tap();
    await expect(check).toBeChecked();
    await check.tap();
    await expect(check).not.toBeChecked();
    await check.focus();
    await page.keyboard.press('Space');
    await expect(check).toBeChecked();
    await expect(page.getByText('1 ausgewählt')).toBeVisible();
    await expect(
      page.locator('.resource-assign-state[data-state=stale]'),
    ).toHaveCount(0);
    const callback = page.getByLabel('Wiedervorlage anlegen');
    await callback.check();
    await expect(page.getByLabel('Wiedervorlage am')).toHaveValue('');
    await expect(page.getByLabel('Kontaktweg')).toHaveValue('');
    await page.getByLabel('Wiedervorlage am').fill('2031-07-10');
    await page.getByLabel('Kontaktweg').selectOption('phone');
    await page
      .getByText('Die Wiedervorlage ändert die Belegung und ihre Frist nicht.')
      .scrollIntoViewIfNeeded();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    if (process.env.AK_RESOURCE_SCREENSHOTS) {
      await page.screenshot({ path: `/tmp/ak-callback-${width}.png` });
    }
    await callback.uncheck();
    const summary = rows.first().locator('summary');
    await summary.focus();
    await page.keyboard.press('Enter');
    await rows
      .first()
      .getByLabel('Zeitraum: Fiktive Box · Einheit 1')
      .selectOption('manual');
    await expect(
      page.locator('.resource-assign-state[data-state=stale]'),
    ).toHaveCount(1);
    await expect(
      rows.first().getByRole('button', { name: /Verfügbarkeit prüfen/ }),
    ).toBeVisible();
    await rows
      .last()
      .evaluate((el) =>
        el.scrollIntoView({ block: 'center', behavior: 'instant' }),
      );
    await hitSave();
    await save.scrollIntoViewIfNeeded();
    const bounds = await save.boundingBox();
    expect(bounds!.height).toBeGreaterThanOrEqual(44);
    const dock = page.getByRole('navigation', { name: 'Bereiche des Events' });
    if (width <= 600) {
      const nav = await dock.boundingBox();
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(nav!.y);
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await expect
      .poll(async () => (await summary.boundingBox())?.height)
      .toBeGreaterThanOrEqual(44);
    await save.focus();
    await expect(save).toBeFocused();
  });
}
