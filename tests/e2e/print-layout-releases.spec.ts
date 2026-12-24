import { expect, test } from '@playwright/test';

// DESIGN-60 (Nr. 25, zweite Einheit): the release trail of the print layout
// files in the event's sidebar. The active file shows version, release and
// device state; a new file never inherits the release of an older one, and
// the release comes from one deliberate action.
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
type ReleaseFile = {
  uploadId: string;
  fileName: string | null;
  note: string | null;
  receivedAt: string;
  version: number;
  approvedAt: string | null;
  approvedBy: string | null;
  deviceCheckedAt: string | null;
  deviceCheckedBy: string | null;
};
const v2: ReleaseFile = {
  uploadId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  fileName: 'layout-v2.pdf',
  note: null,
  receivedAt: '2031-07-03T10:00:00Z',
  version: 2,
  approvedAt: null,
  approvedBy: null,
  deviceCheckedAt: null,
  deviceCheckedBy: null,
};
const v1: ReleaseFile = {
  uploadId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  fileName: 'layout-v1.pdf',
  note: null,
  receivedAt: '2031-07-01T10:00:00Z',
  version: 1,
  approvedAt: '2031-07-02T12:00:00Z',
  approvedBy: 'releases@example.invalid',
  deviceCheckedAt: '2031-07-02T14:00:00Z',
  deviceCheckedBy: 'releases@example.invalid',
};

test('the sidebar names the active file, its pending release and the history', async ({
  page,
}) => {
  let files: ReleaseFile[] = [v2, v1];
  const puts: { url: string; body: unknown }[] = [];
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (
      path === `/api/v1/events/${id}/print-layout-files` &&
      request.method() === 'GET'
    )
      return route.fulfill({ json: files });
    if (
      path.startsWith(`/api/v1/events/${id}/print-layout-files/`) &&
      request.method() === 'PUT'
    ) {
      const body = request.postDataJSON() as { checked?: boolean };
      puts.push({ url: path, body });
      const uploadId = path.split('/print-layout-files/')[1]!.split('/')[0]!;
      files = files.map((file) =>
        file.uploadId !== uploadId
          ? file
          : path.endsWith('/approval')
            ? {
                ...file,
                approvedAt: '2031-07-05T12:00:00Z',
                approvedBy: 'releases@example.invalid',
              }
            : body.checked
              ? {
                  ...file,
                  deviceCheckedAt: '2031-07-06T09:30:00Z',
                  deviceCheckedBy: 'releases@example.invalid',
                }
              : {
                  ...file,
                  deviceCheckedAt: null,
                  deviceCheckedBy: null,
                },
      );
      return route.fulfill({
        json: files.find((file) => file.uploadId === uploadId)!,
      });
    }
    if (path === `/api/v1/events/${id}/print-layout`)
      return route.fulfill({
        json: { mode: 'auto', included: true, source: null },
      });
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
    if (path === '/api/v1/contacts') return route.fulfill({ json: [] });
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
  const section = page.locator('.event-aside-print');
  await expect(section).toBeVisible();
  // The newest file is active, carries no release and names the history.
  await expect(section.getByText('layout-v2.pdf')).toBeVisible();
  await expect(section.getByText('Version 2')).toBeVisible();
  await expect(section.getByText('Freigabe ausstehend')).toBeVisible();
  await expect(section.getByText('Nicht auf Gerät geprüft')).toBeVisible();
  const history = section.locator('.print-layout-history');
  await expect(history).toBeVisible();
  await history.locator('summary').click();
  await expect(history).toContainText(
    'Freigegeben von releases@example.invalid am 02.07.2031, 14:00',
  );
  await expect(history).toContainText('Auf Gerät geprüft am 02.07.2031, 16:00');
  await page.screenshot({
    path: test.info().outputPath('print-layout-releases.png'),
  });

  // One deliberate release belongs to the active version alone.
  await section.getByRole('button', { name: 'Freigeben' }).click();
  await expect(
    section.getByText(
      'Freigegeben von releases@example.invalid am 05.07.2031, 14:00',
    ),
  ).toBeVisible();
  await expect(section.getByRole('button', { name: 'Freigeben' })).toHaveCount(
    0,
  );
  expect(puts).toHaveLength(1);
  expect(puts[0]!.body).toEqual({});

  // The device check toggles independently of the release.
  await section.getByRole('button', { name: 'Auf Gerät prüfen' }).click();
  await expect(
    section.getByText('Auf Gerät geprüft am 06.07.2031, 11:30'),
  ).toBeVisible();
  expect(puts).toHaveLength(2);
  expect(puts[1]!.body).toEqual({ checked: true });

  // A narrow width keeps the trail reachable without sideways scrolling.
  await page.setViewportSize({ width: 390, height: 844 });
  const aside = page.locator('.event-aside-rest');
  const toggle = aside.locator(':scope > summary');
  if (await toggle.isVisible()) await toggle.click();
  await expect(section.getByText('Version 2')).toBeVisible();
  await expect(
    section.getByText(
      'Freigegeben von releases@example.invalid am 05.07.2031, 14:00',
    ),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: test.info().outputPath('print-layout-releases-390.png'),
  });
});
