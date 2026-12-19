import { expect, test } from '@playwright/test';

// DESIGN-59 (Nr. 24, zweite Einheit): the logistics area of the event record.
// An agreed kind shows window, place, contact and the conflict text; the
// checklist decides "erledigt" without touching the reservation, and a new
// kind saves through one deliberate form.
const id = '11111111-1111-4111-8111-111111111111';
const event = {
  id,
  version: 3,
  name: 'Fiktive Sommerhochzeit',
  status: 'booked',
  eventDate: '2031-07-12',
  startsAt: '2031-07-12T16:00:00.000Z',
  endsAt: '2031-07-12T22:00:00.000Z',
  timeZone: 'Europe/Berlin',
  eventTypeId: null,
  packageId: null,
  locationId: null,
  venue: 'Fiktivhof\nMusterweg 1\n12345 Beispielstadt',
  venueOverride: true,
  primaryContactId: null,
  additionalContactIds: [],
  source: 'Empfehlung',
  description: 'Fiktive Beschreibung für den Test.',
  notesHtml: '',
  cancellationReasonId: null,
};
type Row = {
  id: string;
  kind: 'pickup' | 'delivery' | 'return';
  windowStart: string | null;
  windowEnd: string | null;
  location: string;
  contactId: string | null;
  contactName: string | null;
  checklist: { id: string; label: string; done: boolean }[];
  done: boolean;
  version: number;
  conflicts: {
    reservationId: string;
    resourceName: string;
    startsAt: string;
    endsAt: string;
  }[];
};
const pickup: Row = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  kind: 'pickup',
  windowStart: '2031-07-12T12:00:00.000Z',
  windowEnd: '2031-07-12T14:00:00.000Z',
  location: 'Fiktivhof',
  contactId: '22222222-2222-4222-8222-222222222222',
  contactName: 'Fiktive Ansprechpartnerin',
  checklist: [
    { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', label: 'Kabel', done: true },
    {
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      label: 'Dekoration',
      done: false,
    },
  ],
  done: false,
  version: 3,
  conflicts: [
    {
      reservationId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      resourceName: 'Fiktive Fotobox',
      startsAt: '2031-07-12T13:00:00.000Z',
      endsAt: '2031-07-12T15:00:00.000Z',
    },
  ],
};

