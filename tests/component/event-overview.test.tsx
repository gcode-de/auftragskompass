import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { EventDetails } from '../../apps/admin/src/EventDetails.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const statuses = [
  { code: 'inquiry', label: 'Anfrage' },
  { code: 'option', label: 'Option' },
  { code: 'booked', label: 'Gebucht' },
];
const event = {
  id: 'synthetic-event',
  version: 1,
  name: 'Synthetic overview event',
  status: 'booked',
  eventDate: '2026-10-16',
  startsAt: '2026-10-16T16:00:00Z',
  endsAt: '2026-10-16T18:00:00Z',
  timeZone: 'Europe/Berlin',
  source: '',
  description: '',
  notesHtml: '',
  eventTypeId: null,
  packageId: 'synthetic-package',
  locationId: 'synthetic-location',
  venue: null as string | null,
  venueOverride: false,
  primaryContactId: 'synthetic-contact',
  additionalContactIds: [],
};
const detail = {
  event,
  contacts: [
    {
      id: 'synthetic-contact',
      name: 'Fictional contact',
      contactPerson: 'Fictional representative',
      email: 'detail@example.invalid',
      phone: '030 000000',
      mobile: '0151 000000',
      role: 'primary',
    },
  ],
  location: {
    id: 'synthetic-location',
    name: 'Fictional venue',
    street: 'Fictional street 1',
    postalCode: '00000',
    city: 'Fictional city',
    country: 'DE',
  },
  eventType: { id: 'synthetic-type', name: 'Fictional type' },
  package: { id: 'synthetic-package', name: 'Fictional package' },
  activities: [],
};

// DESIGN-85 (UX-Review Nr. 37): the record opens as an overview; the edit
// form is a deliberate step and every overview value opens exactly its field.
test('the record opens as an overview with the edit form closed', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(detail)),
  );
  render(
    <EventDetails
      statuses={statuses}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={vi.fn().mockResolvedValue(undefined)}
      onClose={vi.fn()}
    />,
  );
  const overview = await screen.findByRole('region', { name: 'Überblick' });
  expect(within(overview).getByText('Fictional type')).toBeTruthy();
  // DESIGN-98: contact and place stand once, in their own cards.
  expect(within(overview).queryByText('Fictional contact')).toBeNull();
  expect(within(overview).queryByText('Fictional venue')).toBeNull();
  expect(
    screen.getAllByRole('link', { name: /Fictional contact/ }),
  ).toHaveLength(1);
  expect(screen.getByRole('link', { name: 'Navigation starten' })).toBeTruthy();
  expect(within(overview).getByText('Fictional package')).toBeTruthy();

  // The full edit form stays closed until it is asked for.
  const toggle = screen.getByRole('button', {
    name: 'Alle Angaben bearbeiten',
  });
  const dateInput = document.querySelector<HTMLInputElement>(
    'input[name="startsAt"]',
  );
  expect(dateInput?.closest('[hidden]')).toBeTruthy();
  fireEvent.click(toggle);
  expect(dateInput?.closest('[hidden]')).toBeNull();
});

test('an overview value opens exactly its own field', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(detail)),
  );
  render(
    <EventDetails
      statuses={statuses}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={vi.fn().mockResolvedValue(undefined)}
      onClose={vi.fn()}
    />,
  );
  const overview = await screen.findByRole('region', { name: 'Überblick' });
  fireEvent.click(
    within(overview).getByRole('button', { name: /16\.10\.2026/ }),
  );
  expect(document.activeElement).toBe(
    document.querySelector('input[name="startsAt"]'),
  );
});

// EDIT-PLACE-01: type and package open their choices in place.
test('type and package open their choices where they stand', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(detail)),
  );
  render(
    <EventDetails
      statuses={statuses}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={vi.fn().mockResolvedValue(undefined)}
      onClose={vi.fn()}
    />,
  );
  const overview = await screen.findByRole('region', { name: 'Überblick' });

  for (const [label, name] of [
    ['Eventart', 'Fictional type'],
    ['Paket', 'Fictional package'],
  ]) {
    fireEvent.click(
      within(overview).getByRole('button', {
        name: label + ' ändern: ' + name,
      }),
    );
    const choices = await within(overview).findByRole('group', {
      name: label!,
    });
    expect(
      within(choices).getByRole('button', { name: 'Noch offen' }),
    ).toBeTruthy();
    fireEvent.keyDown(choices, { key: 'Escape' });
  }
  // The large form stays closed.
  expect(
    screen.getByRole('button', { name: 'Alle Angaben bearbeiten' }),
  ).toBeTruthy();
});

