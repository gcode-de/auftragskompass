import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openEventForm } from '../helpers/open-event-form.js';

// UI-BKP-03: the event record in Bookitup's shape with a fictional booked
// event - the vertical record navigation with duplicate and delete at its
// foot, the card grid and the shadowed contact and location column.
const id = '11111111-1111-4111-8111-111111111111';
const contactId = '22222222-2222-4222-8222-222222222222';
const event = {
  id,
  version: 3,
  name: 'Fiktive Sommerhochzeit',
  status: 'booked',
  eventDate: '2031-07-12',
  startsAt: '2031-07-12T16:00:00.000Z',
  endsAt: '2031-07-12T22:00:00.000Z',
  timeZone: 'Europe/Berlin',
  eventTypeId: null,
  packageId: null,
  locationId: null,
  venue: 'Fiktivhof\nMusterweg 1\n12345 Beispielstadt',
  venueOverride: true,
  primaryContactId: contactId,
  additionalContactIds: [],
  source: 'Empfehlung',
  description: 'Fiktive Beschreibung für den Test.',
  notesHtml: '',
  cancellationReasonId: null,
};

async function openRecord(page: Page, withOffer = false, withInquiry = false) {
  const offerId = '11111111-2222-4111-8111-111111111111';
  const offer = {
    id: offerId,
    eventId: id,
    contactId: '22222222-2222-4222-8222-222222222223',
    number: 'AN-2031-0001',
    kind: 'offer',
    state: 'final',
    version: 4,
    finalizedAt: '2031-02-03T10:00:00Z',
    issuedAt: '2031-02-01T10:00:00Z',
    grossMinor: 12500,
    netMinor: 10504,
    taxMinor: 1996,
    offerStatus: 'accepted',
  };
  const invoice = {
    ...offer,
    id: '11111111-2222-4111-8111-111111111112',
    number: null,
    kind: 'invoice',
    state: 'draft',
    version: 1,
    finalizedAt: null,
    offerStatus: null,
    sourceDocumentId: offer.id,
    sourceNumber: offer.number,
  };
  let invoiceDetail = {
    ...invoice,
    templateId: null,
    subject: 'Fiktive Rechnung',
    introText: '',
    outroText: '',
    validityDays: 0,
    lines: [
      {
        id: 'line-1',
        position: 0,
        productId: null,
        description: 'Fiktives Fotobox-Paket',
        quantity: 1,
        unit: 'Pauschale',
        unitPriceMinor: 12500,
        taxBasisPoints: 1900,
        discountBasisPoints: 0,
      },
    ],
  };
  let invoiced = false;
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/v1/documents' && withOffer)
      return route.fulfill({ json: invoiced ? [offer, invoice] : [offer] });
    if (path === '/api/v1/documents/' + invoice.id && invoiced)
      return route.fulfill({ json: invoiceDetail });
    if (path === '/api/v1/documents/' + invoice.id + '/draft' && invoiced) {
      expect(route.request().postDataJSON()).toMatchObject({ contactId });
      invoiceDetail = { ...invoiceDetail, contactId, version: 2 };
      return route.fulfill({ json: invoiceDetail });
    }
    if (path === '/api/v1/documents/' + offerId + '/invoice' && withOffer) {
      expect(route.request().postDataJSON()).toEqual({ version: 4 });
      invoiced = true;
      return route.fulfill({ status: 201, json: invoice });
    }
    if (path === `/api/v1/events/${id}`)
      return route.fulfill({
        json: {
          event,
          contacts: [
            {
              id: contactId,
              role: 'primary',
              name: 'Fiktive Kundin',
              contactPerson: '',
              email: 'kundin@example.invalid',
              phone: '+49 30 000000',
              mobile: '',
              detailsUnavailable: false,
            },
          ],
          location: null,
          eventType: null,
          package: null,
          activities: [
            {
              id: '33333333-3333-4333-8333-333333333333',
              kind: 'created',
              description: 'Event angelegt',
              occurredAt: '2031-01-02T10:00:00.000Z',
              eventVersion: 1,
            },
            {
              id: '44444444-4444-4444-8444-444444444444',
              kind: 'status_changed',
              nextStatus: 'booked',
              description: 'Status auf Gebucht geändert',
              occurredAt: '2031-02-03T10:00:00.000Z',
              eventVersion: 3,
            },
          ],
          websiteInquiryAvailable: withInquiry,
        },
      });
    if (path === '/api/v1/mail/messages')
      return route.fulfill({
        json: [
          {
            id: '99999999-9999-4999-8999-999999999999',
            accountId: '77777777-7777-4777-8777-777777777777',
            direction: 'out',
            folder: 'sent',
            editState: 'open',
            sendState: 'sent',
            subject: 'Fiktives Angebot zur Sommerhochzeit',
            from: 'fictional.sender@example.invalid',
            to: 'kundin@example.invalid',
            contactId: null,
            eventId: id,
            threadKey: null,
            createdAt: '2031-02-03T10:00:00.000Z',
            sentAt: '2031-02-03T10:00:05.000Z',
            sendErrorCode: null,
          },
        ],
      });
    if (path === '/api/v1/mail/messages/99999999-9999-4999-8999-999999999999')
      return route.fulfill({
        json: {
          bodyText: 'Hallo,\nanbei das fiktive Angebot.\nViele Grüße',
          cc: '',
        },
      });
    if (path === '/api/v1/events')
      return route.fulfill({
        json: { events: [event], timeZone: 'Europe/Berlin' },
      });
    if (path === '/api/v1/statuses')
      return route.fulfill({
        json: [
          { code: 'inquiry', label: 'Anfrage' },
          { code: 'option', label: 'Option' },
          { code: 'booked', label: 'Gebucht' },
          { code: 'cancelled', label: 'Abgesagt' },
        ],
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
  await page.goto('/#event-' + id);
  await expect(
    page.getByRole('heading', { name: 'Fiktive Sommerhochzeit' }),
  ).toBeVisible();
}

test('the event record reads like Bookitup in both themes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openRecord(page);
  // DESIGN-85: the geometry test measures the open record; the edit form
  // is opened as the operator would.
  await openEventForm(page);
  const record = page.getByRole('region', {
    name: 'Event-Details',
    exact: true,
  });
  const side = record.locator('.event-record-side');
  const nav = record.getByRole('navigation', { name: 'Bereiche des Events' });
  // The record column stands left of the work area; the areas are a list.
  const [sideBox, bodyBox] = [
    (await side.boundingBox())!,
    (await record.locator('.event-record-body').boundingBox())!,
  ];
  expect(sideBox.x + sideBox.width).toBeLessThan(bodyBox.x);
  const [first, second] = [
    (await nav.getByRole('button').nth(0).boundingBox())!,
    (await nav.getByRole('button').nth(1).boundingBox())!,
  ];
  expect(second.y).toBeGreaterThan(first.y);
  // DESIGN-90 (UX-Review Nr. 42): the rare actions are no longer free links
  // beside the navigation; the record's "Mehr" menu toggle sits below them.
  const menuToggle = side.locator('.event-record-menu .row-menu-toggle');
  expect((await menuToggle.boundingBox())!.y).toBeGreaterThan(second.y);
  // Booking actions above paired fields, with the contact pane alongside.
  const [fields, status, aside] = await Promise.all(
    [
      '.event-detail-primary',
      '.event-detail-overview',
      '.event-detail-aside',
    ].map(async (selector) => (await record.locator(selector).boundingBox())!),
  );
  expect(status!.x).toBeCloseTo(fields!.x, 0);
  expect(status!.y + status!.height).toBeLessThanOrEqual(fields!.y);
  // DESIGN-85: the card leads with the compact overview; the old 140px cap
  // guarded the status-only card, the overview now carries the compactness.
  const overviewBlock = (await record
    .locator('.event-overview')
    .boundingBox())!;
  expect(overviewBlock.height).toBeLessThan(status!.height);
  expect(fields!.x + fields!.width).toBeLessThan(aside!.x);
  expect(aside!.y).toBeCloseTo(status!.y, 0);
  const begin = (await record
    .getByLabel('Terminbeginn', { exact: true })
    .boundingBox())!;
  const end = (await record
    .getByLabel('Terminende', { exact: true })
    .boundingBox())!;
  expect(begin.y).toBeCloseTo(end.y, 0);
  expect(begin.x + begin.width).toBeLessThan(end.x);
  // DESIGN-97: the status is a compact menu toggle in the overview; the
  // segment row and any save button are gone, the toggle opens the choices.
  await expect(
    record.getByRole('button', { name: 'Status speichern' }),
  ).toHaveCount(0);
  await expect(
    record.getByRole('button', { name: /Status des Events/ }),
  ).toBeVisible();
  // DESIGN-98: notes and logbook follow the facts in the same column.
  const notes = (await record.locator('.event-detail-stack').boundingBox())!;
  expect(notes.x).toBeCloseTo(fields!.x, 0);
  expect(notes.y).toBeGreaterThanOrEqual(fields!.y + fields!.height);
  const contact = record.locator('.event-aside-contact');
  await expect(record.getByText('Mappe und Portal')).toBeHidden();
  // Logbook markers: creation in the accent, a change to booked in green.
  const marker = (index: number) =>
    record
      .locator('.event-logbook li')
      .nth(index)
      .evaluate((el) => getComputedStyle(el, '::before').backgroundColor);
  expect(await marker(0)).toBe('rgb(78, 191, 70)');
  expect(await marker(1)).toBe('rgb(29, 81, 145)');
  // DESIGN-97: the toggle carries its coloured dot before the status label.
  const [dot, toggle] = await Promise.all([
    record.locator('.event-status-toggle .event-status-dot').boundingBox(),
    record.getByRole('button', { name: /Status des Events/ }).boundingBox(),
  ]);
  expect(dot!.x + dot!.width).toBeLessThan(toggle!.x + toggle!.width);
  expect(
    await nav
      .getByRole('button', { name: 'Details', exact: true })
      .evaluate((el) => getComputedStyle(el, '::before').width),
  ).toBe('5px');
  expect(
    await nav
      .getByRole('button', { name: 'Details', exact: true })
      .evaluate((el) => getComputedStyle(el).borderTopColor),
  ).toBe('rgba(0, 0, 0, 0)');
  // Every contact link is a 44px row.
  for (const link of await contact.getByRole('link').all())
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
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
      path: test.info().outputPath(`event-record-1440-${theme}.png`),
      fullPage: true,
    });
  }
  for (const width of [1280, 1216, 1024, 390]) {
    await page.setViewportSize({ width, height: 900 });
    // RECORD-MOBILE-01: on a phone the "Mehr" menu stands beside the date.
    if (width === 390)
      expect((await menuToggle.boundingBox())!.y).toBeLessThan(
        (await record.locator('.event-record-head h2').boundingBox())!.y,
      );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: test.info().outputPath(`event-record-${width}.png`),
      fullPage: true,
    });
  }
});

