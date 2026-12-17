import { expect, test } from '@playwright/test';

const eventId = '11111111-1111-4111-8111-111111111111';
const event = {
  id: eventId,
  version: 1,
  name: 'Fiktives Fest',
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
const invoices = Array.from({ length: 5 }, (_, i) => ({
  id: '00000000-0000-4000-8000-00000000000' + i,
  eventId,
  kind: 'invoice',
  state: 'final',
  number: 'FIKTIV-' + i,
  issuedDate: '2031-05-01',
  grossMinor: 10000,
  pdfAvailable: true,
  dueDate: '2031-05-10',
  paymentState: 'none',
  openMinor: 10000,
  overdue: true,
  eventName: 'Fiktives Fest',
  issuedAt: '2031-05-01T10:00:00Z',
  finalizedAt: '2031-05-01T10:00:00Z',
  version: 1,
  templateId: null,
  contactId: null,
  netMinor: 10000,
  taxMinor: 0,
}));

for (const width of [1440, 390]) {
  test(
    'receivables work through filtered list at ' + width,
    async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      const writes: string[] = [];
      await page.route('**/api/**', (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        if (request.method() !== 'GET') writes.push(path);
        const data =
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
              : path === '/api/v1/statuses'
                ? [{ code: 'inquiry', label: 'Anfrage' }]
                : path === '/api/v1/documents'
                  ? invoices
                  : path === '/api/v1/documents/receivables'
                    ? {
                        count: 5,
                        openMinor: 50000,
                        overdueCount: 5,
                        overdueMinor: 50000,
                      }
                    : path === '/api/v1/mail/messages'
                      ? [
                          {
                            eventId,
                            direction: 'out',
                            sendState: 'scheduled',
                            subject: 'Fiktive Erinnerung',
                            createdAt: '2031-05-02T10:00:00Z',
                            sentAt: null,
                            scheduledFor: '2031-05-11T10:00:00Z',
                          },
                        ]
                      : [];
        return route.fulfill({ json: data });
      });
      await page.route('**/auth/**', (route) =>
        route.fulfill({
          headers: { 'x-auth-mode': 'password' },
          json: { email: 'fictional@example.invalid', csrfToken: 'synthetic' },
        }),
      );
      await page.goto('/?df_payment=open&df_overdue=true#documents');
      await page
        .getByRole('button', { name: 'Forderungen bearbeiten' })
        .click();
      const work = page.getByRole('region', { name: 'Forderung bearbeiten' });
      await expect(work.getByText('Fiktive Erinnerung')).toBeVisible();
      await expect(
        work.getByRole('link', { name: /Dokument per Mail bereitstellen/ }),
      ).toHaveCount(0);
      await page.screenshot({
        path: testInfo.outputPath('receivables-' + width + '.png'),
      });
      await work.getByRole('link', { name: 'Zahlung erfassen' }).click();
      await expect(
        page.getByRole('form', { name: 'Zahlung erfassen' }),
      ).toBeVisible();
      await page
        .getByRole('form', { name: 'Zahlung erfassen' })
        .getByLabel('Betrag in €')
        .fill('12,00');
      page.once('dialog', (dialog) => dialog.dismiss());
      await page.getByRole('link', { name: 'Zur Forderungsliste' }).click();
      await expect(
        page.getByRole('form', { name: 'Zahlung erfassen' }),
      ).toBeVisible();
      await page
        .getByRole('form', { name: 'Zahlung erfassen' })
        .getByLabel('Betrag in €')
        .fill('');
      await page.getByRole('link', { name: 'Zur Forderungsliste' }).click();
      await expect(
        work.getByRole('heading', { name: 'FIKTIV-0' }),
      ).toBeVisible();
      await work.getByRole('button', { name: 'Nächste Forderung' }).click();
      await work.getByRole('link', { name: 'Korrektur vorbereiten' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: 'Schließen' })
        .click();
      await page.getByRole('link', { name: 'Zur Forderungsliste' }).click();
      await expect(
        work.getByRole('heading', { name: 'FIKTIV-1' }),
      ).toBeVisible();
      for (let i = 2; i < 5; i++) {
        await work.getByRole('button', { name: 'Nächste Forderung' }).click();
        await expect(
          work.getByRole('heading', { name: 'FIKTIV-' + i }),
        ).toBeVisible();
      }
      await expect(
        work.getByRole('button', { name: 'Nächste Forderung' }),
      ).toBeDisabled();
      await work.getByRole('button', { name: 'Zur Dokumentliste' }).click();
      await expect(page).toHaveURL(/df_payment=open&df_overdue=true/);
      expect(writes).toEqual([]);
    },
  );
}
