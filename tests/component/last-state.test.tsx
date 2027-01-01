import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { ReactElement } from 'react';
import { AuthPanel } from '../../apps/admin/src/AuthPanel.js';
import { CalendarPanel } from '../../apps/admin/src/CalendarPanel.js';
import { ContactPanel } from '../../apps/admin/src/ContactPanel.js';
import { EventPanel } from '../../apps/admin/src/EventPanel.js';
import { FilesPanel } from '../../apps/admin/src/FilesPanel.js';
import { LoadingNote } from '../../apps/admin/src/LoadingNote.js';
import { MailWorkspace } from '../../apps/admin/src/MailWorkspace.js';
import { ResourcePanel } from '../../apps/admin/src/ResourcePanel.js';
import { TaskBoard } from '../../apps/admin/src/Tasks.js';
import { TodayPanel } from '../../apps/admin/src/TodayPanel.js';
import {
  forgetLastState,
  keepLastState,
  openLastState,
  readLastState,
} from '../../apps/admin/src/last-state.js';

// LASTSTATE-01: every row is fictional; the clock stands still.
const person = 'fictional@example.invalid',
  now = new Date('2031-05-20T10:00:00Z'),
  always = () => true;
beforeEach(() => {
  vi.useFakeTimers({ now, toFake: ['Date'] });
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});
afterEach(() => {
  cleanup();
  forgetLastState();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const uuid = (n: number) =>
  `${String(n).padStart(8, '0')}-1111-4111-8111-111111111111`;
const stored = () =>
  Object.keys(localStorage).filter((name) => name.startsWith('ak-last:'));

test('nothing is read or kept without a confirmed sign-in', () => {
  keepLastState('events', [1]);
  expect(stored()).toEqual([]);
  openLastState(person);
  keepLastState('events', [1]);
  expect(readLastState('events', always)).toEqual({
    at: now.getTime(),
    value: [1],
  });
  forgetLastState();
  expect(readLastState('events', always)).toBeNull();
  expect(stored()).toEqual([]);
});

test('another person never sees the entries, in no tab', () => {
  openLastState(person);
  keepLastState('events', [1]);
  // Another tab signs somebody else in: this one stops keeping.
  localStorage.setItem('ak-last:owner', 'other@example.invalid');
  keepLastState('tasks', [2]);
  expect(localStorage.getItem('ak-last:tasks')).toBeNull();
  openLastState(person);
  expect(stored()).toEqual(['ak-last:owner']);
});

test('old, foreign, broken and oversized entries are not used', () => {
  openLastState(person);
  keepLastState('events', [1]);
  expect(readLastState('events', () => false)).toBeNull();
  vi.setSystemTime(now.getTime() + 15 * 86_400_000);
  expect(readLastState('events', always)).toBeNull();
  vi.setSystemTime(now);
  localStorage.setItem(
    'ak-last:events',
    JSON.stringify({ at: now.getTime(), build: 'older', value: [1] }),
  );
  expect(readLastState('events', always)).toBeNull();
  localStorage.setItem('ak-last:events', '{');
  expect(readLastState('events', always)).toBeNull();
  keepLastState('events', 'x'.repeat(1_000_001));
  expect(localStorage.getItem('ak-last:events')).toBeNull();
});

test('the oldest entries make room and a full storage costs nothing else', () => {
  openLastState(person);
  for (let n = 0; n < 26; ++n) {
    vi.setSystemTime(now.getTime() + n);
    keepLastState('files:' + n, n);
  }
  expect(stored()).toHaveLength(25);
  expect(readLastState('files:0', always)).toBeNull();
  expect(readLastState('files:25', always)?.value).toBe(25);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw Error('full');
  });
  keepLastState('files:25', 'new');
  expect(localStorage.getItem('ak-last:files:25')).toBeNull();
  // A blocked storage leaves the sign-in itself alone.
  forgetLastState();
  expect(() => openLastState(person)).not.toThrow();
  keepLastState('events', [1]);
  expect(readLastState('events', always)).toBeNull();
});

