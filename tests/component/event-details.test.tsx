import { afterEach, expect, test, vi } from 'vitest';
import { clickLink } from '../helpers/click-link.js';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { EventDetails } from '../../apps/admin/src/EventDetails.js';
import { Navigation } from '../../apps/admin/src/Navigation.js';
import { FeatureSettingsProvider } from '../../apps/admin/src/feature-settings.js';
import { openRecordMenu, openRowMenu } from '../helpers/row-menu.js';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function returnToApp() {
  fireEvent(document, new Event('visibilitychange'));
  fireEvent(window, new Event('focus'));
}
function detailLoads(fetcher: ReturnType<typeof vi.fn>) {
  return fetcher.mock.calls.filter(
    ([url, options]) =>
      String(url).startsWith('/api/v1/events/') &&
      !String(url).endsWith('/availability') &&
      options === undefined,
  ).length;
}
const statuses = [
  { code: 'inquiry', label: 'Anfrage' },
  { code: 'option', label: 'Option' },
  { code: 'booked', label: 'Gebucht' },
];
// DESIGN-86 (UX-Review Nr. 38): the status saves from its segment buttons,
// whose accessible names are the status labels. Consequential choices open
// the confirmation dialog first; fireEvent flushes React synchronously, so
// the dialog is queryable right after the click.
const statusLabels: Record<string, string> = {
  inquiry: 'Anfrage',
  option: 'Option',
  booked: 'Gebucht',
  cancelled: 'Abgesagt',
};
function statusToggle() {
  return screen.getByRole<HTMLButtonElement>('button', {
    name: /Status des Events/,
  });
}
function statusSegment(code: string) {
  // DESIGN-97: the choices live in the overview's status menu and are
  // reachable whether the menu is open or closed.
  return screen.getByRole<HTMLButtonElement>('button', {
    name: statusLabels[code]!,
    hidden: true,
  });
}
function openStatusMenu() {
  const toggle = statusToggle();
  if (toggle.getAttribute('aria-expanded') !== 'true' && !toggle.disabled)
    fireEvent.click(toggle);
}
function chooseStatus(code: string) {
  openStatusMenu();
  fireEvent.click(statusSegment(code));
  const dialog = screen.queryByRole('dialog', {
    name: 'Statuswechsel bestätigen',
  });
  if (dialog)
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Status bestätigen' }),
    );
}
const event = {
  id: 'synthetic-event',
  version: 1,
  name: 'Synthetic detail event',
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
const detail = {
  event,
  contacts: [
    {
      id: 'synthetic-contact',
      name: 'Fictional contact',
      contactPerson: 'Fictional representative',
      email: 'detail@example.invalid',
      phone: '030 000000',
      mobile: '',
      role: 'primary',
    },
  ],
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
      eventVersion: null as number | null,
      occurredAt: '2026-10-15T12:00:00Z',
      description: 'Event angelegt.',
    },
  ] as {
    id: string;
    kind: string;
    // UI-BKP-03: a status_changed entry names the status it moves to.
    nextStatus?: string | null;
    eventVersion: number | null;
    occurredAt: string;
    description: string;
  }[],
};
test('keeps a removed historical contact readable without a dead record link', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        ...detail,
        contacts: detail.contacts.map((contact) => ({
          ...contact,
          removed: true,
        })),
      }),
    ),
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
  await screen.findByText('Fictional contact · Entfernt');
  expect(screen.queryByRole('link', { name: 'Fictional contact' })).toBeNull();
  expect(
    screen.queryByRole('button', {
      name: 'Weitere Aktionen: Fictional contact',
    }),
  ).toBeNull();
  expect(
    screen.getByRole('link', { name: 'detail@example.invalid' }),
  ).toBeTruthy();
});

// CONTACT-FORM-02: the event file names the form of address like the list.
test('the event contact shows (Du) or (Sie) after its name', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        ...detail,
        contacts: [
          { ...detail.contacts[0]!, addressForm: 'informal' },
          {
            ...detail.contacts[0]!,
            id: 'synthetic-second',
            name: 'Fictional second',
            role: 'additional',
            addressForm: 'formal',
          },
          {
            ...detail.contacts[0]!,
            id: 'synthetic-unknown',
            name: 'Fictional unknown',
            role: 'additional',
          },
        ],
      }),
    ),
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
  const link = (name: string) =>
    screen.findByRole('link', { name: 'Details anzeigen: ' + name });
  expect((await link('Fictional contact')).textContent).toBe(
    'Fictional contact (Du)',
  );
  expect((await link('Fictional second')).textContent).toBe(
    'Fictional second (Sie)',
  );
  expect((await link('Fictional unknown')).textContent).toBe(
    'Fictional unknown',
  );
});

// CONTACT-EDIT-01: Bookitup's ⋯ menu on an event contact edits it in place.
test('an event contact is edited from its menu and the file reloads after saving', async () => {
  let saved: Record<string, unknown> | undefined;
  let contactLoads = 0;
  const stored = {
    id: 'synthetic-contact',
    version: 4,
    kind: 'company',
    name: 'Fictional contact',
    firstName: 'Fictional',
    contactPerson: 'Fictional representative',
    street: '',
    postalCode: '',
    city: '',
    country: 'DE',
    email: 'detail@example.invalid',
    phone: '030 000000',
    mobile: '',
    state: 'active',
  };
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === '/api/v1/contacts/synthetic-contact') {
      if (options?.method === 'PUT') {
        saved = JSON.parse(String(options.body)) as Record<string, unknown>;
        return Response.json({ ...stored, ...saved, version: 5 });
      }
      contactLoads += 1;
      return contactLoads === 1
        ? Response.json(stored)
        : Response.json({ error: 'unavailable' }, { status: 503 });
    }
    return Response.json(
      saved
        ? {
            ...detail,
            contacts: [{ ...detail.contacts[0]!, name: 'Fictional Events' }],
          }
        : detail,
    );
  });
  vi.stubGlobal('fetch', fetcher);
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
  await openRowMenu('Fictional contact');
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Kontakt bearbeiten: Fictional contact',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Kontakt bearbeiten',
  });
  const form = within(dialog);
  expect(form.getByLabelText<HTMLInputElement>('Firmenname').value).toBe(
    'Fictional contact',
  );
  fireEvent.change(form.getByLabelText('Firmenname'), {
    target: { value: 'Fictional Events' },
  });
  fireEvent.submit(
    form.getByRole('button', { name: 'Kontakt speichern' }).closest('form')!,
  );
  await screen.findByText('Kontakt gespeichert.');
  expect(saved).toMatchObject({
    version: 4,
    kind: 'company',
    name: 'Fictional Events',
    contactPerson: 'Fictional representative',
  });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(
    await screen.findByRole('link', {
      name: 'Details anzeigen: Fictional Events',
    }),
  ).toBeTruthy();
  const toggle = screen.getByRole('button', {
    name: 'Weitere Aktionen: Fictional Events',
  });
  // A contact that cannot be loaded never opens an empty dialog.
  await openRowMenu('Fictional Events');
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Kontakt bearbeiten: Fictional Events',
    }),
  );
  await screen.findByText('Kontakt konnte nicht geladen werden.');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(toggle);
});

// QW2: a cancellation names its reason; the record head shows it.
test('cancelling an event saves the chosen reason and shows it in the head', async () => {
  const fresh = structuredClone(detail);
  const reasons = [
    { id: 'reason-price', name: 'Preis', state: 'active' },
    { id: 'reason-old', name: 'Alter Grund', state: 'archived' },
  ];
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === '/api/v1/master-data/cancellation_reason')
      return Response.json(reasons);
    if (options) {
      Object.assign(fresh.event, JSON.parse(String(options.body)));
      fresh.event.version += 1;
      return Response.json(fresh.event);
    }
    return Response.json(fresh);
  });
  vi.stubGlobal('fetch', fetcher);
  render(
    <EventDetails
      statuses={[...statuses, { code: 'cancelled', label: 'Abgesagt' }]}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={vi.fn().mockResolvedValue(undefined)}
      onEdit={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  await screen.findByRole('heading', { name: 'Synthetic detail event' });
  expect(screen.queryByLabelText('Absagegrund')).toBeNull();
  // DESIGN-97: cancelling is consequential, so the menu choice opens the
  // confirmation with its reason choice instead of a form draft.
  openStatusMenu();
  fireEvent.click(screen.getByRole('button', { name: 'Abgesagt' }));
  const dialog = await screen.findByRole('dialog', {
    name: 'Statuswechsel bestätigen',
  });
  // An archived reason is offered only when the event already carries it.
  await waitFor(() =>
    expect(
      Array.from(
        (within(dialog).getByLabelText('Absagegrund') as HTMLSelectElement)
          .options,
      ).map((option) => option.text),
    ).toEqual(['Kein Grund angegeben', 'Preis']),
  );
  fireEvent.change(within(dialog).getByLabelText('Absagegrund'), {
    target: { value: 'reason-price' },
  });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Status bestätigen' }),
  );
  await screen.findByText('Status gespeichert.');
  const body = JSON.parse(
    String(fetcher.mock.calls.find(([, options]) => options)?.[1]?.body),
  );
  expect(body).toMatchObject({
    status: 'cancelled',
    cancellationReasonId: 'reason-price',
  });
  expect(await screen.findByText('Grund: Preis')).toBeTruthy();

  // Leaving the status sends no reason; the server clears it.
  openStatusMenu();
  fireEvent.click(screen.getByRole('button', { name: 'Option' }));
  expect(screen.queryByLabelText('Absagegrund')).toBeNull();
  fireEvent.click(
    within(
      screen.getByRole('dialog', { name: 'Statuswechsel bestätigen' }),
    ).getByRole('button', { name: 'Status bestätigen' }),
  );
  await waitFor(() =>
    expect(fetcher.mock.calls.filter(([, options]) => options)).toHaveLength(2),
  );
  expect(
    JSON.parse(
      String(fetcher.mock.calls.filter(([, options]) => options)[1]![1]!.body),
    ),
  ).not.toHaveProperty('cancellationReasonId');
});