// DESIGN-90 (UX-Review Nr. 42): at a 390 px phone width the record head is
// three compact lines - date, the bare name and the facts - the empty event
// type stays hidden and nothing spills sideways.
test('the record head stays compact at a 390 px phone width', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openRecord(page);
  const record = page.getByRole('region', {
    name: 'Event-Details',
    exact: true,
  });
  const head = record.locator('.event-record-head');
  // The head names the event only; the old "Event:" prefix is gone, so the
  // bare name holds a single line instead of wrapping.
  const title = head.locator('h2');
  await expect(title).toHaveText('Fiktive Sommerhochzeit');
  expect((await title.boundingBox())!.height).toBeLessThan(50);
  // An empty event type stays hidden rather than showing a caps placeholder.
  await expect(head.locator('.event-record-type')).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
});

test('the location dialog is keyboard-accessible in both themes and widths', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openRecord(page);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const aside = page.locator('.event-detail-aside');
    for (const theme of ['light', 'dark']) {
      if ((await page.locator('html').getAttribute('data-theme')) !== theme)
        await page.getByRole('button', { name: /modus aktivieren/i }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const trigger = aside.getByRole('button', { name: 'Location anlegen' });
      await trigger.focus();
      await trigger.press('Enter');
      const dialog = page.getByRole('dialog', { name: 'Location anlegen' });
      await expect(
        dialog.getByRole('textbox', { name: 'Name', exact: true }),
      ).toBeFocused();
      expect(
        await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
            .analyze()
        ).violations,
      ).toEqual([]);
      await page.screenshot({
        path: test.info().outputPath(`event-location-${width}-${theme}.png`),
      });
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
    }
  }
});