test('the note names the shown state and its time', () => {
  const at = now.getTime();
  const { rerender } = render(
    <LoadingNote loading empty since={null}>
      Lädt …
    </LoadingNote>,
  );
  expect(screen.getByRole('status').textContent).toBe('Lädt …');
  rerender(
    <LoadingNote loading empty={false} since={at}>
      Lädt …
    </LoadingNote>,
  );
  expect(screen.getByRole('status').textContent).toMatch(
    /^Stand \d\d:\d\d · wird aktualisiert …$/,
  );
  rerender(
    <LoadingNote loading={false} empty={false} since={at - 2 * 86_400_000}>
      Lädt …
    </LoadingNote>,
  );
  expect(screen.getByRole('status').textContent).toMatch(
    /^Stand 18\.05\., \d\d:\d\d · nicht aktualisiert$/,
  );
  rerender(
    <LoadingNote loading empty={false} since={null}>
      Lädt …
    </LoadingNote>,
  );
  expect(screen.getByRole('status').className).toBe('sr-only');
  rerender(
    <LoadingNote loading={false} empty={false} since={null}>
      Lädt …
    </LoadingNote>,
  );
  expect(screen.queryByRole('status')).toBeNull();
});

const event = {
  id: uuid(1),
  version: 1,
  name: 'Fiktive Gartenhochzeit',
  status: 'booked',
  stateId: null,
  eventTypeId: null,
  packageId: null,
  locationId: null,
  venue: null,
  venueOverride: false,
  primaryContactId: null,
  additionalContactIds: [],
  source: 'manual',
  eventDate: '2031-05-20',
  startsAt: null,
  endsAt: null,
  timeZone: 'Europe/Berlin',
  description: '',
  notesHtml: '',
};
const invoice = {
  id: uuid(30),
  kind: 'invoice',
  state: 'final',
  templateId: null,
  eventId: uuid(1),
  contactId: null,
  number: 'RE-2031-0001',
  issuedAt: '2031-05-01T10:00:00.000Z',
  issuedDate: '2031-05-01',
  finalizedAt: null,
  netMinor: 40000,
  taxMinor: 7600,
  grossMinor: 47600,
  version: 1,
  eventName: 'Fiktive Gartenhochzeit',
  contactName: 'Fiktive Kundin',
  pdfAvailable: true,
  dueDate: null,
  paymentState: 'none',
  openMinor: 47600,
  overdue: false,
};
const pages: [string, ReactElement, string, unknown, RegExp][] = [
  [
    'Heute',
    <TodayPanel csrfToken="synthetic" />,
    'today',
    {
      timeZone: 'Europe/Berlin',
      today: '2031-05-18',
      // Yesterday's event left the list over night.
      events: [
        { ...event, id: uuid(2), name: 'Gestern', eventDate: '2031-05-19' },
        event,
      ],
      tasks: [],
    },
    /Fiktive Gartenhochzeit/,
  ],
  [
    'Events',
    <EventPanel csrfToken="synthetic" />,
    'events',
    {
      rows: [event],
      counts: { undated: 0, inquiries: 0 },
      timeZone: 'Europe/Berlin',
      statuses: [],
      types: [],
      packages: [],
      locations: [],
      contacts: [],
    },
    /Fiktive Gartenhochzeit/,
  ],
  [
    'Kalender',
    <CalendarPanel />,
    'calendar:month',
    {
      pendingPromises: 0,
      date: '2031-05-18',
      view: 'month',
      timeZone: 'Europe/Berlin',
      from: '2031-05-20',
      to: '2031-05-20',
      previousDate: null,
      nextDate: null,
      days: [{ date: '2031-05-20', eventIds: [], resources: [] }],
      events: [],
      units: [],
      reservations: [],
      blocks: [],
    },
    /Keine Events an diesem Tag/,
  ],
  [
    'Aufgaben',
    <TaskBoard csrfToken="synthetic" />,
    'tasks',
    { items: [], timeZone: 'Europe/Berlin' },
    /Keine offenen Aufgaben/,
  ],
  [
    'Mails',
    <MailWorkspace
      csrfToken="synthetic"
      onInquiryImported={async () => undefined}
    />,
    'mail:Posteingang',
    [
      {
        id: uuid(50),
        subject: 'Fiktive Rückfrage',
        from: 'kundin@example.invalid',
        to: ['post@example.invalid'],
        direction: 'in',
        folder: 'inbox',
        createdAt: '2031-05-20T08:00:00.000Z',
      },
    ],
    /Fiktive Rückfrage/,
  ],
  [
    'Dokumente',
    <FilesPanel documentsOnly csrfToken="synthetic" />,
    'files:/api/v1/documents?include=metadata&limit=26&offset=0&current=true',
    { rows: [invoice] },
    /RE-2031-0001/,
  ],
  [
    'Kontakte',
    <ContactPanel csrfToken="synthetic" />,
    'contacts',
    [
      {
        id: uuid(90),
        kind: 'private',
        name: 'Fiktive Kundin',
        email: '',
        phone: '',
        mobile: '',
        city: '',
        state: 'active',
        version: 1,
      },
    ],
    /Fiktive Kundin/,
  ],
  [
    'Ressourcen',
    <ResourcePanel csrfToken="synthetic" />,
    'resources',
    [
      {
        id: uuid(70),
        name: 'Fiktivbox',
        code: 'F1',
        category: 'Fotobox',
        kind: 'item',
        description: '',
        quantity: 1,
        blocked: false,
        beforeDays: 0,
        afterDays: 0,
        position: 0,
        state: 'active',
        version: 1,
        units: [],
      },
    ],
    /Fiktivbox/,
  ],
];
test.each(pages)(
  '%s opens with the last state while the server still works',
  (_, page, name, value, text) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => undefined)),
    );
    openLastState(person);
    keepLastState(name, value);
    render(page);
    expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    expect(screen.queryByText('Gestern')).toBeNull();
    expect(screen.getByText(/^Stand .* wird aktualisiert …$/)).not.toBeNull();
  },
);