test('a stored archived reason stays selectable and an unknown list reads as none', async () => {
  const fresh = structuredClone(detail);
  Object.assign(fresh.event, {
    status: 'cancelled',
    cancellationReasonId: 'reason-old',
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (url === '/api/v1/master-data/cancellation_reason')
        return Response.json([
          { id: 'reason-old', name: 'Alter Grund', state: 'archived' },
        ]);
      if (options) {
        Object.assign(fresh.event, JSON.parse(String(options.body)));
        fresh.event.version += 1;
        return Response.json(fresh.event);
      }
      return Response.json(fresh);
    }),
  );
  render(
    <EventDetails
      statuses={[...statuses, { code: 'cancelled', label: 'Abgesagt' }]}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={vi.fn()}
      onEdit={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  expect(await screen.findByText('Grund: Alter Grund')).toBeTruthy();
  // DESIGN-97: the reason choice lives in the cancellation confirmation;
  // stepping out of cancelled and back re-opens it with the stored reason.
  openStatusMenu();
  fireEvent.click(screen.getByRole('button', { name: 'Option' }));
  fireEvent.click(
    within(
      screen.getByRole('dialog', { name: 'Statuswechsel bestätigen' }),
    ).getByRole('button', { name: 'Status bestätigen' }),
  );
  await screen.findByText('Status gespeichert.');
  openStatusMenu();
  fireEvent.click(screen.getByRole('button', { name: 'Abgesagt' }));
  const dialog = await screen.findByRole('dialog', {
    name: 'Statuswechsel bestätigen',
  });
  const picker = within(dialog).getByLabelText(
    'Absagegrund',
  ) as HTMLSelectElement;
  expect(picker.value).toBe('reason-old');
  expect(picker.selectedOptions[0]!.text).toBe('Alter Grund (archiviert)');
  cleanup();

  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === '/api/v1/master-data/cancellation_reason'
        ? new Response('', { status: 503 })
        : Response.json(fresh),
    ),
  );
  render(
    <EventDetails
      statuses={[...statuses, { code: 'cancelled', label: 'Abgesagt' }]}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={vi.fn()}
      onEdit={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  await screen.findByRole('heading', { name: 'Synthetic detail event' });
  expect(screen.queryByText(/^Grund:/)).toBeNull();
  // DESIGN-97: the picker only exists in the cancellation confirmation, so
  // an unknown list is read as none there instead of at a standing field.
  openStatusMenu();
  fireEvent.click(screen.getByRole('button', { name: 'Abgesagt' }));
  const none = await screen.findByRole('dialog', {
    name: 'Statuswechsel bestätigen',
  });
  expect(
    Array.from(
      (within(none).getByLabelText('Absagegrund') as HTMLSelectElement).options,
    ).map((option) => option.text),
  ).toEqual(['Kein Grund angegeben']);
});

test('event details collect contacts, venue, notes and activities and save status with current version', async () => {
  const freshDetail = structuredClone(detail);
  const changed = vi.fn().mockResolvedValue(undefined),
    edit = vi.fn(),
    close = vi.fn();
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (options) {
      Object.assign(freshDetail.event, JSON.parse(String(options.body)));
      freshDetail.event.version = 2;
      return Response.json(freshDetail.event);
    }
    return Response.json(freshDetail);
  });
  vi.stubGlobal('fetch', fetcher);
  render(
    <EventDetails
      statuses={statuses}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={changed}
      onEdit={edit}
      onClose={close}
    />,
  );
  await screen.findByRole('heading', {
    name: 'Synthetic detail event',
    level: 2,
  });
  expect(
    screen
      .getByRole('link', { name: 'detail@example.invalid' })
      .getAttribute('href'),
  ).toBe('mailto:detail%40example.invalid');
  expect(
    screen.getByRole('link', { name: '030 000000' }).getAttribute('href'),
  ).toBe('tel:030000000');
  expect(
    screen.getByText('Fictional venue', {
      selector: '.event-aside-location p',
    }),
  ).toBeTruthy();
  // UI-PARITY-02: the logbook belongs to the details like in Bookitup.
  expect(screen.getByText(/Event angelegt\./)).toBeTruthy();
  // DESIGN-86: the segment is selectable and shows the current choice;
  // booking is consequential, so the click confirms before the save.
  expect(statusSegment('booked').disabled).toBe(false);
  expect(statusSegment('inquiry').getAttribute('aria-current')).toBe('true');
  chooseStatus('booked');
  await screen.findByText('Status gespeichert.');
  expect(changed).toHaveBeenCalledOnce();
  expect(fetcher).toHaveBeenCalledWith(
    '/api/v1/events/synthetic-event',
    expect.objectContaining({
      method: 'PUT',
      headers: expect.objectContaining({ 'x-csrf-token': 'csrf' }),
      body: expect.stringContaining('"version":1'),
    }),
  );
  expect(
    JSON.parse(
      String(fetcher.mock.calls.find(([, options]) => options)?.[1]?.body),
    ),
  ).toMatchObject({ status: 'booked', version: 1 });
  const editButton = screen.getByRole('button', {
    name: 'Stammdaten bearbeiten: Synthetic detail event',
  });
  expect(editButton.getAttribute('title')).toBe('Event bearbeiten');
  expect(editButton.textContent).toBe('');
  fireEvent.click(editButton);
  expect(edit).toHaveBeenCalledWith(expect.objectContaining({ version: 2 }));
  fireEvent.click(screen.getByRole('button', { name: 'Zurück' }));
  expect(close).toHaveBeenCalledOnce();
});
test('a resource rejection keeps a status draft retryable without a server reload', async () => {
  let puts = 0;
  let storedEvent = { ...event };
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'PUT') {
      puts++;
      if (puts === 1)
        return Response.json({ error: 'resource_conflict' }, { status: 409 });
      storedEvent = { ...storedEvent, status: 'booked', version: 2 };
      return Response.json(storedEvent);
    }
    if (url.endsWith('/availability')) return Response.json([]);
    if (url === '/api/v1/events/synthetic-event')
      return Response.json({ ...detail, event: storedEvent });
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetcher);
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
  await screen.findByLabelText('Status des Events');
  // DESIGN-86: the correctable rejection keeps the choice retryable; the
  // segment click re-opens the confirmation instead of a form submit.
  chooseStatus('booked');
  await screen.findByText(/Die Ressourcenzuweisung kollidiert/);
  expect(statusToggle().disabled).toBe(false);
  expect(
    fetcher.mock.calls.filter(
      ([url, options]) => url === '/api/v1/events/synthetic-event' && !options,
    ),
  ).toHaveLength(1);

  chooseStatus('booked');
  await screen.findByText('Status gespeichert.');
  const writes = fetcher.mock.calls.filter(
    ([, options]) => options?.method === 'PUT',
  );
  expect(writes).toHaveLength(2);
  expect(
    writes.map(([, options]) => JSON.parse(String(options?.body)).version),
  ).toEqual([1, 1]);
});
test('a rejected booking can discard only its status draft, correct resources, and book again', async () => {
  let puts = 0;
  let assignedUnit = 'synthetic-unit-a';
  let storedEvent = { ...event };
  const unitA = {
      unitId: 'synthetic-unit-a',
      resourceId: 'synthetic-resource-a',
      name: 'Fictional box A',
      code: 'SYNTH-A',
      category: 'Fotobox',
      ordinal: 1,
      selected: true,
      periodSource: 'event',
      baseStart: event.startsAt,
      baseEnd: event.endsAt,
      beforeDays: 0,
      afterDays: 0,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      available: true,
      reason: null,
      conflicts: [],
    },
    unitB = {
      ...unitA,
      unitId: 'synthetic-unit-b',
      resourceId: 'synthetic-resource-b',
      name: 'Fictional box B',
      code: 'SYNTH-B',
      ordinal: 2,
      selected: false,
    };
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'PUT') {
      puts++;
      if (puts === 1)
        return Response.json({ error: 'resource_conflict' }, { status: 409 });
      const body = JSON.parse(String(options.body)) as Record<string, unknown>;
      if (Array.isArray(body.assignments)) {
        assignedUnit = (body.assignments[0] as { unitId: string }).unitId;
      }
      storedEvent = { ...storedEvent, ...body, version: puts };
      delete (storedEvent as Record<string, unknown>).assignments;
      return Response.json(storedEvent);
    }
    if (url.endsWith('/availability'))
      return Response.json([
        { ...unitA, selected: assignedUnit === unitA.unitId },
        { ...unitB, selected: assignedUnit === unitB.unitId },
      ]);
    if (url === '/api/v1/events/synthetic-event')
      return Response.json({ ...detail, event: storedEvent });
    return Response.json([]);
  });
  const dirty = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  render(
    <EventDetails
      statuses={statuses}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={async () => {}}
      onEdit={() => {}}
      onClose={() => {}}
      onRecordDirtyChange={dirty}
    />,
  );
  await screen.findByRole('heading', { name: 'Synthetic detail event' });
  // DESIGN-86: the booked segment saves through its confirmation; the
  // correctable rejection offers the discard-and-correct route.
  chooseStatus('booked');
  await screen.findByText(/Die Ressourcenzuweisung kollidiert/);
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Statusentwurf verwerfen und Ressourcen korrigieren',
    }),
  );
  expect(
    fetcher.mock.calls.filter(([, options]) => options?.method === 'PUT'),
  ).toHaveLength(1);
  expect(
    screen
      .getByRole('button', { name: 'Ressourcen' })
      .getAttribute('aria-current'),
  ).toBe('location');
  // DESIGN-86: the status draft is gone; the reloaded record shows the
  // server status on its segments instead of a select value.
  expect(
    document
      .querySelector('.event-status-menu [data-status-choice="inquiry"]')!
      .getAttribute('aria-current'),
  ).toBe('true');
  expect(dirty).toHaveBeenLastCalledWith(false);

  const checkboxA = await screen.findByLabelText(
    'Fictional box A · Einheit 1 zuweisen',
  );
  const checkboxB = screen.getByLabelText(
    'Fictional box B · Einheit 2 zuweisen',
  );
  expect((checkboxA as HTMLInputElement).checked).toBe(true);
  fireEvent.click(checkboxA);
  fireEvent.click(checkboxB);
  fireEvent.submit(
    screen
      .getByRole('button', { name: 'Zuweisung speichern' })
      .closest('form')!,
  );
  await screen.findByText('Ressourcen gespeichert.');
  const writes = fetcher.mock.calls.filter(
    ([, options]) => options?.method === 'PUT',
  );
  expect(JSON.parse(String(writes[1]![1]!.body)).assignments).toEqual([
    { unitId: unitB.unitId, periodSource: 'event' },
  ]);

  fireEvent.click(screen.getByRole('button', { name: 'Details' }));
  // DESIGN-86: the booking is consequential, so the segment click confirms
  // before the versioned save.
  chooseStatus('booked');
  await screen.findByText('Status gespeichert.');
  const allWrites = fetcher.mock.calls.filter(
    ([, options]) => options?.method === 'PUT',
  );
  expect(allWrites).toHaveLength(3);
  expect(JSON.parse(String(allWrites[2]![1]!.body))).toMatchObject({
    status: 'booked',
    version: 2,
  });
});
test('event detail errors preserve loaded data and allow retries', async () => {
  let error = 'conflict';
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) =>
    options
      ? Response.json({ error }, { status: error === 'conflict' ? 409 : 400 })
      : Response.json({
          ...detail,
          contacts: [],
          location: null,
          eventType: null,
          package: null,
          activities: [],
          event: { ...event, eventDate: null, startsAt: null, endsAt: null },
        }),
  );
  vi.stubGlobal('fetch', fetcher);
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
  await screen.findByText('Ohne Datum');
  await screen.findByText('Noch keine Aktivitäten.');
  // DESIGN-86: the segment saves on the click; correctable rejections keep
  // the shown server status and the retry route, so each retry is a click.
  for (const [code, text] of [
    ['invalid', /Status konnte nicht gespeichert/],
    ['import_review_required', /Ungeprüfte Bestandszusagen zuerst/],
  ] as const) {
    error = code;
    fireEvent.click(statusSegment('option'));
    await screen.findByText(text);
    expect(statusSegment('inquiry').getAttribute('aria-current')).toBe('true');
    error = 'invalid';
  }
  fetcher.mockRejectedValue(Error('offline'));
  fireEvent.click(statusSegment('option'));
  await screen.findByText(/Verbindung fehlgeschlagen/);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  returnToApp();
  await screen.findByText(/Aktualisierung steht aus/);
  expect(confirm).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Neu laden und Eingaben verwerfen',
    }),
  );
  expect(confirm).toHaveBeenCalledWith(
    'Ungespeicherte Eingaben verwerfen und neu laden?',
  );
  await screen.findByText(/Event-Details konnte nicht geladen/);
  cleanup();
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response(null, { status: 404 })),
  );
  render(
    <EventDetails
      statuses={statuses}
      id="missing"
      csrfToken="csrf"
      onChanged={async () => {}}
      onEdit={() => {}}
      onClose={() => {}}
    />,
  );
  await screen.findByText(/Event-Details konnte nicht geladen/);
});

test.each([
  [
    'resource_conflict',
    'Die Ressourcenzuweisung kollidiert mit einer anderen Belegung. Bitte Zuweisungen prüfen.',
  ],
  [
    'unit_unavailable',
    'Eine zugewiesene Ressource ist gesperrt oder nicht verfügbar. Bitte Zuweisungen prüfen.',
  ],
])('event status explains %s reservation failures', async (code, message) => {
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) =>
    options
      ? Response.json({ error: code }, { status: 409 })
      : Response.json({
          ...detail,
          contacts: [],
          location: null,
          eventType: null,
          package: null,
          activities: [],
        }),
  );
  vi.stubGlobal('fetch', fetcher);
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
  await screen.findByRole('heading', { name: 'Synthetic detail event' });
  // DESIGN-86: the booked segment saves through its confirmation.
  chooseStatus('booked');
  await screen.findByText(message);
});

test('shows one record section and retains the selected section on a refreshed event version', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(detail)),
  );
  const props = {
    statuses,
    id: 'synthetic-event',
    csrfToken: 'csrf',
    onChanged: vi.fn(),
    onEdit: vi.fn(),
    onClose: vi.fn(),
  };
  const view = render(<EventDetails {...props} revision={1} />);
  await screen.findByRole('heading', {
    name: 'Synthetic detail event',
  });
  // UI-PARITY-02: notes and logbook stand under the details like in
  // Bookitup; another area hides all three.
  expect(screen.getByRole('heading', { name: 'Logbuch' })).toBeTruthy();
  expect(screen.getByRole('region', { name: 'Notizen' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Ressourcen' }));
  expect(
    screen.queryByRole('combobox', { name: 'Status des Events' }),
  ).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Logbuch' })).toBeNull();
  view.rerender(<EventDetails {...props} revision={2} />);
  await vi.waitFor(() =>
    expect(
      screen
        .getByRole('button', { name: 'Ressourcen' })
        .getAttribute('aria-current'),
    ).toBe('location'),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Details' }));
  expect(screen.getByText(/Event angelegt\./)).toBeTruthy();
});

test('a confirmed status save is reported even when the reload fails and can be retried', async () => {
  let failGet = false,
    puts = 0;
  const changed = vi.fn().mockResolvedValue(undefined);
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (options) {
      puts += 1;
      return Response.json({ ...event, status: 'option', version: 2 });
    }
    if (failGet) return new Response(null, { status: 503 });
    return Response.json(detail);
  });
  vi.stubGlobal('fetch', fetcher);
  render(
    <EventDetails
      statuses={statuses}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={changed}
      onEdit={() => {}}
      onClose={() => {}}
    />,
  );
  await screen.findByRole('heading', {
    name: 'Synthetic detail event',
  });
  failGet = true;
  // DESIGN-86: two clicks on the segment must not double the save; the busy
  // guard holds the place the disabled submit button used to hold.
  fireEvent.click(statusSegment('option'));
  fireEvent.click(statusSegment('option'));
  await screen.findByText('Status gespeichert.');
  await screen.findByText(/Event-Details konnten nicht neu geladen werden/);
  expect(puts).toBe(1);
  expect(changed).not.toHaveBeenCalled();
  failGet = false;
  fireEvent.click(
    screen.getByRole('button', { name: 'Event-Details erneut laden' }),
  );
  await waitFor(() =>
    expect(
      screen.queryByText(/Event-Details konnten nicht neu geladen werden/),
    ).toBeNull(),
  );
  expect(changed).toHaveBeenCalledOnce();
  expect(puts).toBe(1);
});

test('a slower older event file response never overwrites the newer state', async () => {
  const pending: ((reply: Response) => void)[] = [];
  const fetcher = vi.fn((url: string, options?: RequestInit) => {
    if (options) return Promise.resolve(Response.json(event));
    if (url === '/api/v1/events/synthetic-event')
      return new Promise<Response>((resolve) => pending.push(resolve));
    return Promise.resolve(Response.json([]));
  });
  vi.stubGlobal('fetch', fetcher);
  const props = {
    statuses,
    id: 'synthetic-event',
    csrfToken: 'csrf',
    onChanged: vi.fn(),
    onEdit: vi.fn(),
    onClose: vi.fn(),
  };
  const view = render(<EventDetails {...props} revision={1} />);
  await waitFor(() => expect(pending).toHaveLength(1));
  view.rerender(<EventDetails {...props} revision={2} />);
  // The running request is not duplicated; the newer revision is loaded
  // immediately after it instead.
  expect(pending).toHaveLength(1);
  await act(async () =>
    pending[0]!(
      Response.json({
        ...detail,
        event: { ...event, name: 'Synthetic stale state', version: 1 },
      }),
    ),
  );
  await waitFor(() => expect(pending).toHaveLength(2));
  pending[1]!(
    Response.json({
      ...detail,
      event: { ...event, name: 'Synthetic newer state', version: 2 },
    }),
  );
  await screen.findByRole('heading', {
    name: 'Synthetic newer state',
  });
  expect(screen.queryByText(/Synthetic stale state/)).toBeNull();
});