// CONTACT-EDIT-01: the ⋯ menu of an event contact opens the contact dialog;
// the Privat/Firma switch shows Firmenname only for a company and moves the
// person between Hauptperson and Haupt-Ansprechpartner.
test('an event contact is edited from its menu with the Privat/Firma switch', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openRecord(page);
  let saved: Record<string, unknown> | undefined;
  await page.route(`**/api/v1/contacts/${contactId}`, (route) => {
    if (route.request().method() === 'PUT') {
      saved = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ json: { id: contactId, ...saved, version: 3 } });
    }
    return route.fulfill({
      json: {
        id: contactId,
        version: 2,
        kind: 'private',
        name: 'Fiktive Kundin',
        firstName: 'Fiktive',
        contactPerson: '',
        street: '',
        postalCode: '',
        city: '',
        country: 'DE',
        email: 'kundin@example.invalid',
        phone: '+49 30 000000',
        mobile: '',
        state: 'active',
      },
    });
  });
  const aside = page.locator('.event-aside-contact');
  const toggle = aside.getByRole('button', {
    name: 'Weitere Aktionen: Fiktive Kundin',
  });
  await toggle.click();
  await page
    .getByRole('button', { name: 'Kontakt bearbeiten: Fiktive Kundin' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Kontakt bearbeiten' });
  await expect(dialog.getByLabel('Privat')).toBeFocused();
  await expect(dialog.getByLabel('Vorname')).toHaveValue('Fiktive');
  await expect(dialog.getByLabel('Nachname')).toHaveValue('Kundin');
  await expect(dialog.getByLabel('Firmenname')).toHaveCount(0);
  // Arrow keys move through the native radio group.
  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByLabel('Firma')).toBeChecked();
  const person = dialog.getByRole('group', { name: 'Haupt-Ansprechpartner' });
  await expect(person.getByLabel('Nachname')).toHaveValue('Kundin');
  await dialog.getByLabel('Firmenname').fill('Fiktive Feiern');
  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
    expect(
      (
        await new AxeBuilder({ page })
          .include('dialog')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
      ).violations,
    ).toEqual([]);
    await page.screenshot({
      path: test.info().outputPath(`event-contact-edit-${theme}.png`),
    });
  }
  await dialog.getByRole('button', { name: 'Kontakt speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(aside.getByText('Kontakt gespeichert.')).toBeVisible();
  await expect(toggle).toBeFocused();
  expect(saved).toMatchObject({
    version: 2,
    kind: 'company',
    name: 'Fiktive Feiern',
    firstName: 'Fiktive',
    contactPerson: 'Fiktive Kundin',
  });
});

const suggestion = {
  formatted: 'Fiktiver Festsaal, Musterweg 2, Beispielstadt',
  name: 'Fiktiver Festsaal',
  street: 'Musterweg 2',
  postalCode: '00000',
  city: 'Beispielstadt',
  country: 'DE',
  attribution: 'Geoapify · OpenStreetMap',
};

test('company and location suggestions prefill editable addresses in Chromium', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openRecord(page);
  await page.route('**/api/v1/address-suggestions', (route) =>
    route.fulfill({ json: [suggestion] }),
  );
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const aside = page.locator('.event-detail-aside');
    for (const theme of ['light', 'dark']) {
      if ((await page.locator('html').getAttribute('data-theme')) !== theme)
        await page.getByRole('button', { name: /modus aktivieren/i }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await aside.getByRole('button', { name: 'Location anlegen' }).click();
      const dialog = page.getByRole('dialog', { name: 'Location anlegen' });
      const name = dialog.getByLabel('Name', { exact: true });
      await name.fill('Fiktiver Fest');
      const result = dialog.getByRole('button', { name: /Fiktiver Festsaal/ });
      await expect(result).toBeVisible();
      expect(
        await dialog.evaluate(
          (element) => element.scrollWidth <= element.clientWidth,
        ),
      ).toBe(true);
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa'])
            .analyze()
        ).violations,
      ).toEqual([]);
      await dialog.screenshot({
        path: test
          .info()
          .outputPath(`location-suggestions-${width}-${theme}.png`),
      });
      await name.press('ArrowDown');
      await expect(result).toBeFocused();
      await result.press('Enter');
      await expect(dialog.getByLabel('Straße und Hausnummer')).toHaveValue(
        suggestion.street,
      );
      page.once('dialog', (confirm) => confirm.accept());
      await dialog
        .getByRole('button', { name: 'Abbrechen', exact: true })
        .click();
      await expect(dialog).toBeHidden();
    }
  }
  await page.goto('/#contacts');
  await page.getByRole('button', { name: 'Kontakt anlegen' }).click();
  const contact = page.getByRole('dialog', { name: 'Kontakt anlegen' });
  await contact.getByLabel('Firma').check();
  await contact.getByLabel('Firmenname').fill('Fiktiver Fest');
  await contact.getByRole('button', { name: /Fiktiver Festsaal/ }).click();
  await expect(contact.getByLabel('Postleitzahl')).toHaveValue(
    suggestion.postalCode,
  );
  await contact.getByLabel('Straße und Hausnummer').fill('Fiktive Korrektur');
  await expect(contact.getByLabel('Straße und Hausnummer')).toHaveValue(
    'Fiktive Korrektur',
  );
});

