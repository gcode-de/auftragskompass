import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// UI-BKP-02: the event list in Bookitup's shape with fictional events in
// every status - month bands, shadowed cards with a status bar, the row menu
// and the booking-status multi-select that starts without cancelled and
// unavailable events.
const statuses = [
  { code: 'inquiry', label: 'Anfrage' },
  { code: 'option', label: 'Option' },
  { code: 'booked', label: 'Gebucht' },
  { code: 'unavailable', label: 'Nicht verfügbar' },
  { code: 'cancelled', label: 'Abgesagt' },
];
const event = (
  id: number,
  name: string,
  status: string,
  eventDate: string,
  venue: string,
) => ({
  id: `00000000-0000-4000-8000-00000000000${id}`,
  version: 1,
  name,
  status,
  eventDate,
  startsAt: null,
  endsAt: null,
  timeZone: 'Europe/Berlin',
  eventTypeId: null,
  packageId: null,
  locationId: null,
  venue,
  venueOverride: true,
  primaryContactId: null,
  additionalContactIds: [],
  source: '',
  description: '',
  notesHtml: '',
});
const events = [
  {
    ...event(1, 'Fiktive Firmenfeier', 'booked', '2031-12-07', 'Fiktivhalle'),
    startsAt: '2031-12-07T16:00:00Z',
    endsAt: '2031-12-07T21:00:00Z',
    primaryContactId: '00000000-0000-4000-8000-000000000010',
    resources: {
      assigned: 1,
      booked: 1,
      hold: 0,
      conflict: false,
      units: [
        {
          unitId: '00000000-0000-4000-8000-000000000011',
          code: 'F1',
          name: 'Fiktivbox',
          ordinal: 1,
          state: 'booked',
          stale: false,
          unitEnabled: true,
          resourceState: 'active',
          resourceBlocked: false,
          conflict: false,
        },
      ],
    },
  },
  {
    ...event(2, 'Fiktive Hochzeit', 'inquiry', '2031-12-11', 'Musterhof'),
    source: 'Website: Fiktive Anfrage',
  },
  event(3, 'Fiktiver Winterball', 'option', '2031-12-12', ''),
  event(4, 'Fiktiv abgesagt', 'cancelled', '2031-12-20', 'Testsaal'),
  event(5, 'Fiktiv belegt', 'unavailable', '2032-02-20', ''),
  event(6, 'Fiktives Sommerfest', 'booked', '2032-07-02', 'Beispielort'),
];

async function open(page: Page, contactName = 'Fiktiver Firmenkontakt') {
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/v1/events')
      return route.fulfill({
        json: {
          events,
          timeZone: 'Europe/Berlin',
          filterCounts: { undated: 0, inquiries: 1 },
        },
      });
    if (path === '/api/v1/contacts')
      return route.fulfill({
        json: [{ id: events[0]!.primaryContactId, name: contactName }],
      });
    if (path === '/api/v1/statuses') return route.fulfill({ json: statuses });
    return route.fulfill({ json: [] });
  });
  await page.route('**/auth/**', (route) =>
    route.fulfill({ status: 503, json: {} }),
  );
  await page.route('**/auth/me', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'x-auth-mode': 'password' },
      json: { email: 'fictional@example.invalid', csrfToken: 'synthetic' },
    }),
  );
  await page.goto('/#events');
}

