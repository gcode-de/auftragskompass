import { expect, test, type Page } from '@playwright/test';

// UX-Prüfung Nr. 35 (DESIGN-70): the way search → contact → event must return
// to the original hit with its filter, position and focus. Fictional rows
// only; the mocked API keeps the filtered list long enough that the target
// hit sits outside the first screen on a desktop viewport.

const targetEventId = 'aaaaaaaa-0000-4000-8000-000000000001';
const contactId = 'bbbbbbbb-0000-4000-8000-000000000001';

function eventRow(id: string, name: string) {
  return {
    id,
    version: 1,
    name,
    status: 'inquiry',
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
    source: '',
    description: '',
    notesHtml: '',
  };
}

// The first 29 hits stay above the target so it needs scrolling; one row
// does not match the query and proves the filtered list afterwards.
const events = [
  ...Array.from({ length: 28 }, (_, index) =>
    eventRow(
      'cccccccc-0000-4000-8000-0000000000' + String(index + 1).padStart(2, '0'),
      'Fiktive Feier ' + String(index + 1).padStart(2, '0'),
    ),
  ),
  eventRow('cccccccc-0000-4000-8000-000000000029', 'Fiktive Other Party'),
  eventRow(targetEventId, 'Fiktive Feier Ziel'),
];
const contact = {
  id: contactId,
  version: 1,
  kind: 'private',
  name: 'Fiktive Person',
  firstName: '',
  contactPerson: '',
  street: '',
  postalCode: '',
  city: '',
  country: 'DE',
  email: '',
  phone: '',
  mobile: '',
  state: 'active',
};

async function open(page: Page) {
  await page.route('**/api/**', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const query = url.searchParams.get('q')?.toLowerCase() ?? '';
    if (path === '/api/v1/events') {
      const rows = query
        ? events.filter((row) => row.name.toLowerCase().includes(query))
        : events;
      return route.fulfill({
        json: { events: rows, timeZone: 'Europe/Berlin' },
      });
    }
    if (path === '/api/v1/events/' + targetEventId)
      return route.fulfill({
        json: {
          event: events.at(-1),
          contacts: [],
          location: null,
          eventType: null,
          package: null,
          activities: [],
          websiteInquiryAvailable: false,
        },
      });
    if (path === '/api/v1/contacts') {
      const rows = query
        ? [contact].filter((row) => row.name.toLowerCase().includes(query))
        : [contact];
      return route.fulfill({ json: rows });
    }
    if (path === '/api/v1/contacts/' + contactId)
      return route.fulfill({ json: contact });
    if (path === '/api/v1/contacts/' + contactId + '/events')
      return route.fulfill({ json: [] });
    if (path === '/api/v1/statuses')
      return route.fulfill({ json: [{ code: 'inquiry', label: 'Anfrage' }] });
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
}

test('the event hit returns with filter, position and focus by keyboard and browser back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await page.goto('/?q=Feier#search');
  const hit = page.getByRole('link', { name: /Fiktive Feier Ziel/ });
  await expect(hit).toBeVisible();
  // The target sits outside the first screen on this long, filtered list.
  await hit.scrollIntoViewIfNeeded();
  await hit.focus();
  const place = (await hit.boundingBox())!.y;
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('navigation', { name: 'Bereiche des Events' }),
  ).toBeVisible();
  // Browser back returns to the same search hit.
  await page.goBack();
  await expect(page).toHaveURL(/\?q=Feier#search/);
  await expect(hit).toBeVisible();
  // The filter survives: the non-matching row stays out of the list.
  await expect(
    page.getByRole('link', { name: /Fiktive Other Party/ }),
  ).toHaveCount(0);
  // The hit keeps its place and the keyboard focus.
  await expect(hit).toBeInViewport();
  expect((await hit.boundingBox())!.y).toBeCloseTo(place, 0);
  await expect(hit).toBeFocused();
});

test('the contact hit returns with filter and focus by browser back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await page.goto('/?q=Fiktive+Person#search');
  const hit = page.getByRole('link', { name: /Fiktive Person/ });
  await expect(hit).toBeVisible();
  await hit.click();
  await expect(
    page.getByRole('region', { name: 'Kontakt-Details', exact: true }),
  ).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\?q=Fiktive\+Person#search/);
  await expect(hit).toBeVisible();
  await expect(hit).toBeInViewport();
  await expect(hit).toBeFocused();
});

test('a deleted event hit leaves the usable list behind', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  // The list no longer contains the targeted event.
  await page.route('**/api/v1/events?**', (route) =>
    route.fulfill({
      json: { events: events.slice(0, 2), timeZone: 'Europe/Berlin' },
    }),
  );
  await page.goto('/?q=Feier#search');
  await page.evaluate((id) => {
    window.location.hash = '#event-' + id;
  }, targetEventId);
  // The unknown target settles into the plain list instead of an empty detail.
  await expect(
    page.getByRole('link', { name: /Fiktive Feier 01/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Bereiche des Events' }),
  ).toHaveCount(0);
});