test.describe('mobile event record with touch input', () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  });

  test('the lower event menu keeps its touch targets above the gesture area', async ({
    page,
    browserName,
  }) => {
    await openRecord(page);
    const menu = page.getByRole('navigation', { name: 'Bereiche des Events' });
    const buttons = menu.getByRole('button');
    await expect(buttons).toHaveCount(6);
    await page.screenshot({ path: test.info().outputPath('event-menu.png') });
    await expect(menu).toHaveCSS('padding-bottom', '13px');

    // Chromium can supply the inset of a device with a home indicator.
    const safeArea = browserName === 'chromium' ? 34 : 0;
    if (safeArea) {
      const session = await page.context().newCDPSession(page);
      await session.send('Emulation.setSafeAreaInsetsOverride', {
        insets: { bottom: safeArea },
      });
      await expect(menu).toHaveCSS('padding-bottom', '39px');
    }
    const viewport = page.viewportSize()!;
    const menuBox = (await menu.boundingBox())!;
    expect(menuBox.y + menuBox.height).toBeCloseTo(viewport.height, 0);
    for (const button of await buttons.all()) {
      const box = (await button.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(viewport.height - box.y - box.height).toBeGreaterThanOrEqual(
        Math.max(8, safeArea) + 5,
      );
    }
    await page.screenshot({
      path: test.info().outputPath('event-menu-safe.png'),
    });
    const files = menu.getByRole('button', { name: 'Dateien' });
    await files.tap();
    await expect(files).toHaveAttribute('aria-current', 'location');
  });

  test('a tap fills both new address forms', async ({ page }) => {
    await openRecord(page);
    await page.route('**/api/v1/address-suggestions', (route) =>
      route.fulfill({ json: [suggestion] }),
    );
    const aside = page.locator('.event-detail-aside');
    await aside.getByRole('button', { name: 'Location anlegen' }).tap();
    const location = page.getByRole('dialog', { name: 'Location anlegen' });
    const name = location.getByLabel('Name', { exact: true });
    const result = location.getByRole('button', { name: /Fiktiver Festsaal/ });
    const street = location.getByLabel('Straße und Hausnummer');
    await name.fill('Fiktiver Fes');
    await expect(result).toBeVisible();
    await street.tap();
    await expect(result).toBeHidden();
    await name.fill('Fiktiver Fest');
    await result.tap();
    await expect(street).toHaveValue(suggestion.street);
    await expect(location.getByLabel('PLZ')).toHaveValue(suggestion.postalCode);
    await expect(location.getByLabel('Ort', { exact: true })).toHaveValue(
      suggestion.city,
    );
    page.once('dialog', (confirm) => confirm.accept());
    await location.getByRole('button', { name: 'Abbrechen' }).tap();

    await page.goto('/#contacts');
    await page.getByRole('button', { name: 'Kontakt anlegen' }).tap();
    const contact = page.getByRole('dialog', { name: 'Kontakt anlegen' });
    await contact.getByLabel('Firma').check();
    await contact.getByLabel('Firmenname').fill('Fiktiver Fest');
    await contact.getByRole('button', { name: /Fiktiver Festsaal/ }).tap();
    await expect(contact.getByLabel('Straße und Hausnummer')).toHaveValue(
      suggestion.street,
    );
    await expect(contact.getByLabel('Postleitzahl')).toHaveValue(
      suggestion.postalCode,
    );
    await expect(contact.getByLabel('Ort', { exact: true })).toHaveValue(
      suggestion.city,
    );
  });
});

test('editing an event from the list leaves its name unfocused', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openRecord(page);
  await page.goto('/#events');

  const eventLink = page.getByRole('link', {
    name: /Öffnen:.*Fiktive Sommerhochzeit/,
  });
  await eventLink.focus();
  const linkOutlineOffset = await eventLink.evaluate(
    (link) => getComputedStyle(link).outlineOffset,
  );
  await page
    .getByRole('button', { name: /Weitere Aktionen: Fiktive Sommerhochzeit/ })
    .click();
  const edit = page.getByRole('button', {
    name: /Event bearbeiten: Fiktive Sommerhochzeit/,
  });
  const duplicate = page.getByRole('button', {
    name: /Event duplizieren: Fiktive Sommerhochzeit/,
  });
  const duplicateBox = (await duplicate.boundingBox())!;
  expect(
    (await edit.boundingBox())!.y - duplicateBox.y - duplicateBox.height,
  ).toBeGreaterThanOrEqual(4);
  await edit.click();

  const name = page.getByRole('textbox', { name: 'Eventname' });
  await expect(name).toBeVisible();
  await expect(name).not.toBeFocused();
  await expect(page.locator('#event-editor')).toBeFocused();
  await expect(page.locator('#event-editor')).toHaveCSS(
    'outline-style',
    'none',
  );
  await page.keyboard.press('Tab');
  await expect(name).toBeFocused();
  await expect(name).toHaveCSS('outline-offset', '-2px');
  expect(linkOutlineOffset).toBe('-3px');
});