test('the event list reads like Bookitup in both themes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await open(page);
  const list = page.getByRole('region', { name: 'Events', exact: true });
  await expect(list.getByText('Fiktive Firmenfeier')).toBeVisible();
  // Cancelled and unavailable events stay out until chosen.
  await expect(list.getByText('Fiktiv abgesagt')).toHaveCount(0);
  await expect(list.getByText('Fiktiv belegt')).toHaveCount(0);
  // UI-BKP-08: a 60px rail, then the full-height context column with the
  // page title and the plus; the top bar keeps the h1 only for screen readers.
  const rail = (await page.locator('.desktop-sidebar').boundingBox())!;
  expect(rail.width).toBe(60);
  const column = page.getByRole('complementary', { name: 'Eventfilter' });
  const columnBox = (await column.boundingBox())!;
  expect(columnBox.x).toBe(rail.width);
  expect(columnBox.y).toBe(0);
  expect(columnBox.height).toBe(1000);
  await expect(column.locator('.context-title')).toHaveText('Events');
  await expect(
    column.getByRole('button', { name: 'Event anlegen' }),
  ).toBeVisible();
  expect(
    await page
      .getByRole('heading', { level: 1 })
      .evaluate((el) => el.getBoundingClientRect().width),
  ).toBeLessThanOrEqual(1);
  const card = list.locator('.event-card').first();
  const month = list.locator('.event-month').first();
  const next = month.locator('.event-card').nth(1);
  await expect(card).toHaveCSS('box-shadow', 'none');
  expect(
    await month.evaluate((el) => parseFloat(getComputedStyle(el).borderRadius)),
  ).toBeGreaterThanOrEqual(12);
  async function checkAgenda() {
    const first = (await card.boundingBox())!;
    const second = (await next.boundingBox())!;
    expect(second.y).toBeCloseTo(first.y + first.height, 0);
    const status = card.locator('.event-status');
    expect(
      await status.evaluate((el) => getComputedStyle(el).backgroundColor),
    ).not.toBe('rgba(0, 0, 0, 0)');
  }
  // The card shows no action icons; the actions sit behind the row menu.
  await expect(card.getByRole('button')).toHaveCount(1);
  const menuToggle = card.getByLabel('Weitere Aktionen: Fiktive Firmenfeier');
  await menuToggle.focus();
  await page.keyboard.press('Enter');
  const duplicate = card.getByRole('button', {
    name: 'Event duplizieren: Fiktive Firmenfeier',
  });
  await expect(duplicate).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(duplicate).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(duplicate).toHaveCount(0);
  await expect(menuToggle).toBeFocused();
  for (const theme of ['light', 'dark'] as const) {
    if ((await page.locator('html').getAttribute('data-theme')) !== theme)
      await page.getByRole('button', { name: /modus aktivieren/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
      ).violations,
    ).toEqual([]);
    await page.screenshot({
      path: test.info().outputPath(`event-list-1440-${theme}.png`),
      fullPage: true,
    });
    await checkAgenda();
    const origin = list.locator('.event-source-quiet');
    expect((await origin.boundingBox())!.width).toBeLessThan(100);
    const time = card.locator('.event-time');
    await expect(time).toHaveText('17:00–22:00 Uhr');
    await expect(card.locator('.event-resources')).toContainText('Fiktivbox');
    await expect(card.locator('.event-contact')).toContainText(
      'Fiktiver Firmenkontakt',
    );
    const title = (await card.locator('.event-title').boundingBox())!;
    const start = (await time.boundingBox())!;
    expect(start.x + start.width).toBeLessThan(title.x);
    const rightColumn = (await card.locator('.event-meta').boundingBox())!;
    expect(rightColumn.x).toBeGreaterThan(title.x + title.width);
    for (const meta of await list.locator('.event-meta').all()) {
      const box = (await meta.boundingBox())!;
      expect(box.x).toBeCloseTo(rightColumn.x, 0);
      expect(
        await meta.evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1);
    }
    for (const width of [1280, 1024]) {
      await page.setViewportSize({ width, height: 768 });
      await page.screenshot({
        path: test.info().outputPath(`filters-${width}-${theme}.png`),
      });
      const choices = column.locator('.status-choice');
      await expect(choices).toHaveCount(5);
      for (const choice of await choices.all()) {
        const box = (await choice.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.y + box.height).toBeLessThanOrEqual(768);
      }
      expect(
        await column.evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBe(0);
    }
    for (const width of [320, 390, 768]) {
      await page.setViewportSize({ width, height: 900 });
      await page.screenshot({
        path: test.info().outputPath(`event-list-${width}-${theme}.png`),
        fullPage: true,
      });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      const responsiveCard = list.locator('.event-card').first();
      expect((await responsiveCard.boundingBox())?.y).toBeLessThan(275);
      await checkAgenda();
      const date = (await card.locator('.event-date-day').boundingBox())!;
      const hour = (await card.locator('.event-time').boundingBox())!;
      expect(
        Math.abs(date.x + date.width / 2 - hour.x - hour.width / 2),
      ).toBeLessThan(3);
      expect(hour.y).toBeGreaterThan(date.y);
      const menuBox = await responsiveCard
        .locator('.row-menu-toggle')
        .boundingBox();
      expect(menuBox?.width).toBeGreaterThanOrEqual(44);
      expect(menuBox?.height).toBeGreaterThanOrEqual(44);
    }
    await page.setViewportSize({ width: 390, height: 900 });
    const phoneCard = list.locator('.event-card').first();
    const [cardBox, titleBox, menuBox] = await Promise.all([
      phoneCard.boundingBox(),
      phoneCard.locator('.event-title').boundingBox(),
      phoneCard.locator('.row-menu-toggle').boundingBox(),
    ]);
    expect(cardBox?.y).toBeLessThan(275);
    expect(
      Math.abs(
        menuBox!.y + menuBox!.height / 2 - titleBox!.y - titleBox!.height / 2,
      ),
    ).toBeLessThan(36);
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
  // Choosing "Abgesagt" adds the cancelled event; the choice is in the URL.
  const status = page.getByRole('group', { name: 'Buchungsstatus' });
  const cancelled = status.getByRole('button', { name: 'Abgesagt' });
  await cancelled.press('Space');
  await expect(cancelled).toHaveAttribute('aria-pressed', 'true');
  await expect(list.getByText('Fiktiv abgesagt')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('status-focus.png') });
  await expect(cancelled).toBeFocused({ timeout: 1500 });
  await page.keyboard.press('Shift+Tab');
  await expect(
    status.getByRole('button', { name: 'Nicht verfügbar' }),
  ).toBeFocused();
  expect(new URL(page.url()).searchParams.get('statuses')).toBe(
    'inquiry,option,booked,cancelled',
  );
  // Turning a default status off hides its events.
  await status.getByRole('button', { name: 'Gebucht' }).click();
  await expect(list.getByText('Fiktive Firmenfeier')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 900 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: test.info().outputPath('event-list-390.png'),
    fullPage: true,
  });
});