// EDIT-PLACE-01: the values change where they stand.
function record(changes: object = {}, put?: () => Response) {
  let row = { ...detail.event, ...changes } as Record<string, unknown>;
  let place: Record<string, unknown> = {
    ...detail.location,
    id: 'synthetic-place',
    name: 'Fiktiver Saal',
    street: '',
    postalCode: '',
    city: '',
    state: 'active',
    version: 2,
  };
  const bodies: Record<string, unknown>[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      if (url.endsWith('/schedule-preview'))
        return Response.json({ units: [], assignments: [], alternatives: [] });
      if (url.startsWith('/api/v1/locations')) {
        if (init?.method !== 'PUT') return Response.json([place]);
        bodies.push(body);
        if (put) return put();
        place = { ...place, ...body, version: 3 };
        return Response.json(place);
      }
      if (init?.method === 'PUT') {
        bodies.push(body);
        if (put) return put();
        row = { ...row, ...body, version: Number(row.version) + 1 };
        return Response.json(row);
      }
      return Response.json({ ...detail, event: row, location: place });
    }),
  );
  render(
    <EventDetails
      statuses={statuses}
      types={[
        { id: 'synthetic-type', name: 'Fictional type', state: 'active' },
        { id: 'other-type', name: 'Andere Eventart', state: 'active' },
      ]}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={vi.fn().mockResolvedValue(undefined)}
      onClose={vi.fn()}
    />,
  );
  return bodies;
}
const press = async (name: string | RegExp) =>
  fireEvent.click(await screen.findByRole('button', { name }));

test('a chosen type is saved at once and confirmed', async () => {
  const bodies = record();
  await press(/^Eventart ändern/);
  await press('Andere Eventart');
  expect(await screen.findByText('Eventart gespeichert.')).toBeTruthy();
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toMatchObject({ eventTypeId: 'other-type' });
});

test('an unconfirmed choice opens the form with its way out', async () => {
  record({}, () => Response.json({}, { status: 500 }));
  await press(/^Eventart ändern/);
  await press('Andere Eventart');
  const button = await screen.findByRole('button', {
    name: 'Aktuellen Stand laden',
  });
  await waitFor(() => expect(document.activeElement).toBe(button));
});

test('the date is edited alone, cancelled or given exact times', async () => {
  const bodies = record({
    eventDate: '2031-07-12',
    startsAt: null,
    endsAt: null,
  });
  await press(/^Termin ändern/);
  const date = () => screen.getByLabelText<HTMLInputElement>('Eventdatum');
  fireEvent.change(date(), { target: { value: '2031-07-13' } });
  await press('Abbrechen');
  expect(bodies).toHaveLength(0);
  await press(/^Termin ändern/);
  expect(date().value).toBe('2031-07-12');
  // Unchanged, "Übernehmen" only closes.
  await press('Übernehmen');
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Übernehmen' })).toBeNull(),
  );
  expect(bodies).toHaveLength(0);
  await press(/^Termin ändern/);
  await press('Genauen Zeitraum angeben');
  const start = screen.getByLabelText<HTMLInputElement>('Terminbeginn');
  expect(start.value).toBe('2031-07-12T18:00');
  fireEvent.change(start, { target: { value: '2031-07-13T19:00' } });
  expect(screen.getByLabelText<HTMLInputElement>('Terminende').value).toBe(
    '2031-07-14T00:00',
  );
  await press('Übernehmen');
  expect(await screen.findByText('Termin gespeichert.')).toBeTruthy();
  expect(bodies[0]).toMatchObject({ eventDate: '2031-07-13' });
  await press(/^Termin ändern/);
  await press('Nur Datum angeben');
  await press('Übernehmen');
  await waitFor(() => expect(bodies).toHaveLength(2));
  expect(bodies[1]).toMatchObject({ startsAt: null, endsAt: null });
});

test('a place known by name alone gets its address in the card', async () => {
  const bodies = record({
    locationId: 'synthetic-place',
    venueOverride: false,
  });
  await press('Anschrift ergänzen');
  fireEvent.change(await screen.findByLabelText('Straße und Hausnummer'), {
    target: { value: 'Saalweg 5' },
  });
  await press('Anschrift speichern');
  expect(await screen.findByText('Anschrift gespeichert.')).toBeTruthy();
  expect(bodies[0]).toMatchObject({
    name: 'Fiktiver Saal',
    street: 'Saalweg 5',
    version: 2,
  });
  expect(await screen.findByText(/Saalweg 5/)).toBeTruthy();
});

test('an address changed elsewhere meanwhile is not overwritten', async () => {
  record({ locationId: 'synthetic-place', venueOverride: false }, () =>
    Response.json({ error: 'conflict' }, { status: 409 }),
  );
  await press('Anschrift ergänzen');
  await press('Anschrift speichern');
  expect(await screen.findByText(/inzwischen geändert/)).toBeTruthy();
});