test('the list clears old deep links and opens the top of a simpler mobile event record', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openRecord(page);
  await page.goto(
    '/?doc=55555555-5555-4555-8555-555555555555&unused=kept#events',
  );
  await page
    .getByRole('link', { name: /Öffnen:.*Fiktive Sommerhochzeit/ })
    .click();
  await expect(page).not.toHaveURL(/doc=/);
  await expect(page).toHaveURL(/unused=kept#event-/);
  const record = page.getByRole('region', { name: 'Event-Details' });
  const back = record.getByRole('button', { name: 'Zurück', exact: true });
  await expect(back).toBeInViewport();
  const title = record.getByRole('heading', { name: /Fiktive Sommerhochzeit/ });
  await expect(record).toBeFocused();
  await expect(record).toHaveCSS('outline-style', 'none');
  const toolbar = (await page.locator('.workspace-toolbar').boundingBox())!;
  expect((await back.boundingBox())!.y).toBeGreaterThanOrEqual(
    toolbar.y + toolbar.height,
  );
  await expect(title).not.toBeFocused();
  await page.screenshot({ path: test.info().outputPath('event-on-open.png') });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    // DESIGN-85: the record opens as an overview; the overview region is
    // the first answer and its value buttons are inline data actions that
    // open their field, so the 44px rule keeps guarding the section's
    // real actions only. DESIGN-97: the status toggle is such an inline
    // value control and stays out of the 44px rule.
    await expect(
      record.getByRole('region', { name: 'Überblick' }),
    ).toBeVisible();
    const overview = record.locator('.event-detail-overview');
    for (const action of await overview
      .locator('button:not(.overview-value):not(.event-status-toggle):visible')
      .all()) {
      const box = (await action.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    await openEventForm(page);
    const start = (await record.getByLabel('Terminbeginn').boundingBox())!;
    const dock = (await record.locator('.record-navigation').boundingBox())!;
    expect(start.y + start.height).toBeLessThanOrEqual(dock.y);
  }
  // WebKit on macOS uses Option-Tab for links and buttons by default.
  // DESIGN-85: the form toggle took focus inside the loop; the tab order is
  // measured from the record itself, like before the overview existed.
  await record.focus();
  await page.keyboard.press(
    test.info().project.use.browserName === 'webkit' &&
      process.platform === 'darwin'
      ? 'Alt+Tab'
      : 'Tab',
  );
  await expect(back).toBeFocused();
  await expect(back).toHaveCSS('outline-offset', '-2px');
  await expect(back).toHaveCSS('line-height', '18px');
  const [arrow, label] = await Promise.all([
    back.locator('svg').boundingBox(),
    back.getByText('Zurück').boundingBox(),
  ]);
  expect(label!.x - arrow!.x - arrow!.width).toBeGreaterThanOrEqual(6);
  expect(
    Math.abs(arrow!.y + arrow!.height / 2 - label!.y - label!.height / 2),
  ).toBeLessThanOrEqual(1);
  await record.getByLabel('Terminbeginn').focus();
  await expect(record.getByLabel('Terminbeginn')).toHaveCSS(
    'outline-offset',
    '-2px',
  );

  await expect(
    record.getByRole('button', { name: 'Details', exact: true }),
  ).toHaveAttribute('aria-current', 'location');
  await expect(record.getByRole('heading', { name: 'Zeitplan' })).toHaveCount(
    0,
  );
  await expect(record.getByLabel('Terminbeginn')).toHaveAttribute('step', '60');
  await expect(record.getByLabel('Terminbeginn')).toHaveValue(
    '2031-07-12T18:00',
  );

  // DESIGN-97: the toggle carries the current status with its coloured dot;
  // opening the menu shows every choice with its own dot.
  await expect(
    record.locator('.event-status-toggle .event-status-dot'),
  ).toHaveCount(1);
  await record.getByRole('button', { name: /Status des Events/ }).click();
  const choices = record.getByRole('group', { name: 'Status des Events' });
  await expect(choices.locator('button .event-status-dot')).toHaveCount(
    await choices.locator('button').count(),
  );
  await page.keyboard.press('Escape');

  const aside = record.locator('.event-detail-aside');
  await aside.getByText('Kontakte bearbeiten', { exact: true }).click();
  await expect(aside.getByLabel('Hauptkontakt suchen')).toBeVisible();
  await expect(aside.getByLabel('Weitere Kontakte suchen')).toBeVisible();
  await expect(
    record.locator('.event-detail-main').getByLabel('Hauptkontakt suchen'),
  ).toHaveCount(0);

  await page.route('**/api/v1/events/*/notes', (route) =>
    route.fulfill({
      json: [
        {
          id: 'fictional-note',
          bodyHtml: '<p>Fiktive Notiz</p>',
          createdAt: '2031-07-12T12:00:00Z',
          author: null,
        },
      ],
      status: 201,
    }),
  );
  const note = record.getByLabel('Neue Notiz');
  await expect(note).toHaveAttribute('rows', '1');
  await note.focus();
  await expect(note).toHaveCSS('outline-offset', '-2px');
  await expect(note).toHaveAttribute('rows', '4');
  await note.fill('Fiktive Notiz');
  await record.getByRole('button', { name: 'Änderungen speichern' }).click();
  const notice = record.getByText('Notiz hinzugefügt.');
  await expect(notice).toBeInViewport();
  expect(
    await notice.locator('..').evaluate((el) => getComputedStyle(el).position),
  ).toBe('fixed');
  await expect(note).toHaveAttribute('rows', '1');
  await record.getByRole('button', { name: 'Meldung schließen' }).click();
  await expect(notice).toBeHidden();
  await back.click();
  await expect(page).toHaveURL(/#events$/);
  const listView = page.getByRole('navigation', {
    name: 'Ansicht',
    exact: true,
  });
  await listView.getByRole('link', { name: 'Kalender' }).click();
  await expect(
    page
      .getByRole('region', { name: 'Kalender' })
      .getByRole('link', { name: 'Kalender' }),
  ).toHaveAttribute('aria-current', 'page');
  await page.getByRole('button', { name: 'Menü öffnen' }).click();
  const menu = page
    .getByRole('dialog')
    .getByRole('navigation', { name: 'Hauptnavigation' });
  await expect(
    menu.getByRole('link', { name: 'Kalender', exact: true }),
  ).toHaveCount(0);
  await expect(
    menu.getByRole('link', { name: 'Events', exact: true }),
  ).toHaveAttribute('aria-current', 'page');
});

test('a short mobile viewport can scroll through an open event mail', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 520 });
  await openRecord(page);
  await page.getByRole('button', { name: 'E-Mails', exact: true }).click();
  await page.getByRole('button', { name: 'Neue Mail schreiben' }).click();
  const compose = page.getByRole('dialog', { name: 'Neue Mail schreiben' });
  await expect(compose).toBeVisible();

  const body = compose.getByRole('textbox', { name: 'Text (optional)' });
  await body.click();
  const before = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, 1000);
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(before);
  await expect(
    compose.getByRole('button', { name: 'Abbrechen' }),
  ).toBeInViewport();
  await page.screenshot({
    path: test.info().outputPath('event-mail-actions.png'),
  });
});

