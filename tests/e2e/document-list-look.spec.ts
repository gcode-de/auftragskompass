import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// UI-BKP-05: the document overview in Bookitup's shape with fictional rows -
// document kinds as list rows, the state as a segmented switch, the deadline
// badge in its three tones, the event pill with its status dot and the row
// actions behind a native ⋯ popover.
const row = (
  id: number,
  kind: string,
  number: string,
  extra: Record<string, unknown>,
) => ({
  id: `00000000-0000-4000-8000-00000000000${id}`,
  kind,
  templateId: null,
  eventId: '10000000-0000-4000-8000-000000000001',
  contactId: null,
  number,
  state: 'final',
  issuedAt: '2031-05-02T10:00:00.000Z',
  finalizedAt: '2031-05-02T10:00:00.000Z',
  netMinor: 100000,
  taxMinor: 19000,
  grossMinor: 119000,
  version: 1,
  eventName: 'Fiktive Firmenfeier',
  eventStatus: 'booked',
  offerStatus: null,
  validUntil: null,
  offerExpired: false,
  issuedDate: '2031-05-02',
  pdfAvailable: true,
  dueDate: null,
  paymentState: null,
  openMinor: null,
  overdue: null,
  ...extra,
});
const rows = [
  row(1, 'offer', 'AN-2031-0001', { validUntil: '2031-05-16' }),
  row(2, 'offer', 'AN-2031-0002', {
    validUntil: '2031-05-16',
    offerStatus: 'accepted',
    eventStatus: 'option',
  }),
  row(3, 'invoice', 'RE-2031-0001', {
    dueDate: '2031-05-16',
    paymentState: 'none',
    openMinor: 119000,
    overdue: true,
    eventStatus: 'inquiry',
  }),
  row(4, 'invoice', 'RE-2031-0002', {
    dueDate: '2031-05-16',
    paymentState: 'paid',
    openMinor: 0,
    overdue: false,
  }),
];

async function open(page: Page) {
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/v1/documents') return route.fulfill({ json: rows });
    if (path === '/api/v1/website-inquiries')
      return route.fulfill({
        json: { items: [], total: 0, offset: 0, limit: 25 },
      });
    if (path === '/api/v1/events')
      return route.fulfill({ json: { events: [], timeZone: 'Europe/Berlin' } });
    if (path === '/api/v1/documents/receivables')
      return route.fulfill({
        json: {
          count: 1,
          openMinor: 119000,
          overdueCount: 1,
          overdueMinor: 119000,
        },
      });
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
  await page.goto('/#documents');
}

test('desktop document filters leave room for the table as navigation changes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await open(page);
  const documents = page.getByRole('region', {
    name: 'Dokumente',
    exact: true,
  });
  const filters = documents.getByRole('complementary', {
    name: 'Dokumentfilter',
  });
  const table = documents.getByRole('table');
  async function expectSeparateColumns() {
    await expect(table).toBeVisible();
    const column = (await filters.boundingBox())!;
    const results = (await table.boundingBox())!;
    expect(results.x).toBeGreaterThanOrEqual(column.x + column.width);
  }
  await expectSeparateColumns();
  await page.getByRole('button', { name: 'Navigation ausklappen' }).click();
  await expectSeparateColumns();
  await page.getByRole('link', { name: 'Events', exact: true }).first().click();
  await expect(filters).toBeHidden();
  await page
    .getByRole('link', { name: 'Dokumente', exact: true })
    .first()
    .click();
  await expectSeparateColumns();
  await page.getByRole('button', { name: 'Navigation einklappen' }).click();
  await expectSeparateColumns();
});