test('a retry keeps a dirty status selection until discarding it is confirmed', async () => {
  let failGet = false,
    failPut = false,
    gets = 0,
    server = { ...event, version: 1 };
  const changed = vi.fn().mockResolvedValue(undefined);
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === '/api/v1/events/synthetic-event' && !options) gets += 1;
    if (options) {
      // DESIGN-86: a failing save now carries the unsaved role the status
      // draft had - it leaves the record dirty and blocked.
      if (failPut) return Response.json({ error: 'conflict' }, { status: 409 });
      server = {
        ...server,
        ...JSON.parse(String(options.body)),
        version: server.version + 1,
      };
      return Response.json(server);
    }
    if (failGet) return new Response(null, { status: 503 });
    return Response.json({ ...detail, event: server });
  });
  vi.stubGlobal('fetch', fetcher);
  render(
    <EventDetails
      statuses={statuses}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={changed}
      onEdit={() => {}}
      onClose={() => {}}
    />,
  );
  await screen.findByRole('heading', {
    name: 'Synthetic detail event',
  });
  failGet = true;
  chooseStatus('option');
  await screen.findByText('Status gespeichert.');
  await screen.findByText(/Event-Details konnten nicht neu geladen werden/);
  // DESIGN-86: the status draft is gone; a following failed save leaves the
  // record dirty and blocked. That state must survive a declined retry and
  // must not be saved against an unseen version.
  failPut = true;
  fireEvent.click(statusSegment('inquiry'));
  await screen.findByText(/Inzwischen geändert/);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const requests = gets;
  fireEvent.click(
    screen.getByRole('button', { name: 'Event-Details erneut laden' }),
  );
  expect(confirm).toHaveBeenCalledWith(
    'Ungespeicherte Eingaben verwerfen und neu laden?',
  );
  expect(gets).toBe(requests);
  expect(statusToggle().disabled).toBe(true);
  await screen.findByText(/Event-Details konnten nicht neu geladen werden/);
  failGet = false;
  confirm.mockReturnValue(true);
  fireEvent.click(
    screen.getByRole('button', { name: 'Event-Details erneut laden' }),
  );
  await waitFor(() =>
    expect(
      screen.queryByText(/Event-Details konnten nicht neu geladen werden/),
    ).toBeNull(),
  );
  expect(gets).toBe(requests + 1);
  // The confirmed server version is adopted: the field follows it.
  await waitFor(() =>
    expect(statusSegment('option').getAttribute('aria-current')).toBe('true'),
  );
  expect(changed).toHaveBeenCalledOnce();
  // Reconciliation clears the failed save, then a further status save runs
  // against the adopted version.
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Serverstand prüfen und Eingaben verwerfen',
    }),
  );
  await waitFor(() => expect(statusToggle().disabled).toBe(false));
  failPut = false;
  fireEvent.click(statusSegment('inquiry'));
  await screen.findByText('Status gespeichert.');
  const puts = fetcher.mock.calls.filter(([, options]) => options);
  expect(JSON.parse(String(puts.at(-1)![1]!.body))).toMatchObject({
    status: 'inquiry',
    version: 2,
  });
});

test('a clean detail refreshes on return, while a dirty detail defers without a background confirmation', async () => {
  let failPut = false;
  let server = { ...event, version: 1 };
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (options) {
      // DESIGN-86: a failing save now carries the unsaved role the status
      // draft had in the deferred-refresh check.
      if (failPut) return Response.json({ error: 'conflict' }, { status: 409 });
      server = {
        ...server,
        ...JSON.parse(String(options.body)),
        version: server.version + 1,
      };
      return Response.json(server);
    }
    return Response.json({ ...detail, event: server });
  });
  vi.stubGlobal('fetch', fetcher);
  const confirm = vi.spyOn(window, 'confirm');
  const props = {
    statuses,
    id: 'synthetic-event',
    csrfToken: 'csrf',
    onChanged: vi.fn(),
    onEdit: vi.fn(),
    onClose: vi.fn(),
  };
  const view = render(<EventDetails {...props} />);
  await screen.findByRole('heading', {
    name: 'Synthetic detail event',
  });
  expect(
    screen.queryByRole('button', { name: 'Eventakte aktualisieren' }),
  ).toBeNull();
  const loads = detailLoads(fetcher);
  returnToApp();
  // At least one reload: on a slow runner a second background refresh may
  // land as well, which is not what this test is about.
  await vi.waitFor(() =>
    expect(detailLoads(fetcher)).toBeGreaterThanOrEqual(loads + 1),
  );
  // DESIGN-86: the segment saves on the click and is guarded while the
  // background reload still runs; wait for the record to settle first.
  await waitFor(() =>
    expect(
      document.querySelector('.event-record')!.getAttribute('aria-busy'),
    ).toBe('false'),
  );
  // DESIGN-86: the status draft is gone; a failing status save now leaves
  // the record dirty for the deferred-refresh check.
  failPut = true;
  fireEvent.click(statusSegment('option'));
  await screen.findByText(/Inzwischen geändert/);
  server = { ...server, name: 'Synthetic newer detail', version: 2 };
  const dirtyLoads = detailLoads(fetcher);
  view.rerender(<EventDetails {...props} revision={2} />);
  await screen.findByText(/Aktualisierung steht aus/);
  expect(detailLoads(fetcher)).toBe(dirtyLoads);
  expect(confirm).not.toHaveBeenCalled();
  // The blocked field stays blocked: the deferred refresh left it alone.
  expect(statusToggle().disabled).toBe(true);
  confirm.mockReturnValue(true);
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Neu laden und Eingaben verwerfen',
    }),
  );
  await screen.findByRole('heading', {
    name: 'Synthetic newer detail',
  });
  // The failed save still needs reconciliation before a new status save.
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Serverstand prüfen und Eingaben verwerfen',
    }),
  );
  await waitFor(() => expect(statusToggle().disabled).toBe(false));
  failPut = false;
  chooseStatus('option');
  await screen.findByText('Status gespeichert.');
  const puts = fetcher.mock.calls.filter(([, options]) => options);
  expect(JSON.parse(String(puts.at(-1)![1]!.body))).toMatchObject({
    version: 2,
  });
});

test('a failed background detail load keeps the prior data and retries without a mutation', async () => {
  let fail = false,
    puts = 0,
    name = 'Synthetic detail event';
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (options) {
      puts += 1;
      return Response.json(event);
    }
    if (fail) return new Response(null, { status: 503 });
    return Response.json({
      ...detail,
      event: { ...event, name, version: name === event.name ? 1 : 2 },
    });
  });
  vi.stubGlobal('fetch', fetcher);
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
    name: 'Synthetic detail event',
  });
  fail = true;
  returnToApp();
  await screen.findByText(/Event-Details konnte nicht geladen werden/);
  expect(
    screen.getByRole('heading', { name: 'Synthetic detail event' }),
  ).toBeTruthy();
  fail = false;
  name = 'Synthetic retried detail';
  fireEvent.click(
    screen.getByRole('button', { name: 'Event-Details erneut laden' }),
  );
  await screen.findByRole('heading', {
    name: 'Synthetic retried detail',
  });
  expect(puts).toBe(0);
});

test('dirty resource assignment values survive the automatic background refresh', async () => {
  const unit = {
    unitId: 'synthetic-unit',
    resourceId: 'synthetic-resource',
    name: 'Fictional box',
    code: 'SYNTH',
    category: 'Fotobox',
    ordinal: 1,
    selected: false,
    periodSource: 'event',
    baseStart: event.startsAt,
    baseEnd: event.endsAt,
    beforeDays: 0,
    afterDays: 0,
    startsAt: null,
    endsAt: null,
    available: true,
    reason: null,
    conflicts: [],
  };
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options) return Response.json(event);
    if (url.endsWith('/availability')) return Response.json([unit]);
    if (url.startsWith('/api/v1/documents')) return Response.json([]);
    if (url === '/api/v1/document-templates') return Response.json([]);
    if (url === '/api/v1/events/synthetic-event') return Response.json(detail);
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetcher);
  const confirm = vi.spyOn(window, 'confirm');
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
    name: 'Synthetic detail event',
  });
  fireEvent.click(screen.getByRole('button', { name: 'Ressourcen' }));
  await screen.findByLabelText('Fictional box · Einheit 1 zuweisen');
  const status = within(
    screen.getByRole('region', { name: 'Ressourcenzuweisung' }),
  ).getByLabelText('Buchungsstatus') as HTMLSelectElement;
  fireEvent.change(status, { target: { value: 'option' } });
  const loads = detailLoads(fetcher);
  returnToApp();
  await screen.findByText(/Aktualisierung steht aus/);
  expect(detailLoads(fetcher)).toBe(loads);
  expect(status.value).toBe('option');
  expect(confirm).not.toHaveBeenCalled();
});

test('an older version returned by the server does not create a request loop', async () => {
  let detailLoadsCounter = 0;
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options) return Response.json(event);
    if (url === '/api/v1/events/synthetic-event') {
      detailLoadsCounter += 1;
      return Response.json({ ...detail, event: { ...event, version: 1 } });
    }
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetcher);
  const props = {
    statuses,
    id: 'synthetic-event',
    csrfToken: 'csrf',
    onChanged: vi.fn(),
    onEdit: vi.fn(),
    onClose: vi.fn(),
  };
  const view = render(<EventDetails {...props} revision={1} />);
  await screen.findByRole('heading', {
    name: 'Synthetic detail event',
  });
  view.rerender(<EventDetails {...props} revision={2} />);
  await vi.waitFor(() => expect(detailLoadsCounter).toBe(2));
  await new Promise((resolve) => setTimeout(resolve, 25));
  expect(detailLoadsCounter).toBe(2);
});

test('changing the event id with the same version still loads the other file', async () => {
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options) return Response.json(event);
    if (url === '/api/v1/events/synthetic-event') return Response.json(detail);
    if (url === '/api/v1/events/synthetic-other')
      return Response.json({
        ...detail,
        event: {
          ...event,
          id: 'synthetic-other',
          name: 'Synthetic other file',
        },
      });
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetcher);
  const props = {
    statuses,
    csrfToken: 'csrf',
    onChanged: vi.fn(),
    onEdit: vi.fn(),
    onClose: vi.fn(),
  };
  const view = render(
    <EventDetails {...props} id="synthetic-event" revision={1} />,
  );
  await screen.findByRole('heading', {
    name: 'Synthetic detail event',
  });
  view.rerender(<EventDetails {...props} id="synthetic-other" revision={1} />);
  await screen.findByRole('heading', {
    name: 'Synthetic other file',
  });
});

test('home links ask before discarding a dirty event detail and cancel keeps route and input', async () => {
  window.history.replaceState(null, '', '/#event-synthetic');
  const fetcher = vi.fn(async () => Response.json(detail));
  vi.stubGlobal('fetch', fetcher);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  render(
    <>
      <Navigation />
      <EventDetails
        statuses={statuses}
        id="synthetic-event"
        csrfToken="csrf"
        onChanged={vi.fn()}
        onEdit={vi.fn()}
        onClose={vi.fn()}
      />
    </>,
  );
  await screen.findByRole('heading', {
    name: 'Synthetic detail event',
  });
  const brand = within(screen.getByLabelText('Arbeitsbereiche')).getByRole(
    'link',
    { name: 'AK – AuftragsKompass – zur Eventübersicht' },
  );
  const title = screen.getByRole('link', {
    name: 'Events – zur Eventübersicht',
  });
  expect(clickLink(brand)).toBe(false);
  expect(confirm).not.toHaveBeenCalled();
  window.history.replaceState(null, '', '/#event-synthetic');
  fireEvent(window, new HashChangeEvent('hashchange'));
  // DESIGN-86: the status draft is gone; an unfinished metadata edit now
  // carries the unsaved state that guards the navigation.
  fireEvent.click(
    screen.getByRole('button', { name: 'Alle Angaben bearbeiten' }),
  );
  const name = (await screen.findByLabelText('Eventname')) as HTMLInputElement;
  fireEvent.change(name, { target: { value: 'Unfinished' } });
  for (const link of [brand, title]) {
    confirm.mockClear();
    expect(clickLink(link)).toBe(true);
    expect(confirm).toHaveBeenCalledWith(
      'Ungespeicherte Eingaben verwerfen und zur Eventübersicht wechseln?',
    );
    expect(window.location.hash).toBe('#event-synthetic');
    expect(name.value).toBe('Unfinished');
  }
  confirm.mockReturnValue(true);
  expect(clickLink(title)).toBe(false);
});

test('global search asks before leaving a dirty event detail', async () => {
  window.history.replaceState(null, '', '/#event-synthetic');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(detail)),
  );
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  render(
    <>
      <Navigation />
      <EventDetails
        statuses={statuses}
        id="synthetic-event"
        csrfToken="csrf"
        onChanged={vi.fn()}
        onEdit={vi.fn()}
        onClose={vi.fn()}
      />
    </>,
  );
  await screen.findByRole('heading', {
    name: 'Synthetic detail event',
  });
  // DESIGN-86: the status draft is gone; an unfinished metadata edit now
  // carries the unsaved state that guards the search navigation.
  fireEvent.click(
    screen.getByRole('button', { name: 'Alle Angaben bearbeiten' }),
  );
  const name = (await screen.findByLabelText('Eventname')) as HTMLInputElement;
  fireEvent.change(name, { target: { value: 'Unfinished' } });
  fireEvent.click(screen.getByRole('button', { name: 'Suche öffnen' }));
  const query = screen.getByLabelText('Globale Suche') as HTMLInputElement;
  fireEvent.change(query, { target: { value: 'Synthetic search draft' } });
  const form = screen
    .getByRole('button', { name: 'Events und Kontakte suchen' })
    .closest('form')!;
  fireEvent.submit(form);
  expect(confirm).toHaveBeenCalledWith(
    'Ungespeicherte Eingaben verwerfen und zur Suche wechseln?',
  );
  expect(window.location.hash).toBe('#event-synthetic');
  expect(name.value).toBe('Unfinished');
  expect(query.value).toBe('Synthetic search draft');
  confirm.mockReturnValue(true);
  fireEvent.submit(form);
  expect(window.location.hash).toBe('#search');
});

test('the details show only the effective place and keep it on a status save', async () => {
  const replaced = {
    ...detail,
    event: {
      ...event,
      locationId: 'synthetic-location',
      venue: 'Fictional Terrace\nNebeneingang',
      venueOverride: true,
    },
  };
  const bodies: Record<string, unknown>[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (options) {
        bodies.push(
          JSON.parse(String(options.body)) as Record<string, unknown>,
        );
        return Response.json({
          ...replaced.event,
          status: 'option',
          version: 2,
        });
      }
      return Response.json(replaced);
    }),
  );
  render(
    <EventDetails
      statuses={statuses}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={vi.fn()}
      onEdit={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  await screen.findByRole('heading', { name: 'Synthetic detail event' });
  expect(screen.getByRole('heading', { name: 'Ort / Adresse' })).toBeTruthy();
  // BKP013.1: the effective place is named in the Ort block and in the record
  // head; the stored location name behind the override still never appears.
  expect(
    screen.getByText(/Fictional Terrace/, { selector: '.event-venue' }),
  ).toBeTruthy();
  expect(
    screen.getByText(/Fictional Terrace/, { selector: '.event-record-place' }),
  ).toBeTruthy();
  expect(screen.queryByText('Fictional venue')).toBeNull();
  // DESIGN-86: the segment saves on the click; the status choice carries
  // the stored venue override unchanged.
  chooseStatus('option');
  await screen.findByText('Status gespeichert.');
  expect(bodies[0]).toMatchObject({
    status: 'option',
    venue: 'Fictional Terrace\nNebeneingang',
    venueOverride: true,
    locationId: 'synthetic-location',
  });
});

