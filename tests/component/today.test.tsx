import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { webcrypto } from 'node:crypto';
import { inDays, TodayPanel } from '../../apps/admin/src/TodayPanel.js';
import { Navigation } from '../../apps/admin/src/Navigation.js';

// TODAY-01: every row below is fictional; the clock stands still.
const now = new Date('2031-05-20T10:00:00Z');
beforeEach(() => {
  vi.useFakeTimers({ now, toFake: ['Date'] });
  vi.stubGlobal('crypto', webcrypto);
  window.history.replaceState(null, '', '/');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const uuid = (n: number) =>
  `${String(n).padStart(8, '0')}-1111-4111-8111-111111111111`;
const event = (n: number, change: Record<string, unknown>) => ({
  id: uuid(n),
  version: 1,
  name: 'Fiktives Event ' + n,
  status: 'booked',
  stateId: null,
  locationId: null,
  venue: null,
  venueOverride: false,
  primaryContactId: uuid(90),
  eventDate: '2031-05-20',
  startsAt: null,
  endsAt: null,
  timeZone: 'Europe/Berlin',
  resources: {
    units: [{ name: 'Fiktivbox' }],
    assigned: 1,
    booked: 1,
    hold: 0,
    conflict: false,
  },
  ...change,
});
const task = {
  id: uuid(20),
  title: 'Deko packen',
  description: '',
  eventId: uuid(1),
  eventName: 'Fiktives Event 1',
  eventDate: '2031-05-20',
  dueDate: '2031-05-19',
  dueTime: null,
  action: null,
  status: 'open',
  version: 3,
};
const reminder = {
  kind: 'inquiry',
  subjectId: uuid(5),
  eventId: uuid(5),
  eventName: 'Fiktives Event 5',
  eventDate: '2031-08-01',
  documentNumber: null,
  since: '2031-05-15T09:00:00.000Z',
  dueAt: '2031-05-17T09:00:00.000Z',
  state: 'open',
};
const claim = {
  id: uuid(30),
  kind: 'invoice',
  state: 'final',
  number: 'RE-2031-0001',
  eventId: uuid(1),
  contactId: null,
  contactName: 'Fiktive Kundin',
  issuedAt: '2031-05-01T10:00:00.000Z',
  issuedDate: '2031-05-01',
  grossMinor: 47600,
  pdfAvailable: true,
  dueDate: '2031-05-15',
  paymentState: 'none',
  openMinor: 47600,
  overdue: true,
};
type Answers = Record<string, unknown>;
const full = (): Answers => ({
  '/api/v1/portal-notices': [],
  '/api/v1/events?from=2031-05-20': {
    timeZone: 'Europe/Berlin',
    events: [
      event(3, {
        eventDate: '2031-05-25',
        status: 'option',
        primaryContactId: null,
      }),
      event(1, {
        startsAt: '2031-05-20T16:00:00Z',
        endsAt: '2031-05-20T20:00:00Z',
        locationId: uuid(80),
      }),
      event(2, {
        eventDate: '2031-05-21',
        resources: { units: [], assigned: 0, conflict: false },
      }),
      event(4, { status: 'cancelled' }),
      event(5, { status: 'inquiry', eventDate: '2031-08-01' }),
    ],
  },
  '/api/v1/events?status=inquiry': {
    timeZone: 'Europe/Berlin',
    events: [
      event(6, { status: 'inquiry', eventDate: null }),
      event(5, { status: 'inquiry', eventDate: '2031-08-01' }),
      event(7, { status: 'inquiry', eventDate: '2030-01-01' }),
    ],
  },
  '/api/v1/locations': [{ id: uuid(80), name: 'Musterhof', state: 'active' }],
  '/api/v1/website-inquiries': { items: [], total: 2 },
  '/api/v1/tasks?status=open': [
    { ...task, id: uuid(21), title: 'Später', dueDate: '2031-06-01' },
    task,
  ],
  '/api/v1/reminders?state=open': [
    reminder,
    {
      ...reminder,
      kind: 'offer',
      subjectId: uuid(40),
      documentNumber: 'AN-1',
      dueAt: '2031-05-20T06:00:00.000Z',
    },
  ],
  '/api/v1/mail/open-inbound': {
    count: 7,
    items: [
      {
        id: uuid(50),
        subject: '',
        from: 'kundin@example.invalid',
        createdAt: '2031-05-20T08:00:00.000Z',
        eventId: null,
      },
    ],
  },
  '/api/v1/documents?include=metadata&payment=open&overdue=true&limit=50': [
    claim,
  ],
  '/api/v1/documents/receivables': {
    count: 1,
    openMinor: 47600,
    overdueCount: 1,
    overdueMinor: 47600,
  },
});
function serve(
  answers: Answers,
  put: (url: string, body: Record<string, unknown>) => Response = () =>
    Response.json({}),
) {
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'PUT')
      return put(url, JSON.parse(String(init.body)) as Record<string, unknown>);
    if (init?.method === 'POST' || !(url in answers))
      return Response.json({}, { status: 500 });
    return Response.json(answers[url], {
      headers: { 'x-tenant-time-zone': 'Europe/Berlin' },
    });
  });
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}
const card = (name: string) => within(screen.getByRole('region', { name }));

