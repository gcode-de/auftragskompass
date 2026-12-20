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
  { code: 'cancelled', label: 'Abgesagt' },
];
const event = {
  id: 'synthetic-event',
  version: 1,
  name: 'Synthetic status event',
  status: 'inquiry',
  eventDate: '2026-10-16',
  startsAt: '2026-10-16T16:00:00Z',
  endsAt: '2026-10-16T18:00:00Z',
  timeZone: 'Europe/Berlin',
  source: '',
  description: '',
  notesHtml: '',
  eventTypeId: null,
  packageId: null,
  locationId: null,
  venue: null,
  venueOverride: false,
  primaryContactId: null,
  additionalContactIds: [],
};
const detail = {
  event,
  contacts: [],
  location: null,
  eventType: null,
  package: null,
  activities: [],
};

function mockServer() {
  const writes: Record<string, unknown>[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === 'PUT') {
        const body = JSON.parse(String(options.body));
        writes.push(body);
        return Response.json({ ...event, ...body, version: 2 });
      }
      if (url.startsWith('/api/v1/events/')) return Response.json(detail);
      return Response.json([]);
    }),
  );
  return writes;
}

// DESIGN-86 (UX-Review Nr. 38): one save model in the record. The status is
// a segment choice that saves like every other field; only consequential
// changes confirm, and cancelling keeps the old status.
test('a consequence-free change saves with one click and no save button', async () => {
  const writes = mockServer();
  render(
    <EventDetails
      statuses={statuses}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={async () => {}}
      onEdit={() => {}}
      onClose={() => {}}
    />,
  );
  await screen.findByRole('heading', {
    name: 'Event: Synthetic status event',
  });
  expect(screen.queryByRole('button', { name: 'Status speichern' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Option' }));
  await screen.findByText('Status gespeichert.');
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ status: 'option', version: 1 });
});

test('a consequential change confirms and cancelling keeps the old status', async () => {
  const writes = mockServer();
  render(
    <EventDetails
      statuses={statuses}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={async () => {}}
      onEdit={() => {}}
      onClose={() => {}}
    />,
  );
  await screen.findByRole('heading', {
    name: 'Event: Synthetic status event',
  });
  fireEvent.click(screen.getByRole('button', { name: 'Abgesagt' }));
  const dialog = await screen.findByRole('dialog', {
    name: 'Statuswechsel bestätigen',
  });
  expect(within(dialog).getByText(/Reservierung|freigegeben/)).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(writes).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'Abgesagt' }));
  const again = await screen.findByRole('dialog', {
    name: 'Statuswechsel bestätigen',
  });
  fireEvent.click(
    within(again).getByRole('button', { name: 'Status bestätigen' }),
  );
  await screen.findByText('Status gespeichert.');
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ status: 'cancelled', version: 1 });
});

// STATUS-01: an event without its own state rests on the first state of its
// base, exactly like the head label and the old select preselection showed.
test('an event without its own state presses the first state of its base', async () => {
  const fresh = structuredClone(detail);
  // No stateId: the event rests on the first option state by position.
  fresh.event.status = 'option';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/api/v1/events/')) return Response.json(fresh);
      return Response.json([]);
    }),
  );
  render(
    <EventDetails
      statuses={statuses}
      states={[
        {
          id: 'state-inquiry',
          baseStatus: 'inquiry',
          name: 'Anfrage',
          emoji: '',
          position: 0,
          version: 1,
        },
        {
          id: 'state-option',
          baseStatus: 'option',
          name: 'Option',
          emoji: '',
          position: 1,
          version: 1,
        },
        {
          id: 'state-contract',
          baseStatus: 'option',
          name: 'Warte auf Vertrag',
          emoji: '',
          position: 2,
          version: 1,
        },
      ]}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={async () => {}}
      onEdit={() => {}}
      onClose={() => {}}
    />,
  );
  await screen.findByRole('heading', { name: 'Event: Synthetic status event' });
  const group = screen.getByRole('group', { name: 'Status des Events' });
  expect(
    within(group)
      .getByRole('button', { name: 'Option' })
      .getAttribute('aria-pressed'),
  ).toBe('true');
  expect(
    within(group)
      .getByRole('button', { name: 'Warte auf Vertrag' })
      .getAttribute('aria-pressed'),
  ).toBe('false');
});

test('the saved state shows at the field', async () => {
  mockServer();
  render(
    <EventDetails
      statuses={statuses}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={async () => {}}
      onEdit={() => {}}
      onClose={() => {}}
    />,
  );
  await screen.findByRole('heading', {
    name: 'Event: Synthetic status event',
  });
  fireEvent.click(screen.getByRole('button', { name: 'Option' }));
  expect(
    await screen.findByText('Gespeichert', { selector: '.inline-save-state' }),
  ).toBeTruthy();
});
