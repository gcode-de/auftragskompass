import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react';
import {
  DueReminders,
  ReminderSettings,
  reminderText,
} from '../../apps/admin/src/Reminders.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const inquiry = {
  kind: 'inquiry',
  subjectId: 'synthetic-event',
  eventId: 'synthetic-event',
  eventName: 'Fictional wedding',
  eventDate: '2031-08-01',
  documentNumber: null,
  since: '2031-03-01T09:00:00Z',
  dueAt: '2031-03-03T09:00:00Z',
} as const;
const offer = {
  ...inquiry,
  kind: 'offer',
  subjectId: 'synthetic-offer',
  eventId: 'synthetic-other',
  eventName: 'Fictional fair',
  documentNumber: 'AN-2031-0007',
} as const;

test('lists due reminders with their event, closes one and can undo it', async () => {
  let open: object[] = [inquiry, offer];
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'PUT') {
      const { state } = JSON.parse(options.body as string) as {
        state: string;
      };
      open =
        state === 'open'
          ? [inquiry, offer]
          : open.filter((row) => row !== inquiry);
      return new Response(null, { status: 204 });
    }
    return Response.json(open);
  });
  vi.stubGlobal('fetch', fetcher);
  render(<DueReminders csrfToken="csrf" />);
  const region = await screen.findByRole('region', {
    name: '2 fällige Erinnerungen',
  });
  expect(
    within(region).getByRole('link', { name: 'Fictional wedding' }),
  ).toHaveProperty('hash', '#event-synthetic-event');
  expect(region.textContent).toContain(
    'Anfrage vom 01.03.2031 ist noch unbeantwortet',
  );
  expect(region.textContent).toContain(
    'Angebot AN-2031-0007 vom 01.03.2031 ohne Reaktion',
  );
  fireEvent.click(
    within(region).getByRole('button', { name: 'Erledigt: Fictional wedding' }),
  );
  await screen.findByRole('region', { name: '1 fällige Erinnerung' });
  expect(fetcher).toHaveBeenCalledWith(
    '/api/v1/reminders/inquiry/synthetic-event',
    expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ state: 'done' }),
      headers: expect.objectContaining({ 'x-csrf-token': 'csrf' }),
    }),
  );
  expect(screen.getByRole('status').textContent).toContain(
    'Als erledigt markiert.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Rückgängig' }));
  await screen.findByRole('region', { name: '2 fällige Erinnerungen' });
  expect(fetcher).toHaveBeenLastCalledWith('/api/v1/reminders');
  // The note opens one render after the change it reports.
  await waitFor(() =>
    expect(screen.getByRole('status').textContent).toBe(
      'Erinnerung wieder geöffnet.',
    ),
  );
  expect(screen.queryByRole('button', { name: 'Rückgängig' })).toBeNull();
});

test('dismissing names its result, a failed save keeps the reminder', async () => {
  let fail = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) =>
      options?.method === 'PUT'
        ? fail
          ? new Response(null, { status: 500 })
          : new Response(null, { status: 204 })
        : Response.json(fail ? [offer] : []),
    ),
  );
  fail = true;
  render(<DueReminders csrfToken="csrf" />);
  const button = await screen.findByRole('button', {
    name: 'Verwerfen: Fictional fair',
  });
  fireEvent.click(button);
  expect(
    await screen.findByText(
      'Speichern fehlgeschlagen. Bitte erneut versuchen.',
    ),
  ).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Verwerfen: Fictional fair' }),
  ).toBeTruthy();
  fail = false;
  fireEvent.click(
    screen.getByRole('button', { name: 'Verwerfen: Fictional fair' }),
  );
  expect(await screen.findByText(/Erinnerung verworfen\./)).toBeTruthy();
  expect(
    screen.getByRole('region', { name: 'Keine fälligen Erinnerungen' }),
  ).toBeTruthy();
  expect(screen.queryByRole('list')).toBeNull();
});

test('nothing is shown without due reminders or when the read fails', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json([])),
  );
  const { container } = render(<DueReminders csrfToken="csrf" />);
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(container.innerHTML).toBe('');
  cleanup();
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  const failed = render(<DueReminders csrfToken="csrf" />);
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(failed.container.innerHTML).toBe('');
  expect(reminderText({ ...offer, documentNumber: null })).toBe(
    'Angebot  vom 01.03.2031 ohne Reaktion',
  );
});

test('the periods load, save with their version and report conflicts', async () => {
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (options?.method !== 'PUT')
      return Response.json({ inquiryDays: 2, offerDays: 7, version: 0 });
    const body = JSON.parse(options.body as string) as { version: number };
    return body.version === 0
      ? Response.json({ inquiryDays: 3, offerDays: 7, version: 1 })
      : new Response(null, { status: 409 });
  });
  vi.stubGlobal('fetch', fetcher);
  render(<ReminderSettings csrfToken="csrf" />);
  const days = await screen.findByLabelText(
    'Anfrage unbeantwortet nach (Tage)',
  );
  await waitFor(() => expect(days).toHaveProperty('value', '2'));
  fireEvent.change(days, { target: { value: '3' } });
  fireEvent.click(screen.getByRole('button', { name: 'Fristen speichern' }));
  expect(await screen.findByText('Gespeichert.')).toBeTruthy();
  expect(fetcher).toHaveBeenLastCalledWith(
    '/api/v1/reminder-settings',
    expect.objectContaining({
      body: JSON.stringify({ inquiryDays: 3, offerDays: 7, version: 0 }),
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Fristen speichern' }));
  expect(
    await screen.findByText('Inzwischen geändert. Bitte die Seite neu laden.'),
  ).toBeTruthy();
});

test('the periods name a failed load and a failed save', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  render(<ReminderSettings csrfToken="csrf" />);
  expect(
    await screen.findByText('Fristen konnten nicht geladen werden.'),
  ).toBeTruthy();
  expect(
    screen
      .getByRole('button', { name: 'Fristen speichern' })
      .matches(':disabled'),
  ).toBe(true);
  cleanup();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) =>
      options?.method === 'PUT'
        ? new Response(null, { status: 500 })
        : Response.json({ inquiryDays: 2, offerDays: 7, version: 1 }),
    ),
  );
  render(<ReminderSettings csrfToken="csrf" />);
  await waitFor(() =>
    expect(
      screen
        .getByRole('button', { name: 'Fristen speichern' })
        .matches(':disabled'),
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Fristen speichern' }));
  expect(
    await screen.findByText(
      'Speichern fehlgeschlagen. Deine Eingabe bleibt erhalten.',
    ),
  ).toBeTruthy();
});
