import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// DESIGN-58 (Nr. 23): a fictional event note becomes a task in one step -
// prefilled with event and source, an empty due date for a deliberate
// choice, and both ways back between note and task.
const id = '11111111-1111-4111-8111-111111111111';
const contactId = '22222222-2222-4222-8222-222222222222';
const noteId = 'note-1';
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
  primaryContactId: contactId,
  additionalContactIds: [],
  source: 'Empfehlung',
  description: 'Fiktive Beschreibung für den Test.',
  notesHtml: '',
  cancellationReasonId: null,
};

test('a note becomes a task with a deliberate date and stays traceable', async ({
  page,
}) => {
  let task: Record<string, unknown> | null = null;
  let posts = 0;
  let lastBody: Record<string, unknown> | null = null;
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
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
              phone: '+49 30 000000',
              mobile: '',
              detailsUnavailable: false,
            },
          ],
          location: null,
          eventType: null,
          package: null,
          activities: [],
          websiteInquiryAvailable: false,
        },
      });
    if (path === `/api/v1/events/${id}/notes`)
      return route.fulfill({
        json: [
          {
            id: noteId,
            bodyHtml: '<p>Rückruf zur Abholung</p>',
            createdAt: '2031-07-10T11:00:00Z',
            author: 'notes.owner@example.invalid',
          },
        ],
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
      return route.fulfill({
        json: [
          { code: 'inquiry', label: 'Anfrage' },
          { code: 'booked', label: 'Gebucht' },
        ],
      });
    return route.fulfill({ json: [] });
  });
  await page.route('**/auth/me', (route) =>
    route.fulfill({
      headers: { 'x-auth-mode': 'password' },
      json: { email: 'fictional@example.invalid', csrfToken: 'synthetic' },
    }),
  );

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#event-' + id);
  const record = page.getByRole('region', {
    name: 'Event-Details',
    exact: true,
  });
  await expect(
    page.getByRole('heading', { name: 'Fiktive Sommerhochzeit' }),
  ).toBeVisible();
  const notes = record.getByRole('region', { name: 'Notizen' });
  await expect(notes.getByText('Rückruf zur Abholung')).toBeVisible();

  // "Als Aufgabe" opens the prefilled form in the task area; the due date
  // stays empty for a deliberate choice.
  await notes.getByRole('button', { name: /^Als Aufgabe: Notiz vom / }).click();
  const form = record.locator('.task-form');
  await expect(form).toBeVisible();
  await expect(form.getByLabel('Titel')).toHaveValue('Rückruf zur Abholung');
  await expect(form.getByLabel('Fällig am')).toHaveValue('');
  await expect(
    form.getByText(/^Quelle: Notiz vom \d{2}\.\d{2}\.\d{4}/),
  ).toBeVisible();
  await expect(form.getByLabel('Titel')).toBeFocused();
  const violations = await new AxeBuilder({ page })
    .include('.task-form')
    .analyze();
  expect(violations.violations).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: test.info().outputPath('task-from-note-form-390.png'),
  });

  // Cancelling leaves no task behind.
  await form.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(form).toBeHidden();
  expect(posts).toBe(0);

  // The second attempt picks the date deliberately and saves exactly once.
  await record
    .getByRole('navigation', { name: 'Bereiche des Events' })
    .getByRole('button', { name: 'Details' })
    .click();
  await notes.getByRole('button', { name: /^Als Aufgabe: Notiz vom / }).click();
  await expect(form).toBeVisible();
  await form.getByLabel('Fällig am').fill('2031-07-15');
  await form.getByRole('button', { name: 'Aufgabe anlegen' }).click();
  await expect(record.getByText('Aufgabe angelegt.')).toBeVisible();
  expect(posts).toBe(1);
  expect(lastBody).toMatchObject({
    title: 'Rückruf zur Abholung',
    eventId: id,
    dueDate: '2031-07-15',
    source: { kind: 'note', id: noteId },
  });
  const row = record.getByRole('listitem').filter({
    hasText: 'Rückruf zur Abholung',
  });
  await expect(row).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('task-from-note-row-390.png'),
  });

  // "Zur Quelle" sits in the row's ⋯ menu (Nr. 45) and returns to the note.
  await row
    .getByRole('button', { name: 'Weitere Aktionen: Rückruf zur Abholung' })
    .click();
  await row
    .getByRole('button', { name: 'Zur Quelle: Rückruf zur Abholung' })
    .click();
  await expect(page.locator('#note-' + noteId)).toBeFocused();
  await expect(
    notes.getByRole('button', { name: /^Zur Aufgabe: Notiz vom / }),
  ).toBeVisible();

  // "Zur Aufgabe" leads to the task and focuses it.
  await notes.getByRole('button', { name: /^Zur Aufgabe: Notiz vom / }).click();
  await expect(
    record.getByRole('button', { name: 'Bearbeiten: Rückruf zur Abholung' }),
  ).toBeFocused();

  // Desktop: the same paths stay clean and without overflow.
  await page.setViewportSize({ width: 1440, height: 900 });
  await record
    .getByRole('navigation', { name: 'Bereiche des Events' })
    .getByRole('button', { name: 'Details' })
    .click();
  await expect(notes.getByText('Rückruf zur Abholung')).toBeVisible();
  await notes.getByRole('button', { name: /^Zur Aufgabe: Notiz vom / }).click();
  // Nr. 45: the source link lives in the row's ⋯ menu.
  await record
    .getByRole('button', { name: 'Weitere Aktionen: Rückruf zur Abholung' })
    .click();
  await expect(
    record.getByRole('button', { name: 'Zur Quelle: Rückruf zur Abholung' }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(1440);
  await page.screenshot({
    path: test.info().outputPath('task-from-note-desktop-1440.png'),
  });

  // A very narrow width keeps the note actions reachable.
  await page.setViewportSize({ width: 320, height: 700 });
  await record
    .getByRole('navigation', { name: 'Bereiche des Events' })
    .getByRole('button', { name: 'Details' })
    .click();
  await expect(
    notes.getByRole('button', { name: /^Als Aufgabe: Notiz vom / }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.screenshot({
    path: test.info().outputPath('task-from-note-notes-320.png'),
  });
});