test('a deliberate clear shows no place at all in the details', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        ...detail,
        event: {
          ...event,
          locationId: 'synthetic-location',
          venue: '',
          venueOverride: true,
        },
      }),
    ),
  );
  render(
    <EventDetails
      statuses={statuses}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={vi.fn()}
      onEdit={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  await screen.findByRole('heading', { name: 'Synthetic detail event' });
  expect(screen.getByText('Kein Veranstaltungsort hinterlegt.')).toBeTruthy();
  expect(screen.queryByText('Fictional venue')).toBeNull();
  expect(screen.queryByText('Fictional city')).toBeNull();
});

test('details name a date-only booking instead of inventing a start time', async () => {
  const fetcher = vi.fn(async () =>
    Response.json({
      ...detail,
      event: { ...event, startsAt: null, endsAt: null },
    }),
  );
  vi.stubGlobal('fetch', fetcher);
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
    name: 'Synthetic detail event',
    level: 2,
  });
  expect(screen.getByText('Tagesbuchung, ohne Uhrzeit')).toBeTruthy();
  const start = screen.getByLabelText('Terminbeginn');
  expect(start.getAttribute('step')).toBe('60');
  expect(screen.queryByRole('heading', { name: 'Zeitplan' })).toBeNull();
  expect(document.body.textContent).not.toContain('Noch offen Uhr');
});

test('a contactless website option shows an open contact and its original request as escaped text', async () => {
  const edit = vi.fn();
  const websiteOriginal = {
    formId: 'fotobox-bw-main',
    formVersion: 1,
    receivedAt: '2030-10-26T10:00:00.000Z',
    fields: [
      { label: 'Vorname', value: 'Fictional' },
      { label: 'Nachname', value: 'Website' },
      { label: 'E-Mail', value: 'fictional.website@example.invalid' },
      { label: 'Veranstaltungsdatum', value: '27.10.2030' },
      { label: 'Telefonnummer', value: '' },
      { label: 'Veranstaltungsort', value: 'Fictional hall' },
      { label: 'Gewünschtes Fotobox-Paket', value: 'easy print+' },
      {
        label: 'Kommentar',
        value: '<script>fictional</script>\n' + 'x'.repeat(300),
      },
    ],
    privacyNotice: 'Fictional original privacy notice',
    privacyUrl: 'https://fictional.example.invalid/privacy',
  };
  const contactless = {
    ...detail,
    event: {
      ...event,
      status: 'option',
      source: 'Website: fotobox-bw-main (v1)',
      primaryContactId: null,
    },
    contacts: [],
    websiteInquiryAvailable: true,
  };
  const fetcher = vi.fn(async (url: string) =>
    String(url).endsWith('/website-inquiry')
      ? Response.json(websiteOriginal)
      : Response.json(contactless),
  );
  vi.stubGlobal('fetch', fetcher);
  const view = render(
    <EventDetails
      statuses={statuses}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={vi.fn()}
      onEdit={edit}
      onClose={vi.fn()}
    />,
  );
  await screen.findByRole('heading', { name: 'Synthetic detail event' });
  // A missing link is a normal open state, never an error or a blocked step.
  expect(screen.getByText('Kontakt noch offen.')).toBeTruthy();
  const request = screen.getByText('Website-Anfrage').closest('details')!;
  expect(request.open).toBe(false);
  request.open = true;
  fireEvent(request, new Event('toggle'));
  await screen.findByText('Fictional original privacy notice');
  expect(within(request).getAllByRole('definition')).toHaveLength(8);
  expect(within(request).getByText(/<script>fictional/)).toBeTruthy();
  expect(view.container.querySelector('script')).toBeNull();
  expect(fetcher).toHaveBeenCalledWith(
    '/api/v1/events/synthetic-event/website-inquiry',
  );
  // Later assignment stays the normal, deliberate event edit.
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Stammdaten bearbeiten: Synthetic detail event',
    }),
  );
  expect(edit).toHaveBeenCalledWith(
    expect.objectContaining({
      id: 'synthetic-event',
      // The shared fixture keeps the version of its last confirmed save; the
      // point here is that editing starts from the stored status and version.
      version: contactless.event.version,
      status: 'option',
      primaryContactId: null,
    }),
  );
});

test('metadata and status edits lock each other and adopt the confirmed version without a reload', async () => {
  let complete!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    complete = resolve;
  });
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) =>
    options?.method === 'PUT' ? pending : Response.json(detail),
  );
  vi.stubGlobal('fetch', fetcher);
  render(
    <EventDetails
      statuses={statuses}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={vi.fn()}
      onEdit={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  const name = (await screen.findByLabelText('Eventname')) as HTMLInputElement;
  await waitFor(() => expect(name.closest('fieldset')?.disabled).toBe(false));
  name.focus();
  expect(document.activeElement).toBe(name);
  fireEvent.change(name, { target: { value: 'Unfinished' } });
  expect(statusToggle().disabled).toBe(true);
  expect(
    fetcher.mock.calls.some(([, options]) => options?.method === 'PUT'),
  ).toBe(false);
  fireEvent.keyDown(name, { key: 'Escape' });
  expect(
    fetcher.mock.calls.some(([, options]) => options?.method === 'PUT'),
  ).toBe(false);
  await waitFor(() => expect(statusToggle().disabled).toBe(false));
  expect(
    fetcher.mock.calls.some(([, options]) => options?.method === 'PUT'),
  ).toBe(false);
  // DESIGN-97: the choice saves on the click; the pending save locks the
  // metadata fieldset until the confirmed version arrives.
  openStatusMenu();
  fireEvent.click(screen.getByRole('button', { name: 'Option' }));
  expect(name.closest('fieldset')?.disabled).toBe(true);
  complete(Response.json({ ...event, status: 'option', version: 2 }));
  await screen.findByText('Status gespeichert.');
  await waitFor(() => expect(name.closest('fieldset')?.disabled).toBe(false));
  fireEvent.change(name, { target: { value: 'Next name' } });
  expect(statusToggle().disabled).toBe(true);
});

test('an active schedule draft blocks status and resource mutations', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(detail)),
  );
  render(
    <EventDetails
      statuses={statuses}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={vi.fn()}
      onEdit={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  // DESIGN-85: the edit form opens as a deliberate step.
  await screen.findByRole('heading', { name: 'Synthetic detail event' });
  fireEvent.click(
    screen.getByRole('button', { name: 'Alle Angaben bearbeiten' }),
  );
  const schedule = await screen.findByRole('group', { name: 'Termin' });
  const date = within(schedule).getByLabelText('Eventdatum');
  // DESIGN-97: the status toggle locks while the schedule is edited.
  const status = screen.getByRole('button', {
    name: /Status des Events/,
  }) as HTMLButtonElement;
  fireEvent.change(date, { target: { value: '2026-11-23' } });
  expect(status.disabled).toBe(true);
  fireEvent.keyDown(date, { key: 'Escape' });
  await waitFor(() => expect(status.disabled).toBe(false));
});

test('resource draft locks metadata, and a confirmed resource version survives failed reload', async () => {
  const unit = {
    unitId: 'synthetic-unit',
    resourceId: 'synthetic-resource',
    name: 'Fictional box',
    code: 'SYNTH',
    category: 'Fotobox',
    ordinal: 1,
    selected: false,
    periodSource: 'event',
    baseStart: event.startsAt,
    baseEnd: event.endsAt,
    beforeDays: 0,
    afterDays: 0,
    startsAt: null,
    endsAt: null,
    available: true,
    reason: null,
    conflicts: [],
  };
  let saved = false;
  let releaseMetadata!: (response: Response) => void;
  const metadataSave = new Promise<Response>((resolve) => {
    releaseMetadata = resolve;
  });
  const bodies: Record<string, unknown>[] = [];
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'PUT') {
      const body = JSON.parse(String(options.body));
      bodies.push(body);
      if (bodies.length === 1) return metadataSave;
      saved = true;
      return Response.json({ ...event, ...body, version: bodies.length + 1 });
    }
    if (url.endsWith('/availability')) return Response.json([unit]);
    if (url === '/api/v1/events/synthetic-event')
      return saved
        ? new Response(null, { status: 503 })
        : Response.json(detail);
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetcher);
  render(
    <EventDetails
      statuses={statuses}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={vi.fn()}
      onEdit={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  const name = (await screen.findByLabelText('Eventname')) as HTMLInputElement;
  name.focus();
  fireEvent.change(name, { target: { value: 'Pending' } });
  fireEvent.click(screen.getByRole('button', { name: 'Ressourcen' }));
  let assignment = await screen.findByRole('region', {
    name: 'Ressourcenzuweisung',
  });
  let box = await within(assignment).findByLabelText(
    'Fictional box · Einheit 1 zuweisen',
  );
  expect(box.closest('fieldset')?.disabled).toBe(true);
  releaseMetadata(Response.json({ ...event, name: 'Pending', version: 2 }));
  await waitFor(() => expect(assignment.isConnected).toBe(false));
  assignment = await screen.findByRole('region', {
    name: 'Ressourcenzuweisung',
  });
  box = await within(assignment).findByLabelText(
    'Fictional box · Einheit 1 zuweisen',
  );
  await waitFor(() => expect(box.closest('fieldset')?.disabled).toBe(false));
  fireEvent.click(box);
  expect(name.closest('fieldset')?.disabled).toBe(true);
  fireEvent.submit(
    within(assignment)
      .getByRole('button', { name: 'Zuweisung speichern' })
      .closest('form')!,
  );
  await screen.findByText(/Gespeichert, aber/);
  await waitFor(() => expect(name.closest('fieldset')?.disabled).toBe(false));
  fireEvent.change(name, { target: { value: 'After resource' } });
  fireEvent.blur(name);
  await waitFor(() => expect(bodies.length).toBe(3));
  expect(bodies[2]).toMatchObject({ version: 3, name: 'After resource' });
});

test.each(['malformed', 'conflict'])(
  'status %s blocks writes until the server is explicitly reloaded',
  async (failure) => {
    const fetcher = vi.fn(async (_url: string, options?: RequestInit) =>
      options
        ? failure === 'conflict'
          ? Response.json({ error: 'conflict' }, { status: 409 })
          : Response.json({})
        : Response.json(detail),
    );
    vi.stubGlobal('fetch', fetcher);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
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
      name: 'Synthetic detail event',
    });
    // DESIGN-86: the segment saves on the click; the failing save blocks
    // the fieldset until the server is reconciled.
    fireEvent.click(statusSegment('option'));
    await screen.findByText(
      failure === 'conflict'
        ? /Inzwischen geändert/
        : /Verbindung fehlgeschlagen/,
    );
    expect(statusToggle().disabled).toBe(true);
    expect(screen.getByLabelText('Eventname').matches(':disabled')).toBe(true);
    fireEvent.click(statusSegment('option'));
    expect(
      fetcher.mock.calls.filter(([, options]) => options?.method === 'PUT'),
    ).toHaveLength(1);
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Serverstand prüfen und Eingaben verwerfen',
      }),
    );
    await waitFor(() => expect(statusToggle().disabled).toBe(false));
  },
);

test('status reconciliation keeps the lock when the returned server version is stale', async () => {
  let version = 2;
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) =>
    options
      ? Response.json({ error: 'conflict' }, { status: 409 })
      : Response.json({ ...detail, event: { ...event, version } }),
  );
  vi.stubGlobal('fetch', fetcher);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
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
    name: 'Synthetic detail event',
  });
  // DESIGN-86: trigger the versioned save through the segment.
  fireEvent.click(statusSegment('option'));
  await screen.findByText(/Inzwischen geändert/);
  version = 1;
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Serverstand prüfen und Eingaben verwerfen',
    }),
  );
  await screen.findByText(/Aktualisierung steht aus/);
  expect(statusToggle().disabled).toBe(true);
  version = 3;
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Serverstand prüfen und Eingaben verwerfen',
    }),
  );
  await waitFor(() => expect(statusToggle().disabled).toBe(false));
});

test('resource conflict reconciliation adopts the new version before another booking', async () => {
  let version = 2;
  const changed = vi.fn().mockResolvedValue(undefined);
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'PUT')
      return Response.json({ error: 'conflict' }, { status: 409 });
    if (url.endsWith('/availability')) return Response.json([]);
    return Response.json({ ...detail, event: { ...event, version } });
  });
  vi.stubGlobal('fetch', fetcher);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  render(
    <EventDetails
      statuses={statuses}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={changed}
      onEdit={() => {}}
      onClose={() => {}}
    />,
  );
  await screen.findByLabelText('Status des Events');
  fireEvent.click(screen.getByRole('button', { name: 'Ressourcen' }));
  await screen.findByText(/Keine physischen Einheiten/);
  const save = () =>
    fireEvent.submit(
      screen
        .getByRole('button', { name: 'Zuweisung speichern' })
        .closest('form')!,
    );
  save();
  await screen.findByText(/Inzwischen geändert/);
  version = 3;
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Serverstand prüfen und Eingaben verwerfen',
    }),
  );
  await waitFor(() =>
    expect(
      screen
        .getByRole('button', { name: 'Zuweisung speichern' })
        .matches(':disabled'),
    ).toBe(false),
  );
  expect(changed).toHaveBeenCalledWith('Serverstand aktualisiert.');
  expect(screen.queryByText('Ressourcen gespeichert.')).toBeNull();
  save();
  await waitFor(() =>
    expect(
      fetcher.mock.calls.filter(([, options]) => options?.method === 'PUT'),
    ).toHaveLength(2),
  );
  const puts = fetcher.mock.calls.filter(
    ([, options]) => options?.method === 'PUT',
  );
  expect(JSON.parse(String(puts[1]![1]!.body)).version).toBe(3);
});

test.each([
  ['unknown 409', 'unexpected_error', 409, /Antwort unklar/],
  ['structured 503', 'resource_conflict', 503, /Serverantwort unklar/],
])(
  '%s keeps status writes blocked until the server is reconciled',
  async (_name, error, statusCode, message) => {
    const fetcher = vi.fn(async (_url: string, options?: RequestInit) =>
      options
        ? Response.json({ error }, { status: statusCode })
        : Response.json(detail),
    );
    vi.stubGlobal('fetch', fetcher);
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
    // DESIGN-86: the booked segment saves through its confirmation; the
    // uncertain rejection blocks the fieldset until reconciliation.
    await screen.findByRole('heading', {
      name: 'Synthetic detail event',
    });
    chooseStatus('booked');
    await screen.findByText(message);
    expect(statusToggle().disabled).toBe(true);
    expect(
      screen.getByRole('button', {
        name: 'Serverstand prüfen und Eingaben verwerfen',
      }),
    ).toBeTruthy();
    expect(
      fetcher.mock.calls.filter(([, options]) => options?.method === 'PUT'),
    ).toHaveLength(1);
  },
);