test('the event mails read in two panes like Bookitup', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openRecord(page);
  const record = page.getByRole('region', {
    name: 'Event-Details',
    exact: true,
  });
  await record.getByRole('button', { name: 'E-Mails', exact: true }).click();
  const open = record.getByRole('button', { name: /Fiktives Angebot/ });
  await open.click();
  const reader = record.getByRole('article', { name: 'Gewählte Mail' });
  await expect(reader.getByText(/anbei das fiktive Angebot/)).toBeVisible();
  const [list, pane] = [
    (await open.boundingBox())!,
    (await reader.boundingBox())!,
  ];
  expect(list.x + list.width).toBeLessThan(pane.x);
  // POLISH-02: the marked row holds the subject and its send state together.
  const row = open.locator('xpath=ancestor::li[1]');
  const state = (await row.locator('.event-mail-state').boundingBox())!;
  const marked = (await row.boundingBox())!;
  expect(state.y + state.height).toBeLessThanOrEqual(marked.y + marked.height);
  expect(
    await row.evaluate((el) => getComputedStyle(el).backgroundColor),
  ).not.toBe('rgba(0, 0, 0, 0)');
  expect(
    await open.evaluate((el) => getComputedStyle(el).backgroundColor),
  ).toBe('rgba(0, 0, 0, 0)');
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
      path: test.info().outputPath(`event-mails-1440-${theme}.png`),
      fullPage: true,
    });
  }
  // UI-BKP-07: a new mail opens inline in the reading pane, not as a modal.
  await record.getByRole('button', { name: 'Neue Mail schreiben' }).click();
  const compose = record.getByRole('dialog', { name: 'Neue Mail schreiben' });
  await expect(compose).toBeVisible();
  await expect(reader).toBeHidden();
  const composeBox = (await compose.boundingBox())!;
  expect(composeBox.x).toBeGreaterThan(list.x + list.width);
  await expect(compose).toHaveAttribute('aria-modal', 'false');
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.screenshot({
    path: test.info().outputPath('event-mail-compose-1440.png'),
    fullPage: true,
  });
  await compose.getByLabel('Betreff').press('Escape');
  await expect(compose).toBeHidden();
  await expect(reader).toBeVisible();
  await expect(
    record.getByRole('button', { name: 'Neue Mail schreiben' }),
  ).toBeFocused();
  await page.setViewportSize({ width: 390, height: 900 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test('a finalized offer can be invoiced from the mobile event record', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openRecord(page, true);
  const files = page
    .getByRole('navigation', { name: 'Bereiche des Events' })
    .getByRole('button', { name: 'Dateien', exact: true });
  await files.click();
  await page
    .getByRole('button', { name: 'Angebot AN-2031-0001 Rechnung erstellen' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Rechnung anlegen' });
  await expect(dialog.getByLabel('Quellbeleg')).toHaveValue(
    '11111111-2222-4111-8111-111111111111',
  );
  await dialog.screenshot({
    path: info.outputPath('invoice-from-offer-mobile.png'),
  });
  await dialog.getByRole('button', { name: 'Rechnung anlegen' }).click();
  await expect(
    page
      .getByRole('region', { name: 'Rechnungen' })
      .getByRole('link', { name: 'Angebot AN-2031-0001 als PDF öffnen' }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Rechnung Entwurf bearbeiten' })
    .click();
  const recipient = page.getByRole('checkbox', {
    name: 'Hauptkontakt als Rechnungsempfänger übernehmen (Fiktive Kundin)',
  });
  await expect(recipient).not.toBeChecked();
  await recipient.check();
  await recipient.locator('..').screenshot({
    path: info.outputPath('invoice-recipient-mobile.png'),
  });
  // EDITOR-MOBILE-02: the bar takes the place of the fixed event areas.
  await expect(
    page.getByRole('navigation', { name: 'Bereiche des Events' }),
  ).toBeHidden();
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(
    page.getByText('Änderungen gespeichert.', { exact: true }),
  ).toBeVisible();
  await expect(recipient).toBeHidden();
});

test('mobile event fields stay clear of both fixed bars when tabbing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 620 });
  await openRecord(page);
  // DESIGN-85: the fields live in the edit form, which opens as a step.
  await openEventForm(page);
  const eventType = page.getByRole('combobox', {
    name: 'Eventart',
    exact: true,
  });
  const eventPackage = page.getByRole('combobox', {
    name: 'Fotobox-Paket',
    exact: true,
  });
  const menu = page.getByRole('navigation', { name: 'Bereiche des Events' });
  const header = page.locator('.workspace-toolbar');
  for (const width of [320, 390]) {
    if (width === 390)
      await page
        .getByRole('button', { name: 'Dunkelmodus aktivieren' })
        .click();
    await page.setViewportSize({ width, height: 620 });
    await expect(menu.getByRole('button')).toHaveCount(6);
    for (const button of await menu.getByRole('button').all()) {
      const box = (await button.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    // Place the next field inside the viewport, but underneath the fixed bar.
    await eventType.focus();
    await eventPackage.evaluate((el) =>
      window.scrollBy(0, el.getBoundingClientRect().bottom - innerHeight + 8),
    );
    await page.keyboard.press('Tab');
    await expect(eventPackage).toBeFocused();
    await page.screenshot({
      path: test.info().outputPath('focus-' + width + '.png'),
    });
    const field = (await eventPackage.boundingBox())!;
    expect(field.y + field.height).toBeLessThanOrEqual(
      (await menu.boundingBox())!.y - 2,
    );
    await eventType.evaluate((el) =>
      window.scrollBy(0, el.getBoundingClientRect().top - 8),
    );
    await page.keyboard.press('Shift+Tab');
    await expect(eventType).toBeFocused();
    const bar = (await header.boundingBox())!;
    expect((await eventType.boundingBox())!.y).toBeGreaterThanOrEqual(
      bar.y + bar.height + 2,
    );
  }
});

test('a phone reads facts, contact and place first and covers no action', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openRecord(page);
  const record = page.getByRole('region', { name: 'Event-Details' });
  const phone = record.getByRole('link', { name: /Anrufen/ });
  const navigation = record.getByRole('link', { name: 'Navigation starten' });
  // RECORD-MOBILE-01: calling, driving and writing stand in the head.
  const quick = record.getByRole('group', { name: 'Schnell erledigen' });
  const dock = record.locator('.record-navigation');
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    if (width === 320)
      await page
        .getByRole('button', { name: 'Dunkelmodus aktivieren' })
        .click();
    await page.evaluate(() => window.scrollTo(0, 0));
    const tops = [];
    for (const selector of [
      '.event-detail-overview',
      '.event-aside-contact',
      '.event-aside-location',
      '.event-detail-stack',
    ])
      tops.push((await record.locator(selector).boundingBox())!.y);
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
    // The call button is in reach without scrolling, clear of the bottom bar.
    await expect(phone).toHaveAttribute('href', 'tel:+4930000000');
    const call = (await phone.boundingBox())!;
    expect(call.height).toBeGreaterThanOrEqual(44);
    for (const action of [
      quick.getByRole('link', { name: 'Navigation' }),
      quick.getByRole('button', { name: 'Mail schreiben: Fiktive Kundin' }),
    ])
      expect((await action.boundingBox())!.y).toBeCloseTo(call.y, 0);
    expect(call.y + call.height).toBeLessThanOrEqual(
      (await record.locator('.event-detail-overview').boundingBox())!.y,
    );
    // Everything a phone needs on the road fits the upper third.
    expect(call.y + call.height).toBeLessThanOrEqual(300);
    await page.screenshot({
      path: test.info().outputPath(`record-top-${width}.png`),
    });
    await navigation.scrollIntoViewIfNeeded();
    expect((await navigation.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // At the very end the last block still stands above the bar.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const last = (await record.locator('.event-detail-stack').boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(
      (await dock.boundingBox())!.y,
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
      ).violations,
    ).toEqual([]);
    await page.screenshot({
      path: test.info().outputPath(`record-phone-${width}.png`),
      fullPage: true,
    });
  }
});

test('website inquiry and booking controls share the full working width', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openRecord(page, false, true);
  const original = page.locator('.website-inquiry');
  await expect(original).toBeVisible();
  // DESIGN-97: the status form became part of the overview list, which
  // keeps the full width as the inquiry's full-width sibling block.
  const booking = page.locator('.event-detail-overview > .event-overview');
  expect((await booking.boundingBox())!.width).toBeCloseTo(
    (await original.boundingBox())!.width,
    0,
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(1280);
});

// PHONE-TAP-01: the choice made in the settings copies every number.
test('a phone set to copy puts the number into the clipboard', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 390, height: 844 });
  await openRecord(page);
  await page.goto('/#settings-features');
  const settings = page.getByRole('region', { name: 'Telefonnummern' });
  await settings.getByRole('radio', { name: /^Nummer kopieren/ }).check();
  await expect(
    settings.getByText('Für dieses Gerät gespeichert.'),
  ).toBeVisible();
  for (const choice of await settings.locator('.phone-tap-choice').all())
    expect((await choice.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(
    (await new AxeBuilder({ page }).include('.phone-tap-settings').analyze())
      .violations,
  ).toEqual([]);
  await page.screenshot({
    path: test.info().outputPath('phone-settings-390.png'),
    fullPage: true,
  });
  await page.goBack();
  const quick = page.getByRole('link', {
    name: 'Nummer kopieren: Fiktive Kundin',
  });
  await quick.click();
  await expect(
    page.getByText('Telefonnummer kopiert: +4930000000'),
  ).toBeInViewport();
  // The note stays above the areas at the foot of the record.
  const note = (await page
      .locator('.snackbar[data-open="true"]')
      .boundingBox())!,
    areas = (await page.locator('.record-navigation').boundingBox())!;
  expect(note.y + note.height).toBeLessThanOrEqual(areas.y);
  expect(areas.y - (note.y + note.height)).toBeLessThan(24);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    '+4930000000',
  );
  await page.screenshot({
    path: test.info().outputPath('phone-copied-390.png'),
  });
});

// APP-INSTALL-01: the installed app on an iPhone has no browser bar.
test('the installed app shows a PDF with a way back', async ({ page }) => {
  const paper = await page.context().newPage();
  await paper.setContent('<h1>Fiktives Angebot</h1><p>Seite eins</p>');
  const body = await paper.pdf({ format: 'A4' });
  await paper.close();
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'standalone', { value: true }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await openRecord(page);
  await page.route('**/api/v1/documents/fictional/pdf', (route) =>
    route.fulfill({
      contentType: 'application/pdf',
      headers: { 'content-disposition': 'inline; filename="AN-2031-0001.pdf"' },
      body,
    }),
  );
  await page.evaluate(() => {
    const link = document.createElement('a');
    link.href = '/api/v1/documents/fictional/pdf';
    link.target = '_blank';
    link.textContent = 'Fiktives PDF';
    document.querySelector('main')!.prepend(link);
  });
  await page.getByText('Fiktives PDF').click();
  const view = page.getByRole('dialog', { name: 'AN-2031-0001.pdf' });
  await expect(view.getByRole('img', { name: 'Seite 1 von 1' })).toBeVisible();
  await expect(view.getByText('Fiktives Angebot')).toBeAttached();
  // The page is really drawn, not an empty sheet.
  expect(
    await view.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
      const { data } = canvas
        .getContext('2d')!
        .getImageData(0, 0, canvas.width, canvas.height);
      return data.some((value, index) => index % 4 === 0 && value < 100);
    }),
  ).toBe(true);
  expect(
    (await new AxeBuilder({ page }).include('.file-view').analyze()).violations,
  ).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('phone-pdf-390.png') });
  await view.getByRole('button', { name: 'Schließen' }).click();
  await expect(view).toHaveCount(0);
  expect(page.url()).not.toContain('/pdf');
});

