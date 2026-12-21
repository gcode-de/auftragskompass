// Coverage tests for the DESIGN-95 record split (EventRecordHead,
// EventRecordOverview, EventRecordAside). Every scenario drives the real
// <EventDetails> route with synthetic, visibly fictional fixtures and
// exercises one user-visible branch of the split components that the
// original event-details tests leave untouched.
import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { EventDetails } from '../../apps/admin/src/EventDetails.js';
import { openRecordMenu } from '../helpers/row-menu.js';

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
  name: 'Synthetic coverage event',
  status: 'inquiry',
  eventDate: '2026-10-16',
  startsAt: '2026-10-16T16:00:00Z',
  endsAt: '2026-10-16T18:00:00Z',
  timeZone: 'Europe/Berlin',
  source: 'Fictional source',
  description: 'Synthetic description',
  notesHtml: '<strong>Fictional note</strong>',
  eventTypeId: null,
  packageId: null,
  locationId: null,
  venue: null as string | null,
  venueOverride: false,
  primaryContactId: null,
  additionalContactIds: [],
};

const contact = {
  id: 'synthetic-contact',
  name: 'Fictional contact',
  contactPerson: 'Fictional representative',
  email: 'detail@example.invalid',
  phone: '030 000000',
  mobile: '',
  role: 'primary',
};

const detail = {
  event,
  contacts: [contact],
  location: {
    id: 'synthetic-location',
    name: 'Fictional venue',
    street: '',
    postalCode: '00000',
    city: 'Fictional city',
    country: 'DE',
  },
  eventType: { id: 'synthetic-type', name: 'Fictional type' },
  package: { id: 'synthetic-package', name: 'Fictional package' },
  activities: [
    {
      id: '1',
      kind: 'created',
      eventVersion: null,
      occurredAt: '2026-10-15T12:00:00Z',
      description: 'Event angelegt.',
    },
  ],
};

function renderDetails(extra?: Record<string, unknown>) {
  render(
    <EventDetails
      statuses={statuses}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={vi.fn().mockResolvedValue(undefined)}
      onEdit={vi.fn()}
      onClose={vi.fn()}
      {...extra}
    />,
  );
}

function stubDetail(body: Record<string, unknown>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (options) return Response.json(event);
      return Response.json({ ...detail, ...body });
    }),
  );
}

// The contact ⋯ menu keeps its own open state in EventRecordAside: a second
// press on its toggle closes it again, only Escape dismisses it from the
// panel, and focus moving past the panel closes it through the panel callback.
test('the contact menu toggles closed again, ignores other keys and dismisses on focus leaving', async () => {
  stubDetail({});
  renderDetails();
  await screen.findByRole('heading', { name: 'Synthetic coverage event' });
  const toggle = screen.getByRole('button', {
    name: 'Weitere Aktionen: Fictional contact',
  });
  const panel = document.querySelector(
    '.event-contact-menu .popover-menu',
  )! as HTMLElement;
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  // A key other than Escape leaves the open menu as it is.
  fireEvent.keyDown(panel, { key: 'Enter' });
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  // Escape from the panel closes it and refocuses the toggle.
  fireEvent.keyDown(panel, { key: 'Escape' });
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(toggle);
  // Reopening and pressing the toggle again runs the close through its
  // state callback instead of the key handler.
  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  // Focus moving past the open panel dismisses it too.
  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  fireEvent.focusOut(panel, { relatedTarget: document.body });
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
});

// The aside names an address attribution below the stored location address.
test('the aside shows an address attribution below the location', async () => {
  stubDetail({
    location: {
      ...detail.location,
      addressAttribution: 'Fictional attribution source',
    },
  });
  renderDetails();
  await screen.findByRole('heading', { name: 'Synthetic coverage event' });
  const attribution = screen.getByText('Fictional attribution source');
  expect(attribution.tagName).toBe('SMALL');
  expect(
    screen.getByText('Fictional venue', {
      selector: '.event-aside-location p',
    }),
  ).toBeTruthy();
});

// The overview edit button guards unsaved input with a confirmation; declining
// keeps the draft and the operator in the record, confirming hands the row to
// the editor.
test('the overview edit button keeps unsaved input until leaving is confirmed', async () => {
  stubDetail({});
  const onEdit = vi.fn();
  renderDetails({ onEdit });
  await screen.findByRole('heading', { name: 'Synthetic coverage event' });
  fireEvent.change(screen.getByLabelText('Eventname'), {
    target: { value: 'Fictional draft' },
  });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const editButton = screen.getByRole('button', {
    name: 'Stammdaten bearbeiten: Synthetic coverage event',
  });
  fireEvent.click(editButton);
  expect(onEdit).not.toHaveBeenCalled();
  confirm.mockReturnValue(true);
  fireEvent.click(editButton);
  expect(onEdit).toHaveBeenCalledOnce();
  expect(onEdit).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'synthetic-event', status: 'inquiry' }),
  );
});

// An override that cleared the venue leaves the overview place open instead of
// showing the stored location name behind it.
test('the overview place stays open when an override cleared the venue', async () => {
  stubDetail({
    event: {
      ...event,
      locationId: 'synthetic-location',
      venue: null,
      venueOverride: true,
    },
  });
  renderDetails();
  await screen.findByRole('heading', { name: 'Synthetic coverage event' });
  const place = screen.getByText('Ort', { selector: 'dt' }).closest('div')!;
  expect(within(place).getByText('Noch offen')).toBeTruthy();
  expect(within(place).queryByRole('link', { name: 'Navigation' })).toBeNull();
});

