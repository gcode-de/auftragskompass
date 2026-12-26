import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const eventId = '33333333-3333-4333-8333-333333333333';
const base = {
  templateId: null,
  eventId,
  contactId: null,
  state: 'final',
  issuedAt: '2031-05-02T10:00:00.000Z',
  finalizedAt: '2031-05-02T10:00:00.000Z',
  issuedDate: '2031-05-02',
  netMinor: 47600,
  taxMinor: 0,
  grossMinor: 47600,
  version: 2,
  eventName: 'Fiktive Sommerfeier',
  eventTypeName: 'Firmenfeier',
  eventStatus: 'booked',
  contactName: 'Fiktive Kundin',
  mailSentAt: null,
  validUntil: null,
  offerExpired: false,
  hasFollowUp: false,
  pdfAvailable: true,
};

test('an invoice is paid and an offer accepted from the overview', async ({
  page,
}, info) => {
  let paid = false,
    offerStatus = 'sent';
  const posts: Record<string, unknown>[] = [];
  await page.route('**/api/**', (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      posts.push(body);
      if (url.pathname.endsWith('/cancel')) {
        paid = false;
        return route.fulfill({ json: {} });
      }
      if (url.pathname.endsWith('/payments')) {
        paid = true;
        return route.fulfill({ status: 201, json: { id: body.requestId } });
      }
      offerStatus = String(body.status);
      return route.fulfill({ json: { version: 3 } });
    }
    if (url.pathname.endsWith('/payments'))
      return route.fulfill({
        json: [
          {
            id: '44444444-4444-4444-8444-444444444444',
            documentId: '11111111-1111-4111-8111-111111111111',
            receivedOn: '2031-05-03',
            amountMinor: 47600,
            method: 'bank_transfer',
            note: null,
            recordedAt: '2031-05-03T08:00:00.000Z',
            cancelledAt: null,
            cancelNote: null,
          },
        ],
      });
    if (url.pathname === '/api/v1/documents')
      return route.fulfill({
        json: [
          {
            ...base,
            id: '11111111-1111-4111-8111-111111111111',
            kind: 'invoice',
            number: 'RE-2031-0001',
            offerStatus: null,
            dueDate: '2031-05-16',
            paymentState: paid ? 'paid' : 'none',
            openMinor: paid ? 0 : 47600,
            overdue: false,
          },
          {
            ...base,
            id: '22222222-2222-4222-8222-222222222222',
            kind: 'offer',
            number: 'AN-2031-0001',
            offerStatus,
            dueDate: null,
            paymentState: null,
            openMinor: null,
            overdue: null,
          },
        ],
      });
    if (url.pathname === '/api/v1/events')
      return route.fulfill({ json: { events: [], timeZone: 'Europe/Berlin' } });
    return route.fulfill({ json: [] });
  });
  await page.route('**/auth/me', (route) =>
    route.fulfill({
      headers: { 'x-auth-mode': 'password' },
      json: { email: 'fictional@example.invalid', csrfToken: 'synthetic' },
    }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#documents');
  const documents = page.getByRole('region', {
    name: 'Dokumente',
    exact: true,
  });
  const menu = documents.getByRole('button', {
    name: 'Weitere Aktionen: Rechnung RE-2031-0001',
  });
  await menu.click();
  const pay = page.getByRole('button', { name: 'Als bezahlt markieren' });
  expect((await pay.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: info.outputPath('menu-390.png') });
  await pay.click();
  await expect(pay).toBeHidden();
  const dialog = page.getByRole('dialog', { name: 'Zahlung erfassen' });
  await expect(dialog.getByLabel('Betrag in €')).toHaveValue('476,00');
  const save = dialog.getByRole('button', { name: 'Als bezahlt speichern' });
  await expect(save).toBeFocused();
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await expect(save).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath(`payment-${width}.png`) });
  }
  expect(
    (
      await new AxeBuilder({ page })
        .include('dialog.document-quick-dialog')
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.keyboard.press('Enter');
  await expect(
    page.getByText('Als bezahlt markiert: Rechnung RE-2031-0001 · 476,00 €'),
  ).toBeVisible();
  await expect(menu).toBeFocused();
  expect(posts[0]).toMatchObject({
    amountMinor: 47600,
    method: 'bank_transfer',
  });
  await menu.click();
  await expect(pay).toHaveCount(0);
  await page.getByRole('button', { name: 'Zahlung stornieren' }).click();
  const undo = page.getByRole('dialog', { name: 'Zahlung stornieren' });
  await expect(
    undo.getByText('476,00 € vom 03.05.2031 · Überweisung'),
  ).toBeVisible();
  await page.screenshot({ path: info.outputPath('cancel-1280.png') });
  expect(
    (await new AxeBuilder({ page }).include('dialog[open]').analyze())
      .violations,
  ).toEqual([]);
  await undo.getByRole('button', { name: 'Zahlung stornieren' }).click();
  await expect(
    page.getByText('Zahlung storniert: Rechnung RE-2031-0001 · 476,00 €'),
  ).toBeVisible();
  await menu.click();
  await expect(pay).toBeVisible();
  await page.keyboard.press('Escape');

  await documents
    .getByRole('button', { name: 'Weitere Aktionen: Angebot AN-2031-0001' })
    .click();
  await page.getByRole('button', { name: 'Als angenommen markieren' }).click();
  await expect(page.getByLabel('Zugesagt per')).toHaveValue('email');
  await page.screenshot({ path: info.outputPath('accept-1280.png') });
  await page.getByRole('button', { name: 'Als angenommen speichern' }).click();
  await expect(
    page.getByText('Als angenommen markiert: Angebot AN-2031-0001'),
  ).toBeVisible();
  await documents
    .getByRole('button', { name: 'Weitere Aktionen: Angebot AN-2031-0001' })
    .click();
  await expect(
    page.getByRole('link', { name: 'Rechnung erstellen' }),
  ).toHaveAttribute('href', new RegExp('workAction=invoice#event-' + eventId));
});