test('switching between documents and mail reapplies the active workspace inset', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await open(page);

  const workspace = page.locator('.workspace');
  const documents = page.getByRole('region', {
    name: 'Dokumente',
    exact: true,
  });
  const filters = documents.getByRole('complementary', {
    name: 'Dokumentfilter',
  });
  const table = documents.getByRole('table');
  const inbox = page.getByRole('region', { name: 'Postfach', exact: true });
  const toolbar = page.locator('.workspace-toolbar');
  const follow = async (name: string) =>
    page.getByRole('link', { name, exact: true }).first().click();

  async function expectDocumentInset() {
    await expect(workspace).toHaveCSS('padding-inline-start', '274px');
    await expect(table).toBeVisible();
    const column = (await filters.boundingBox())!;
    const results = (await table.boundingBox())!;
    expect(results.x).toBeGreaterThanOrEqual(column.x + column.width);
  }

  await expectDocumentInset();
  // POLISH-01: nothing sits above the toolbar, so it draws no top rule.
  await expect(toolbar).toHaveCSS('border-top-width', '0px');
  await follow('Mails');
  await expect(inbox).toBeVisible();
  await expect(workspace).toHaveCSS('padding-inline-start', '0px');
  const mailLeft = (await toolbar.boundingBox())!.x;
  await expect(filters).toBeHidden();

  await follow('Dokumente');
  await expectDocumentInset();
  await follow('Kontakte');
  await follow('Dokumente');
  await expectDocumentInset();
  await follow('Kontakte');
  await follow('Mails');
  await expect(inbox).toBeVisible();
  await expect(workspace).toHaveCSS('padding-inline-start', '0px');
  expect((await toolbar.boundingBox())!.x).toBe(mailLeft);
});