test('the logistics area shows agreements and saves them without moving anything', async ({
  page,
}) => {
  let rows: Row[] = [pickup];
  const puts: Record<string, unknown>[] = [];
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === `/api/v1/events/${id}/logistics` && request.method() === 'GET')
      return route.fulfill({ json: rows });
    if (
      path.startsWith(`/api/v1/events/${id}/logistics/`) &&
      request.method() === 'PUT'
    ) {
      const body = request.postDataJSON() as Record<string, unknown>;
      puts.push(body);
      const kind = path.slice(path.lastIndexOf('/') + 1) as Row['kind'];
      const existing = rows.find((row) => row.kind === kind);
      const checklist = Array.isArray(body.checklist)
        ? (
            body.checklist as { id?: string; label: string; done: boolean }[]
          ).map((item, index) => ({
            id: item.id ?? `item-${kind}-${index}`,
            label: item.label,
            done: item.done,
          }))
        : (existing?.checklist ?? []);
      const saved: Row = {
        id: existing?.id ?? `row-${kind}`,
        kind,
        windowStart:
          body.windowStart === undefined
            ? (existing?.windowStart ?? null)
            : (body.windowStart as string | null),
        windowEnd:
          body.windowEnd === undefined
            ? (existing?.windowEnd ?? null)
            : (body.windowEnd as string | null),
        location:
          body.location === undefined
            ? (existing?.location ?? '')
            : (body.location as string),
        contactId: existing?.contactId ?? null,
        contactName: existing?.contactName ?? null,
        checklist,
        done: checklist.length
          ? checklist.every((item) => item.done)
          : ((body.done as boolean) ?? existing?.done ?? false),
        version: (existing?.version ?? 0) + 1,
        conflicts: existing?.conflicts ?? [],
      };
      rows = [...rows.filter((row) => row.kind !== kind), saved];
      return route.fulfill({ json: saved });
    }
    if (path === `/api/v1/events/${id}`)
      return route.fulfill({
        json: {
          event,
          contacts: [],
          location: null,
          eventType: null,
          package: null,
          activities: [],
          websiteInquiryAvailable: false,
        },
      });
    if (path === '/api/v1/contacts')
      return route.fulfill({
        json: [
          {
            id: '22222222-2222-4222-8222-222222222222',
            name: 'Fiktive Ansprechpartnerin',
            state: 'active',
          },
        ],
      });
    if (path === '/api/v1/events')
      return route.fulfill({
        json: { events: [event], timeZone: 'Europe/Berlin' },
      });
    if (path === '/api/v1/statuses')
      return route.fulfill({ json: [{ code: 'booked', label: 'Gebucht' }] });
    return route.fulfill({ json: [] });
  });
  await page.route('**/auth/me', (route) =>
    route.fulfill({
      headers: { 'x-auth-mode': 'password' },
      json: { email: 'fictional@example.invalid', csrfToken: 'synthetic' },
    }),
  );

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#event-' + id);
  await page
    .getByRole('navigation', { name: 'Bereiche des Events' })
    .getByRole('button', { name: 'Logistik' })
    .click();
  const area = page.getByRole('region', { name: 'Logistik', exact: true });

  // The agreed pickup reads in the tenant zone and flags its conflict.
  await expect(area.getByText('12.07.2031, 14:00 – 16:00')).toBeVisible();
  await expect(area.getByText('Fiktivhof')).toBeVisible();
  await expect(area.getByText('Offen')).toBeVisible();
  await area.locator('.logistics-row summary').first().click();
  await expect(
    area.getByText('Ansprechpartner: Fiktive Ansprechpartnerin'),
  ).toBeVisible();
  await expect(
    area.getByText(
      /Zeitfenster überschneidet sich mit Fiktive Fotobox: 12\.07\.2031 15:00 – 17:00/,
    ),
  ).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('event-logistics-area.png'),
  });

  // Ticking the open checklist point decides the row - and keeps the version.
  // The controlled checkbox only flips after the saved row arrives.
  await area.getByLabel('Dekoration').click();
  await expect(area.getByLabel('Dekoration')).toBeChecked();
  await expect(area.getByText('Checkliste aktualisiert.')).toBeVisible();
  expect(puts).toHaveLength(1);
  expect(puts[0]).toMatchObject({ version: 3 });
  await expect(area.getByText('Erledigt')).toBeVisible();
  // The reservation itself was never touched.
  expect(puts.every((body) => !('reservationId' in body))).toBe(true);

  // A new kind saves through one deliberate form, without a version.
  await area.getByRole('button', { name: 'Lieferung vereinbaren' }).click();
  const form = page.getByRole('form', { name: 'Lieferung vereinbaren' });
  await form.getByLabel('Zeitfenster Anfang').fill('2031-07-12T15:00');
  await form.getByLabel('Zeitfenster Ende').fill('2031-07-12T17:00');
  await form.getByLabel('Ort').fill('Saal Nord');
  await form.getByRole('button', { name: 'Punkt hinzufügen' }).click();
  await form.getByLabel('Zubehör 1').fill('Standfuß');
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(area.getByText('Lieferung gespeichert.')).toBeVisible();
  expect(puts).toHaveLength(2);
  expect(puts[1]).toMatchObject({
    windowStart: '2031-07-12T13:00:00Z',
    windowEnd: '2031-07-12T15:00:00Z',
    location: 'Saal Nord',
  });
  expect(puts[1]!.version).toBeUndefined();
  await expect(area.getByText('12.07.2031, 15:00 – 17:00')).toBeVisible();

  // Narrow widths keep every control reachable without scrolling sideways.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    area.getByRole('button', { name: 'Rückgabe vereinbaren' }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: test.info().outputPath('event-logistics-390.png'),
  });
  await page.setViewportSize({ width: 320, height: 720 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.screenshot({
    path: test.info().outputPath('event-logistics-320.png'),
  });
});