const inquiry = {
  formId: 'fictional-form',
  formVersion: 1,
  receivedAt: '2030-10-26T10:00:00.000Z',
  fields: [],
  review: {
    eventDate: '2030-10-27',
    location: 'Fictional hall',
    package: '',
    firstName: 'Fictional',
    lastName: 'Contact',
    email: 'fictional.contact@example.invalid',
    phone: '',
  },
  privacyNotice: 'Fictional notice',
  privacyUrl: 'https://fictional.example.invalid/privacy',
};

function stubInquiry(body: Record<string, unknown>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (options) return Response.json(event);
      return String(url).endsWith('/website-inquiry')
        ? Response.json(inquiry)
        : Response.json({ ...detail, websiteInquiryAvailable: true, ...body });
    }),
  );
}

async function openInquiryReview() {
  const disclosure = (await screen.findByText('Website-Anfrage')).closest(
    'details',
  )!;
  disclosure.open = true;
  fireEvent(disclosure, new Event('toggle'));
  return screen.findByText('Anfrage mit Event vergleichen');
}

// The review compares against the overridden venue and resolves the primary
// contact with its landline number; a matching request reads as clarified.
test('the website inquiry compares against the overridden venue and the primary contact phone', async () => {
  stubInquiry({
    event: {
      ...event,
      venueOverride: true,
      venue: 'Fictional Terrace',
      primaryContactId: 'synthetic-contact',
    },
    contacts: [
      {
        ...contact,
        email: 'fictional.contact@example.invalid',
        phone: '030 000000',
        mobile: '',
      },
    ],
  });
  renderDetails();
  await openInquiryReview();
  // The requested hall differs from the overridden terrace, so the venue can
  // be taken over from the inquiry.
  const venueButton = screen.getByRole('button', {
    name: 'Ort übernehmen',
  }) as HTMLButtonElement;
  expect(venueButton.disabled).toBe(false);
  // Date is time-locked on this record.
  expect(
    (
      screen.getByRole('button', {
        name: 'Datum übernehmen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  // The contact matches name and mail, so it counts as clarified.
  expect(screen.getByText('Bereits geklärte Angaben anzeigen')).toBeTruthy();
});

// The same comparison falls back to the open place when the override cleared
// the venue, and the contact's phone falls back to its mobile number.
test('the website inquiry falls back to the open place and the mobile number', async () => {
  stubInquiry({
    event: {
      ...event,
      venueOverride: true,
      venue: null,
      primaryContactId: 'synthetic-contact',
    },
    contacts: [
      {
        ...contact,
        email: 'fictional.contact@example.invalid',
        phone: '',
        mobile: '0150 1234567',
      },
    ],
  });
  renderDetails();
  await openInquiryReview();
  // With no place stored the venue still reads as different from the request.
  expect(screen.getByRole('button', { name: 'Ort übernehmen' })).toBeTruthy();
  // The mobile number stands in for the empty landline; the contact matches.
  expect(screen.getByText('Bereits geklärte Angaben anzeigen')).toBeTruthy();
});

// A logbook entry without a timestamp reads as open instead of inventing one.
test('a logbook entry without a timestamp reads as open', async () => {
  stubDetail({
    activities: [
      {
        id: '1',
        kind: 'created',
        eventVersion: null,
        occurredAt: null,
        description: 'Fictional entry.',
      },
    ],
  });
  renderDetails();
  const logbook = await screen.findByRole('region', { name: 'Logbuch' });
  const stamp = within(logbook).getByText('Noch offen').closest('time');
  expect(stamp).not.toBeNull();
  expect(within(logbook).getByText(/Fictional entry/)).toBeTruthy();
});

// Creating a location while a removal runs cannot assign it to the record, so
// the aside keeps the created location and names the open assignment.
test('a created location notes the open assignment while the record cannot take changes', async () => {
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'DELETE')
      // The removal stays in flight for the whole test.
      return new Promise<Response>(() => {});
    if (options?.method === 'POST' && url === '/api/v1/locations')
      return Response.json({
        id: 'synthetic-created-location',
        name: 'Fictional hall',
        state: 'active',
      });
    if (url === '/api/v1/events/synthetic-event') return Response.json(detail);
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetcher);
  renderDetails();
  await screen.findByRole('heading', { name: 'Synthetic coverage event' });
  await openRecordMenu();
  fireEvent.click(screen.getByRole('button', { name: 'Event löschen' }));
  const removal = await screen.findByRole('dialog', { name: 'Event löschen' });
  fireEvent.click(
    within(removal).getByRole('button', { name: 'Event löschen' }),
  );
  // The record now runs its removal; creating a location is still possible,
  // but the location cannot be assigned to the record.
  fireEvent.click(screen.getByRole('button', { name: 'Location anlegen' }));
  const dialog = await screen.findByRole('dialog', {
    name: 'Location anlegen',
  });
  fireEvent.change(within(dialog).getByLabelText('Name'), {
    target: { value: 'Fictional hall' },
  });
  fireEvent.submit(
    within(dialog)
      .getByRole('button', { name: 'Anlegen und zuordnen' })
      .closest('form')!,
  );
  const notice = await screen.findByText(/Location angelegt/);
  expect(notice.textContent).toMatch(/Gespeicherter Ort/);
  expect(
    fetcher.mock.calls.filter(([, options]) => options?.method === 'POST'),
  ).toHaveLength(1);
});