test('the document overview reads like Bookitup in both themes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await open(page);
  const documents = page.getByRole('region', {
    name: 'Dokumente',
    exact: true,
  });
  await expect(documents.getByText('Angebot AN-2031-0001')).toBeVisible();
  // UI-BKP-08: the filters stand as the full-height column beside the rail;
  // the page title stays visible in the top bar.
  const column = (await documents
    .getByRole('complementary', { name: 'Dokumentfilter' })
    .boundingBox())!;
  expect(column.x).toBe(60);
  expect(column.y).toBe(0);
  await expect(
    page.getByRole('heading', { level: 1, name: /Dokumente/ }),
  ).toBeVisible();
  // UI-BKP-10: the document name opens it in its event's Dateien.
  const opener = documents.getByRole('link', { name: 'Angebot AN-2031-0001' });
  expect(
    new URL((await opener.getAttribute('href'))!, page.url()).searchParams.get(
      'doc',
    ),
  ).toBe('00000000-0000-4000-8000-000000000001');
  const kinds = documents.getByRole('group', { name: 'Dokumentart' });
  await expect(
    kinds.getByRole('button', { name: 'Alle Arten' }),
  ).toHaveAttribute('aria-pressed', 'true');
  const badge = (name: string) =>
    documents.getByRole('row').filter({ hasText: name }).locator('.files-due');
  await expect(badge('Angebot AN-2031-0001')).toHaveText(
    'Gültig bis 16.05.2031',
  );
  await expect(badge('Angebot AN-2031-0002')).toHaveAttribute(
    'data-tone',
    'ok',
  );
  await expect(badge('Rechnung RE-2031-0001')).toHaveAttribute(
    'data-tone',
    'late',
  );
  // The pill dot takes the event status colour.
  const dot = await documents
    .getByRole('row')
    .filter({ hasText: 'Rechnung RE-2031-0001' })
    .locator('.files-event-pill')
    .evaluate((el) => getComputedStyle(el, '::before').backgroundColor);
  expect(dot).toBe('rgb(29, 81, 145)');
  // The ⋯ menu opens in the top layer under its toggle and closes on Escape.
  const toggle = documents.getByRole('button', {
    name: 'Weitere Aktionen: Rechnung RE-2031-0002',
  });
  await toggle.click();
  const pdf = documents.getByRole('link', {
    name: 'Rechnung RE-2031-0002 als PDF öffnen',
  });
  await expect(pdf).toBeVisible();
  const [menuBox, toggleBox] = [
    (await pdf.locator('..').boundingBox())!,
    (await toggle.boundingBox())!,
  ];
  expect(menuBox.y).toBeGreaterThanOrEqual(toggleBox.y + toggleBox.height - 1);
  expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(
    toggleBox.x + toggleBox.width + 1,
  );
  await page.keyboard.press('Escape');
  await expect(pdf).toBeHidden();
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
      path: test.info().outputPath(`document-list-1440-${theme}.png`),
      fullPage: true,
    });
  }
  // A kind row and a state segment write the filter into the request.
  await kinds.getByRole('button', { name: 'Rechnung', exact: true }).click();
  await expect(
    kinds.getByRole('button', { name: 'Rechnung', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(() => new URL(page.url()).search)
    .toContain('df_kind=invoice');
  const state = documents.getByRole('group', { name: 'Status' });
  await state.getByRole('button', { name: 'Entwurf' }).click();
  await expect(state.getByRole('button', { name: 'Entwurf' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.setViewportSize({ width: 390, height: 900 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test('document rows stay readable without horizontal scrolling from 320 to 1440px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await open(page);
  const documents = page.getByRole('region', {
    name: 'Dokumente',
    exact: true,
  });
  const shell = documents.locator('.files-table-shell');
  await shell.waitFor({ state: 'visible' });
  const lineCount = (locator: ReturnType<typeof page.locator>) =>
    locator.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return new Set(Array.from(range.getClientRects(), (rect) => rect.top))
        .size;
    });
  for (const width of [1440, 1280, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(shell).toBeVisible();
    expect(
      await shell.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      ),
      `document table should fit at ${width}px`,
    ).toBe(true);
    for (const locator of [
      documents.locator('.numeric').first(),
      documents.getByText('RE-2031-0001', { exact: true }),
      documents.locator('tbody time').first(),
      documents.locator('.files-state[data-tone="late"]').last(),
    ]) {
      expect(
        await lineCount(locator),
        `text should stay on one line at ${width}px`,
      ).toBe(1);
    }
    if (width === 1440) {
      expect(
        await lineCount(documents.getByRole('columnheader', { name: 'Kunde' })),
      ).toBe(1);
    }
    if (width === 390 || width === 320) {
      await page.screenshot({
        path: test.info().outputPath(`document-list-${width}.png`),
        fullPage: true,
      });
    }
  }

  await page.setViewportSize({ width: 390, height: 900 });
  const toggle = documents.getByRole('button', {
    name: 'Weitere Aktionen: Rechnung RE-2031-0002',
  });
  if ((await page.locator('html').getAttribute('data-theme')) !== 'dark')
    await page.getByRole('button', { name: /modus aktivieren/i }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await toggle.focus();
  await page.keyboard.press('Enter');
  const pdf = documents.getByRole('link', {
    name: 'Rechnung RE-2031-0002 als PDF öffnen',
  });
  await expect(pdf).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(pdf).toBeHidden();
  await expect(toggle).toBeFocused();
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
    ).violations,
  ).toEqual([]);
});

test('workspace tools stay together while phone search opens below them', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await open(page);
  const toolbar = page.locator('.workspace-toolbar');
  const search = toolbar.getByRole('button', { name: 'Suche öffnen' });
  const input = toolbar.getByRole('searchbox', { name: 'Globale Suche' });
  for (const name of ['Dokumente', 'Aufgaben', 'Einstellungen']) {
    if (name === 'Einstellungen') await page.goto('/#settings');
    if (name === 'Aufgaben') await page.goto('/#tasks');
    const title = toolbar.getByRole('heading', { name: new RegExp(name) });
    await expect(title).toBeVisible();
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.screenshot({
        path: test.info().outputPath(`toolbar-${name}-${width}.png`),
      });
      const targets = await toolbar
        .locator(
          '.menu-trigger,.search-shortcut,.mail-bell-toggle,.theme-toggle',
        )
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getBoundingClientRect().toJSON()),
        );
      expect(targets).toHaveLength(4);
      for (const rect of targets) {
        expect(rect.width).toBeGreaterThanOrEqual(44);
        expect(rect.height).toBeGreaterThanOrEqual(44);
        expect(rect.y + rect.height / 2).toBeCloseTo(
          targets[0].y + targets[0].height / 2,
          0,
        );
      }
      const heading = (await title.boundingBox())!;
      expect(heading.height).toBeLessThanOrEqual(
        name === 'Einstellungen' ? 64 : 44,
      );
      expect(
        await title.evaluate((node) => node.scrollWidth - node.clientWidth),
      ).toBeLessThanOrEqual(1);
      expect(heading.x + heading.width).toBeLessThanOrEqual(targets[1].x);
      await search.click();
      await expect(input).toBeFocused();
      expect((await input.boundingBox())!.y).toBeGreaterThanOrEqual(
        targets[0].bottom,
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.keyboard.press('Escape');
      await expect(search).toBeFocused();
    }
  }
});

test('settings finder matches tasks from a compact phone and desktop', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.goto('/#settings-products');
  const nav = page.getByRole('navigation', {
    name: 'Einstellungen',
    exact: true,
  });
  await expect(nav).toBeVisible();
  await page.screenshot({ path: 'tests/test-results/settings-start.png' });
  const trigger = nav.getByRole('button', { name: 'Einstellungen suchen' });
  await expect(trigger).toBeVisible({ timeout: 2000 });
  const finder = page.getByRole('dialog', { name: 'Einstellungen suchen' });
  const search = finder.getByRole('searchbox');
  for (const width of [390, 320, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    if (width < 400) {
      expect((await trigger.boundingBox())!.height).toBeLessThanOrEqual(48);
      expect((await nav.boundingBox())!.height).toBeLessThan(110);
    }
    await trigger.press('Enter');
    await expect(search).toBeFocused();
    await expect(search).toHaveValue('');
    await expect(finder.getByRole('link')).toHaveCount(19);
    await search.fill('logo');
    const result = finder.getByRole('link', { name: /Dokument-Layout/ });
    await expect(result).toHaveAttribute(
      'href',
      // DESIGN-67: the goal hit aims at the layout heading.
      '#settings-document-layout?ziel=document-layout',
    );
    await expect(finder.getByRole('link')).toHaveCount(1);
    expect(
      await finder.evaluate((node) => node.scrollWidth - node.clientWidth),
    ).toBeLessThanOrEqual(1);
    await page.screenshot({
      path: test.info().outputPath(`settings-search-${width}.png`),
    });
    await page.keyboard.press('Escape');
    await expect(finder).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(page).toHaveURL(/#settings-products$/);
  }
  await trigger.click();
  await search.fill('Produkte');
  await finder.getByRole('link', { name: /Produkte/ }).click();
  await expect(finder).toBeHidden();
  await trigger.click();
  await search.fill('smtp');
  await expect(finder.getByRole('link', { name: /E-Mail/ })).toBeVisible();
  expect(
    (await new AxeBuilder({ page }).include('dialog[open]').analyze())
      .violations,
  ).toEqual([]);
  await search.press('Enter');
  await expect(page).toHaveURL(/#settings-mail$/);
  await expect(finder).toBeHidden();
});

test('settings finder aims goal headings and returns on the back step (DESIGN-67)', async ({
  page,
}) => {
  await open(page);
  await page.goto('/#settings');
  await page.getByRole('button', { name: 'Einstellungen suchen' }).click();
  const finder = page.getByRole('dialog', { name: 'Einstellungen suchen' });
  const search = finder.getByRole('searchbox');
  // A clicked goal aims at its heading and focuses it.
  await search.fill('Signatur');
  await finder.getByRole('link', { name: /Signaturen/ }).click();
  await expect(page).toHaveURL(/#settings-mail\?ziel=mail-signatures/);
  await expect(page.locator('#mail-signatures')).toBeFocused();
  await expect(
    page.getByRole('heading', { name: 'E-Mail-Signaturen' }),
  ).toBeVisible();
  // Enter submits the single goal result from the keyboard.
  await page.getByRole('button', { name: 'Einstellungen suchen' }).click();
  await search.fill('Steuersatz');
  await search.press('Enter');
  await expect(page).toHaveURL(/#settings-vat\?ziel=vat-settings/);
  await expect(page.locator('#vat-settings')).toBeFocused();
  // The browser back step returns to the previous aim.
  await page.goBack();
  await expect(page).toHaveURL(/#settings-mail\?ziel=mail-signatures/);
  await expect(page.locator('#mail-signatures')).toBeFocused();
  // A direct address aims at the goal without opening the finder.
  await page.goto('/#settings-templates?ziel=document-deadlines-title');
  await expect(page.getByRole('heading', { name: 'Fristen' })).toBeFocused();
});
