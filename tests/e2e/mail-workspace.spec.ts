import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('the mailbox has its own main navigation and returns from the mobile reader', async ({
  page,
}, info) => {
  const id = '77777777-7777-4777-8777-777777777777';
  await page.route('**/api/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/events')
      return route.fulfill({ json: { events: [], timeZone: 'Europe/Berlin' } });
    if (url.pathname === '/api/v1/website-inquiries')
      return route.fulfill({
        json: { items: [], total: 0, offset: 0, limit: 25 },
      });
    if (
      url.pathname === '/api/v1/mail/messages' &&
      url.searchParams.get('folder') === 'sent'
    ) {
      return route.fulfill({
        json: [
          {
            id,
            direction: 'out',
            sendState: 'sent',
            subject: 'Fiktives Angebot',
            to: 'fictional@example.invalid',
            createdAt: '2030-07-12T14:30:00Z',
            sentAt: '2030-07-12T14:32:00Z',
          },
        ],
      });
    }
    // MAIL-UI-01: incoming rows with contact, event, open dot and clip.
    if (
      url.pathname === '/api/v1/mail/messages' &&
      url.searchParams.get('folder') === 'inbox'
    ) {
      const row = (n: number, extra: Record<string, unknown>) => ({
        id: '00000000-0000-4000-8000-00000000000' + n,
        direction: 'in',
        sendState: 'none',
        editState: 'done',
        subject: 'Fiktive Nachricht ' + n,
        from: 'absender' + n + '@example.invalid',
        to: 'info@example.invalid',
        createdAt: '2030-07-1' + n + 'T09:15:00Z',
        sentAt: null,
        hasAttachments: false,
        ...extra,
      });
      return route.fulfill({
        json: [
          row(3, {
            editState: 'open',
            subject: 'Rückfrage zur Fotobox am Samstag',
            contactName: 'Fiktive Kundin',
            eventName: 'Fiktive Hochzeit',
            eventDate: '2030-08-02',
            hasAttachments: true,
          }),
          row(2, { editState: 'open', subject: 'Anfrage Firmenfeier' }),
          row(1, {
            subject: 'Danke für den schönen Abend',
            contactName: 'Fiktiver Kunde mit sehr langem Namen GmbH & Co. KG',
            eventName: 'Fiktives Sommerfest',
            eventDate: '2030-07-01',
          }),
        ],
      });
    }
    if (url.pathname.startsWith('/api/v1/mail/messages/00000000-')) {
      expect(route.request().method()).toBe('GET');
      return route.fulfill({
        json: {
          bodyText: 'Fiktiver Eingang ' + url.pathname.slice(-1),
          cc: '',
        },
      });
    }
    if (url.pathname === '/api/v1/mail/messages/' + id)
      return route.fulfill({
        json: { bodyText: 'Hallo, hier ist das fiktive Angebot.', cc: '' },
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
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#events');
  await page
    .getByRole('navigation', { name: 'Hauptnavigation' })
    .getByRole('link', { name: 'Mails', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: /Unerledigt: Fiktive Kundin/ }),
  ).toBeVisible();
  await page
    .locator('.mail-workspace-list')
    .screenshot({ path: info.outputPath('postfach-liste.png') });
  await page.getByRole('button', { name: 'Gesendet', exact: true }).click();
  const mail = page.getByRole('button', { name: /Fiktives Angebot/ });
  await mail.click();
  await expect(
    page.getByText('Hallo, hier ist das fiktive Angebot.'),
  ).toBeVisible();
  const folders = page.getByRole('combobox', { name: 'Mailordner auswählen' });
  await expect(folders).toBeHidden();
  await page.screenshot({ path: info.outputPath('postfach-desktop.png') });
  // DESIGN-111: list and mail share one sheet as high as the window.
  await page.getByRole('button', { name: 'Posteingang', exact: true }).click();
  await page
    .getByRole('button', { name: /Unerledigt: Fiktive Kundin/ })
    .click();
  await expect(page.getByText('Fiktiver Eingang 3')).toBeVisible();
  const list = (await page.locator('.mail-workspace-list').boundingBox())!;
  const sheet = (await page.locator('.mail-workspace-reader').boundingBox())!;
  expect(sheet.x).toBeGreaterThanOrEqual(list.x + list.width - 1);
  expect(sheet.height).toBeCloseTo(list.height, 0);
  expect(sheet.y + sheet.height).toBeLessThanOrEqual(900);
  await expect(
    page.getByRole('button', { name: 'Antworten', exact: true }),
  ).toBeInViewport({ ratio: 1 });
  const tick = page.getByRole('button', { name: 'Mail abhaken' }).first();
  const target = (await tick.boundingBox())!;
  expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44);
  expect(
    (
      await new AxeBuilder({ page })
        .include('.mail-workspace')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.getByRole('button', { name: 'Gesendet', exact: true }).click();
  await mail.click();
  await expect(
    page.getByText('Hallo, hier ist das fiktive Angebot.'),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(mail).toBeHidden();
  await page.screenshot({ path: info.outputPath('postfach-mobil.png') });
  const back = page.getByRole('button', { name: 'Zurück', exact: true });
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const body = page.getByText('Hallo, hier ist das fiktive Angebot.');
    expect((await body.boundingBox())!.y).toBeLessThan(430);
    // DESIGN-111: an open mail has the phone to itself.
    await expect(folders).toBeHidden();
    await expect(
      page.getByRole('button', { name: 'Neue Mail', exact: true }),
    ).toBeHidden();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  expect(
    (
      await new AxeBuilder({ page })
        .include('.mail-workspace')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
    ).violations,
  ).toEqual([]);
  // MAIL-UI-02: in the reader's action row the button is a flex item, so
  // inline-flex computes as flex; icon and label stay in one row either way.
  await expect(back).toHaveCSS('display', /flex$/);
  await expect(back.locator('svg')).toHaveAttribute('aria-hidden', 'true');
  await back.click();
  await expect(mail).toBeVisible();
  await expect(mail).toBeFocused();
  await expect(folders).toHaveValue('Gesendet');
  expect((await folders.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await folders.focus();
  await page.keyboard.type('po');
  await expect(folders).toHaveValue('Posteingang');
  await expect(
    page.getByRole('button', { name: /Unerledigt: Fiktive Kundin/ }),
  ).toBeVisible();
  await page.screenshot({ path: info.outputPath('postfach-eingang-320.png') });
  const first = page.getByRole('button', {
    name: /Unerledigt: Fiktive Kundin/,
  });
  await first.click();
  const reader = page.getByRole('article', { name: 'Gewählte Mail' });
  await expect(reader.getByText('Fiktiver Eingang 3')).toBeVisible();
  await page.screenshot({ path: info.outputPath('read-mobile.png') });
  const messageBody = reader.getByText('Fiktiver Eingang 3');
  expect((await messageBody.boundingBox())!.y).toBeLessThan(430);
  for (const name of [
    'Antworten',
    'Erledigt',
    'Event zuweisen',
    'In den Papierkorb',
    'Event daraus erstellen',
    'Kontakt anlegen',
  ]) {
    const action = reader.getByRole('button', { name, exact: true });
    const box = (await action.boundingBox())!;
    expect(box.y).toBeGreaterThan((await messageBody.boundingBox())!.y);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  expect(
    (
      await new AxeBuilder({ page })
        .include('.mail-workspace-reader')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
    ).violations,
  ).toEqual([]);
  const previous = reader.getByRole('button', { name: 'Vorherige Mail' });
  const next = reader.getByRole('button', { name: 'Nächste Mail' });
  await expect(previous).toBeDisabled({ timeout: 1500 });
  await expect(reader.getByText('1 von 3')).toBeVisible();
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const backBox = (await back.boundingBox())!;
    expect((await next.boundingBox())!.y).toBeCloseTo(backBox.y, 0);
    for (const action of [previous, next]) {
      const box = (await action.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 320, height: 844 });
  await next.click();
  await expect(reader.getByText('Fiktiver Eingang 2')).toBeVisible();
  await next.press('Enter');
  await expect(reader.getByText('Fiktiver Eingang 1')).toBeVisible();
  await expect(next).toBeDisabled();
  await previous.click();
  await expect(reader.getByText('2 von 3')).toBeVisible();
  await back.click();
  await expect(
    page.getByRole('button', { name: /Anfrage Firmenfeier/ }),
  ).toBeFocused();
  await expect(first).toBeVisible();
});

// IMAP-03a: an unassigned incoming mail, its suggestion and "Event zuweisen" in
// Chromium - axe clean and without horizontal scroll at 320 and 1280.
test('an unassigned mail is placed at an event through the assign dialog', async ({
  page,
}, info) => {
  const id = '88888888-8888-4888-8888-888888888888';
  const assigned: unknown[] = [];
  await page.route('**/api/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/mail/event-choices')
      return route.fulfill({
        json: {
          total: 2,
          events: [
            {
              id: '55555555-5555-4555-8555-555555555555',
              name: 'Fiktive Hochzeit',
              status: 'option',
              stateId: null,
              eventDate: '2030-07-01',
              locationName: 'Fiktiver Saal Nord',
              contactName: 'Fiktive Person',
            },
            {
              id: '99999999-9999-4999-8999-999999999999',
              name: 'Fiktive Sommerfeier mit einem recht langen Namen',
              status: 'booked',
              stateId: null,
              eventDate: '2030-09-01',
              locationName: 'Fiktiver Saal Süd',
              contactName: 'Fiktive Person',
            },
          ],
        },
      });
    if (url.pathname === '/api/v1/events')
      return route.fulfill({ json: { events: [], timeZone: 'Europe/Berlin' } });
    if (url.pathname === '/api/v1/website-inquiries')
      return route.fulfill({
        json: { items: [], total: 0, offset: 0, limit: 25 },
      });
    if (url.pathname === `/api/v1/mail/messages/${id}/assign`) {
      assigned.push(route.request().postDataJSON());
      return route.fulfill({ status: 204 });
    }
    if (url.pathname === '/api/v1/mail/messages/' + id)
      return route.fulfill({
        json: { bodyText: 'Fiktive Rückfrage zum Termin.', cc: '' },
      });
    if (
      url.pathname === '/api/v1/mail/messages' &&
      url.searchParams.get('unassigned') === 'true' &&
      !assigned.length
    )
      return route.fulfill({
        json: [
          {
            id,
            direction: 'in',
            sendState: 'none',
            subject: 'AW: Fiktive Anfrage',
            from: 'kunde@example.invalid',
            to: 'info@example.invalid',
            createdAt: '2030-06-15T10:00:00Z',
            sentAt: null,
            eventId: null,
            contactId: '66666666-6666-4666-8666-666666666666',
            suggestedEventId: '55555555-5555-4555-8555-555555555555',
            suggestedEventName: 'Fiktive Hochzeit',
          },
        ],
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
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/#postfach');
  await page.getByRole('button', { name: 'Ohne Eventbezug' }).click();
  await page.getByRole('button', { name: /AW: Fiktive Anfrage/ }).click();
  await expect(
    page.getByRole('button', { name: /Fiktive Hochzeit.*Zuweisen/ }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Anderes Event suchen' }).click();
  const dialog = page.getByRole('dialog', { name: 'Event zuweisen' });
  await expect(dialog.getByLabel('Event suchen')).toHaveValue(
    'kunde@example.invalid',
  );
  const choice = dialog.getByRole('button', { name: /Fiktive Sommerfeier/ });
  await expect(choice).toBeVisible();
  const results = await new AxeBuilder({ page })
    .include('dialog.event-assign-dialog')
    .analyze();
  expect(results.violations).toEqual([]);
  for (const width of [1280, 320] as const) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await dialog.evaluate(
        (element) => element.scrollWidth - element.clientWidth,
      ),
    ).toBe(0);
    await dialog.screenshot({
      path: info.outputPath(`event-assign-${width}.png`),
    });
  }
  await choice.click();
  await expect(page.getByText('Mail dem Event zugewiesen.')).toBeVisible();
  expect(assigned).toEqual([
    { eventId: '99999999-9999-4999-8999-999999999999' },
  ]);
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole('heading', { name: 'AW: Fiktive Anfrage' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Antworten' })).toBeVisible();
  await page.getByRole('button', { name: 'Zurück' }).click();
  await expect(page.getByText('Keine Mails in diesem Ordner.')).toBeVisible();
});

// IMAP-04: the toolbar bell - count, menu, axe and a 320px toolbar without
// horizontal scrolling.
test('the bell lists open mails and leads to the event', async ({
  page,
}, info) => {
  await page.route('**/api/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/mail/open-inbound')
      return route.fulfill({
        json: {
          count: 3,
          items: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              subject: 'AW: Fiktive Anfrage mit einem recht langen Betreff',
              from: 'kunde@example.invalid',
              createdAt: '2030-06-15T10:00:00Z',
              eventId: '22222222-2222-4222-8222-222222222222',
            },
          ],
        },
      });
    if (url.pathname === '/api/v1/events')
      return route.fulfill({ json: { events: [], timeZone: 'Europe/Berlin' } });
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
  for (const width of [1280, 320] as const) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/#events');
    const bell = page.getByRole('button', { name: '3 unerledigte Mails' });
    await expect(bell).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
    await bell.click();
    const entry = page.getByRole('link', { name: /AW: Fiktive Anfrage/ });
    await expect(entry).toBeVisible();
    const results = await new AxeBuilder({ page })
      .include('.mail-bell')
      .analyze();
    expect(results.violations).toEqual([]);
    await page.screenshot({ path: info.outputPath(`mail-bell-${width}.png`) });
    await entry.click();
    await expect(page).toHaveURL(
      /#event-22222222-2222-4222-8222-222222222222$/,
    );
    await expect(entry).toBeHidden();
  }
});

test('website inquiries expose linked events and receipt times before expansion', async ({
  page,
}, info) => {
  const eventId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const receivedAt = '2030-07-12T10:00:00Z';
  await page.route('**/auth/me', (route) =>
    route.fulfill({
      headers: { 'x-auth-mode': 'password' },
      json: { email: 'fictional@example.invalid', csrfToken: 'synthetic' },
    }),
  );
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/v1/events')
      return route.fulfill({ json: { events: [], timeZone: 'Europe/Berlin' } });
    if (path === '/api/v1/website-inquiries')
      return route.fulfill({
        json: {
          items: [
            'Fiktive Hochzeit',
            'Fiktive Sommerfeier',
            'Fiktiv' + 'x'.repeat(65),
          ].map((value, index) => ({
            id: 'synthetic-' + index,
            eventId: index === 0 ? eventId : null,
            original: {
              formId: 'fiktiv',
              formVersion: 1,
              receivedAt,
              privacyNotice: 'Fiktiver Hinweis',
              privacyUrl: 'https://example.invalid/privacy',
              fields: [
                { label: 'Anlass', value },
                { label: 'Ort', value: 'Musterstadt' },
                { label: 'Nachricht', value: 'Ist die Fotobox noch frei?' },
              ],
            },
          })),
          total: 3,
          limit: 25,
          offset: 0,
        },
      });
    return route.fulfill({ json: [] });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#postfach');
  await page
    .getByRole('combobox', { name: 'Mailordner auswählen' })
    .selectOption('Anfragen');
  const list = page.locator('.website-inbox-mail');
  const summary = list.locator('summary').first();
  const link = list.getByRole('link', { name: 'Zum Event' });
  await expect(summary).toBeVisible();
  for (const width of [390, 320, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.screenshot({ path: info.outputPath(`anfragen-${width}.png`) });
    await expect(summary.locator('time')).toHaveAttribute(
      'datetime',
      receivedAt,
    );
    await expect(link).toHaveAttribute('href', '#event-' + eventId);
    await expect(link).toBeVisible();
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const action = (await link.boundingBox())!;
    const label = (await summary.boundingBox())!;
    expect(label.x + label.width).toBeLessThanOrEqual(action.x);
    const second = list.locator('summary').nth(1);
    const before = (await second.boundingBox())!;
    await summary.focus();
    await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    const message = list.getByText('Ist die Fotobox noch frei?').first();
    await expect(message).toBeVisible();
    if (width === 1440) {
      await page.screenshot({ path: info.outputPath('inquiry-open.png') });
      const detail = (await message.boundingBox())!;
      expect(detail.x).toBeGreaterThan(action.x + action.width);
      expect((await second.boundingBox())!.y).toBeCloseTo(before.y, 0);
      await second.press('Enter');
      await expect(list.locator('dd:visible').first()).toHaveText(
        'Fiktive Sommerfeier',
      );
      await expect(summary).toBeVisible();
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(list.locator('dd:visible').first()).toHaveText(
        'Fiktive Sommerfeier',
      );
      expect(
        (await list.locator('dd:visible').first().boundingBox())!.y,
      ).toBeGreaterThan((await second.boundingBox())!.y);
      await second.press('Enter');
      await page.setViewportSize({ width, height: 844 });
      await summary.press('Enter');
      await expect(message).toBeVisible();
    } else {
      expect((await second.boundingBox())!.y).toBeGreaterThan(before.y);
    }
    expect((await link.boundingBox())!.y).toBeCloseTo(action.y, 0);
    expect(
      await list.evaluate((node) => node.scrollWidth - node.clientWidth),
    ).toBe(0);
    await page.keyboard.press('Enter');
    await expect(message).toBeHidden();
  }
  expect(
    (await new AxeBuilder({ page }).include('.website-inbox-mail').analyze())
      .violations,
  ).toEqual([]);
});

test('mailbox drafts keep writing and delivery together', async ({ page }) => {
  await page.route('**/api/**', (route) =>
    route.fulfill({
      json: route.request().url().includes('/events')
        ? { events: [], timeZone: 'Europe/Berlin' }
        : [],
    }),
  );
  await page.route('**/auth/me', (route) =>
    route.fulfill({
      headers: { 'x-auth-mode': 'password' },
      json: { email: 'fictional@example.invalid', csrfToken: 'synthetic' },
    }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#postfach');
  await page.getByRole('button', { name: 'Neue Mail', exact: true }).click();
  const draft = page.getByRole('article', { name: 'Gewählte Mail' });
  await draft.getByLabel('Empfänger').fill('fest@example.invalid');
  await draft.getByLabel('Betreff').fill('Sommerfest im Juni');
  await draft
    .locator('.mail-body-editor')
    .fill(
      'Hallo Mia,\n\nder Termin im Juni ist frei. Passt euch der Aufbau ab 15 Uhr?',
    );
  await page.screenshot({ path: 'tests/test-results/mailbox-draft.png' });
  const time = draft.getByLabel('Versandzeit');
  await expect(time).toBeHidden({ timeout: 1500 });
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(
      draft.getByRole('button', { name: 'Senden', exact: true }),
    ).toBeInViewport({ ratio: 0.99 });
    await page.screenshot({
      path: test.info().outputPath(`draft-${width}.png`),
    });
    const body = (await draft.locator('.mail-body-editor').boundingBox())!;
    expect(body.height).toBeGreaterThanOrEqual(180);
    expect(body.width).toBeGreaterThan(width < 400 ? width - 100 : 480);
    await expect(
      page.getByRole('button', { name: 'Neue Mail', exact: true }),
    ).toBeHidden();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  expect(
    (await new AxeBuilder({ page }).include('.mail-workspace-reader').analyze())
      .violations,
  ).toEqual([]);
  const plan = draft.getByRole('button', { name: 'Versand planen' });
  await plan.press('Enter');
  await expect(time).toBeFocused();
  await expect(plan).toBeHidden();
  await expect(
    draft.getByRole('button', { name: 'Senden planen' }),
  ).toBeDisabled();
  await time.fill('2032-04-06T09:15');
  await expect(
    draft.getByRole('button', { name: 'Senden planen' }),
  ).toBeVisible();
  await draft.getByRole('button', { name: 'Planung entfernen' }).click();
  await expect(time).toBeHidden();
  await expect(plan).toBeFocused();
  await expect(draft.getByLabel('Betreff')).toHaveValue('Sommerfest im Juni');
});

test('reply attachments stay in the conversation on desktop and phone', async ({
  page,
}, info) => {
  const eventId = '77777777-7777-4777-8777-777777777777';
  const id = '88888888-8888-4888-8888-888888888888';
  const documentId = '99999999-9999-4999-8999-999999999999';
  let posted: Record<string, unknown> | undefined;
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/events')
      return route.fulfill({ json: { events: [], timeZone: 'Europe/Berlin' } });
    if (url.pathname === '/api/v1/website-inquiries')
      return route.fulfill({
        json: { items: [], total: 0, offset: 0, limit: 25 },
      });
    if (url.pathname === '/api/v1/mail/messages')
      return route.fulfill({
        json: [
          {
            id,
            direction: 'in',
            sendState: 'none',
            editState: 'open',
            subject: 'Fiktive Rückfrage',
            from: 'sender@example.invalid',
            to: 'office@example.invalid',
            createdAt: '2030-07-12T09:00:00Z',
            eventId,
            eventName: 'Fiktives Event',
          },
        ],
      });
    if (url.pathname === '/api/v1/mail/messages/' + id)
      return route.fulfill({
        json: {
          bodyText: 'Fiktive Frage',
          cc: '',
          revision: '1',
          inboundAttachments: [
            {
              id: documentId,
              filename: 'Eingang.pdf',
              state: 'available',
              sizeBytes: 10,
            },
          ],
        },
      });
    if (url.pathname === '/api/v1/documents')
      return route.fulfill({
        json: [
          { id: documentId, number: 'RE-FIKTIV-1', eventId, state: 'final' },
        ],
      });
    if (url.pathname === '/api/v1/mail/compose') {
      posted = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ status: 201, json: {} });
    }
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
  for (const width of [1440, 360]) {
    posted = undefined;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/#events');
    await page
      .getByRole('navigation', { name: 'Hauptnavigation' })
      .getByRole('link', { name: 'Mails', exact: true })
      .click();
    await page.setViewportSize({ width, height: 900 });
    await page.getByRole('button', { name: /Fiktive Rückfrage/ }).click();
    await page.getByRole('button', { name: 'Antworten' }).click();
    await page.getByRole('button', { name: 'Anhang hinzufügen' }).click();
    await page
      .getByRole('button', { name: 'RE-FIKTIV-1 direkt anhängen' })
      .click();
    await expect(page.getByText('Eingang.pdf')).toHaveCount(0);
    await page.screenshot({
      path: info.outputPath('mail-attachment-' + width + '.png'),
    });
    await page.getByRole('button', { name: 'Senden', exact: true }).click();
    await expect(page.getByText('Versand eingeplant.')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Fiktive Rückfrage' }),
    ).toBeVisible();
    expect(posted).toMatchObject({
      replyToMessageId: id,
      documentIds: [documentId],
    });
  }
});