// PAY-REMIND-01, SEARCH-DOC-01: the reminder and the search on every width.
test('an overdue invoice is found by its number and reminded', async ({
  page,
}, info) => {
  const posts: Record<string, unknown>[] = [];
  const late = {
    ...base,
    id: '11111111-1111-4111-8111-111111111111',
    contactId: '55555555-5555-4555-8555-555555555555',
    kind: 'invoice',
    number: 'RE-2031-0001',
    offerStatus: null,
    dueDate: '2031-05-16',
    paymentState: 'none',
    openMinor: 47600,
    overdue: true,
  };
  await page.route('**/api/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/document-send/preview'))
      return route.fulfill({
        json: {
          bodyText: String(route.request().postDataJSON().bodyText)
            .replace('{{greeting}}', 'Hallo Fiktive Kundin')
            .replace('{{closing}}', 'Viele Grüße'),
        },
      });
    if (route.request().method() === 'POST') {
      posts.push(route.request().postDataJSON() as Record<string, unknown>);
      return route.fulfill({ status: 201, json: { messageId: 'm' } });
    }
    if (url.pathname === '/api/v1/documents')
      return route.fulfill({ json: [late] });
    if (url.pathname.startsWith('/api/v1/contacts/'))
      return route.fulfill({
        json: { email: 'kundin@example.invalid', addressForm: 'formal' },
      });
    if (url.pathname === '/api/v1/events')
      return route.fulfill({ json: { events: [], timeZone: 'Europe/Berlin' } });
    return route.fulfill({ json: [] });
  });
  await page.route('**/auth/me', (route) =>
    route.fulfill({
      headers: { 'x-auth-mode': 'password' },
      json: { email: 'fictional@example.invalid', csrfToken: 'synthetic' },
    }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?q=RE-2031-0001#search');
  const hit = page.getByRole('link', { name: /Rechnung RE-2031-0001/ });
  await expect(hit).toBeInViewport();
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath(`search-${width}.png`) });
  }
  expect(
    (await new AxeBuilder({ page }).include('.document-hits').analyze())
      .violations,
  ).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#documents');
  await page
    .getByRole('button', { name: 'Weitere Aktionen: Rechnung RE-2031-0001' })
    .click();
  await page.getByRole('button', { name: 'Zahlungserinnerung senden' }).click();
  const dialog = page.getByRole('dialog', { name: 'Zahlungserinnerung' });
  const send = dialog.getByRole('button', { name: 'Erinnerung senden' });
  await expect(send).toBeFocused();
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await send.scrollIntoViewIfNeeded();
    await expect(send).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath(`reminder-${width}.png`) });
  }
  expect(
    (
      await new AxeBuilder({ page })
        .include('dialog.payment-reminder-dialog')
        .analyze()
    ).violations,
  ).toEqual([]);
  await send.click();
  await expect(
    page.getByText('Zahlungserinnerung wird versendet: Rechnung RE-2031-0001'),
  ).toBeVisible();
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({
    documentId: late.id,
    to: 'kundin@example.invalid',
    attachDocument: true,
  });
});