test('status reconciliation resets a draft even when the server version is unchanged', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) =>
      options
        ? Response.json({ error: 'conflict' }, { status: 409 })
        : Response.json(detail),
    ),
  );
  vi.spyOn(window, 'confirm').mockReturnValue(true);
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
    name: 'Synthetic detail event',
  });
  // DESIGN-86: trigger the versioned save through the segment.
  fireEvent.click(statusSegment('option'));
  await screen.findByText(/Inzwischen geändert/);
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Serverstand prüfen und Eingaben verwerfen',
    }),
  );
  // DESIGN-86: the draft is gone; reconciliation returns the field to the
  // server state and unblocks the writes even at an unchanged version.
  await waitFor(() =>
    expect(statusSegment('inquiry').getAttribute('aria-current')).toBe('true'),
  );
  expect(statusToggle().disabled).toBe(false);
});

test('resource reconciliation resets the selection when the server version is unchanged', async () => {
  const unit = {
    unitId: 'synthetic-box',
    resourceId: 'synthetic-resource',
    name: 'Fictional box',
    code: 'SYNTH',
    category: 'Fotobox',
    ordinal: 1,
    selected: false,
    periodSource: 'event',
    baseStart: event.startsAt,
    baseEnd: event.endsAt,
    beforeDays: 0,
    afterDays: 0,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    reason: null,
    conflicts: [],
    available: true,
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) =>
      options
        ? Response.json({ error: 'conflict' }, { status: 409 })
        : url.endsWith('/availability')
          ? Response.json([unit])
          : Response.json(detail),
    ),
  );
  vi.spyOn(window, 'confirm').mockReturnValue(true);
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
  await screen.findByLabelText('Status des Events');
  fireEvent.click(screen.getByRole('button', { name: 'Ressourcen' }));
  const input = await screen.findByLabelText(
    'Fictional box · Einheit 1 zuweisen',
  );
  fireEvent.click(input);
  fireEvent.submit(
    screen
      .getByRole('button', { name: 'Zuweisung speichern' })
      .closest('form')!,
  );
  await screen.findByText(/Inzwischen geändert/);
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Serverstand prüfen und Eingaben verwerfen',
    }),
  );
  await waitFor(() =>
    expect(
      (
        screen.getByLabelText(
          'Fictional box · Einheit 1 zuweisen',
        ) as HTMLInputElement
      ).checked,
    ).toBe(false),
  );
});

test('a failed generic reload cannot release an unresolved status conflict', async () => {
  let fail = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (options) return Response.json({ error: 'conflict' }, { status: 409 });
      if (fail) throw Error('offline');
      return Response.json(detail);
    }),
  );
  vi.spyOn(window, 'confirm').mockReturnValue(true);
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
    name: 'Synthetic detail event',
  });
  // DESIGN-86: trigger the versioned save through the segment.
  fireEvent.click(statusSegment('option'));
  await screen.findByText(/Inzwischen geändert/);
  fail = true;
  returnToApp();
  await screen.findByText(/Aktualisierung steht aus/);
  fireEvent.click(
    screen.getByRole('button', { name: 'Neu laden und Eingaben verwerfen' }),
  );
  await screen.findByText(/Event-Details konnte nicht geladen/);
  expect(screen.getByLabelText('Eventname').matches(':disabled')).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Ressourcen' }));
  expect(
    screen
      .getByRole('button', { name: 'Zuweisung speichern' })
      .matches(':disabled'),
  ).toBe(true);
});

test('a failed generic reload cannot release an unresolved resource conflict', async () => {
  let fail = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (options) return Response.json({ error: 'conflict' }, { status: 409 });
      if (url.endsWith('/availability')) return Response.json([]);
      if (fail) throw Error('offline');
      return Response.json(detail);
    }),
  );
  vi.spyOn(window, 'confirm').mockReturnValue(true);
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
    name: 'Synthetic detail event',
  });
  fireEvent.click(screen.getByRole('button', { name: 'Ressourcen' }));
  await screen.findByText(/Keine physischen Einheiten/);
  fireEvent.submit(
    screen
      .getByRole('button', { name: 'Zuweisung speichern' })
      .closest('form')!,
  );
  await screen.findByText(/Inzwischen geändert/);
  fail = true;
  returnToApp();
  await screen.findByText(/Aktualisierung steht aus/);
  fireEvent.click(
    screen.getByRole('button', { name: 'Neu laden und Eingaben verwerfen' }),
  );
  await screen.findByText(/Event-Details konnte nicht geladen/);
  fireEvent.click(screen.getByRole('button', { name: 'Details' }));
  expect(screen.getByLabelText('Eventname').matches(':disabled')).toBe(true);
  // DESIGN-86: the status fieldset carries the blocked state instead of a
  // disabled submit button.
  expect(statusToggle().disabled).toBe(true);
});

test('generic reload with a newer version preserves access to resource reconciliation', async () => {
  let version = 1;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (options) return Response.json({ error: 'conflict' }, { status: 409 });
      if (url.endsWith('/availability')) return Response.json([]);
      return Response.json({ ...detail, event: { ...event, version } });
    }),
  );
  vi.spyOn(window, 'confirm').mockReturnValue(true);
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
  await screen.findByLabelText('Status des Events');
  fireEvent.click(screen.getByRole('button', { name: 'Ressourcen' }));
  await screen.findByText(/Keine physischen Einheiten/);
  fireEvent.submit(
    screen
      .getByRole('button', { name: 'Zuweisung speichern' })
      .closest('form')!,
  );
  await screen.findByText(/Inzwischen geändert/);
  version = 2;
  returnToApp();
  await screen.findByText(/Aktualisierung steht aus/);
  fireEvent.click(
    screen.getByRole('button', { name: 'Neu laden und Eingaben verwerfen' }),
  );
  await waitFor(() =>
    expect(screen.queryByText(/Aktualisierung steht aus/)).toBeNull(),
  );
  const reconcile = screen.getByRole('button', {
    name: 'Serverstand prüfen und Eingaben verwerfen',
  });
  expect(
    screen
      .getByRole('button', { name: 'Zuweisung speichern' })
      .matches(':disabled'),
  ).toBe(true);
  fireEvent.click(reconcile);
  await waitFor(() =>
    expect(
      screen
        .getByRole('button', { name: 'Zuweisung speichern' })
        .matches(':disabled'),
    ).toBe(false),
  );
});

test('a confirmed primary contact change updates the contact overview without a detail reload', async () => {
  const initial = {
    ...event,
    primaryContactId: 'synthetic-contact',
    additionalContactIds: [],
  };
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url.startsWith('/api/v1/contacts?'))
      return Response.json([
        { id: 'fictional-new', name: 'Fictional new contact', state: 'active' },
      ]);
    if (options?.method === 'PUT')
      return Response.json({
        ...initial,
        ...JSON.parse(String(options.body)),
        version: 2,
      });
    return Response.json({ ...detail, event: initial });
  });
  vi.stubGlobal('fetch', fetcher);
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
  const search = await screen.findByLabelText('Hauptkontakt suchen');
  fireEvent.change(search, { target: { value: 'Fictional new' } });
  fireEvent.click(
    await screen.findByRole('button', { name: /Fictional new contact/ }),
  );
  fireEvent.blur(screen.getByRole('group', { name: 'Hauptkontakt' }));
  await waitFor(() =>
    expect(
      screen.getByRole('link', {
        name: 'Details anzeigen: Fictional new contact',
      }),
    ).toBeTruthy(),
  );
  expect(screen.getByText(/Kontaktdaten noch nicht geladen/)).toBeTruthy();
  expect(
    screen.queryByRole('link', { name: 'Details anzeigen: Fictional contact' }),
  ).toBeNull();
});

test('contact reconciliation displays the actual details from the adopted server version', async () => {
  const initial = {
    ...event,
    primaryContactId: 'synthetic-contact',
    additionalContactIds: [],
  };
  const remote = {
    ...initial,
    version: 2,
    primaryContactId: 'fictional-remote',
  };
  let getCount = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (url.startsWith('/api/v1/contacts?'))
        return Response.json([
          { id: 'fictional-new', name: 'Fictional new', state: 'active' },
        ]);
      if (options?.method === 'PUT')
        return Response.json({ error: 'conflict' }, { status: 409 });
      getCount++;
      return Response.json(
        getCount === 1
          ? { ...detail, event: initial }
          : {
              ...detail,
              event: remote,
              contacts: [
                {
                  id: 'fictional-remote',
                  name: 'Fictional remote',
                  contactPerson: '',
                  email: 'fictional@example.invalid',
                  phone: '',
                  mobile: '',
                  role: 'primary',
                },
              ],
            },
      );
    }),
  );
  vi.spyOn(window, 'confirm').mockReturnValue(true);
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
  // DESIGN-85: the edit form opens as a deliberate step.
  await screen.findByRole('heading', { name: 'Synthetic detail event' });
  fireEvent.click(
    screen.getByRole('button', { name: 'Alle Angaben bearbeiten' }),
  );
  fireEvent.change(await screen.findByLabelText('Hauptkontakt suchen'), {
    target: { value: 'Fictional' },
  });
  fireEvent.click(await screen.findByRole('button', { name: /Fictional new/ }));
  fireEvent.blur(screen.getByRole('group', { name: 'Hauptkontakt' }));
  await screen.findByText(/Event wurde inzwischen geändert/);
  fireEvent.click(
    screen.getByRole('button', { name: 'Aktuellen Stand laden' }),
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Serverstand übernehmen' }),
  );
  await screen.findByRole('link', {
    name: 'Details anzeigen: Fictional remote',
  });
  expect(
    within(document.querySelector('.event-aside-contact')!).getByRole('link', {
      name: 'fictional@example.invalid',
    }),
  ).toBeTruthy();
});

test('event actions stay compact and available in each section', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === '/api/v1/events/' + event.id
        ? Response.json(detail)
        : Response.json([]),
    ),
  );
  render(
    <EventDetails
      id={event.id}
      csrfToken="synthetic"
      statuses={statuses}
      onChanged={async () => {}}
      onEdit={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  await screen.findByRole('heading', { name: 'Synthetic detail event' });
  // DESIGN-90 (UX-Review Nr. 42): the rare actions share one "Mehr" menu
  // after the areas instead of sitting as free links, and stay there in
  // every area.
  const menu = document.querySelector('.event-record-menu')!;
  expect(
    menu.compareDocumentPosition(
      screen.getByRole('navigation', { name: 'Bereiche des Events' }),
    ) & Node.DOCUMENT_POSITION_PRECEDING,
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Ressourcen' }));
  await openRecordMenu();
  const remove = within(menu as HTMLElement).getByRole('button', {
    name: 'Event löschen',
  });
  expect(remove.className).toContain('danger-link');
});

// DESIGN-90 (UX-Review Nr. 42): the head names the event without the
// "Event:" prefix, and the event type reads as normal text; an empty type
// stays hidden instead of showing a caps placeholder.
test('the head names the event only and hides an empty event type', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(detail)),
  );
  render(
    <EventDetails
      id={event.id}
      csrfToken="synthetic"
      statuses={statuses}
      onChanged={async () => {}}
      onEdit={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  await screen.findByRole('heading', { name: 'Synthetic detail event' });
  expect(screen.queryByRole('heading', { name: /^Event: / })).toBeNull();
  expect(screen.getByText('Fictional type')).toBeTruthy();
  expect(screen.queryByText('Art offen')).toBeNull();
  // With no event type the head shows neither a type name nor a placeholder.
  cleanup();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ ...detail, eventType: null })),
  );
  render(
    <EventDetails
      id={event.id}
      csrfToken="synthetic"
      statuses={statuses}
      onChanged={async () => {}}
      onEdit={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  await screen.findByRole('heading', { name: 'Synthetic detail event' });
  expect(screen.queryByText('Fictional type')).toBeNull();
  expect(screen.queryByText('Art offen')).toBeNull();
});

// DESIGN-90 (UX-Review Nr. 42): the rare record actions are not free links;
// duplicate and delete sit only behind the record's "Mehr" menu.
test('duplicate and delete are only reachable through the record menu', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === '/api/v1/events/' + event.id
        ? Response.json(detail)
        : Response.json([]),
    ),
  );
  render(
    <EventDetails
      id={event.id}
      csrfToken="synthetic"
      statuses={statuses}
      onChanged={async () => {}}
      onEdit={vi.fn()}
      onClose={vi.fn()}
      onDuplicate={vi.fn()}
    />,
  );
  await screen.findByRole('heading', { name: 'Synthetic detail event' });
  // While the menu is closed the actions are not free links in the tree.
  expect(
    screen.queryByRole('button', { name: 'Event duplizieren' }),
  ).toBeNull();
  expect(screen.queryByRole('button', { name: 'Event löschen' })).toBeNull();
  await openRecordMenu();
  expect(
    screen.getByRole('button', { name: 'Event duplizieren' }),
  ).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Event löschen' })).toBeTruthy();
});

// DESIGN-90 (UX-Review Nr. 42): the record menu dismisses like the list card
// menus - Escape from one of its actions returns focus to the toggle, and
// focus moving past the open menu closes it.
test('the record menu closes on Escape and on focus leaving', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === '/api/v1/events/' + event.id
        ? Response.json(detail)
        : Response.json([]),
    ),
  );
  render(
    <EventDetails
      id={event.id}
      csrfToken="synthetic"
      statuses={statuses}
      onChanged={async () => {}}
      onEdit={vi.fn()}
      onClose={vi.fn()}
      onDuplicate={vi.fn()}
    />,
  );
  await screen.findByRole('heading', { name: 'Synthetic detail event' });
  const toggle = screen.getByRole('button', { name: 'Weitere Aktionen' });
  const panel = document.querySelector('.event-record-menu .popover-menu')!;
  await openRecordMenu();
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  expect(panel.hasAttribute('hidden')).toBe(false);
  // A key other than Escape leaves the open menu as it is.
  fireEvent.keyDown(panel, { key: 'Enter' });
  expect(panel.hasAttribute('hidden')).toBe(false);
  // Escape from one of its actions closes the menu and refocuses the toggle.
  const duplicate = screen.getByRole('button', { name: 'Event duplizieren' });
  duplicate.focus();
  fireEvent.keyDown(duplicate, { key: 'Escape' });
  expect(panel.hasAttribute('hidden')).toBe(true);
  expect(document.activeElement).toBe(toggle);
  // Focus moving past the open menu dismisses it too.
  await openRecordMenu();
  fireEvent.focusOut(panel, { relatedTarget: document.body });
  expect(panel.hasAttribute('hidden')).toBe(true);
});