// UNDO-01: a slip on the phone is one press away from where it was.
test('a status change on the phone can be taken back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openRecord(page);
  const path = `/api/v1/events/${id}`,
    detail = (await page.evaluate(
      async (url) => (await fetch(url)).json(),
      path,
    )) as { event: { status: string; version: number } };
  detail.event.status = 'inquiry';
  const saved: string[] = [];
  await page.route('**' + path, (route) => {
    if (route.request().method() !== 'PUT')
      return route.fulfill({ json: detail });
    const body = route.request().postDataJSON() as { status: string };
    expect(route.request().postDataJSON()).toMatchObject({
      version: detail.event.version,
    });
    saved.push(body.status);
    detail.event = {
      ...detail.event,
      ...body,
      version: detail.event.version + 1,
    };
    return route.fulfill({ json: detail.event });
  });
  await page.reload();
  await page.locator('.event-status-toggle').first().click();
  await page.locator('[data-status-choice="option"]').click();
  const undo = page.getByRole('button', { name: 'Rückgängig' });
  await expect(undo).toBeEnabled();
  const box = (await undo.boundingBox())!,
    areas = (await page.locator('.record-navigation').boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.y + box.height).toBeLessThanOrEqual(areas.y);
  expect(
    (await new AxeBuilder({ page }).include('.event-record').analyze())
      .violations,
  ).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('undo-390.png') });
  await undo.click();
  await expect.poll(() => saved).toEqual(['option', 'inquiry']);
  await expect(undo).toHaveCount(0);
});

