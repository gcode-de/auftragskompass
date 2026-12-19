import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { EventLogistics } from '../../apps/admin/src/EventLogistics.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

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
  id: '11111111-1111-4111-8111-111111111111',
  kind: 'pickup',
  windowStart: '2031-07-12T12:00:00.000Z',
  windowEnd: '2031-07-12T14:00:00.000Z',
  location: 'Fiktivhof',
  contactId: '22222222-2222-4222-8222-222222222222',
  contactName: 'Fiktive Ansprechpartnerin',
  checklist: [
    {
      id: '33333333-3333-4333-8333-333333333333',
      label: 'Kabel',
      done: true,
    },
    {
      id: '44444444-4444-4444-8444-444444444444',
      label: 'Dekoration',
      done: false,
    },
  ],
  done: false,
  version: 3,
  conflicts: [
    {
      reservationId: '55555555-5555-4555-8555-555555555555',
      resourceName: 'Fiktive Fotobox',
      startsAt: '2031-07-12T13:00:00.000Z',
      endsAt: '2031-07-12T15:00:00.000Z',
    },
  ],
};

/**
 * One fetch stub for the area: the GET answers with the given rows, every PUT
 * records its body and answers with the saved row. The contact search stays
 * reachable so the picker keeps its shape.
 */
function logisticsFetcher(
  rows: Row[],
  puts: { url: string; body: Record<string, unknown> }[] = [],
) {
  return vi.fn(async (input: string, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('/api/v1/contacts'))
      return Response.json([
        {
          id: '22222222-2222-4222-8222-222222222222',
          name: 'Fiktive Ansprechpartnerin',
          state: 'active',
        },
        {
          id: '66666666-6666-4666-8666-666666666666',
          name: 'Fiktiver Zweiterkontakt',
          state: 'active',
        },
      ]);
    if (!init?.method) return Response.json(rows);
    if (init.method === 'PUT' && url.includes('/logistics/')) {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      puts.push({ url, body });
      const kind = url.slice(url.lastIndexOf('/') + 1) as Row['kind'];
      return Response.json({
        id: '99999999-9999-4999-8999-999999999999',
        kind,
        windowStart: null,
        windowEnd: null,
        location: '',
        contactId: null,
        contactName: null,
        done: false,
        version: 1,
        conflicts: [],
        ...body,
        checklist: Array.isArray(body.checklist)
          ? (
              body.checklist as { id?: string; label: string; done: boolean }[]
            ).map((item, index) => ({
              id: item.id ?? 'item-' + kind + '-' + index,
              label: item.label,
              done: item.done,
            }))
          : [],
      });
    }
    return Response.json([]);
  });
}

test('agreed kinds show their window, place, contact and conflict text', async () => {
  vi.stubGlobal('fetch', logisticsFetcher([pickup]));
  render(
    <EventLogistics
      eventId="synthetic-event"
      csrfToken="csrf"
      timeZone="Europe/Berlin"
      active
    />,
  );
  // The window reads in the tenant zone: 12:00Z is 14:00 in Berlin.
  expect(await screen.findByText('12.07.2031, 14:00 – 16:00')).toBeTruthy();
  expect(screen.getByText('Fiktivhof')).toBeTruthy();
  expect(screen.getByText('Offen')).toBeTruthy();
  // The kinds without a row offer their own agreement button.
  expect(
    screen.getByRole('button', { name: 'Lieferung vereinbaren' }),
  ).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Rückgabe vereinbaren' }),
  ).toBeTruthy();
  expect(
    screen.queryByRole('button', { name: 'Abholung vereinbaren' }),
  ).toBeNull();
  // Opening the row names the contact and the reservation conflict.
  fireEvent.click(screen.getByText('Abholung'));
  expect(
    await screen.findByText('Ansprechpartner: Fiktive Ansprechpartnerin'),
  ).toBeTruthy();
  expect(
    screen.getByText(
      /Zeitfenster überschneidet sich mit Fiktive Fotobox: 12\.07\.2031 15:00 – 17:00/,
    ),
  ).toBeTruthy();
});