test('the start page gathers what needs a hand and leads there', async () => {
  serve(full());
  render(<TodayPanel csrfToken="csrf" />);
  await screen.findByText('Dienstag, 20. Mai');
  const events = card('Nächste Events').getAllByRole('listitem');
  expect(events.map((row) => row.textContent)).toEqual([
    expect.stringMatching(
      /Fiktives Event 1Heute · 18:00–22:00 Uhr · MusterhofFiktivbox$/,
    ),
    expect.stringMatching(/Fiktives Event 2Morgen.*Keine Ressource zugeordnet/),
    expect.stringMatching(/in 5 Tagen.*Option.*Hauptkontakt nicht zugeordnet/),
  ]);
  expect(events[0]!.hasAttribute('data-today')).toBe(true);
  expect(within(events[0]!).getByRole('link').getAttribute('href')).toBe(
    '#event-' + uuid(1),
  );

  const tasks = card('Fällige Aufgaben');
  expect(tasks.getByText('Deko packen')).toBeTruthy();
  expect(tasks.getByText('Seit gestern fällig')).toBeTruthy();
  expect(tasks.getByText('Angebot AN-1 nachhaken')).toBeTruthy();
  expect(tasks.queryByText('Später')).toBeNull();
  // An unanswered inquiry stands once, under the inquiries, and comes first.
  expect(tasks.queryByText('Auf Anfrage antworten')).toBeNull();
  expect(
    card('Offene Anfragen')
      .getAllByRole('listitem')
      .map((row) => row.textContent),
  ).toEqual([
    '2 neue Anfragen von der WebsiteNoch kein Event angelegt',
    'Fiktives Event 501.08.2031 · unbeantwortet seit 5 Tagen',
    'Fiktives Event 6Datum offen',
  ]);
  const mails = card('Unerledigte Mails');
  expect(mails.getByText('7')).toBeTruthy();
  expect(
    mails.getByRole('link', { name: /ohne Betreff/ }).getAttribute('href'),
  ).toBe('#postfach?tasksource=' + uuid(50));
  const claims = card('Überfällige Rechnungen');
  expect(claims.getByText('476,00 € · Fiktive Kundin')).toBeTruthy();
  expect(claims.getByText(/fällig seit 5 Tagen/)).toBeTruthy();
  fireEvent.click(
    claims.getByRole('button', { name: 'Erinnern: Rechnung RE-2031-0001' }),
  );
  expect(
    await screen.findByRole('dialog', { name: 'Zahlungserinnerung' }),
  ).toBeTruthy();
  expect(screen.queryByText(/^Nichts offen/)).toBeNull();
});

test('a task is settled and reopened from the start page', async () => {
  const answers = full(),
    puts: [string, Record<string, unknown>][] = [];
  let status = 200;
  serve(answers, (url, body) => {
    puts.push([url, body]);
    if (status === 200)
      answers['/api/v1/tasks?status=open'] =
        body.status === 'done' ? [] : [{ ...task, version: 5 }];
    return Response.json(
      { ...task, status: body.status, version: 4 },
      { status },
    );
  });
  render(<TodayPanel csrfToken="csrf" />);
  const done = { name: 'Erledigt: Deko packen' };
  fireEvent.click(await screen.findByRole('button', done));
  await screen.findByText('Erledigt: Deko packen');
  await waitFor(() => expect(screen.queryByRole('button', done)).toBeNull());
  await waitFor(() =>
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Rückgängig' })
        .disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Rückgängig' }));
  await screen.findByRole('button', done);
  expect(puts.map(([url, body]) => [url, body.status, body.version])).toEqual([
    ['/api/v1/tasks/' + task.id, 'done', 3],
    ['/api/v1/tasks/' + task.id, 'open', 4],
  ]);
  for (const [code, text] of [
    [409, 'Inzwischen geändert. Die Liste ist neu geladen.'],
    [500, 'Speichern fehlgeschlagen. Bitte erneut versuchen.'],
  ] as const) {
    status = code;
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>('button', done).disabled).toBe(
        false,
      ),
    );
    fireEvent.click(screen.getByRole('button', done));
    await screen.findByText(text);
  }
});

