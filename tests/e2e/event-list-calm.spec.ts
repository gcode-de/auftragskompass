import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// EVENT-ROW-01: a row answers when, what and how it stands; anything else
// speaks up only when there is something to do.
const day = (offset: number) => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
};
const id = (n: number) =>
  `${String(n).padStart(8, '0')}-1111-4111-8111-111111111111`;
const unit = (name: string, change = {}) => ({
  unitId: id(70),
  name,
  code: 'F1',
  ordinal: 1,
  state: 'booked',
  stale: false,
  unitEnabled: true,
  resourceState: 'active',
  resourceBlocked: false,
  conflict: false,
  ...change,
});
const held = (...units: object[]) => ({
  units,
  assigned: units.length,
  booked: units.length,
  hold: 0,
  conflict: false,
});
const event = (n: number, name: string, offset: number, change = {}) => ({
  id: id(n),
  version: 1,
  name,
  status: 'booked',
  stateId: null,
  eventTypeId: id(80),
  packageId: null,
  locationId: null,
  venue: 'Fiktivhalle Musterstadt',
  venueOverride: true,
  primaryContactId: id(90),
  additionalContactIds: [],
  source: 'manual',
  eventDate: day(offset),
  startsAt: day(offset) + 'T16:00:00Z',
  endsAt: day(offset) + 'T21:00:00Z',
  timeZone: 'Europe/Berlin',
  description: '',
  notesHtml: '',
  resources: held(unit('Fiktivbox'), unit('Drucker', { unitId: id(71) })),
  ...change,
});
const events = [
  event(1, 'Hochzeit Fiktivmann', 5),
  event(2, 'Sommerfest der Fiktiven Werke mit einem langen Namen', 6, {
    eventTypeId: id(81),
    resources: held(),
  }),
  event(3, 'Geburtstag Beispiel', 12, {
    status: 'option',
    startsAt: null,
    endsAt: null,
    resources: held(),
  }),
  event(4, 'Anfrage Gartenhochzeit', 12, {
    status: 'inquiry',
    source: 'Website: Kontakt',
    venue: null,
    resources: held(),
  }),
  event(5, 'Vereinsfeier Musterdorf', 19, {
    status: 'cancelled',
    resources: held(),
  }),
  event(6, 'Abschlussball Fiktivschule', 26, { startsAt: null, endsAt: null }),
  event(7, 'Firmenlauf Beispielstadt', 40, {
    resources: held(unit('Fiktivbox', { resourceBlocked: true })),
  }),
  event(8, 'Taufe Musterkind', 47, { venue: null }),
];
async function open(page: Page) {
  await page.route('**/api/**', (route) => {
    const url = new URL(route.request().url()),
      json = (value: unknown) => route.fulfill({ json: value });
    if (url.pathname === '/api/v1/events')
      return json({
        timeZone: 'Europe/Berlin',
        filterCounts: { undated: 0, inquiries: 1 },
        events,
      });
    if (url.pathname === '/api/v1/statuses')
      return json([
        { code: 'inquiry', label: 'Anfrage' },
        { code: 'option', label: 'Option' },
        { code: 'booked', label: 'Gebucht' },
        { code: 'unavailable', label: 'Nicht verfügbar' },
        { code: 'cancelled', label: 'Annulliert' },
      ]);
    if (url.pathname === '/api/v1/master-data/event_type')
      return json([
        { id: id(80), name: 'Hochzeit', state: 'active' },
        { id: id(81), name: 'Firmenfeier', state: 'active' },
      ]);
    if (url.pathname === '/api/v1/contacts')
      return json([{ id: id(90), name: 'Fiktive Kundin', addressForm: 'du' }]);
    if (url.pathname === '/api/v1/tasks')
      return json([
        {
          id: id(60),
          eventId: id(1),
          title: 'Fiktive Anzahlung prüfen',
          description: '',
          status: 'open',
          dueDate: day(-2),
          dueTime: null,
          version: 1,
        },
      ]);
    return json([]);
  });
  await page.route('**/auth/me', (route) =>
    route.fulfill({
      headers: { 'x-auth-mode': 'password' },
      json: { email: 'fictional@example.invalid', csrfToken: 'csrf' },
    }),
  );
  await page.goto('/#events');
  await expect(page.locator('.event-summary')).toHaveCount(events.length - 1);
}
for (const [width, scheme] of [
  [320, 'light'],
  [390, 'light'],
  [390, 'dark'],
  [1100, 'light'],
  [1280, 'light'],
] as const)
  test(`the list is calm and complete at ${width}px in ${scheme} mode`, async ({
    page,
  }, info) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const row = (name: string) =>
      page.locator('.event-card').filter({ hasText: name });
    // Date, name, time, customer, place, state and occasion on every width.
    for (const text of [
      '17–22 Uhr',
      'Fiktive Kundin',
      'Fiktivhalle Musterstadt',
      'Gebucht',
      'Hochzeit',
    ])
      await expect(
        row('Hochzeit Fiktivmann').getByText(text).last(),
      ).toBeVisible();
    await expect(page.locator('.event-open-points')).toHaveText([
      'Überfällig: Fiktive Anzahlung prüfen',
      'Keine Ressource',
      'Fiktivbox nicht einsatzbereit',
    ]);
    // Without a place the state still takes the same position in its row.
    const states = await Promise.all(
      (await page.locator('.event-body > .event-status').all()).map(
        async (state) => (await state.boundingBox())!.x,
      ),
    );
    for (const x of states) expect(x).toBeCloseTo(states[0]!, 0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(
      (await new AxeBuilder({ page }).include('.event-results').analyze())
        .violations,
    ).toEqual([]);
    await page.screenshot({
      path: info.outputPath(`calm-${width}-${scheme}.png`),
      fullPage: true,
    });
  });