// FOCUS-01: opening an area by pointer moves the focus without outlining it.
test('a work area opened by pointer draws no ring around itself', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openRecord(page);
  const outline = () =>
    page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle);
  const areas = page.getByRole('navigation', { name: 'Bereiche des Events' });
  // Escape alone made Chromium show rings for every scripted focus after it.
  await page.keyboard.press('Escape');
  await areas.getByRole('button', { name: 'Aufgaben' }).click();
  await page.keyboard.press('Escape');
  await areas.getByRole('button', { name: 'E-Mails' }).click();
  await expect(page.locator('.event-record-panel:focus')).toHaveCount(1);
  expect(await outline()).toBe('none');
  // The keyboard still sees where it is.
  await page.keyboard.press('Tab');
  expect(await outline()).toBe('solid');
});

// ALIGN-01: mark, page title and page tools stand on one line.
test('the page title stands on one line with the tools beside it', async ({
  page,
}) => {
  await openRecord(page);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const middle = async (selector: string) => {
      const box = (await page.locator(selector).first().boundingBox())!;
      return box.y + box.height / 2;
    };
    const title = await middle('.workspace-toolbar .workspace-title');
    for (const tool of ['.search-shortcut', '.theme-toggle'])
      expect(
        Math.abs((await middle('.workspace-toolbar ' + tool)) - title),
      ).toBeLessThanOrEqual(1);
  }
});

// SET-LIST-01: every settings area is one press away on the phone.
test('the settings start with a list of all areas on the phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openRecord(page);
  await page.getByRole('button', { name: 'Menü öffnen' }).click();
  await page
    .getByRole('dialog', { name: 'Menü' })
    .getByRole('link', { name: 'Einstellungen' })
    .click();
  const list = page.locator('.settings-overview');
  await expect(list.getByRole('link')).toHaveCount(21);
  for (const link of await list.getByRole('link').all())
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(
    (await new AxeBuilder({ page }).include('#settings').analyze()).violations,
  ).toEqual([]);
  await page.screenshot({
    path: test.info().outputPath('settings-list-390.png'),
    fullPage: true,
  });
  // A page opened from far down the list starts at its top.
  await list.getByRole('link', { name: /^Datenexport/ }).click();
  const back = page.getByRole('link', { name: 'Alle Einstellungen' });
  const bar = (await page.locator('.workspace-toolbar').boundingBox())!;
  await expect
    .poll(async () => (await back.boundingBox())!.y)
    .toBeGreaterThanOrEqual(bar.y + bar.height - 1);
  await expect(
    page.getByRole('heading', { name: 'Daten exportieren' }),
  ).toBeInViewport();
  await page.screenshot({
    path: test.info().outputPath('settings-page-390.png'),
  });
  await back.click();
  await expect(list).toBeVisible();
  // Turned to a wide screen, the areas stand beside a page again.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page).toHaveURL(/#settings$/);
  await expect(list).toHaveCount(0);
  await expect(
    page
      .getByRole('navigation', { name: 'Einstellungen', exact: true })
      .getByRole('link', { name: 'Stammdaten' }),
  ).toHaveAttribute('aria-current', 'page');
});
