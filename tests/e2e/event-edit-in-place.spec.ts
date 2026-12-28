import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// EDIT-PLACE-01: date, place, package and type change where they stand. The
// fictional server below keeps what the page saves, so each step reads back.
const id = '11111111-1111-4111-8111-111111111111';
const contactId = '22222222-2222-4222-8222-222222222222';
const choice = (prefix: string, names: string[]) =>
  names.map((name, index) => ({
    id: `${prefix.repeat(8)}-1111-4111-8111-11111111111${index + 1}`,
    name,
    state: 'active',
    version: 1,
  }));
const types = choice('a', ['Hochzeit', 'Firmenfeier']);
const packages = choice('b', ['Fotobox Klassik', 'Fotobox Premium']);
const suggestion = {
  formatted: 'Fiktiv-Gymnasium, Schulweg 3, 12345 Beispielstadt',
  name: 'Fiktiv-Gymnasium',
  street: 'Schulweg 3',
  postalCode: '12345',
  city: 'Beispielstadt',
  country: 'DE',
  attribution: 'Geoapify · © OpenStreetMap contributors',
};

async function openRecord(page: Page) {
  const event = {
    id,
    version: 3,
    name: 'Fiktive Sommerhochzeit',
    status: 'booked',
    eventDate: '2031-07-12',
    startsAt: null as string | null,
    endsAt: null as string | null,
    timeZone: 'Europe/Berlin',
    eventTypeId: types[0]!.id,
    packageId: packages[0]!.id,
    locationId: null as string | null,
    venue: 'Fiktivhof\nMusterweg 1',
    venueOverride: true,
    primaryContactId: contactId,
    additionalContactIds: [],
    source: '',
    description: '',
    notesHtml: '',
    cancellationReasonId: null,
  };
  const places = choice('c', ['Fiktive Scheune']).map((place) => ({
    ...place,
    street: 'Feldweg 2',
    postalCode: '12345',
    city: 'Beispielstadt',
    country: 'DE',
  }));
  const saves: Record<string, unknown>[] = [];
  await page.route('**/api/**', (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname,
      write = request.method() !== 'GET';
    if (path.endsWith('/schedule-preview'))
      return route.fulfill({
        json: { units: [], assignments: [], alternatives: [] },
      });
    if (path === `/api/v1/events/${id}` && write) {
      const input = request.postDataJSON() as Record<string, unknown>;
      saves.push(input);
      Object.assign(event, input, { version: event.version + 1 });
      return route.fulfill({ json: event });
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
              phone: '',
              mobile: '',
              detailsUnavailable: false,
            },
          ],
          location: places.find((item) => item.id === event.locationId) ?? null,
          eventType: types.find((item) => item.id === event.eventTypeId),
          package: packages.find((item) => item.id === event.packageId),
          activities: [],
          websiteInquiryAvailable: false,
        },
      });
    if (path === '/api/v1/locations' && write) {
      const place = {
        ...request.postDataJSON(),
        id: `cccccccc-1111-4111-8111-11111111111${places.length + 1}`,
        version: 1,
      };
      places.push(place);
      return route.fulfill({ status: 201, json: place });
    }
    if (path.startsWith('/api/v1/locations/')) {
      const place = places.find((item) => path.endsWith(item.id))!;
      Object.assign(place, request.postDataJSON(), {
        version: place.version + 1,
      });
      return route.fulfill({ json: place });
    }
    if (path === '/api/v1/locations') return route.fulfill({ json: places });
    if (path === '/api/v1/address-suggestions')
      return route.fulfill({
        json: /gym/i.test(request.postData() ?? '') ? [suggestion] : [],
      });
    if (path === '/api/v1/master-data/event_type')
      return route.fulfill({ json: types });
    if (path === '/api/v1/master-data/package')
      return route.fulfill({ json: packages });
    if (path === '/api/v1/events')
      return route.fulfill({
        json: { events: [event], timeZone: 'Europe/Berlin' },
      });
    if (path === '/api/v1/statuses')
      return route.fulfill({ json: [{ code: 'booked', label: 'Gebucht' }] });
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
  return { saves, places };
}
async function sound(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  // Let the panel settle; colours are measured without a running transition.
  await page.waitForTimeout(300);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}
const change = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp('^' + name + ' ändern') });

test('a day is enough for the date, times come on request', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { saves } = await openRecord(page);
  await change(page, 'Termin').click();
  await expect(page.getByLabel('Terminbeginn')).toHaveCount(0);
  await sound(page);
  await page.getByLabel('Eventdatum').fill('2031-07-19');
  await page.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(change(page, 'Termin')).toHaveText('19. Juli 2031');
  expect(saves.at(-1)).toMatchObject({
    eventDate: '2031-07-19',
    startsAt: null,
    endsAt: null,
  });
  await change(page, 'Termin').click();
  await page.getByRole('button', { name: 'Genauen Zeitraum angeben' }).click();
  const begin = page.getByLabel('Terminbeginn', { exact: true });
  await expect(begin).toHaveValue('2031-07-19T18:00');
  // The end keeps its distance to a moved start.
  await begin.fill('2031-07-19T17:00');
  await expect(page.getByLabel('Terminende', { exact: true })).toHaveValue(
    '2031-07-19T22:00',
  );
  await sound(page);
  await page.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(change(page, 'Termin')).toContainText('17:00');
  await change(page, 'Termin').click();
  await page.getByRole('button', { name: 'Nur Datum angeben' }).click();
  await page.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(change(page, 'Termin')).toHaveText('19. Juli 2031');
  await change(page, 'Paket').click();
  await page.getByRole('button', { name: 'Fotobox Premium' }).click();
  await expect(change(page, 'Paket')).toHaveText('Fotobox Premium');
});

test('one field takes a found place, a saved place or a plain name', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { saves, places } = await openRecord(page);
  const card = page.locator('.event-aside-location'),
    field = page.getByLabel('Ort suchen oder neu eingeben');
  await change(page, 'Ort').click();
  await field.fill('Fiktiv-Gym');
  await expect(card.getByText('Schulweg 3')).toBeVisible();
  await sound(page);
  await card.getByRole('button', { name: /Schulweg 3/ }).click();
  await expect(field).toHaveCount(0);
  await expect(card).toContainText('Fiktiv-Gymnasium');
  expect(places.at(-1)).toMatchObject({
    name: 'Fiktiv-Gymnasium',
    street: 'Schulweg 3',
    postalCode: '12345',
  });
  await change(page, 'Ort').click();
  await field.fill('Xyz Saal');
  await expect(card.getByText(/Keine Vorschläge gefunden/)).toBeVisible();
  await field.press('Enter');
  await expect(card).toContainText('Xyz Saal');
  await card.getByRole('button', { name: 'Anschrift ergänzen' }).click();
  await page.getByLabel('Straße und Hausnummer').fill('Saalweg 5');
  await page.getByRole('button', { name: 'Anschrift speichern' }).click();
  await expect(card).toContainText('Saalweg 5');
  await change(page, 'Ort').click();
  await card.getByRole('button', { name: /Fiktive Scheune/ }).click();
  await expect(card).toContainText('Feldweg 2');
  await change(page, 'Ort').click();
  await card.getByRole('button', { name: 'Ort entfernen' }).click();
  await expect(card).toContainText('Ort offen.');
  expect(saves.at(-1)).toMatchObject({
    locationId: null,
    venueOverride: false,
  });
});