test('event area buttons use decorative icons without changing their names', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(detail)),
  );
  render(
    <EventDetails
      id={event.id}
      csrfToken="synthetic"
      statuses={statuses}
      onChanged={async () => {}}
      onEdit={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  const nav = await screen.findByRole('navigation', {
    name: 'Bereiche des Events',
  });
  const labels = [
    'Details',
    'Ressourcen',
    'Dateien',
    'E-Mails',
    'Aufgaben',
    'Logistik',
  ];
  for (const label of labels) {
    const button = within(nav).getByRole('button', { name: label });
    expect(button.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(button.getAttribute('aria-label')).toBeNull();
  }
});

test('event removal is confirmed, versioned and refuses unsaved drafts', async () => {
  const onRemoved = vi.fn();
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'DELETE')
      return Response.json({
        id: event.id,
        version: 2,
        deletedAt: '2032-01-01T00:00:00.000Z',
      });
    if (url === '/api/v1/events/' + event.id) return Response.json(detail);
    if (url.endsWith('/availability')) return Response.json([]);
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetcher);
  const details = () =>
    render(
      <EventDetails
        id={event.id}
        csrfToken="synthetic-csrf"
        statuses={statuses}
        onChanged={async () => {}}
        onEdit={vi.fn()}
        onClose={vi.fn()}
        onRemoved={onRemoved}
      />,
    );
  details();
  await screen.findByRole('heading', { name: 'Synthetic detail event' });
  await openRecordMenu();
  const remove = screen.getByRole('button', { name: 'Event löschen' });
  // DESIGN-86: the status draft is gone; an unfinished metadata edit now
  // carries the unsaved state that blocks the removal.
  fireEvent.click(
    screen.getByRole('button', { name: 'Alle Angaben bearbeiten' }),
  );
  fireEvent.change(await screen.findByLabelText('Eventname'), {
    target: { value: 'Unfinished' },
  });
  expect((remove as HTMLButtonElement).disabled).toBe(true);
  cleanup();
  details();
  await screen.findByRole('heading', { name: 'Synthetic detail event' });
  await openRecordMenu();
  const cleanRemove = screen.getByRole('button', { name: 'Event löschen' });
  expect((cleanRemove as HTMLButtonElement).disabled).toBe(false);
  // DESIGN-64 (Nr. 29): the trigger opens the dialog; the dialog confirms.
  fireEvent.click(cleanRemove);
  const dialog = await screen.findByRole('dialog', { name: 'Event löschen' });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Event löschen' }),
  );
  // The busy trigger cannot open a second removal while the request runs.
  // Opened synchronously (no await) so the removal is still in flight.
  fireEvent.click(screen.getByRole('button', { name: 'Weitere Aktionen' }));
  fireEvent.click(screen.getByRole('button', { name: 'Event löschen' }));
  expect(screen.queryByRole('dialog', { name: 'Event löschen' })).toBeNull();
  await waitFor(() => expect(onRemoved).toHaveBeenCalledOnce());
  expect(
    fetcher.mock.calls.filter(([, options]) => options?.method === 'DELETE'),
  ).toHaveLength(1);
  expect(fetcher).toHaveBeenCalledWith(
    '/api/v1/events/' + event.id,
    expect.objectContaining({
      method: 'DELETE',
      headers: expect.objectContaining({ 'x-csrf-token': 'synthetic-csrf' }),
      body: JSON.stringify({ version: event.version, confirm: true }),
    }),
  );
});

test('a missing event after a removal attempt keeps the record open for reconciliation', async () => {
  const onRemoved = vi.fn();
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'DELETE')
      return Response.json({ error: 'not_found' }, { status: 404 });
    if (url === '/api/v1/events/' + event.id) return Response.json(detail);
    if (url.endsWith('/availability')) return Response.json([]);
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetcher);
  render(
    <EventDetails
      id={event.id}
      csrfToken="synthetic-csrf"
      statuses={statuses}
      onChanged={async () => {}}
      onEdit={vi.fn()}
      onClose={vi.fn()}
      onRemoved={onRemoved}
    />,
  );
  await screen.findByRole('heading', { name: 'Synthetic detail event' });
  await openRecordMenu();
  fireEvent.click(screen.getByRole('button', { name: 'Event löschen' }));
  const dialog = await screen.findByRole('dialog', { name: 'Event löschen' });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Event löschen' }),
  );
  await screen.findByText(
    'Event konnte nicht entfernt werden. Serverstand prüfen.',
  );
  expect(onRemoved).not.toHaveBeenCalled();
});

test.each(['server', 'malformed', 'offline'])(
  'an unconfirmed removal (%s) requires list reconciliation',
  async (failure) => {
    const onRemoved = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, options?: RequestInit) => {
        if (options?.method === 'DELETE') {
          if (failure === 'offline') throw Error('offline');
          return failure === 'server'
            ? Response.json({ error: 'unavailable' }, { status: 503 })
            : Response.json({});
        }
        if (url === '/api/v1/events/' + event.id) return Response.json(detail);
        return Response.json([]);
      }),
    );
    render(
      <EventDetails
        id={event.id}
        csrfToken="synthetic"
        statuses={statuses}
        onChanged={async () => {}}
        onEdit={vi.fn()}
        onClose={vi.fn()}
        onRemoved={onRemoved}
      />,
    );
    await screen.findByRole('heading', {
      name: 'Synthetic detail event',
    });
    await openRecordMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Event löschen' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Event löschen',
    });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Event löschen' }),
    );
    await waitFor(() =>
      expect(onRemoved).toHaveBeenCalledWith(expect.stringMatching(/unklar/)),
    );
  },
);

// DESIGN-64 (Nr. 29): the removal dialog names the affected event with its
// status and consequences, and a cancel deletes nothing.
test('the removal dialog names the event and its consequences before deleting', async () => {
  const onRemoved = vi.fn();
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'DELETE')
      return Response.json({
        id: event.id,
        version: 2,
        deletedAt: '2032-01-01T00:00:00.000Z',
      });
    if (url === '/api/v1/events/' + event.id) return Response.json(detail);
    if (url.endsWith('/availability')) return Response.json([]);
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetcher);
  render(
    <EventDetails
      id={event.id}
      csrfToken="synthetic-csrf"
      statuses={statuses}
      onChanged={async () => {}}
      onEdit={vi.fn()}
      onClose={vi.fn()}
      onRemoved={onRemoved}
    />,
  );
  await screen.findByRole('heading', {
    name: 'Synthetic detail event',
  });
  await openRecordMenu();
  fireEvent.click(screen.getByRole('button', { name: 'Event löschen' }));
  const dialog = await screen.findByRole('dialog', { name: 'Event löschen' });
  // The dialog names the affected entry with its status.
  expect(dialog.textContent).toContain('Synthetic detail event');
  expect(dialog.textContent).toContain('Anfrage');
  // What stays, what goes, and the follow-up step.
  expect(dialog.textContent).toMatch(/Aktive Ressourcen werden freigegeben/);
  expect(dialog.textContent).toMatch(
    /Finale Dokumente und Historie bleiben erhalten/,
  );
  expect(dialog.textContent).toMatch(/nicht reaktiviert/);
  expect(dialog.textContent).toMatch(/Entfernte Events/);
  // A safe cancel deletes nothing and leaves the record untouched.
  fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
  expect(screen.queryByRole('dialog', { name: 'Event löschen' })).toBeNull();
  expect(
    fetcher.mock.calls.filter(([, options]) => options?.method === 'DELETE'),
  ).toHaveLength(0);
  expect(onRemoved).not.toHaveBeenCalled();
  // Confirming deletes exactly once, with the stored version.
  await openRecordMenu();
  fireEvent.click(screen.getByRole('button', { name: 'Event löschen' }));
  const confirmed = await screen.findByRole('dialog', {
    name: 'Event löschen',
  });
  fireEvent.click(
    within(confirmed).getByRole('button', { name: 'Event löschen' }),
  );
  await waitFor(() => expect(onRemoved).toHaveBeenCalledOnce());
  expect(
    fetcher.mock.calls.filter(([, options]) => options?.method === 'DELETE'),
  ).toHaveLength(1);
  expect(fetcher).toHaveBeenCalledWith(
    '/api/v1/events/' + event.id,
    expect.objectContaining({
      method: 'DELETE',
      headers: expect.objectContaining({ 'x-csrf-token': 'synthetic-csrf' }),
      body: JSON.stringify({ version: event.version, confirm: true }),
    }),
  );
});

test('the logbook shows the newest entry first with its date below', async () => {
  const fresh = structuredClone(detail);
  fresh.activities = [
    {
      ...detail.activities[0]!,
      id: 'activity-old',
      eventVersion: 1,
      description: 'Älterer Eintrag.',
      occurredAt: '2030-10-01T10:00:00.000Z',
    },
    {
      ...detail.activities[0],
      id: 'activity-new',
      kind: 'status_changed',
      nextStatus: 'booked',
      eventVersion: 2,
      description: 'Neuerer Eintrag.',
      occurredAt: '2030-10-02T10:00:00.000Z',
    },
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (options) {
        Object.assign(fresh.event, JSON.parse(String(options.body)));
        fresh.event.version += 1;
        return Response.json(fresh.event);
      }
      return Response.json(fresh);
    }),
  );
  render(
    <EventDetails
      statuses={statuses}
      id="synthetic-event"
      csrfToken="synthetic"
      onChanged={vi.fn()}
      onEdit={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  const logbook = await screen.findByRole('region', { name: 'Logbuch' });
  const entries = within(logbook).getAllByRole('listitem');
  expect(entries.map((entry) => entry.firstChild?.textContent)).toEqual([
    'Neuerer Eintrag.',
    'Älterer Eintrag.',
  ]);
  expect(entries[0]!.lastElementChild?.tagName).toBe('TIME');
  // UI-BKP-03: the markers carry kind and target status for their colour.
  expect(entries[0]!.dataset).toMatchObject({
    kind: 'status_changed',
    status: 'booked',
  });
  expect(entries[1]!.dataset.kind).toBe('created');
  expect(entries[1]!.hasAttribute('data-status')).toBe(false);
  // UI-BKP-03/DESIGN-97: the toggle names its current code for the coloured
  // dot; a consequential change moves it only after the confirmed save.
  const field = document.querySelector('.event-status-toggle') as HTMLElement;
  expect(field.getAttribute('data-status')).toBe(detail.event.status);
  // The status control is locked while the record still loads in the background.
  await waitFor(() => expect(statusToggle().disabled).toBe(false));
  chooseStatus('booked');
  await waitFor(() => expect(field.getAttribute('data-status')).toBe('booked'));
});

// STATUS-01: a tenant status names its base and shows in the head.
test('an own status is chosen by name, sends its base and shows with its emoji', async () => {
  const fresh = structuredClone(detail);
  // DESIGN-86: the event carries its current tenant state, so the segment
  // group shows the pressed choice like the old select preselection did.
  Object.assign(fresh.event, { stateId: 'state-inquiry' });
  const states = [
    {
      id: 'state-inquiry',
      baseStatus: 'inquiry',
      name: 'Neue Anfrage',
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
      emoji: '📝',
      position: 2,
      version: 1,
    },
  ];
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options) {
      Object.assign(fresh.event, JSON.parse(String(options.body)));
      fresh.event.version += 1;
      return Response.json(fresh.event);
    }
    if (url.startsWith('/api/v1/master-data')) return Response.json([]);
    return Response.json(fresh);
  });
  vi.stubGlobal('fetch', fetcher);
  render(
    <EventDetails
      statuses={statuses}
      states={states}
      id="synthetic-event"
      csrfToken="csrf"
      onChanged={vi.fn().mockResolvedValue(undefined)}
      onEdit={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  await screen.findByRole('heading', { name: 'Synthetic detail event' });
  expect(
    screen.getByText('Neue Anfrage', { selector: '.event-status' }),
  ).toBeTruthy();
  // DESIGN-97: the tenant states render as named menu choices; the current
  // state is marked with aria-current, the choice is made by its name.
  fireEvent.click(statusToggle());
  expect(
    within(screen.getByRole('group', { name: 'Status des Events' }))
      .getAllByRole('button')
      .map((button) => button.textContent),
  ).toEqual(['Neue Anfrage', 'Option', '📝 Warte auf Vertrag']);
  expect(
    screen
      .getByRole('button', { name: 'Neue Anfrage' })
      .getAttribute('aria-current'),
  ).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: '📝 Warte auf Vertrag' }));
  await screen.findByText('Status gespeichert.');
  expect(
    JSON.parse(
      String(fetcher.mock.calls.find(([, options]) => options)?.[1]?.body),
    ),
  ).toMatchObject({ status: 'option', stateId: 'state-contract' });
  await waitFor(() =>
    expect(document.querySelector('.event-status')?.textContent).toBe(
      '📝 Warte auf Vertrag',
    ),
  );
  fireEvent.click(statusToggle());
  expect(
    screen
      .getByRole('button', { name: '📝 Warte auf Vertrag' })
      .getAttribute('aria-current'),
  ).toBe('true');
});

for (const outcome of ['saved', 'conflict', 'dirty'] as const) {
  test(`website inquiry applies through the event editor with ${outcome} state`, async () => {
    const row = { ...event, startsAt: null, endsAt: null };
    const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
      if (url.endsWith('/website-inquiry'))
        return Response.json({
          formId: 'fictional-form',
          formVersion: 1,
          receivedAt: '2026-10-15T12:00:00Z',
          fields: [],
          privacyNotice: 'Fictional notice',
          privacyUrl: 'https://example.invalid/privacy',
          review: {
            eventDate: '2026-10-17',
            location: '',
            package: '',
            firstName: 'Fictional',
            lastName: 'Example',
            email: 'fictional@example.invalid',
            phone: '',
          },
        });
      if (options?.method === 'PUT') {
        if (outcome === 'conflict')
          return Response.json({ error: 'conflict' }, { status: 409 });
        return Response.json({
          ...row,
          ...JSON.parse(String(options.body)),
          version: 2,
        });
      }
      return Response.json({
        ...detail,
        event: row,
        websiteInquiryAvailable: true,
      });
    });
    vi.stubGlobal('fetch', fetcher);
    render(
      <EventDetails
        statuses={statuses}
        id={row.id}
        csrfToken="csrf"
        onChanged={vi.fn().mockResolvedValue(undefined)}
        onEdit={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    const disclosure = (await screen.findByText('Website-Anfrage')).closest(
      'details',
    )!;
    disclosure.open = true;
    fireEvent(disclosure, new Event('toggle'));
    const button = await screen.findByRole('button', {
      name: 'Datum übernehmen',
    });
    if (outcome === 'dirty') {
      fireEvent.change(screen.getByLabelText('Eventname'), {
        target: { value: 'Unfinished fictional edit' },
      });
      expect((button as HTMLButtonElement).disabled).toBe(true);
      expect(
        fetcher.mock.calls.filter(([, options]) => options?.method === 'PUT'),
      ).toHaveLength(0);
      return;
    }
    fireEvent.click(button);
    await screen.findByText(
      outcome === 'saved'
        ? 'Übernahme gespeichert.'
        : 'Übernahme nicht bestätigt. Bitte Speicherstatus im Event prüfen.',
    );
    const writes = fetcher.mock.calls.filter(
      ([, options]) => options?.method === 'PUT',
    );
    expect(writes).toHaveLength(1);
    expect(JSON.parse(String(writes[0]![1]!.body))).toMatchObject({
      version: 1,
      eventDate: '2026-10-17',
    });
  });
}

