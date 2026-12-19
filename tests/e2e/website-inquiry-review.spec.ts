import { expect, test } from '@playwright/test';

const id = '11111111-1111-4111-8111-111111111111';
const event = {
  id,
  version: 3,
  name: 'Fiktive Anfrage',
  status: 'option',
  eventDate: '2031-07-12',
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
  source: 'Website',
  description: '',
  notesHtml: '',
};
for (const width of [390, 1280]) {
  test(`website inquiry review at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const writes: string[] = [];
    await page.route('**/api/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (route.request().method() !== 'GET') writes.push(path);
      if (path.endsWith('/website-inquiry'))
        return route.fulfill({
          json: {
            formId: 'fictional-form',
            formVersion: 1,
            receivedAt: '2031-07-01T10:00:00.000Z',
            privacyNotice: 'Fiktiver Hinweis',
            privacyUrl: 'https://example.invalid/privacy',
            fields: [],
            review: {
              eventDate: '2031-07-13',
              location: '',
              package: 'Fiktives Paket',
              firstName: 'Fiktiv',
              lastName: 'Beispiel',
              email: 'fictional@example.invalid',
              phone: '',
            },
          },
        });
      if (path === '/api/v1/events/' + id)
        return route.fulfill({
          json: {
            event,
            contacts: [],
            location: null,
            eventType: null,
            package: null,
            activities: [],
            websiteInquiryAvailable: true,
          },
        });
      if (path === '/api/v1/events')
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
    await page.getByText('Website-Anfrage', { exact: true }).click();
    await expect(
      page.getByRole('region', { name: 'Anfrage mit Event vergleichen' }),
    ).toBeVisible();
    if (process.env.AK_INQUIRY_SCREENSHOTS) {
      await page
        .getByRole('region', { name: 'Anfrage mit Event vergleichen' })
        .evaluate((el) => el.scrollIntoView());
      await page.screenshot({ path: `/tmp/ak-inquiry-review-${width}.png` });
    }
    await page.getByRole('button', { name: 'Nachfrage vorbereiten' }).click();
    await expect(
      page.getByRole('textbox', { name: 'Nachfrage zum Kopieren' }),
    ).toHaveValue(/Veranstaltungsort/);
    await expect(
      page.getByRole('textbox', { name: 'Nachfrage zum Kopieren' }),
    ).not.toHaveValue(/Fotobox-Paket|Kontaktdaten/);
    expect(writes).toEqual([]);
  });
}