test('a calendar of another month is not shown', () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise(() => undefined)),
  );
  openLastState(person);
  keepLastState('calendar:month', {
    ...(pages[2]![3] as object),
    days: [{ date: '2031-04-20', eventIds: [], resources: [] }],
  });
  render(<CalendarPanel />);
  expect(screen.getByText('Kalender wird geladen …')).not.toBeNull();
});

test('the answer of the server replaces the last state and is kept', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === '/api/v1/resources'
        ? Response.json([
            {
              ...(pages[7]![3] as object[])[0],
              name: 'Umbenannte Fiktivbox',
            },
          ])
        : Response.json([]),
    ),
  );
  openLastState(person);
  keepLastState('resources', pages[7]![3]);
  render(<ResourcePanel csrfToken="synthetic" />);
  await screen.findByText('Umbenannte Fiktivbox');
  expect(screen.queryByText('Fiktivbox')).toBeNull();
  expect(screen.queryByText(/^Stand /)).toBeNull();
  await waitFor(() =>
    expect(
      readLastState<{ name: string }[]>('resources', always)?.value[0]?.name,
    ).toBe('Umbenannte Fiktivbox'),
  );
});

test('a failed answer leaves the last state and says so', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 503 })),
  );
  openLastState(person);
  keepLastState('events', pages[1]![3]);
  render(<EventPanel csrfToken="synthetic" />);
  await screen.findByText(/nicht aktualisiert$/);
  expect(screen.getAllByText('Fiktive Gartenhochzeit')).not.toHaveLength(0);
});

test('signing out and an ended session empty the device', async () => {
  const answers: Record<string, () => Response> = {
    '/auth/me': () => Response.json({ email: person, csrfToken: 'synthetic' }),
    '/auth/logout': () => new Response(null, { status: 204 }),
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async (url: string) =>
        answers[url]?.() ?? new Response('{}', { status: 503 }),
    ),
  );
  openLastState(person);
  keepLastState('events', pages[1]![3]);
  const first = render(<AuthPanel />);
  fireEvent.click(await screen.findByRole('button', { name: 'Abmelden' }));
  await waitFor(() => expect(stored()).toEqual([]));
  first.unmount();

  openLastState(person);
  keepLastState('events', pages[1]![3]);
  answers['/auth/me'] = () => new Response('{}', { status: 401 });
  render(<AuthPanel />);
  await waitFor(() => expect(stored()).toEqual([]));
});
