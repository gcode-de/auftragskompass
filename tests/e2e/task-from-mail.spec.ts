import { expect, test } from '@playwright/test';

// DESIGN-58 (Nr. 23, zweite Einheit): an assigned fictional inbox message
// becomes a task in the event record in one step - prefilled with event and
// source, an empty due date for a deliberate choice - and the created task
// opens the message back in the mailbox.
const id = '11111111-1111-4111-8111-111111111111';
const messageId = '22222222-2222-4222-8222-222222222222';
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
const message = {
  id: messageId,
  subject: 'Fiktive Rückfrage zur Abholung',
  direction: 'in',
  sendState: 'none',
  from: 'gast@example.invalid',
  to: 'info@example.invalid',
  createdAt: '2031-07-10T11:00:00Z',
  sentAt: null,
  scheduledFor: null,
  sendErrorCode: null,
  eventId: id,
  eventName: 'Fiktive Sommerhochzeit',
  eventDate: '2031-07-12',
  editState: 'open',
  contactId: null,
  hasAttachments: false,
};

test('an assigned message becomes a task and opens back in the mailbox', async ({
  page,
}) => {
  let task: Record<string, unknown> | null = null;
  let posts = 0;
  let lastBody: Record<string, unknown> | null = null;
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (path === '/api/v1/mail/messages' && url.searchParams.get('folder'))
      return route.fulfill({ json: [message] });
    if (path === '/api/v1/mail/messages/' + messageId)
      return route.fulfill({
        json: { ...message, revision: '1', bodyText: 'Fiktiv', cc: '' },
      });
    if (path === '/api/v1/website-inquiries')
      return route.fulfill({
        json: { items: [], total: 0, offset: 0, limit: 25 },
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
    if (path === '/api/v1/tasks' && request.method() === 'GET')
      return route.fulfill({
        headers: { 'x-tenant-time-zone': 'Europe/Berlin' },
        json: task ? [task] : [],
      });
    if (path === '/api/v1/tasks' && request.method() === 'POST') {
      posts += 1;
      lastBody = request.postDataJSON() as Record<string, unknown>;
      task = {
        id: 'task-1',
        ...lastBody,
        eventName: 'Fiktive Sommerhochzeit',
        eventDate: '2031-07-12',
        eventTypeName: null,
        workflowName: null,
        pinned: false,
        contactPhone: null,
        occurrence: 0,
        repeatMax: null,
        lapsed: false,
        status: 'open',
        resolvedAt: null,
        version: 1,
      };
      return route.fulfill({ status: 201, json: task });
    }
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

  // The mailbox offers the task link for the assigned message.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#postfach');
  await page
    .getByRole('button', { name: /Fiktive Rückfrage zur Abholung/ })
    .click();
  const taskLink = page.getByRole('link', {
    name: 'Als Aufgabe: Fiktive Rückfrage zur Abholung',
  });
  await expect(taskLink).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('task-from-mail-reader.png'),
  });

  // The link opens the record with the prefilled form; the due date stays
  // empty for a deliberate choice.
  await taskLink.click();
  await expect(
    page.getByRole('heading', { name: 'Fiktive Sommerhochzeit' }),
  ).toBeVisible();
  const record = page.getByRole('region', {
    name: 'Event-Details',
    exact: true,
  });
  const form = record.locator('.task-form');
  await expect(form).toBeVisible();
  await expect(form.getByLabel('Titel')).toHaveValue(
    'Fiktive Rückfrage zur Abholung',
  );
  await expect(form.getByLabel('Fällig am')).toHaveValue('');
  await expect(
    form.getByText(/^Quelle: Nachricht vom \d{2}\.\d{2}\.\d{4}/),
  ).toBeVisible();

  // One deliberate date saves exactly one sourced task.
  await form.getByLabel('Fällig am').fill('2031-07-15');
  await form.getByRole('button', { name: 'Aufgabe anlegen' }).click();
  await expect(record.getByText('Aufgabe angelegt.')).toBeVisible();
  expect(posts).toBe(1);
  expect(lastBody).toMatchObject({
    title: 'Fiktive Rückfrage zur Abholung',
    eventId: id,
    dueDate: '2031-07-15',
    source: { kind: 'mail', id: messageId },
  });

  // "Zur Quelle" sits in the row's ⋯ menu (Nr. 45) and opens the message.
  const row = record.getByRole('listitem').filter({
    hasText: 'Fiktive Rückfrage zur Abholung',
  });
  await row
    .getByRole('button', {
      name: 'Weitere Aktionen: Fiktive Rückfrage zur Abholung',
    })
    .click();
  await row
    .getByRole('button', { name: 'Zur Quelle: Fiktive Rückfrage zur Abholung' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Fiktive Rückfrage zur Abholung' }),
  ).toBeVisible();
  await expect(page.locator('.event-mail-body')).toContainText('Fiktiv');
  await page.screenshot({
    path: test.info().outputPath('task-from-mail-back.png'),
  });

  // A narrow width keeps the reader actions reachable.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole('link', {
      name: 'Als Aufgabe: Fiktive Rückfrage zur Abholung',
    }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: test.info().outputPath('task-from-mail-mobile-390.png'),
  });
});
