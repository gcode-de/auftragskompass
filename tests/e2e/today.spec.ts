import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// TODAY-01: the start page fits every width and both themes.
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
const event = (n: number, name: string, offset: number, change = {}) => ({
  id: id(n),
  version: 1,
  name,
  status: 'booked',
  stateId: null,
  eventTypeId: null,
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
  resources: {
    units: [
      {
        unitId: id(70),
        name: 'Fiktivbox',
        code: 'F1',
        ordinal: 1,
        state: 'booked',
        stale: false,
        unitEnabled: true,
        resourceState: 'active',
        resourceBlocked: false,
        conflict: false,
      },
    ],
    assigned: 1,
    booked: 1,
    hold: 0,
    conflict: false,
  },
  ...change,
});
for (const theme of ['light', 'dark'] as const)
  test(`the start page answers what matters today in ${theme} mode`, async ({
    page,
  }, info) => {
    await page.route('**/api/**', (route) => {
      const url = new URL(route.request().url()),
        json = (value: unknown) => route.fulfill({ json: value });
      if (url.pathname === '/api/v1/events')
        return json({
          timeZone: 'Europe/Berlin',
          filterCounts: { undated: 0, inquiries: 2 },
          events:
            url.searchParams.get('status') === 'inquiry'
              ? [
                  event(5, 'Fiktive Gartenhochzeit', 90, { status: 'inquiry' }),
                  event(6, 'Fiktiver Firmenlauf', 40, {
                    status: 'inquiry',
                    eventDate: null,
                  }),
                ]
              : [
                  event(1, 'Fiktive Weihnachtsfeier', 0),
                  event(2, 'Hochzeit Erdacht und Beispiel', 1, {
                    resources: {
                      units: [],
                      assigned: 0,
                      booked: 0,
                      hold: 0,
                      conflict: false,
                    },
                  }),
                  event(3, 'Fiktiver Abiball', 12, { status: 'option' }),
                ],
        });
      if (url.pathname === '/api/v1/website-inquiries')
        return json({ items: [], total: 1, offset: 0, limit: 25 });
      if (url.pathname === '/api/v1/tasks')
        return json(
          ['Druckerpapier nachbestellen', 'Aufbauzeit klären'].map(
            (title, n) => ({
              id: id(20 + n),
              title,
              description: '',
              eventId: n ? id(1) : null,
              eventName: n ? 'Fiktive Weihnachtsfeier' : null,
              eventDate: null,
              eventTypeName: null,
              workflowName: null,
              pinned: false,
              contactPhone: null,
              action: null,
              occurrence: 1,
              repeatMax: null,
              lapsed: false,
              dueDate: day(n - 1),
              dueTime: null,
              status: 'open',
              resolvedAt: null,
              version: 1,
              source: null,
            }),
          ),
        );
      if (url.pathname === '/api/v1/reminders')
        return json([
          {
            kind: 'inquiry',
            subjectId: id(5),
            eventId: id(5),
            eventName: 'Fiktive Gartenhochzeit',
            eventDate: day(90),
            documentNumber: null,
            since: day(-3) + 'T09:00:00.000Z',
            dueAt: day(-1) + 'T09:00:00.000Z',
            state: 'open',
          },
        ]);
      if (url.pathname === '/api/v1/mail/open-inbound')
        return json({
          count: 1,
          items: [
            {
              id: id(50),
              subject: 'Frage zum Aufbau am Samstag',
              from: 'kundin@example.invalid',
              createdAt: day(0) + 'T08:00:00.000Z',
              eventId: null,
            },
          ],
        });
      if (url.pathname === '/api/v1/documents/receivables')
        return json({
          count: 1,
          openMinor: 47600,
          overdueCount: 1,
          overdueMinor: 47600,
        });
      if (url.pathname === '/api/v1/documents')
        return json([
          {
            id: id(30),
            kind: 'invoice',
            state: 'final',
            templateId: null,
            eventId: id(1),
            contactId: null,
            number: 'RE-2031-0001',
            issuedAt: day(-20) + 'T10:00:00.000Z',
            issuedDate: day(-20),
            finalizedAt: null,
            netMinor: 40000,
            taxMinor: 7600,
            grossMinor: 47600,
            version: 1,
            eventName: 'Fiktive Weihnachtsfeier',
            contactName: 'Fiktive Kundin',
            pdfAvailable: true,
            dueDate: day(-6),
            paymentState: 'none',
            openMinor: 47600,
            overdue: true,
          },
        ]);
      return json([]);
    });
    await page.route('**/auth/me', (route) =>
      route.fulfill({
        headers: { 'x-auth-mode': 'password' },
        json: { email: 'fictional@example.invalid', csrfToken: 'synthetic' },
      }),
    );
    await page.addInitScript(
      (value) => localStorage.setItem('ak-theme', value),
      theme,
    );
    await page.goto('/');
    const start = page.getByRole('region', { name: 'Heute', exact: true });
    await expect(
      start.getByText('Fiktive Weihnachtsfeier').first(),
    ).toBeVisible();
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      for (const target of await start.getByRole('link').all())
        expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await page.screenshot({
        path: info.outputPath(`today-${theme}-${width}.png`),
        fullPage: true,
      });
      expect(
        (await new AxeBuilder({ page }).include('.today').analyze()).violations,
      ).toEqual([]);
    }
    // The page leads into the areas and the way back returns to it.
    await start.getByRole('link', { name: 'Alle Anfragen' }).click();
    await expect(page).toHaveURL(/statuses=inquiry#events$/);
    await page.goBack();
    await expect(start).toBeVisible();
  });