test('global search is labelled on desktop and compact on phones', async ({
  page,
}) => {
  await open(page);
  const trigger = page.getByRole('button', { name: 'Suche öffnen' });
  const input = page.getByRole('searchbox', { name: 'Globale Suche' });
  await expect(trigger).toBeVisible();
  await expect(trigger.getByText('Suche', { exact: true })).toBeVisible();
  await expect(trigger.locator('kbd')).toBeVisible();
  const menu = page.getByLabel('Weitere Aktionen: Fiktive Firmenfeier');
  await menu.click();
  await page.keyboard.press('Control+k');
  await expect(input).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  await expect(input).toBeFocused();
  await input.fill('Fiktive Hochzeit');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(trigger.locator('kbd')).toBeHidden();
    await expect(trigger).toHaveCSS('width', '44px');
    await trigger.click();
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('Fiktive Hochzeit');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.getByRole('button', { name: 'Suche schließen' }).click();
  }
});

test('desktop filters keep keyboard focus and restore applied fields from history', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 768 });
  await open(page);
  const filters = page.getByRole('complementary', { name: 'Eventfilter' });
  const search = filters.getByLabel('Events suchen', { exact: true });
  const reset = filters.getByRole('button', {
    name: 'Eventfilter zurücksetzen',
  });
  await search.fill('Fiktive Hochzeit');
  // DESIGN-91 (UX-Review Nr. 43): the column has no submit button - Enter in
  // a field applies the typed search.
  await search.press('Enter');
  await expect(page).toHaveURL(/q=Fiktive\+Hochzeit/);
  await reset.press('Enter');
  await expect(search).toHaveValue('');
  // The reset leaves with the last filter (DESIGN-101).
  await expect(reset).toHaveCount(0);
  await expect(search).toBeFocused();
  await page.goBack();
  await expect(search).toHaveValue('Fiktive Hochzeit');
  const next = filters.getByRole('button', { name: 'Nächster Monat' });
  await next.press('Space');
  await expect(next).toHaveAttribute('aria-pressed', 'true');
  await expect(next).toBeFocused();
  await filters.getByText('Mehr Filter', { exact: true }).click();
  const chronological = filters.getByRole('radio', { name: 'Chronologisch' });
  await chronological.press('ArrowDown');
  const undated = filters.getByRole('radio', { name: /Ohne Datum/ });
  await expect(undated).toBeChecked();
  await expect(undated).toBeFocused();
  await expect(next).toHaveAttribute('aria-pressed', 'false');
});