test('a calm day takes one line and a failed area is named', async () => {
  const answers = full(),
    claims =
      '/api/v1/documents?include=metadata&payment=open&overdue=true&limit=50';
  answers['/api/v1/events?from=2031-05-20'] = {
    timeZone: 'Europe/Berlin',
    events: [],
  };
  answers['/api/v1/events?status=inquiry'] = {
    timeZone: 'Europe/Berlin',
    events: [],
  };
  answers['/api/v1/website-inquiries'] = { total: 0 };
  answers['/api/v1/tasks?status=open'] = [];
  answers['/api/v1/reminders?state=open'] = [];
  answers['/api/v1/mail/open-inbound'] = { count: 0, items: [] };
  delete answers[claims];
  serve(answers);
  render(<TodayPanel csrfToken="csrf" />);
  await screen.findByText('Kein gebuchtes oder optioniertes Event steht an.');
  expect(screen.getByRole('alert').textContent).toContain(
    'Nicht geladen: Rechnungen.',
  );
  // An area that did not answer is never called done.
  expect(
    screen.getByText('Nichts offen: Aufgaben, Anfragen, Mails'),
  ).toBeTruthy();
  answers[claims] = [];
  fireEvent.click(screen.getByRole('button', { name: 'Erneut laden' }));
  await screen.findByText(/^Alles erledigt/);
  expect(screen.queryByRole('alert')).toBeNull();
});

test('an address without an area opens the start page', () => {
  serve({});
  render(<Navigation />);
  expect(
    screen
      .getAllByRole('link', { name: 'Heute' })
      .some((link) => link.getAttribute('aria-current') === 'page'),
  ).toBe(true);
  expect(
    screen.getByRole('heading', { name: 'Heute – zur Eventübersicht' }),
  ).toBeTruthy();
  cleanup();
  // An old link with event filters still opens the event list.
  window.history.replaceState(null, '', '/?statuses=booked');
  render(<Navigation />);
  expect(
    screen.getByRole('heading', { name: 'Events – zur Eventübersicht' }),
  ).toBeTruthy();
  expect([inDays(0), inDays(1), inDays(3)]).toEqual([
    'Heute',
    'Morgen',
    'in 3 Tagen',
  ]);
});

