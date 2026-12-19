import { expect, test } from '@playwright/test';

const eventId = '11111111-1111-4111-8111-111111111111';
const orderId = '22222222-2222-4222-8222-222222222222';
const invoiceId = '33333333-3333-4333-8333-333333333333';
const event = {
  id: eventId,
  version: 1,
  name: 'Fiktives Sommerfest',
  status: 'inquiry',
  eventDate: null,
  startsAt: null,
  endsAt: null,
  timeZone: 'Europe/Berlin',
  eventTypeId: null,
  packageId: null,
  locationId: null,
  venue: null,
  venueOverride: false,
  primaryContactId: null,
  additionalContactIds: [],
  source: '',
  description: '',
  notesHtml: '',
};
const order = {
  id: orderId,
  kind: 'order_confirmation',
  templateId: null,
  eventId,
  contactId: null,
  number: 'AB-2031-0001',
  state: 'final',
  issuedAt: '2031-05-01T10:00:00.000Z',
  finalizedAt: '2031-05-01T10:00:00.000Z',
  netMinor: 100000,
  taxMinor: 19000,
  grossMinor: 119000,
  version: 1,
};
const invoice = {
  ...order,
  id: invoiceId,
  kind: 'invoice',
  number: 'RE-2031-0001',
  paymentState: 'partial',
  openMinor: 99000,
  sourceDocumentId: orderId,
  sourceNumber: order.number,
};

for (const viewport of [
  { width: 1440, height: 1000, theme: 'light' },
  { width: 390, height: 844, theme: 'light' },
  { width: 1440, height: 1000, theme: 'dark' },
  { width: 390, height: 844, theme: 'dark' },
]) {
  test(
    'payment preview before saving at ' + viewport.width + ' ' + viewport.theme,
    async ({ page }, testInfo) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await page.addInitScript(
        (theme) => localStorage.setItem('ak-theme', theme),
        viewport.theme,
      );
      const writes: string[] = [];
      await page.route('**/api/**', (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        if (request.method() !== 'GET') writes.push(path);
        const result =
          path === '/api/v1/events'
            ? { events: [event], timeZone: 'Europe/Berlin' }
            : path === '/api/v1/events/' + eventId
              ? {
                  event,
                  contacts: [],
                  location: null,
                  eventType: null,
                  package: null,
                  activities: [],
                  websiteInquiryAvailable: false,
                }
              : path === '/api/v1/documents'
                ? [order, invoice]
                : path === '/api/v1/documents/' + invoiceId + '/payments'
                  ? [
                      {
                        id: '44444444-4444-4444-8444-444444444444',
                        documentId: invoiceId,
                        receivedOn: '2031-05-01',
                        amountMinor: 20000,
                        method: 'bank_transfer',
                        note: null,
                        recordedAt: '2031-05-01T10:00:00Z',
                      },
                    ]
                  : path === '/api/v1/statuses'
                    ? [{ code: 'inquiry', label: 'Anfrage' }]
                    : [];
        return route.fulfill({ json: result });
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
      await page.goto('/#event-' + eventId);
      await page
        .getByRole('navigation', { name: 'Bereiche des Events' })
        .getByRole('button', { name: 'Dateien', exact: true })
        .click();
      await page
        .getByRole('button', { name: 'Rechnung RE-2031-0001 Zahlung erfassen' })
        .click();
      const form = page.getByRole('form', { name: 'Zahlung erfassen' });
      await expect(form.getByText('Noch keine Zahlung erfasst.')).toHaveCount(
        0,
      );
      await form.getByLabel('Betrag in €').fill('200,00');
      await form.getByLabel('Zahlungsdatum').fill('2031-05-01');
      const preview = form.getByRole('region', { name: 'Zahlungsübersicht' });
      await expect(preview).toContainText('Offen 990,00 €');
      await expect(preview).toContainText('Rest 790,00 €');
      await expect(
        preview.getByText(/Mögliche doppelte Zahlung/),
      ).toBeVisible();
      await preview.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: testInfo.outputPath('payment-preview.png'),
      });
      expect(writes).toEqual([]);
    },
  );
}