test('new event keeps its main controls in reach on small screens', async ({
  page,
}) => {
  await open(page);
  const trigger = page.getByRole('button', {
    name: 'Event anlegen',
    exact: true,
  });
  const dialog = page.getByRole('dialog', { name: 'Neues Event' });
  for (const theme of ['light', 'dark']) {
    if ((await page.locator('html').getAttribute('data-theme')) !== theme)
      await page.getByRole('button', { name: /modus aktivieren/i }).click();
    for (const [width, height] of [
      [1280, 720],
      [390, 680],
      [320, 568],
    ] as const) {
      await page.setViewportSize({ width, height });
      await trigger.click();
      await expect(dialog.getByLabel('Eventdatum')).toBeFocused();
      await page.screenshot({
        path: test.info().outputPath(`new-event-${width}-${theme}.png`),
      });
      expect
        .soft(await dialog.evaluate((el) => el.scrollHeight - el.clientHeight))
        .toBeLessThanOrEqual(1);
      expect(
        await dialog.evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1);
      const save = dialog.getByRole('button', { name: 'Event speichern' });
      await expect(save).toBeInViewport({ ratio: 1 });
      for (const control of [
        save,
        dialog.getByLabel('Kunde suchen'),
        dialog.getByRole('combobox', { name: 'Eventart' }),
        dialog.getByRole('button', { name: 'Dialog schließen' }),
      ])
        expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(
          44,
        );
      const advanced = dialog.locator('summary').first();
      await expect(advanced).toHaveCSS('display', 'list-item', {
        timeout: 1000,
      });
      await advanced.press('Enter');
      await expect(
        dialog.getByLabel('Eventname', { exact: true }),
      ).toBeVisible();
      await advanced.press('Enter');
      if (width === 320)
        expect(
          (
            await new AxeBuilder({ page })
              .include('.event-create-dialog')
              .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
              .analyze()
          ).violations,
        ).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
    }
  }
});

