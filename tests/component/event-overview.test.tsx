import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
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