test('shows one suggestion, prioritizes manually and opens the concrete contact control', async () => {
  const fetcher = vi.fn(async () =>
    Response.json({
      ...detail,
      event: { ...event, eventDate: null, startsAt: null, endsAt: null },
      contacts: [],
    }),
  );
  vi.stubGlobal('fetch', fetcher);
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
  await screen.findByText('Offene Punkte (2)');
  fireEvent.click(screen.getByText('Offene Punkte (2)'));
  const list = screen.getByText('Offene Punkte (2)').closest('details')!;
  fireEvent.click(
    within(list).getAllByRole('button', { name: 'Priorisieren' })[1]!,
  );
  const primary = document.querySelector('.event-next-primary') as HTMLElement;
  expect(
    within(primary).getByRole('button', { name: 'Kontakt prüfen' }),
  ).toBeTruthy();
  fireEvent.click(
    within(primary).getByRole('button', { name: 'Kontakt prüfen' }),
  );
  await waitFor(() =>
    expect(document.activeElement?.getAttribute('name')).toBe('contactSearch'),
  );
  expect(
    fetcher.mock.calls.every((args: unknown[]) => args[1] === undefined),
  ).toBe(true);
});

test('does not suggest actions for cancelled records', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        ...detail,
        event: { ...event, status: 'cancelled', eventDate: null },
      }),
    ),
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
  await screen.findByRole('heading', { name: 'Synthetic detail event' });
  expect(screen.queryByText(/Offene Punkte \(/)).toBeNull();
});

const nextTaskId = '11111111-1111-4111-8111-111111111111';
const nextTask = {
  id: nextTaskId,
  eventId: 'synthetic-event',
  title: 'Fiktive Rückfrage',
  description: '',
  dueDate: '2031-07-01',
  dueTime: null,
  status: 'open',
  version: 1,
  action: null,
  occurrence: 0,
  repeatMax: null,
  lapsed: false,
};
function nextProps() {
  return {
    statuses,
    id: 'synthetic-event',
    csrfToken: 'csrf',
    onChanged: vi.fn().mockResolvedValue(undefined),
    onEdit: vi.fn(),
    onClose: vi.fn(),
  };
}
function completeEvent() {
  return { ...event, primaryContactId: 'synthetic-contact' };
}
for (const outcome of ['success', 'failure'] as const) {
  test('task recommendation refresh after completion: ' + outcome, async () => {
    let completed = false;
    const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
      if (url === '/api/v1/tasks/' + nextTaskId && options?.method === 'PUT') {
        completed = true;
        return Response.json({ ...nextTask, status: 'done' });
      }
      if (url.startsWith('/api/v1/tasks?'))
        return Response.json(completed ? [] : [nextTask]);
      if (url.startsWith('/api/v1/reminders?')) return Response.json([]);
      if (url !== '/api/v1/events/synthetic-event') return Response.json([]);
      if (completed && outcome === 'failure')
        return new Response(null, { status: 500 });
      return Response.json({
        ...detail,
        event: completeEvent(),
        openTasks: completed ? [] : [nextTask],
      });
    });
    vi.stubGlobal('fetch', fetcher);
    render(<EventDetails {...nextProps()} />);
    const primary = document.querySelector('.event-next-primary');
    const action = await screen.findByRole('button', {
      name: 'Fiktive Rückfrage',
    });
    fireEvent.click(action);
    const edit = await screen.findByRole('button', {
      name: 'Bearbeiten: Fiktive Rückfrage',
    });
    await waitFor(() => expect(document.activeElement).toBe(edit));
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Erledigt: Fiktive Rückfrage' }),
    );
    if (outcome === 'success') {
      await waitFor(() =>
        expect(document.querySelector('.event-next-primary')).toBeNull(),
      );
    } else {
      await screen.findByText(
        /Offene Aufgaben konnten nicht aktualisiert werden/,
      );
      expect(
        screen.getByRole('button', { name: 'Fiktive Rückfrage' }),
      ).toBeTruthy();
    }
    expect(primary).toBeNull();
  });
}

test('initial task link focuses the named task', async () => {
  window.history.replaceState(
    null,
    '',
    '/?ta_area=tasks&ta_task=' + nextTaskId,
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/api/v1/tasks?')) return Response.json([nextTask]);
      if (url !== '/api/v1/events/synthetic-event') return Response.json([]);
      return Response.json({
        ...detail,
        event: completeEvent(),
        openTasks: [nextTask],
      });
    }),
  );
  render(<EventDetails {...nextProps()} />);
  const edit = await screen.findByRole('button', {
    name: 'Bearbeiten: Fiktive Rückfrage',
  });
  await waitFor(() => expect(document.activeElement).toBe(edit));
  expect(new URLSearchParams(window.location.search).has('ta_task')).toBe(
    false,
  );
  window.history.replaceState(null, '', '/');
});

test('open points respect unsaved status changes', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      Response.json(
        url !== '/api/v1/events/synthetic-event'
          ? []
          : {
              ...detail,
              event: {
                ...event,
                eventDate: null,
                startsAt: null,
                endsAt: null,
              },
            },
      ),
    ),
  );
  render(<EventDetails {...nextProps()} />);
  await screen.findAllByText('Für die Verfügbarkeitsprüfung');
  // DESIGN-86: the status draft is gone; an unfinished metadata edit now
  // carries the unsaved state that blocks the open point.
  fireEvent.click(
    screen.getByRole('button', { name: 'Alle Angaben bearbeiten' }),
  );
  fireEvent.change(await screen.findByLabelText('Eventname'), {
    target: { value: 'Unfinished' },
  });
  const primary = document.querySelector('.event-next-primary') as HTMLElement;
  fireEvent.click(
    within(primary).getByRole('button', { name: 'Datum ergänzen' }),
  );
  await screen.findByText('Bitte zuerst die offenen Eingaben abschließen.');
  expect(document.activeElement?.getAttribute('name')).not.toBe('eventDate');
});

test('resource conflict opens resource controls without saving', async () => {
  const fetcher = vi.fn(async (url: string) => {
    if (url.endsWith('/availability'))
      return Response.json([
        {
          unitId: 'unit-1',
          resourceId: 'resource-1',
          name: 'Fiktive Box',
          code: 'BOX',
          category: 'Fotobox',
          ordinal: 1,
          selected: true,
          periodSource: 'event',
          baseStart: event.startsAt,
          baseEnd: event.endsAt,
          beforeDays: 0,
          afterDays: 0,
          startsAt: event.startsAt,
          endsAt: event.endsAt,
          available: false,
          reason: 'Konflikt',
          conflicts: [],
        },
      ]);
    if (url !== '/api/v1/events/synthetic-event') return Response.json([]);
    return Response.json({
      ...detail,
      event: {
        ...completeEvent(),
        status: 'booked',
        resources: {
          conflict: true,
          assigned: 1,
          booked: 1,
          hold: 0,
          units: [],
        },
      },
    });
  });
  vi.stubGlobal('fetch', fetcher);
  render(<EventDetails {...nextProps()} />);
  const primary = await screen.findByRole('button', {
    name: 'Ressourcen prüfen',
  });
  fireEvent.click(primary);
  await waitFor(() =>
    expect(document.activeElement?.getAttribute('aria-label')).toBe(
      'Fiktive Box · Einheit 1 zuweisen',
    ),
  );
  expect(
    fetcher.mock.calls.every((args: unknown[]) => args[1] === undefined),
  ).toBe(true);
});

test('date action focuses the date field and a closed conflict stays visible', async () => {
  let cancelled = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url !== '/api/v1/events/synthetic-event') return Response.json([]);
      return Response.json({
        ...detail,
        event: cancelled
          ? {
              ...event,
              status: 'cancelled',
              resources: {
                conflict: true,
                assigned: 1,
                booked: 1,
                hold: 0,
                units: [],
              },
            }
          : { ...event, eventDate: null, startsAt: null, endsAt: null },
      });
    }),
  );
  const props = nextProps();
  const view = render(<EventDetails {...props} />);
  await screen.findAllByText('Für die Verfügbarkeitsprüfung');
  const button = within(
    document.querySelector('.event-next-primary') as HTMLElement,
  ).getByRole('button', { name: 'Datum ergänzen' });
  fireEvent.click(button);
  await waitFor(() =>
    expect(document.activeElement?.getAttribute('name')).toBe('eventDate'),
  );
  view.unmount();
  cancelled = true;
  render(<EventDetails {...props} />);
  await screen.findByText(
    'Ressourcenkonflikt erfasst. Bitte Ressourcen prüfen.',
  );
  expect(document.querySelector('.event-next-primary')).toBeNull();
});

test('a booked event without assignments offers resource review', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === '/api/v1/events/synthetic-event'
        ? Response.json({
            ...detail,
            event: {
              ...completeEvent(),
              status: 'booked',
              resources: {
                conflict: false,
                assigned: 0,
                booked: 0,
                hold: 0,
                units: [],
              },
            },
          })
        : Response.json([]),
    ),
  );
  render(<EventDetails {...nextProps()} />);
  await screen.findByText('Keine Ressource zugeordnet');
  expect(screen.queryByText(/Offene Punkte \(/)).toBeNull();
});

for (const projected of [true, false]) {
  test(
    'metadata save retains only known resource facts: ' + projected,
    async () => {
      const row = { ...completeEvent(), status: 'booked' };
      const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
        if (
          url === '/api/v1/events/synthetic-event' &&
          options?.method === 'PUT'
        )
          return Response.json({
            ...row,
            name: 'Fiktiver neuer Name',
            version: 2,
          });
        if (url === '/api/v1/events/synthetic-event')
          return Response.json({
            ...detail,
            event: {
              ...row,
              ...(projected
                ? {
                    resources: {
                      conflict: true,
                      assigned: 1,
                      booked: 1,
                      hold: 0,
                      units: [],
                    },
                  }
                : {}),
            },
          });
        return Response.json([]);
      });
      vi.stubGlobal('fetch', fetcher);
      render(<EventDetails {...nextProps()} />);
      const name = await screen.findByLabelText('Eventname');
      await waitFor(() =>
        expect(name.closest('fieldset')?.disabled).toBe(false),
      );
      fireEvent.focus(name);
      fireEvent.change(name, { target: { value: 'Fiktiver neuer Name' } });
      fireEvent.blur(name);
      await screen.findByRole('heading', {
        name: 'Fiktiver neuer Name',
      });
      if (projected)
        expect(screen.getByText('Ressourcenkonflikt erfasst')).toBeTruthy();
      else expect(screen.queryByText('Keine Ressource zugeordnet')).toBeNull();
    },
  );
}

test('returns from a receivable to the filtered document workspace', async () => {
  window.history.replaceState(
    null,
    '',
    '/?df_payment=open&df_overdue=true&doc=synthetic&workAction=payment&workReturn=1#event-synthetic-event',
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(detail)),
  );
  try {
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
    const link = await screen.findByRole('link', {
      name: 'Zur Forderungsliste',
    });
    expect(link.getAttribute('href')).toBe(
      '/?df_payment=open&df_overdue=true#documents',
    );
    fireEvent.click(link);
    expect(window.location.hash).toBe('#documents');
    expect(window.location.search).toBe('?df_payment=open&df_overdue=true');
  } finally {
    window.history.replaceState(null, '', '/');
  }
});

// DESIGN-58 (Nr. 23): the record wires note and task board to each other -
// "Als Aufgabe" opens the prefilled form, a created task links back and
// "ZurQuelle" returns to the note.
const sourcedNote = {
  id: 'note-1',
  bodyHtml: '<p>Rückruf zur Abholung</p>',
  createdAt: '2031-07-10T11:00:00Z',
  author: null,
};
const sourcedTask = {
  id: 'task-1',
  eventId: 'synthetic-event',
  title: 'Rückruf zur Abholung',
  description: '',
  dueDate: '2031-07-15',
  dueTime: null,
  status: 'open',
  version: 1,
  action: null,
  occurrence: 0,
  repeatMax: null,
  lapsed: false,
  source: { kind: 'note', id: 'note-1' },
  eventName: 'Synthetic detail event',
  eventDate: '2026-10-16',
  eventTypeName: null,
  workflowName: null,
  pinned: false,
  contactPhone: null,
  resolvedAt: null,
};
test('a note becomes a task and both ways back stay wired', async () => {
  let posted = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (url === '/api/v1/events/synthetic-event/notes')
        return Response.json([sourcedNote]);
      if (url === '/api/v1/tasks' && options?.method === 'POST') {
        posted = true;
        return Response.json(sourcedTask, { status: 201 });
      }
      if (url.startsWith('/api/v1/tasks?'))
        return Response.json(posted ? [sourcedTask] : []);
      if (url.startsWith('/api/v1/reminders?')) return Response.json([]);
      if (url !== '/api/v1/events/synthetic-event') return Response.json([]);
      return Response.json({ ...detail, event: completeEvent() });
    }),
  );
  render(<EventDetails {...nextProps()} />);
  // The note offers "Als Aufgabe"; the prefilled form opens in the task area.
  fireEvent.click(
    await screen.findByRole('button', { name: /^Als Aufgabe: Notiz vom / }),
  );
  expect(screen.getByLabelText('Titel')).toHaveProperty(
    'value',
    'Rückruf zur Abholung',
  );
  expect(screen.getByLabelText('Fällig am')).toHaveProperty('value', '');
  expect(screen.getByText(/^Quelle: Notiz vom /)).toBeTruthy();
  // A deliberate date and one save create exactly the sourced task.
  fireEvent.change(screen.getByLabelText('Fällig am'), {
    target: { value: '2031-07-15' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Aufgabe anlegen' }));
  await screen.findByText('Aufgabe angelegt.');
  expect(posted).toBe(true);
  // The note links back; the record shows it in the details area.
  fireEvent.click(await screen.findByRole('button', { name: 'Details' }));
  fireEvent.click(
    await screen.findByRole('button', { name: /^Zur Aufgabe: Notiz vom / }),
  );
  const edit = await screen.findByRole('button', {
    name: 'Bearbeiten: Rückruf zur Abholung',
  });
  await waitFor(() => expect(document.activeElement).toBe(edit));
  // The task links back through its row menu (Nr. 45) and focuses the note.
  await openRowMenu('Rückruf zur Abholung');
  fireEvent.click(
    screen.getByRole('button', { name: 'Zur Quelle: Rückruf zur Abholung' }),
  );
  await waitFor(() =>
    expect(document.activeElement).toBe(document.getElementById('note-note-1')),
  );
});

test('a gone source says so instead of pretending', async () => {
  const gone = {
    ...sourcedTask,
    title: 'Verlorene Quelle',
    source: { kind: 'note', id: 'note-ghost' },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/api/v1/tasks?')) return Response.json([gone]);
      if (url === '/api/v1/events/synthetic-event/notes')
        return Response.json([]);
      if (url.startsWith('/api/v1/reminders?')) return Response.json([]);
      if (url !== '/api/v1/events/synthetic-event') return Response.json([]);
      return Response.json({ ...detail, event: completeEvent() });
    }),
  );
  render(<EventDetails {...nextProps()} />);
  // From the task area the row returns to the record; the note is gone.
  await screen.findByRole('heading', { name: 'Synthetic detail event' });
  fireEvent.click(screen.getByRole('button', { name: 'Aufgaben' }));
  await openRowMenu('Verlorene Quelle');
  fireEvent.click(
    screen.getByRole('button', { name: 'Zur Quelle: Verlorene Quelle' }),
  );
  await screen.findByText('Die Quelle ist nicht mehr verfügbar.');
});

