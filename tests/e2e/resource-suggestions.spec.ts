import { expect, test } from '@playwright/test';

const id = '11111111-1111-4111-8111-111111111111';
const event = {
  id,
  version: 3,
  name: 'Fiktive Sommerfeier',
  status: 'option',
  eventDate: '2031-07-12',
  startsAt: '2031-07-12T16:00:00.000Z',
  endsAt: '2031-07-12T22:00:00.000Z',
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
  cancellationReasonId: null,
};
const units = [1, 2, 3].map((n) => ({
  unitId: 'unit-' + n,
  resourceId: 'demo-' + n,
  name: ['Fiktive Box', 'Fiktives Licht', 'Fiktiver Ständer'][n - 1]!,
  code: 'BOX',
  category: 'Fotobox',
  ordinal: n,
  selected: false,
  periodSource: 'event',
  baseStart: event.startsAt,
  baseEnd: event.endsAt,
  beforeDays: 0,
  afterDays: 1,
  startsAt: event.startsAt,
  endsAt: '2031-07-13T22:00:00.000Z',
  available: true,
  reason: null,
  conflicts: [],
}));

for (const width of [390, 1280]) {
  test(`resource suggestions preserve manual choices at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const writes: string[] = [];
    await page.route('**/api/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (route.request().method() !== 'GET') writes.push(path);
      if (path.endsWith('/resource-suggestions'))
        return route.fulfill({
          json: {
            documents: [
              {
                id: 'doc',
                name: 'Fiktives Angebot',
                demand: units.map((u) => ({
                  resourceId: u.resourceId,
                  quantity: 1,
                })),
              },
            ],
            products: [],
            wish: 'Fiktives Paket',
          },
        });
      if (path.endsWith('/availability')) return route.fulfill({ json: units });
      if (path === '/api/v1/events/' + id)
        return route.fulfill({
          json: {
            event,
            contacts: [],
            location: null,
            eventType: null,
            package: null,
            activities: [],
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
    await page
      .getByRole('navigation', { name: 'Bereiche des Events' })
      .getByRole('button', { name: 'Ressourcen', exact: true })
      .click();
    await page.getByText('Passendes Set vorschlagen').click();
    await expect(
      page.getByText(/Paketwunsch der Website, unbestätigt/),
    ).toBeVisible();
    const apply = page.getByRole('button', { name: 'Vorschlag auswählen' });
    await expect(apply).toBeVisible();
    if (process.env.AK_SUGGESTION_SCREENSHOTS) {
      await page
        .getByText('Passendes Set vorschlagen')
        .evaluate((el) =>
          el.scrollIntoView({ block: 'start', behavior: 'instant' }),
        );
      await page.screenshot({ path: `/tmp/ak-suggestion-${width}.png` });
    }
    await apply.click();
    await expect(page.getByText('3 ausgewählt')).toBeVisible();
    expect(writes).toEqual([]);
    const box = page.getByRole('checkbox', { name: /Fiktive Box/ });
    await box.uncheck();
    await expect(
      page.getByRole('button', { name: 'Vorschlag auswählen' }),
    ).toHaveCount(0);
    await expect(
      page.getByText(/Nicht genügend freie Einheiten/),
    ).toBeVisible();
    await expect(box).not.toBeChecked();
  });
}
