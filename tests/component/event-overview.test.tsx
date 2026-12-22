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
      onEdit={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  const overview = await screen.findByRole('region', { name: 'Überblick' });
  expect(within(overview).getByText('Fictional contact')).toBeTruthy();
  expect(
    within(overview).getByRole('link', { name: /0151 000000/ }),
  ).toBeTruthy();
  expect(
    within(overview).getByRole('link', { name: 'detail@example.invalid' }),
  ).toBeTruthy();
  expect(within(overview).getByText('Fictional venue')).toBeTruthy();
  expect(
    within(overview).getByRole('link', { name: 'Navigation' }),
  ).toBeTruthy();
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
      onEdit={vi.fn()}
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

// DESIGN-85: every overview value opens its own field – the customer into
// the aside contact search, the place and the package into their form field.
test('customer, place and package each open their own field', async () => {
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
      onEdit={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  const overview = await screen.findByRole('region', { name: 'Überblick' });

  fireEvent.click(
    within(overview).getByRole('button', { name: 'Fictional contact' }),
  );
  expect(document.activeElement).toBe(
    document.querySelector('fieldset[aria-label="Hauptkontakt"] input'),
  );

  fireEvent.click(
    within(overview).getByRole('button', { name: 'Fictional venue' }),
  );
  await waitFor(() =>
    expect(
      (document.activeElement as HTMLElement | null)
        ?.closest('.inline-field')
        ?.querySelector('label')?.textContent,
    ).toContain('Gespeicherter Ort'),
  );

  fireEvent.click(
    within(overview).getByRole('button', { name: 'Fictional package' }),
  );
  await waitFor(() =>
    expect(
      (document.activeElement as HTMLElement | null)
        ?.closest('.inline-field')
        ?.querySelector('label')?.textContent,
    ).toContain('Fotobox-Paket'),
  );
});