test('a new agreement saves window, place and checklist in one step', async () => {
  const puts: { url: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal('fetch', logisticsFetcher([], puts));
  render(
    <EventLogistics
      eventId="synthetic-event"
      csrfToken="csrf"
      timeZone="Europe/Berlin"
      active
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Abholung vereinbaren' }),
  );
  fireEvent.change(screen.getByLabelText('Zeitfenster Anfang'), {
    target: { value: '2031-07-12T14:00' },
  });
  fireEvent.change(screen.getByLabelText('Zeitfenster Ende'), {
    target: { value: '2031-07-12T16:00' },
  });
  fireEvent.change(screen.getByLabelText('Ort'), {
    target: { value: 'Fiktivhof' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Punkt hinzufügen' }));
  fireEvent.change(screen.getByLabelText('Zubehör 1'), {
    target: { value: 'Kabel' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  await waitFor(() => expect(puts).toHaveLength(1));
  expect(puts[0]!.url).toBe('/api/v1/events/synthetic-event/logistics/pickup');
  // A new row carries no version; the wall clock became instants in the
  // tenant zone.
  expect(puts[0]!.body).toMatchObject({
    windowStart: '2031-07-12T12:00:00Z',
    windowEnd: '2031-07-12T14:00:00Z',
    location: 'Fiktivhof',
    checklist: [{ label: 'Kabel', done: false }],
  });
  expect(puts[0]!.body.version).toBeUndefined();
  // The saved row replaces the empty state and the form closes.
  expect(await screen.findByText('Fiktivhof')).toBeTruthy();
  expect(
    screen.queryByRole('form', { name: 'Abholung vereinbaren' }),
  ).toBeNull();
});

test('a one-sided window asks for both ends and saves nothing', async () => {
  const puts: { url: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal('fetch', logisticsFetcher([], puts));
  render(
    <EventLogistics
      eventId="synthetic-event"
      csrfToken="csrf"
      timeZone="Europe/Berlin"
      active
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Lieferung vereinbaren' }),
  );
  const form = screen.getByRole('form', { name: 'Lieferung vereinbaren' });
  fireEvent.change(within(form).getByLabelText('Zeitfenster Ende'), {
    target: { value: '2031-07-12T16:00' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(
    await screen.findByText(
      'Bitte für das Zeitfenster Anfang und Ende angeben.',
    ),
  ).toBeTruthy();
  expect(puts).toHaveLength(0);
  // Cancelling leaves no trace.
  fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
  expect(
    screen.queryByRole('form', { name: 'Lieferung vereinbaren' }),
  ).toBeNull();
  expect(puts).toHaveLength(0);
});

test('a checked checklist point updates the row and keeps its version', async () => {
  const puts: { url: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal('fetch', logisticsFetcher([pickup], puts));
  render(
    <EventLogistics
      eventId="synthetic-event"
      csrfToken="csrf"
      timeZone="Europe/Berlin"
      active
    />,
  );
  fireEvent.click(await screen.findByText('Abholung'));
  fireEvent.click(await screen.findByLabelText('Dekoration'));
  await waitFor(() => expect(puts).toHaveLength(1));
  expect(puts[0]!.url).toBe('/api/v1/events/synthetic-event/logistics/pickup');
  expect(puts[0]!.body).toMatchObject({ version: 3 });
  expect(
    (puts[0]!.body.checklist as { label: string; done: boolean }[]).map(
      (item) => item.done,
    ),
  ).toEqual([true, true]);
  expect(await screen.findByText('Checkliste aktualisiert.')).toBeTruthy();
});

test('a failed load reports plainly', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ error: 'x' }, { status: 500 })),
  );
  render(
    <EventLogistics
      eventId="synthetic-event"
      csrfToken="csrf"
      timeZone="Europe/Berlin"
      active
    />,
  );
  expect(
    await screen.findByText('Die Logistik konnte nicht geladen werden.'),
  ).toBeTruthy();
  expect(screen.getByRole('alert')).toBeTruthy();
});

test('editing an agreed row prefills every field and swaps the contact', async () => {
  const puts: { url: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal('fetch', logisticsFetcher([pickup], puts));
  render(
    <EventLogistics
      eventId="synthetic-event"
      csrfToken="csrf"
      timeZone="Europe/Berlin"
      active
    />,
  );
  fireEvent.click(await screen.findByText('Abholung'));
  fireEvent.click(screen.getByRole('button', { name: 'Abholung bearbeiten' }));
  const form = screen.getByRole('form', { name: 'Abholung vereinbaren' });
  // The stored instants read as the tenant's wall clock.
  expect(
    (within(form).getByLabelText('Zeitfenster Anfang') as HTMLInputElement)
      .value,
  ).toBe('2031-07-12T14:00');
  expect(
    (within(form).getByLabelText('Zeitfenster Ende') as HTMLInputElement).value,
  ).toBe('2031-07-12T16:00');
  expect((within(form).getByLabelText('Ort') as HTMLInputElement).value).toBe(
    'Fiktivhof',
  );
  expect(
    within(form).getByText('Kunde: Fiktive Ansprechpartnerin'),
  ).toBeTruthy();
  expect(
    (within(form).getByLabelText('Zubehör 1') as HTMLInputElement).value,
  ).toBe('Kabel');
  // A search takes the second hit as the new contact.
  fireEvent.change(within(form).getByLabelText('Ansprechpartner suchen'), {
    target: { value: 'Fiktive' },
  });
  fireEvent.click(
    await screen.findByRole('button', { name: /Fiktiver Zweiterkontakt/ }),
  );
  expect(within(form).getByText('Kunde: Fiktiver Zweiterkontakt')).toBeTruthy();
  // Removing the choice leaves the compact empty wording.
  fireEvent.click(
    within(form).getByRole('button', { name: 'Kunde entfernen' }),
  );
  expect(within(form).getByText('Kein Kunde ausgewählt')).toBeTruthy();
});

test('checklist items can be removed and unnamed ones are not sent', async () => {
  const puts: { url: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal('fetch', logisticsFetcher([pickup], puts));
  render(
    <EventLogistics
      eventId="synthetic-event"
      csrfToken="csrf"
      timeZone="Europe/Berlin"
      active
    />,
  );
  fireEvent.click(await screen.findByText('Abholung'));
  fireEvent.click(screen.getByRole('button', { name: 'Abholung bearbeiten' }));
  const form = screen.getByRole('form', { name: 'Abholung vereinbaren' });
  expect(within(form).getByLabelText('Zubehör 2')).toBeTruthy();
  fireEvent.click(
    within(form).getByRole('button', {
      name: 'Punkt entfernen: Dekoration',
    }),
  );
  expect(within(form).queryByLabelText('Zubehör 2')).toBeNull();
  // An unnamed new point falls back to its number in the label.
  fireEvent.click(
    within(form).getByRole('button', { name: 'Punkt hinzufügen' }),
  );
  expect(
    within(form).getByRole('button', { name: 'Punkt entfernen: Punkt 2' }),
  ).toBeTruthy();
  fireEvent.click(within(form).getByRole('button', { name: 'Speichern' }));
  await waitFor(() => expect(puts).toHaveLength(1));
  // The unnamed point stays out; only the named one is saved.
  expect(puts[0]!.body.checklist).toEqual([
    {
      id: '33333333-3333-4333-8333-333333333333',
      label: 'Kabel',
      done: true,
    },
  ]);
  expect(puts[0]!.body).toMatchObject({ version: 3 });
});

test('a failed save keeps the row and says so', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_input: string, init?: RequestInit) => {
      if (!init?.method) return Response.json([pickup]);
      return Response.json({ error: 'x' }, { status: 500 });
    }),
  );
  render(
    <EventLogistics
      eventId="synthetic-event"
      csrfToken="csrf"
      timeZone="Europe/Berlin"
      active
    />,
  );
  fireEvent.click(await screen.findByText('Abholung'));
  fireEvent.click(await screen.findByLabelText('Dekoration'));
  expect(
    await screen.findByText(
      'Die Vereinbarung konnte nicht gespeichert werden.',
    ),
  ).toBeTruthy();
  expect(
    (screen.getByLabelText('Dekoration') as HTMLInputElement).checked,
  ).toBe(false);
});

test('a row without details names what is missing', async () => {
  const bare: Row = {
    ...pickup,
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    kind: 'return',
    windowStart: null,
    windowEnd: null,
    location: '',
    contactId: null,
    contactName: null,
    checklist: [],
    done: true,
    version: 1,
    conflicts: [],
  };
  vi.stubGlobal('fetch', logisticsFetcher([bare]));
  render(
    <EventLogistics
      eventId="synthetic-event"
      csrfToken="csrf"
      timeZone="Europe/Berlin"
      active
    />,
  );
  expect(await screen.findByText('Zeitfenster fehlt')).toBeTruthy();
  expect(screen.getByText('Ort fehlt')).toBeTruthy();
  expect(screen.getByText('Erledigt')).toBeTruthy();
  fireEvent.click(screen.getByText('Rückgabe'));
  expect(await screen.findByText('Ansprechpartner: fehlt')).toBeTruthy();
  expect(screen.getByText('Noch keine Zubehör-Checkliste.')).toBeTruthy();
});