test('sparse rows stay readable and lead somewhere sensible', async () => {
  const answers = full();
  delete answers['/api/v1/locations'];
  delete answers['/api/v1/website-inquiries'];
  answers['/api/v1/events?from=2031-05-20'] = {
    timeZone: 'Europe/Berlin',
    events: [
      event(1, { resources: undefined, name: 'Ohne Uhrzeit' }),
      event(2, { startsAt: '2031-05-20T08:00:00Z', name: 'Mit Beginn' }),
      event(3, { eventDate: null }),
    ],
  };
  answers['/api/v1/tasks?status=open'] = [
    { ...task, eventId: null, eventName: null, dueTime: '12:00' },
    { ...task, id: uuid(22), title: 'Früher', dueTime: '08:00' },
  ];
  answers['/api/v1/reminders?state=open'] = [
    { ...reminder, since: '2031-05-19T09:00:00.000Z' },
  ];
  answers['/api/v1/mail/open-inbound'] = {};
  answers['/api/v1/documents/receivables'] = null;
  answers[
    '/api/v1/documents?include=metadata&payment=open&overdue=true&limit=50'
  ] = [
    {
      ...claim,
      eventId: null,
      contactName: null,
      dueDate: null,
      pdfAvailable: false,
    },
    { ...claim, id: uuid(31), number: 'RE-2', dueDate: '2031-05-20' },
    { ...claim, id: uuid(32), number: 'RE-3', dueDate: '2031-05-19' },
  ];
  serve(answers);
  render(<TodayPanel csrfToken="csrf" />);
  await screen.findByText('Ohne Uhrzeit');
  // The event with a start comes after the one that has none that day.
  expect(
    card('Nächste Events')
      .getAllByRole('listitem')
      .map((row) => row.textContent),
  ).toEqual([
    expect.stringMatching(/Ohne UhrzeitHeute$/),
    expect.stringMatching(/Mit BeginnHeute · ab 10:00 UhrFiktivbox$/),
  ]);
  expect(
    card('Fällige Aufgaben')
      .getAllByRole('link')
      .map((link) => link.getAttribute('href')),
  ).toEqual(['#event-' + uuid(1), '#tasks', '#tasks']);
  const inquiries = card('Offene Anfragen');
  expect(inquiries.queryByText(/von der Website/)).toBeNull();
  expect(inquiries.getByText(/unbeantwortet seit gestern/)).toBeTruthy();
  const claims = card('Überfällige Rechnungen');
  expect(claims.getAllByRole('button')).toHaveLength(2);
  expect(claims.getByText(/fällig heute/)).toBeTruthy();
  expect(claims.getByText(/fällig seit gestern/)).toBeTruthy();
  expect(claims.getAllByRole('link')[0]!.getAttribute('href')).toBe(
    '/?df_overdue=true#documents',
  );
  expect(screen.getByText('Nichts offen: Mails')).toBeTruthy();
  fireEvent.click(claims.getByRole('button', { name: /RE-2/ }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

test('without any answer the page names what is missing', async () => {
  serve({ '/api/v1/website-inquiries': { total: 1 } });
  render(<TodayPanel csrfToken="csrf" />);
  const alert = await screen.findByRole('alert');
  for (const name of ['Events', 'Aufgaben', 'Anfragen', 'Mails', 'Rechnungen'])
    expect(alert.textContent).toContain(name);
  expect(screen.queryByRole('region', { name: 'Nächste Events' })).toBeNull();
  expect(screen.queryByText(/^Nichts offen|^Alles erledigt/)).toBeNull();
});

test('a reminder is settled like a task', async () => {
  const answers = full(),
    puts: [string, Record<string, unknown>][] = [];
  answers['/api/v1/website-inquiries'] = { total: 1 };
  serve(answers, (url, body) => {
    puts.push([url, body]);
    return Response.json({});
  });
  render(<TodayPanel csrfToken="csrf" />);
  await screen.findByText('1 neue Anfrage von der Website');
  fireEvent.click(
    screen.getByRole('button', { name: 'Erledigt: Angebot AN-1 nachhaken' }),
  );
  await screen.findByText('Erledigt: Angebot AN-1 nachhaken');
  expect(puts).toEqual([
    ['/api/v1/reminders/offer/' + uuid(40), { state: 'done' }],
  ]);
});

// PORTAL-08: what customers did in the portal waits here until ticked off.
test('portal news stand first, are ticked off and brought back', async () => {
  const answers = full(),
    entry = (n: number, kind: string, amount = 1, detail = '') => ({
      id: uuid(n),
      eventId: uuid(1),
      eventName: 'Fiktives Event 1',
      kind,
      amount,
      detail,
      createdAt: '2031-05-20T08:00:00.000Z',
    }),
    all = [
      entry(50, 'booking_review', 1, 'resource_conflict'),
      entry(51, 'booking_confirmed', 1, 'Angebot AN-1, Erika Beispiel'),
      entry(52, 'files', 3),
      entry(53, 'layout_changes', 1, 'Bitte größer'),
      entry(54, 'photos_extended'),
    ];
  answers['/api/v1/portal-notices'] = all;
  let status = 204;
  const seen: unknown[] = [];
  serve(answers, (url, body) => {
    seen.push([url, body]);
    if (status === 204)
      answers['/api/v1/portal-notices'] = body.seen ? all.slice(1) : all;
    return new Response(null, { status });
  });
  render(<TodayPanel csrfToken="csrf" />);
  await screen.findByText('Aus dem Kundenportal');
  const rows = () =>
    card('Aus dem Kundenportal')
      .getAllByRole('link')
      .map((row) => row.textContent);
  expect(rows()).toEqual([
    'Bestätigte Buchung bitte prüfenFiktives Event 1',
    'Buchung online bestätigtFiktives Event 1 · Angebot AN-1, Erika Beispiel',
    '3 neue DateienFiktives Event 1',
    'Änderungswunsch zum DrucklayoutFiktives Event 1 · Bitte größer',
    'Fotos um 30 Tage verlängertFiktives Event 1',
  ]);
  fireEvent.click(
    screen.getByRole('button', { name: /^Erledigt: Bestätigte/ }),
  );
  await waitFor(() => expect(rows()).toHaveLength(4));
  fireEvent.click(await screen.findByRole('button', { name: 'Rückgängig' }));
  await waitFor(() => expect(rows()).toHaveLength(5));
  expect(seen).toEqual([
    ['/api/v1/portal-notices/' + uuid(50), { seen: true }],
    ['/api/v1/portal-notices/' + uuid(50), { seen: false }],
  ]);
  status = 500;
  fireEvent.click(screen.getByRole('button', { name: /^Erledigt: 3 neue/ }));
  expect(await screen.findByText(/Speichern fehlgeschlagen/)).toBeTruthy();
});
