import { expect, test } from '@playwright/test';

const id = '11111111-1111-4111-8111-111111111111';
const event = {
  id,
  version: 1,
  name: 'Fiktive Feier',
  status: 'option',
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
  source: 'Fiktiv',
  description: '',
  notesHtml: '',
};

for (const width of [390, 1280]) {
  test(`next action opens the date control at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const writes: string[] = [];
    await page.route('**/api/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (route.request().method() !== 'GET') writes.push(path);
      if (path === '/api/v1/events/' + id)
        return route.fulfill({
          json: {
            event,
            contacts: [],
            location: null,
            eventType: null,
            package: null,
            activities: [],
            openTasks: [],
          },
        });
      // DESIGN-98: one open invoice of this event.
      if (path === '/api/v1/documents')
        return route.fulfill({
          json: new URL(route.request().url()).searchParams.has('payment')
            ? [
                {
                  id: '22222222-2222-4222-8222-222222222222',
                  kind: 'invoice',
                  eventId: id,
                  number: 'RE-2031-0007',
                  state: 'final',
                  issuedAt: '2031-07-05T10:00:00.000Z',
                  issuedDate: '2031-07-05',
                  eventName: 'Fictional event',
                  grossMinor: 49000,
                  pdfAvailable: true,
                  dueDate: '2031-07-19',
                  paymentState: 'none',
                  openMinor: 49000,
                  overdue: false,
                },
              ]
            : [],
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
    const primary = page.locator('.event-next-primary');
    await expect(
      primary.getByRole('button', { name: 'Datum ergänzen' }),
    ).toBeVisible();
    const invoice = page.getByRole('link', {
      name: width >= 1024 ? 'RE-2031-0007' : '490,00 € offen',
    });
    await expect(invoice).toHaveAttribute('href', /\/pdf$/);
    // Slim by request: two lines beside the step, one line on a phone.
    const box = page.locator('.event-attention');
    expect((await box.boundingBox())!.height).toBeLessThan(140);
    await page.screenshot({
      path: test.info().outputPath(`event-next-${width}.png`),
    });
    await primary.getByRole('button', { name: 'Datum ergänzen' }).click();
    await expect(page.locator('input[name="eventDate"]')).toBeFocused();
    expect(writes).toEqual([]);
  });
}
