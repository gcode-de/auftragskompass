import { readStylesheet } from '../helpers/stylesheet.js';
import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { EventPanel, type EventRow } from '../../apps/admin/src/EventPanel.js';
import { eventOpenPoints } from '../../apps/admin/src/event-open-points.js';
import { openRowMenu } from '../helpers/row-menu.js';
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});
// BKP014.1: the overview rows are cards, not flat name–date–status strings.
// Every card names its date in a column, then its full title, time, customer and
// effective place, then its written status with the event type.
const base = {
  version: 1,
  packageId: null,
  primaryContactId: null,
  additionalContactIds: [],
  description: '',
  notesHtml: '',
  timeZone: 'Europe/Berlin',
  venueOverride: false,
  locationId: null,
  venue: null as string | null,
  source: '',
};
const rows = [
  {
    ...base,
    id: 'fictional-timed',
    name: 'Fiktive Hochzeit mit einem sehr langen Titel ohne Kürzung',
    status: 'booked',
    eventTypeId: 'fictional-wedding',
    eventDate: '2026-10-24',
    startsAt: '2026-10-24T16:00:00.000Z',
    endsAt: '2026-10-24T21:30:00.000Z',
    venue: 'Fiktive Scheune am See',
    venueOverride: true,
    primaryContactId: 'fictional-contact',
  },
  {
    ...base,
    id: 'fictional-day',
    name: 'Fiktive Tagesbuchung',
    status: 'option',
    eventTypeId: null,
    eventDate: '2026-10-25',
    startsAt: null,
    endsAt: null,
  },
  {
    ...base,
    id: 'fictional-undated',
    name: 'Fiktive Anfrage ohne Termin',
    status: 'inquiry',
    eventTypeId: null,
    eventDate: null,
    startsAt: null,
    endsAt: null,
  },
  {
    ...base,
    id: 'fictional-open-end',
    name: 'Fiktiver Beginn ohne Ende',
    status: 'option',
    eventTypeId: null,
    eventDate: '2026-11-02',
    startsAt: '2026-11-02T17:00:00.000Z',
    endsAt: null,
  },
];
function fetcher(events: Record<string, unknown>[] = rows) {
  return vi.fn(async (url: string) => {
    if (String(url).startsWith('/api/v1/events'))
      return Response.json({
        timeZone: 'Europe/Berlin',
        events,
        filterCounts: {
          undated: events.filter((event) => !event.eventDate).length,
          inquiries: events.filter((event) => event.status === 'inquiry')
            .length,
        },
      });
    if (url === '/api/v1/statuses')
      return Response.json([
        { code: 'inquiry', label: 'Anfrage' },
        { code: 'option', label: 'Option' },
        { code: 'booked', label: 'Gebucht' },
      ]);
    if (url === '/api/v1/master-data/event_type')
      return Response.json([
        { id: 'fictional-wedding', name: 'Hochzeit', state: 'active' },
      ]);
    if (url === '/api/v1/contacts')
      return Response.json([
        {
          id: 'fictional-contact',
          name: 'Fiktive Kontaktperson',
          state: 'active',
        },
      ]);
    return Response.json([]);
  });
}
async function findRow(name: RegExp = /Fiktive Hochzeit/) {
  return screen.findByRole('link', { name });
}
function cardOf(link: HTMLElement) {
  const card = link.closest('li');
  expect(card, 'the open action sits in its list card').not.toBeNull();
  return card as HTMLElement;
}
// The reading order of the shipped markup, not just the presence of parts.
function expectOrder(container: Element, selectors: string[]) {
  const nodes = selectors.map((selector) => {
    const node = container.querySelector(selector);
    expect(node, `card part ${selector}`).not.toBeNull();
    return node!;
  });
  for (let index = 1; index < nodes.length; index += 1)
    expect(
      Boolean(
        nodes[index - 1]!.compareDocumentPosition(nodes[index]!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
      ),
      `${selectors[index - 1]} comes before ${selectors[index]}`,
    ).toBe(true);
}
// jsdom does not evaluate the cascade, so the shipped rules are read and
// asserted instead of faking a layout.
const css = readStylesheet();
function rule(selector: string) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`, 'm').exec(
    css,
  );
  expect(match, `stylesheet rule for ${selector}`).not.toBeNull();
  return match![1]!;
}
function rem(declarations: string, property: string) {
  return Number(
    new RegExp(`${property}\\s*:\\s*([\\d.]+)rem`).exec(declarations)?.[1],
  );
}
test('a card reads date, title, time, customer, place, status and type in that order', async () => {
  vi.stubGlobal('fetch', fetcher());
  render(<EventPanel csrfToken="csrf" />);
  const link = await findRow();
  expect(link.getAttribute('href')).toBe('#event-fictional-timed');
  expectOrder(link, [
    '.event-date',
    '.event-title',
    '.event-when',
    '.event-contact',
    '.event-place',
    '.event-status',
    '.event-type',
  ]);
  // Date column: the day number leads, the weekday stays small below it; the
  // month stands in the heading.
  expect(link.querySelector('.event-date-day')?.textContent).toBe('24');
  expect(link.querySelector('.event-date-label')?.textContent).toBe('Sa');
  expectOrder(link, ['.event-date-day', '.event-date-label']);
  expect(rem(rule('.event-date-day'), 'font-size')).toBeGreaterThan(
    rem(rule('.event-date-label'), 'font-size'),
  );
  expect(
    Number(/font-weight\s*:\s*(\d+)/.exec(rule('.event-date-day'))?.[1]),
  ).toBe(700);
  // Status: the written name, never colour alone.
  expect(link.querySelector('.event-status')?.textContent?.trim()).toBe(
    'Gebucht',
  );
  expect(link.querySelector('.event-type')?.textContent).toBe('Hochzeit');
  expect(link.querySelector('.event-title')?.textContent).toBe(
    'Fiktive Hochzeit mit einem sehr langen Titel ohne Kürzung',
  );
  expect(link.querySelector('.event-place')?.textContent).toBe(
    'Fiktive Scheune am See',
  );
  expect(link.querySelector('.event-when')?.textContent).toBe(
    '18:00–23:30 Uhr',
  );
  expect(link.querySelector('.event-title')?.textContent).not.toContain(
    '18:00',
  );
  expect(link.querySelector('.event-contact')?.textContent).toContain(
    'Fiktive Kontaktperson',
  );
});
test.each([
  ['?doc=55555555-5555-4555-8555-555555555555&qd=keep', '?qd=keep'],
  ['?mail=new', ''],
])(
  'an ordinary event link drops a stale area shortcut %s',
  async (search, remaining) => {
    window.history.replaceState(null, '', '/' + search + '#events');
    vi.stubGlobal('fetch', fetcher());
    render(<EventPanel csrfToken="csrf" />);
    const link = await findRow();
    expect(link.getAttribute('href')).toBe(
      '/' + remaining + '#event-fictional-timed',
    );
    fireEvent.click(link, { button: 0 });
    expect(window.location.hash).toBe('#event-fictional-timed');
    expect(window.location.search).toBe(remaining);
  },
);

test('a row has exactly one primary link and no nested button', async () => {
  vi.stubGlobal('fetch', fetcher());
  render(<EventPanel csrfToken="csrf" />);
  const link = await findRow();
  const card = cardOf(link);
  expect(card.querySelectorAll('a')).toHaveLength(1);
  expect(link.querySelector('button')).toBeNull();
  expect(link.querySelector('input, select, textarea')).toBeNull();
  await openRowMenu(
    'Fiktive Hochzeit mit einem sehr langen Titel ohne Kürzung',
  );
  const edit = screen.getByRole('button', {
    name: 'Event bearbeiten: Fiktive Hochzeit mit einem sehr langen Titel ohne Kürzung',
  });
  await openRowMenu(
    'Fiktive Hochzeit mit einem sehr langen Titel ohne Kürzung',
  );
  const duplicate = screen.getByRole('button', {
    name: 'Event duplizieren: Fiktive Hochzeit mit einem sehr langen Titel ohne Kürzung',
  });
  for (const action of [edit, duplicate]) {
    expect(card.contains(action)).toBe(true);
    expect(action.closest('a')).toBeNull();
    // UI-BKP-02: the rarer actions sit in the row menu, not on the card.
    expect(action.closest('.row-menu')).not.toBeNull();
  }
  // The open action names itself; the whole card is the one target.
  expect(link.textContent?.startsWith('Öffnen: ')).toBe(true);
});
test('the month heading keeps its visible count above the cards', async () => {
  vi.stubGlobal('fetch', fetcher());
  render(<EventPanel csrfToken="csrf" />);
  await findRow();
  const october = screen.getByRole('heading', { name: /Oktober 2026/ });
  expect(october.textContent).toContain('· 2 Events');
  const undated = screen.getByRole('heading', { name: /^Ohne Datum/ });
  expect(undated.textContent).toContain('· 1 Event');
  // Cards live in the section their heading names.
  expect(
    october.closest('section')?.querySelectorAll('.event-list > li.event-card'),
  ).toHaveLength(2);
});
test('no technical resource instruction sits in a row', async () => {
  vi.stubGlobal('fetch', fetcher());
  render(<EventPanel csrfToken="csrf" />);
  const card = cardOf(await findRow());
  expect(card.textContent).not.toContain(
    'Ressourcen in den Event-Details prüfen',
  );
  expect(document.querySelector('.event-resource-hint')).toBeNull();
  expect(document.body.textContent).not.toContain(
    'Ressourcen in den Event-Details prüfen',
  );
});
test('an undated card states the gap instead of inventing a date', async () => {
  vi.stubGlobal('fetch', fetcher());
  render(<EventPanel csrfToken="csrf" />);
  const card = cardOf(await findRow(/Fiktive Anfrage ohne Termin/));
  expect(card.querySelector('.event-date-day')).toBeNull();
  expect(card.querySelector('.event-date')?.textContent).toBe('Datum offen');
  expect(card.textContent).not.toMatch(/\d{2}:\d{2}/);
  // A missing occasion or place of an inquiry is no news in the list.
  expect(card.querySelector('.event-type')).toBeNull();
  expect(card.querySelector('.event-place')).toBeNull();
  expect(
    screen.getByRole('heading', { name: /^Ohne Datum/ }).closest('section'),
  ).toBe(card.closest('section'));
});
test('a date-only card invents no time', async () => {
  vi.stubGlobal('fetch', fetcher());
  render(<EventPanel csrfToken="csrf" />);
  const card = cardOf(await findRow(/Fiktive Tagesbuchung/));
  expect(card.querySelector('.event-when')).toBeNull();
  expect(card.textContent).not.toMatch(/\d:|Uhr/);
});
test('the shipped title rule wraps instead of clipping', () => {
  const title = rule('.event-title');
  expect(title).not.toMatch(/text-overflow/);
  expect(title).not.toMatch(/line-clamp|overflow\s*:\s*hidden/);
  expect(title).not.toMatch(/nowrap/);
  expect(title).toMatch(/overflow-wrap\s*:\s*anywhere/);
  for (const match of css.matchAll(/[^}]*\.event-title[^{]*\{([^}]*)\}/g))
    expect(match[1]).not.toMatch(/text-overflow\s*:\s*ellipsis/);
});
test('an open end names the start without inventing an end', async () => {
  vi.stubGlobal('fetch', fetcher());
  render(<EventPanel csrfToken="csrf" />);
  const card = cardOf(await findRow(/Fiktiver Beginn ohne Ende/));
  expect(card.querySelector('.event-when')?.textContent).toBe('ab 18 Uhr');
  expect(card.textContent).not.toMatch(/–.*Uhr/);
});
test('an empty answer still says so instead of rendering a bare frame', async () => {
  vi.stubGlobal('fetch', fetcher([]));
  render(<EventPanel csrfToken="csrf" />);
  await screen.findByText('Keine Events gefunden.');
  expect(document.querySelector('.event-card')).toBeNull();
});
// BKP014.2: the card also names the physical units the event holds, as the
// server projected them. EVENT-ROW-01: what is wrong with a unit stands among
// the open points, nothing claims availability.
type ProjectedUnit = {
  unitId: string;
  name: string;
  code: string;
  ordinal: number;
  state: 'hold' | 'booked';
  stale: boolean;
  unitEnabled: boolean;
  resourceState: string;
  resourceBlocked: boolean;
  conflict: boolean;
};
function projectedUnit(overrides: Partial<ProjectedUnit> = {}): ProjectedUnit {
  return {
    unitId: 'fictional-unit-1',
    name: 'FB9',
    code: 'FB9',
    ordinal: 1,
    state: 'booked',
    stale: false,
    unitEnabled: true,
    resourceState: 'active',
    resourceBlocked: false,
    conflict: false,
    ...overrides,
  };
}
function projected(units: ProjectedUnit[], conflict = false) {
  return {
    units,
    assigned: units.filter((unit) => !unit.stale).length,
    booked: units.filter((unit) => !unit.stale && unit.state === 'booked')
      .length,
    hold: units.filter((unit) => !unit.stale && unit.state === 'hold').length,
    conflict,
  };
}
const resourceRow = (id: string, name: string, resources?: unknown) => ({
  ...base,
  id,
  name,
  status: 'booked',
  eventTypeId: null,
  eventDate: '2026-12-01',
  startsAt: null,
  endsAt: null,
  resources,
});
// The clock stands on 20.11.2026, so 01.12. is eleven days ahead.
async function cardText(row: Record<string, unknown>, tasks: unknown[] = []) {
  cleanup();
  vi.useFakeTimers({
    toFake: ['Date'],
    now: Date.parse('2026-11-20T10:00:00Z'),
  });
  const events = fetcher([row]);
  vi.stubGlobal('fetch', async (url: string) =>
    url.startsWith('/api/v1/tasks') ? Response.json(tasks) : events(url),
  );
  render(<EventPanel csrfToken="csrf" />);
  const card = cardOf(
    await screen.findByRole('link', { name: new RegExp(String(row.name)) }),
  );
  if (tasks.length)
    await waitFor(() =>
      expect(card.querySelector('.event-open-points')).not.toBeNull(),
    );
  const text = (part: string) =>
    card.querySelector('.' + part)?.textContent ?? '';
  return { units: text('event-resources'), points: text('event-open-points') };
}
const complete = {
  startsAt: '2026-12-01T17:00:00.000Z',
  endsAt: '2026-12-01T21:00:00.000Z',
  venue: 'Fiktivhalle',
  venueOverride: true,
};
test('a card names its units in plan order and stays quiet when all is well', async () => {
  expect(
    await cardText({
      ...resourceRow(
        'fictional-two-units',
        'Fiktives Event mit zwei Einheiten',
        projected([
          projectedUnit(),
          projectedUnit({ unitId: 'unit-b', name: 'LAMP9', code: 'LAMP9' }),
        ]),
      ),
      ...complete,
    }),
  ).toEqual({ units: 'FB9, LAMP9', points: '' });
});
test('a booking close to its day names what is missing, a far one waits', async () => {
  const bare = resourceRow('fictional-bare', 'Fiktives Event', projected([]));
  expect(await cardText(bare)).toEqual({
    units: '',
    points: 'Keine Ressource · Uhrzeit fehlt · Ort fehlt',
  });
  // Fourteen days are close, fifteen are not; a past day is over.
  const on = async (eventDate: string, change = {}) =>
    (await cardText({ ...bare, eventDate, ...change })).points;
  expect(await on('2026-12-04')).not.toBe('');
  expect(await on('2026-12-05')).toBe('');
  expect(await on('2026-11-19')).toBe('');
  // Only a booking has to be complete.
  expect(await on('2026-12-01', { status: 'option' })).toBe('');
  // An answer without the projection claims nothing about units.
  expect(await on('2026-12-01', { ...complete, resources: undefined })).toBe(
    '',
  );
});
test('a clash, a lapsed hold and an unusable unit are named at any distance', async () => {
  const far = async (units: ProjectedUnit[], conflict = false, change = {}) =>
    (
      await cardText({
        ...resourceRow(
          'fictional-far',
          'Fiktives Event',
          projected(units, conflict),
        ),
        ...complete,
        eventDate: '2027-06-01',
        ...change,
      })
    ).points;
  expect(await far([projectedUnit({ conflict: true })], true)).toBe(
    'Ressource doppelt belegt',
  );
  expect(await far([projectedUnit({ resourceBlocked: true })])).toBe(
    'FB9 nicht einsatzbereit',
  );
  expect(
    await far([
      projectedUnit({ unitEnabled: false, resourceState: 'archived' }),
    ]),
  ).toBe('FB9 nicht einsatzbereit');
  expect(
    await far([projectedUnit({ state: 'hold', stale: true })], false, {
      status: 'option',
    }),
  ).toBe('Vormerkung abgelaufen: FB9');
  // Nothing is left to do on a day that is not for hire.
  expect(
    eventOpenPoints(
      {
        ...resourceRow('fictional-off', 'Fiktiv belegt'),
        status: 'unavailable',
        resources: projected([projectedUnit({ conflict: true })], true),
      } as unknown as EventRow,
      '2026-11-20',
      '',
      [{ title: 'Fiktiv' }],
    ),
  ).toEqual([]);
});
test('overdue tasks speak up on their event only', async () => {
  const task = (
    title: string,
    dueDate: string,
    eventId = 'fictional-task',
  ) => ({
    title,
    dueDate,
    eventId,
  });
  const row = {
    ...resourceRow(
      'fictional-task',
      'Fiktives Event',
      projected([projectedUnit()]),
    ),
    ...complete,
    eventDate: '2027-06-01',
  };
  const others = [
    task('Heute fällig', '2026-11-20'),
    task('Anderes Event', '2026-11-01', 'other'),
  ];
  expect(
    (await cardText(row, [...others, task('Anzahlung prüfen', '2026-11-19')]))
      .points,
  ).toBe('Überfällig: Anzahlung prüfen');
  expect(
    (
      await cardText(row, [
        task('Eins', '2026-11-18'),
        task('Zwei', '2026-11-19'),
      ])
    ).points,
  ).toBe('2 Aufgaben überfällig');
});

// TASKS-01: a task or reminder may link to an event the loaded list does not
// know yet; the list reads once more and then shows it, without a loop.
test('a link to an event created after the list loaded reads the list once more', async () => {
  const fresh = {
    ...rows[1]!,
    id: 'fictional-fresh',
    name: 'Fiktive neue Anfrage',
  };
  let known = rows;
  const loads = vi.fn();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (String(url).startsWith('/api/v1/events?') || url === '/api/v1/events')
        loads();
      return fetcher(known)(url);
    }),
  );
  render(<EventPanel csrfToken="csrf" />);
  await findRow();
  expect(loads).toHaveBeenCalledTimes(1);
  known = [...rows, fresh];
  window.location.hash = '#event-fictional-fresh';
  fireEvent(window, new HashChangeEvent('hashchange'));
  expect(await findRow(/Fiktive neue Anfrage/)).toBeTruthy();
  expect(loads).toHaveBeenCalledTimes(2);
  // An id that never appears is read once, not again and again.
  window.location.hash = '#event-fictional-missing';
  fireEvent(window, new HashChangeEvent('hashchange'));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(loads).toHaveBeenCalledTimes(3);
});

test('the contact name carries its form of address in brackets', async () => {
  const base = fetcher();
  const contacts = (addressForm?: string) =>
    vi.fn(async (url: string) =>
      url === '/api/v1/contacts'
        ? Response.json([
            {
              id: 'fictional-contact',
              name: 'Fiktive Kontaktperson',
              state: 'active',
              ...(addressForm ? { addressForm } : {}),
            },
          ])
        : base(url),
    );
  for (const [form, shown] of [
    ['informal', 'Fiktive Kontaktperson (Du)'],
    ['formal', 'Fiktive Kontaktperson (Sie)'],
    [undefined, 'Fiktive Kontaktperson'],
  ] as const) {
    vi.stubGlobal('fetch', contacts(form));
    render(<EventPanel csrfToken="csrf" />);
    const card = cardOf(await findRow());
    await vi.waitFor(() =>
      expect(card.querySelector('.event-contact')?.textContent).toBe(shown),
    );
    cleanup();
  }
});