test('long contact names stay inside event cards across layout changes', async ({
  page,
}) => {
  const contactName = 'FiktiverKontakt'.repeat(7);
  await open(page, contactName);
  const card = page.locator('.event-card').first();
  const contact = card.locator('.event-contact');
  await expect(contact).toHaveText(contactName);
  for (const width of [1440, 1280, 1024, 900, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const meta = card.locator('.event-meta');
    const box = (await meta.boundingBox())!;
    const actions = (await card.locator('.row-menu-toggle').boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(actions.x + 1);
    expect(
      await meta.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
    if (width <= 390) {
      const place = (await card.locator('.event-place').boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(place.y + place.height);
    }
  }
});

test('mobile agenda combines inquiry and upcoming views without opening filters', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await open(page);
  await expect(page.getByText('Fiktive Hochzeit')).toBeVisible();
  const bar = page.locator('.event-filter-access');
  const inquiry = bar.getByRole('button', { name: /^Anfragen/ });
  const upcoming = bar.getByRole('button', { name: 'Ab heute' });
  await page.screenshot({
    path: test.info().outputPath('quick-views.png'),
    fullPage: true,
  });
  await expect(inquiry).toBeVisible({ timeout: 1500 });
  await inquiry.press('Space');
  await expect(inquiry).toHaveAttribute('aria-pressed', 'true');
  await expect(inquiry).toBeFocused();
  await expect(page).toHaveURL(/statuses=inquiry/);
  await expect(page.getByText('Fiktive Firmenfeier')).toHaveCount(0);
  await upcoming.click();
  await expect(page).toHaveURL(/from=\d{4}-\d{2}-\d{2}/);
  await expect(inquiry).toHaveAttribute('aria-pressed', 'true');
  await expect(upcoming).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 900 });
    for (const button of await bar.getByRole('button').all()) {
      const box = (await button.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    const positions = await bar.getByRole('button').evaluateAll((buttons) =>
      buttons.map((button) => ({
        top: button.getBoundingClientRect().top,
        overflow: button.scrollWidth - button.clientWidth,
      })),
    );
    expect(new Set(positions.map(({ top }) => top)).size).toBe(1);
    expect(positions.every(({ overflow }) => overflow <= 1)).toBe(true);
    await page.screenshot({
      path: test.info().outputPath('quick-active-' + width + '.png'),
    });
  }
  await bar.getByRole('button', { name: /^Filter/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Mehr Filter', { exact: true }).click();
  await dialog.getByRole('button', { name: /^Anfragen/ }).click();
  await page.keyboard.press('Escape');
  await expect(inquiry).toHaveAttribute('aria-pressed', 'true');
  await upcoming.click();
  await expect(page).not.toHaveURL(/from=/);
  await page.goBack();
  await expect(upcoming).toHaveAttribute('aria-pressed', 'true');
  await inquiry.click();
  await expect(page).not.toHaveURL(/statuses=/);
  await expect(upcoming).toHaveAttribute('aria-pressed', 'true');
  await bar.getByRole('button', { name: 'Zurücksetzen' }).click();
  await expect(upcoming).toHaveAttribute('aria-pressed', 'false');
});

test('applied criteria can be read and removed individually from the agenda', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.goto(
    '/?q=Fiktiv&statuses=booked&from=2031-12-01&to=2032-12-31#events',
  );
  await expect(page.getByText('Fiktive Firmenfeier')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('criteria.png') });
  const group = page.getByRole('group', { name: 'Aktive Eventfilter' });
  await expect(group).toBeVisible({ timeout: 1500 });
  await expect(group.getByRole('button')).toHaveCount(3);
  await expect(group).toContainText('Gebucht');
  await expect(group).toContainText('01.12.2031');
  await expect(group).toContainText('31.12.2032');
  await group.getByRole('button', { name: /Fiktiv/ }).press('Enter');
  await expect(group.getByRole('button', { name: /01.12.2031/ })).toBeFocused();
  await expect(page).not.toHaveURL(/q=/);
  await expect(page).toHaveURL(/statuses=booked/);
  await expect(page).toHaveURL(/to=2032-12-31/);
  await page.goBack();
  await expect(group).toContainText('Fiktiv');
  await group.getByRole('button', { name: /Gebucht/ }).click();
  await expect(page).not.toHaveURL(/statuses=/);
  await group.getByRole('button', { name: /01.12.2031/ }).click();
  await expect(page).not.toHaveURL(/from=|to=/);
  await expect(page).toHaveURL(/q=Fiktiv/);
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/?q=' + 'Fiktiv'.repeat(16) + '&status=inquiry#events');
  await expect(group.getByRole('button')).toHaveCount(1);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(group.getByRole('button')).toHaveCount(2);
  await group.getByRole('button', { name: /Anfrage/ }).click();
  await expect(page).not.toHaveURL(/status=/);
});

test('nothing scrolls over the top bar on narrow frames', async ({ page }) => {
  for (const width of [390, 768]) {
    await page.setViewportSize({ width, height: 500 });
    await open(page);
    for (const route of [
      'events',
      'calendar',
      'contacts',
      'resources',
      'documents',
      'tasks',
      'postfach',
      'settings',
    ]) {
      await page.goto('/#' + route);
      await expect(page.locator('.workspace')).toHaveAttribute(
        'data-route',
        route,
      );
      // Every point of the bar belongs to the bar at each scroll position.
      const over = await page.evaluate(async () => {
        const found = new Set<string>();
        const end = document.documentElement.scrollHeight - window.innerHeight;
        for (let y = 0; y <= Math.min(end, 400); y += 20) {
          window.scrollTo(0, y);
          await new Promise((done) => requestAnimationFrame(done));
          const bar = document.querySelector('.workspace-toolbar')!;
          const box = bar.getBoundingClientRect();
          for (let x = box.left + 5; x < box.right; x += 15)
            for (let top = box.top + 5; top < box.bottom; top += 10) {
              const hit = document.elementFromPoint(x, top);
              if (hit && !bar.contains(hit))
                found.add(hit.tagName + '.' + hit.className);
            }
        }
        return [...found];
      });
      expect(over, `${route} at ${width}px`).toEqual([]);
    }
  }
});