// DESIGN-58 (Nr. 23, zweite Einheit): a mailbox link prefills the task form
// from the assigned message; a foreign or gone message says so, and a mail
// source task opens the message back in the mailbox.
const mailMessageId = '44444444-4444-4444-8444-444444444444';
test('a mail link prefills the task form with its subject', async () => {
  window.history.replaceState(null, '', '/?ta_taskmail=' + mailMessageId);
  let posted = false;
  let lastBody: Record<string, unknown> | null = null;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (url === '/api/v1/mail/messages/' + mailMessageId)
        return Response.json({
          id: mailMessageId,
          subject: 'Fiktive Rückfrage zur Abholung',
          direction: 'in',
          sendState: 'none',
          eventId: 'synthetic-event',
          createdAt: '2031-07-10T11:00:00Z',
          sentAt: null,
        });
      if (url === '/api/v1/tasks' && options?.method === 'POST') {
        posted = true;
        lastBody = JSON.parse(String(options.body));
        return Response.json(
          {
            ...sourcedTask,
            id: 'task-mail',
            source: { kind: 'mail', id: mailMessageId },
          },
          { status: 201 },
        );
      }
      if (url.startsWith('/api/v1/tasks?')) return Response.json([]);
      if (url.startsWith('/api/v1/reminders?')) return Response.json([]);
      if (url !== '/api/v1/events/synthetic-event') return Response.json([]);
      return Response.json({ ...detail, event: completeEvent() });
    }),
  );
  render(<EventDetails {...nextProps()} />);
  // The task area opens with the prefilled form; the due date stays empty.
  expect(await screen.findByLabelText('Titel')).toHaveProperty(
    'value',
    'Fiktive Rückfrage zur Abholung',
  );
  expect(screen.getByLabelText('Fällig am')).toHaveProperty('value', '');
  expect(screen.getByText(/^Quelle: Nachricht vom /)).toBeTruthy();
  // A deliberate date and one save create exactly the sourced task.
  fireEvent.change(screen.getByLabelText('Fällig am'), {
    target: { value: '2031-07-15' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Aufgabe anlegen' }));
  await screen.findByText('Aufgabe angelegt.');
  expect(posted).toBe(true);
  expect(lastBody).toMatchObject({
    title: 'Fiktive Rückfrage zur Abholung',
    dueDate: '2031-07-15',
    source: { kind: 'mail', id: mailMessageId },
  });
  expect(new URLSearchParams(window.location.search).has('ta_taskmail')).toBe(
    false,
  );
  window.history.replaceState(null, '', '/');
});

test('a mail of another event says the source is gone', async () => {
  window.history.replaceState(null, '', '/?ta_taskmail=' + mailMessageId);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/v1/mail/messages/' + mailMessageId)
        return Response.json({
          id: mailMessageId,
          subject: 'Fremde Nachricht',
          direction: 'in',
          sendState: 'none',
          eventId: 'other-event',
          createdAt: '2031-07-10T11:00:00Z',
          sentAt: null,
        });
      if (url !== '/api/v1/events/synthetic-event') return Response.json([]);
      return Response.json({ ...detail, event: completeEvent() });
    }),
  );
  render(<EventDetails {...nextProps()} />);
  await screen.findByText('Die Quelle ist nicht mehr verfügbar.');
  expect(screen.queryByLabelText('Titel')).toBeNull();
  window.history.replaceState(null, '', '/');
});

test('a mail source task opens the message in the mailbox', async () => {
  const mailTask = {
    ...sourcedTask,
    id: 'task-mail',
    source: { kind: 'mail', id: mailMessageId },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/api/v1/tasks?')) return Response.json([mailTask]);
      if (url.startsWith('/api/v1/reminders?')) return Response.json([]);
      if (url !== '/api/v1/events/synthetic-event') return Response.json([]);
      return Response.json({ ...detail, event: completeEvent() });
    }),
  );
  render(<EventDetails {...nextProps()} />);
  await screen.findByRole('heading', { name: 'Synthetic detail event' });
  fireEvent.click(screen.getByRole('button', { name: 'Aufgaben' }));
  await openRowMenu('Rückruf zur Abholung');
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Zur Quelle: Rückruf zur Abholung',
    }),
  );
  expect(window.location.hash).toBe('#postfach?tasksource=' + mailMessageId);
  window.location.hash = '';
});

test('a gone mail says so instead of pretending', async () => {
  window.history.replaceState(null, '', '/?ta_taskmail=' + mailMessageId);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/v1/mail/messages/' + mailMessageId)
        return new Response('', { status: 404 });
      if (url !== '/api/v1/events/synthetic-event') return Response.json([]);
      return Response.json({ ...detail, event: completeEvent() });
    }),
  );
  render(<EventDetails {...nextProps()} />);
  await screen.findByText('Die Quelle ist nicht mehr verfügbar.');
  expect(screen.queryByLabelText('Titel')).toBeNull();
  window.history.replaceState(null, '', '/');
});

test('a mail without a subject names the message as its task', async () => {
  window.history.replaceState(null, '', '/?ta_taskmail=' + mailMessageId);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/v1/mail/messages/' + mailMessageId)
        return Response.json({
          id: mailMessageId,
          subject: '   ',
          direction: 'in',
          sendState: 'none',
          eventId: 'synthetic-event',
          createdAt: '2031-07-10T11:00:00Z',
          sentAt: '2031-07-10T12:30:00Z',
        });
      if (url.startsWith('/api/v1/tasks?')) return Response.json([]);
      if (url.startsWith('/api/v1/reminders?')) return Response.json([]);
      if (url !== '/api/v1/events/synthetic-event') return Response.json([]);
      return Response.json({ ...detail, event: completeEvent() });
    }),
  );
  render(<EventDetails {...nextProps()} />);
  // The title falls back to the source label and the sent time leads.
  const title = await screen.findByLabelText('Titel');
  expect((title as HTMLInputElement).value).toMatch(
    /^Nachricht vom \d{2}\.\d{2}\.\d{4}/,
  );
  expect(
    screen.getByText(/^Quelle: Nachricht vom \d{2}\.\d{2}\.\d{4}/),
  ).toBeTruthy();
  window.history.replaceState(null, '', '/');
});

// DESIGN-88 (UX-Review Nr. 40): the aside shows the cards that count for the
// event's phase; the rest folds into „Weitere Bereiche" and is never deleted.
// The stubbed APIs give the folder, the print layout and the portal a definite
// content state, and the far dates keep the phase tests independent of the
// machine clock.
function stubPhaseApis(over: {
  status?: string;
  eventDate?: string | null;
  folder?: boolean;
  print?: boolean;
  portal?: boolean;
}) {
  const phaseEvent = {
    ...event,
    status: over.status ?? 'inquiry',
    eventDate: over.eventDate ?? event.eventDate,
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: unknown) => {
      const url = String(input);
      if (url.includes('/portal'))
        return Response.json(
          over.portal ? { link: null, documents: [] } : { documents: null },
        );
      if (url.includes('/order-folder'))
        return Response.json(
          over.folder
            ? { path: 'synthetic-order', state: 'ready' }
            : { state: 'none' },
        );
      if (url.includes('/print-layout-files')) return Response.json([]);
      if (url.includes('/print-layout'))
        return Response.json(
          over.print ? { mode: 'auto', included: false, source: null } : {},
        );
      if (url.startsWith('/api/v1/events/'))
        return Response.json({ ...detail, event: phaseEvent });
      return Response.json({});
    }),
  );
}
async function renderRecord() {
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
  // The aside renders only once the record loaded; that is the deterministic
  // anchor instead of a text that appears in both the overview and the card.
  await waitFor(() =>
    expect(document.querySelector('details.event-aside')).toBeTruthy(),
  );
}
// The aside cards load their own content, so positive assertions wait for the
// card heading; a card without content never renders, so negative assertions
// are stable without waiting.
async function waitCardHeadings(...names: string[]) {
  await Promise.all(
    names.map((name) => screen.findByRole('heading', { name })),
  );
}
test('DESIGN-88: an inquiry shows no folder or print card and folds the portal', async () => {
  stubPhaseApis({ portal: true });
  await renderRecord();
  const more = document.querySelector<HTMLDetailsElement>(
    'details.event-aside-more',
  );
  expect(more).toBeTruthy();
  expect(more!.querySelector('summary')!.textContent).toBe('Weitere Bereiche');
  await waitCardHeadings('Kundenportal');
  // The portal folds into the remainder and stays reachable there.
  expect(
    screen
      .getByRole('heading', { name: 'Kundenportal' })
      .closest('details.event-aside-more'),
  ).toBeTruthy();
  // The folder and the print layout hold no content and stay hidden by their
  // own rule: an inquiry shows no photo, gallery or print card at all.
  expect(screen.queryByRole('heading', { name: 'Auftragsordner' })).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Drucklayout' })).toBeNull();
});
test('DESIGN-88: folder content stays visible during the planning phase', async () => {
  stubPhaseApis({ folder: true });
  await renderRecord();
  const folder = (
    await screen.findByRole('heading', { name: 'Auftragsordner' })
  ).closest('section');
  expect(folder).toBeTruthy();
  // A card with content remains visible: it does not fold into the remainder.
  expect(folder!.closest('details.event-aside-more')).toBeNull();
});
test('DESIGN-88: a past booked event shows its folder with photos first', async () => {
  stubPhaseApis({
    status: 'booked',
    eventDate: '2020-01-01',
    folder: true,
    print: true,
    portal: true,
  });
  await renderRecord();
  await waitCardHeadings('Auftragsordner', 'Kundenportal', 'Drucklayout');
  const aside = document.querySelector('details.event-aside')!;
  const headings = Array.from(aside.querySelectorAll('h4')).map((heading) =>
    heading.textContent?.trim(),
  );
  expect(headings[0]).toBe('Auftragsordner');
  // Nothing folds after the event: portal and print layout stay reachable.
  expect(document.querySelector('details.event-aside-more')).toBeNull();
  expect(headings).toContain('Kundenportal');
  expect(headings).toContain('Drucklayout');
});
test('DESIGN-88: a booked event keeps every card in the resting aside', async () => {
  stubPhaseApis({
    status: 'booked',
    eventDate: '2099-12-31',
    print: true,
    portal: true,
  });
  await renderRecord();
  await waitCardHeadings('Kundenportal', 'Drucklayout');
  expect(document.querySelector('details.event-aside-more')).toBeNull();
  // The folder holds no content in this stub and stays hidden by its own rule.
  expect(screen.queryByRole('heading', { name: 'Auftragsordner' })).toBeNull();
});

// DESIGN-89 (UX-Review Nr. 41): switched-off modules leave the event record.
// The print-layout stub always carries content, so a present card heading is
// meaningful. Logistics is the deterministic "features loaded" signal: it is
// the only module whose off-state visibly removes its navigation button.
async function renderRecordWithFeatures(features: Record<string, unknown>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: unknown) => {
      const url = String(input);
      if (url.includes('/settings/features'))
        return Response.json({
          logistics: true,
          printLayoutReleases: true,
          galleryLink: true,
          websiteInquiries: true,
          version: 1,
          ...features,
        });
      if (url.includes('/portal'))
        return Response.json({ link: null, documents: [] });
      if (url.includes('/order-folder'))
        return Response.json({ state: 'none' });
      if (url.includes('/print-layout-files')) return Response.json([]);
      if (url.includes('/print-layout'))
        return Response.json({ mode: 'auto', included: false, source: null });
      if (url.startsWith('/api/v1/events/'))
        return Response.json({ ...detail, event });
      return Response.json({});
    }),
  );
  render(
    <FeatureSettingsProvider csrfToken="csrf">
      <EventDetails
        statuses={statuses}
        id="synthetic-event"
        csrfToken="csrf"
        onChanged={vi.fn().mockResolvedValue(undefined)}
        onEdit={vi.fn()}
        onClose={vi.fn()}
      />
    </FeatureSettingsProvider>,
  );
  await waitFor(() =>
    expect(document.querySelector('details.event-aside')).toBeTruthy(),
  );
}
test('DESIGN-89: switched-off logistics leaves the record while print layout stays', async () => {
  await renderRecordWithFeatures({ logistics: false });
  // The logistics nav button disappears once the settings load lands.
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Logistik' })).toBeNull(),
  );
  // The print module stays on, so its card still shows.
  expect(
    await screen.findByRole('heading', { name: 'Drucklayout' }),
  ).toBeTruthy();
});
test('DESIGN-89: switched-off print layout leaves the record', async () => {
  await renderRecordWithFeatures({
    printLayoutReleases: false,
    logistics: false,
  });
  // Logistics leaving proves the features load landed.
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Logistik' })).toBeNull(),
  );
  // The print module is off, so its card is gone even with content present.
  expect(screen.queryByRole('heading', { name: 'Drucklayout' })).toBeNull();
});
