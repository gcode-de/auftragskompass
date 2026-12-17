import { expect, test } from '@playwright/test';

test('similar events can be distinguished before assigning a mail', async ({
  page,
}, info) => {
  let assignments = 0;
  await page.route('**/auth/**', (route) =>
    route.fulfill({ status: 503, json: {} }),
  );
  await page.route('**/auth/me', (route) =>
    route.fulfill({
      headers: { 'x-auth-mode': 'password' },
      json: { email: 'fictional@example.invalid', csrfToken: 'synthetic' },
    }),
  );
  await page.route('**/api/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/events')
      return route.fulfill({ json: { events: [], timeZone: 'Europe/Berlin' } });
    if (url.pathname === '/api/v1/mail/event-choices')
      return route.fulfill({
        json: {
          total: 2,
          events: [
            {
              id: 'fictional-1',
              name: 'Fiktives Fest',
              status: 'option',
              stateId: null,
              eventDate: '2030-07-01',
              locationName: 'Saal Nord',
              contactName: 'Fiktive Person',
            },
            {
              id: 'fictional-2',
              name: 'Fiktives Fest',
              status: 'option',
              stateId: null,
              eventDate: '2030-08-01',
              locationName: 'Saal Süd',
              contactName: 'Fiktive Person',
            },
          ],
        },
      });
    if (url.pathname.endsWith('/assign')) {
      assignments++;
      expect(route.request().postDataJSON()).toEqual({
        eventId: 'fictional-2',
      });
      return route.fulfill({ status: 204 });
    }
    if (url.pathname === '/api/v1/mail/messages')
      return route.fulfill({
        json: [
          {
            id: 'fictional-mail',
            subject: 'Fiktive Rückfrage',
            direction: 'in',
            sendState: 'none',
            editState: 'open',
            from: 'kunde@example.invalid',
            to: 'info@example.invalid',
            createdAt: '2030-06-15T10:00:00Z',
            eventId: null,
            contactId: 'fictional-contact',
            contactName: 'Fiktive Person',
            suggestedEventId: 'fictional-1',
            suggestedEventName: 'Fiktives Fest',
          },
        ],
      });
    if (url.pathname === '/api/v1/mail/messages/fictional-mail')
      return route.fulfill({
        json: { bodyText: 'Fiktiver Nachrichtentext', cc: '' },
      });
    if (url.pathname === '/api/v1/website-inquiries')
      return route.fulfill({
        json: { items: [], total: 0, offset: 0, limit: 25 },
      });
    return route.fulfill({ json: [] });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#events');
  await page
    .getByRole('navigation', { name: 'Hauptnavigation' })
    .getByRole('link', { name: 'Mails', exact: true })
    .click();
  await page.getByRole('button', { name: /Fiktive Rückfrage/ }).click();
  await expect(
    page.getByRole('region', { name: 'Eventvorschläge' }),
  ).toBeVisible();
  const choice = page.getByRole('button', { name: /Saal Süd/ });
  await expect(choice).toContainText('01.08.2030');
  await expect(choice).toContainText('Fiktive Person');
  await page.screenshot({ path: info.outputPath('zuordnung-desktop.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: /Saal Nord/ })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.screenshot({ path: info.outputPath('zuordnung-mobil.png') });
  expect(assignments).toBe(0);
  await choice.click();
  await expect(
    page.getByRole('heading', { name: 'Fiktive Rückfrage' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Antworten' })).toBeVisible();
  expect(assignments).toBe(1);
});
