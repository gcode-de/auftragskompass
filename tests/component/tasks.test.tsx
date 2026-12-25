import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  TaskBoard,
  dueLabel,
  fromReminder,
  localDay,
  nextTaskDay,
} from '../../apps/admin/src/Tasks.js';
import {
  actionLabel,
  actionProblem,
  actionSearch,
  readActionRequest,
} from '../../apps/admin/src/TaskActions.js';
import { openRowMenu } from '../helpers/row-menu.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const today = '2031-07-10';
const templateId = '77777777-7777-4777-8777-777777777777';
type Row = Record<string, unknown>;
function task(id: string, extra: Row = {}): Row {
  return {
    id,
    eventId: null,
    eventName: null,
    eventDate: null,
    eventTypeName: null,
    workflowName: null,
    pinned: false,
    contactPhone: null,
    action: null,
    occurrence: 0,
    repeatMax: null,
    lapsed: false,
    title: 'Fictional task ' + id,
    description: '',
    dueDate: today,
    dueTime: null,
    status: 'open',
    resolvedAt: null,
    version: 1,
    ...extra,
  };
}
const reminder = {
  kind: 'inquiry',
  subjectId: 'synthetic-inquiry',
  eventId: 'event-wedding',
  eventName: 'Fictional wedding',
  eventDate: '2031-08-01',
  documentNumber: null,
  since: '2031-07-07T09:00:00Z',
  dueAt: '2031-07-09T09:00:00Z',
  state: 'open',
};

// A small in-memory API: tasks by status, reminders by state.
function api(
  initial: Row[],
  reminders: Row[] = [reminder],
  workflows: Row[] = [],
) {
  let tasks = initial.map((row) => ({ ...row }));
  let flows = workflows.map((row) => ({ ...row }));
  let remindersNow = reminders.map((row) => ({ ...row }));
  const calls: { url: string; method: string; body?: Row }[] = [];
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    const method = options?.method ?? 'GET';
    const body = options?.body
      ? (JSON.parse(options.body as string) as Row)
      : undefined;
    calls.push({ url, method, ...(body ? { body } : {}) });
    const parsed = new URL(url, 'https://admin.example.invalid');
    if (parsed.pathname === '/api/v1/reminders' && method === 'GET') {
      const state = parsed.searchParams.get('state');
      return Response.json(remindersNow.filter((row) => row.state === state));
    }
    if (parsed.pathname.startsWith('/api/v1/reminders/')) {
      const subject = parsed.pathname.split('/').at(-1);
      remindersNow = remindersNow.map((row) =>
        row.subjectId === subject ? { ...row, state: body!.state } : row,
      );
      return new Response(null, { status: 204 });
    }
    if (parsed.pathname === '/api/v1/workflows') return Response.json(flows);
    if (parsed.pathname === '/api/v1/statuses')
      return Response.json([
        { code: 'option', label: 'Option' },
        { code: 'booked', label: 'Gebucht' },
      ]);
    if (parsed.pathname === '/api/v1/mail-templates')
      return Response.json([
        { id: templateId, name: 'Fictional layout request', state: 'active' },
        { id: 'retired', name: 'Fictional retired', state: 'archived' },
      ]);
    if (parsed.pathname.endsWith('/workflows') && method === 'POST') {
      if (body!.workflowId === 'broken')
        return new Response(null, { status: 500 });
      flows = flows.map((row) =>
        row.id === body!.workflowId ? { ...row, applied: true } : row,
      );
      tasks.push(
        task('from-flow', {
          title: 'Fotobox vorbereiten',
          eventId: parsed.pathname.split('/')[4],
          workflowName: 'Hochzeit',
          dueDate: '2031-07-18',
        }),
      );
      return new Response(null, { status: 204 });
    }
    if (parsed.pathname === '/api/v1/tasks' && method === 'GET') {
      const status = parsed.searchParams.get('status');
      const eventId = parsed.searchParams.get('eventId');
      return Response.json(
        tasks.filter(
          (row) =>
            (status === 'all' || row.status === status) &&
            (!eventId || row.eventId === eventId),
        ),
      );
    }
    if (parsed.pathname === '/api/v1/tasks' && method === 'POST') {
      const created = task('new', { ...body, version: 1 });
      tasks.push(created);
      return Response.json(created, { status: 201 });
    }
    const id = parsed.pathname.split('/').at(-1);
    const current = tasks.find((row) => row.id === id)!;
    if (body!.version !== current.version)
      return new Response(null, { status: 409 });
    const saved = {
      ...current,
      ...body,
      version: (current.version as number) + 1,
    };
    tasks = tasks.map((row) => (row.id === id ? saved : row));
    return Response.json(saved);
  });
  vi.stubGlobal('fetch', fetcher);
  return { calls, fetcher };
}

// DESIGN-107: the view is one choice; its accessible name carries the count.
function view(name: string) {
  return within(screen.getByRole('group', { name: 'Ansicht' })).getByRole(
    'button',
    { name: new RegExp('^' + name) },
  );
}

test('the views count open work and show one pile at a time', async () => {
  api([
    task('today', { title: 'Fotobox vorbereiten' }),
    task('late', { title: 'Papier bestellen', dueDate: '2031-07-01' }),
    task('far', { title: 'Bilder übermitteln', dueDate: '2031-08-01' }),
    task('old', {
      title: 'Zuerst fertig',
      dueDate: '2031-06-01',
      status: 'done',
    }),
    task('new', {
      title: 'Zuletzt fertig',
      dueDate: '2031-07-08',
      status: 'done',
    }),
  ]);
  render(<TaskBoard csrfToken="csrf" today={today} />);
  await screen.findByText('Papier bestellen');
  // The due reminder counts like the own tasks.
  expect(view('Alle offenen').textContent).toBe('Alle offenen 4');
  expect(view('Überfällig').textContent).toBe('Überfällig 2');
  expect(view('Heute').textContent).toBe('Heute 1');
  fireEvent.click(view('Überfällig'));
  expect(view('Überfällig').getAttribute('aria-pressed')).toBe('true');
  expect(screen.queryByText('Fotobox vorbereiten')).toBeNull();
  expect(screen.getByText('Papier bestellen')).toBeTruthy();
  fireEvent.click(view('Erledigt'));
  await screen.findByText('Zuletzt fertig');
  expect(
    screen
      .getAllByRole('listitem')
      .map((row) => row.querySelector('.task-title')!.textContent),
  ).toEqual(['Zuletzt fertig', 'Zuerst fertig']);
  // The open counts stay while a closed pile is shown.
  expect(view('Alle offenen').textContent).toBe('Alle offenen 4');
});

test('closing a task hands the focus to the next row', async () => {
  api([task('a', { title: 'Erste' }), task('b', { title: 'Zweite' })], []);
  render(<TaskBoard csrfToken="csrf" today={today} />);
  const box = await screen.findByRole('checkbox', { name: 'Erledigt: Erste' });
  box.focus();
  fireEvent.click(box);
  await screen.findByText('Erledigt: Erste.');
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole('checkbox', { name: 'Erledigt: Zweite' }),
    ),
  );
});

test('the form names the usual days and opens inside the edited row', async () => {
  const { calls } = api(
    [task('a', { title: 'Drucker testen', description: 'Mit neuem Papier' })],
    [],
  );
  render(<TaskBoard csrfToken="csrf" today={today} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Bearbeiten: Drucker testen' }),
  );
  const form = screen.getByRole('group', { name: 'Aufgabe bearbeiten' });
  expect(form.closest('li')).toBeTruthy();
  // A stored description is not hidden behind the closed details.
  expect(form.querySelector('details')!.open).toBe(true);
  fireEvent.click(within(form).getByRole('button', { name: 'In einer Woche' }));
  fireEvent.click(within(form).getByRole('button', { name: 'Speichern' }));
  await screen.findByText('Aufgabe gespeichert.');
  expect(calls.find((call) => call.method === 'PUT')?.body).toMatchObject({
    dueDate: '2031-07-17',
  });
});

test('task filters collapse behind a count that excludes search', async () => {
  api([task('a', { title: 'Kamera prüfen', eventTypeName: 'Hochzeit' })], []);
  render(<TaskBoard csrfToken="csrf" today={today} />);
  await screen.findByText('Kamera prüfen');

  const filters = screen.getByRole('group', { name: 'Aufgaben filtern' });
  const toggle = within(filters).getByRole('button', { name: 'Filter' });
  expect(toggle.className).toContain('task-filter-toggle');
  expect(toggle.getAttribute('title')).toBe('Filter und Sortierung');
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  for (const label of ['Herkunft', 'Eventart', 'Sortieren nach'])
    expect(screen.getByLabelText(label)).toBeTruthy();

  fireEvent.change(screen.getByLabelText('Suche'), {
    target: { value: 'Kamera' },
  });
  expect(toggle.textContent?.trim()).toBe('Filter');
  expect(toggle.textContent).not.toMatch(/\d/);
  fireEvent.click(view('Erledigt'));
  expect(toggle.textContent).not.toMatch(/\d/);
  fireEvent.change(screen.getByLabelText('Sortieren nach'), {
    target: { value: 'title' },
  });
  fireEvent.change(screen.getByLabelText('Eventart'), {
    target: { value: 'Hochzeit' },
  });
  expect(toggle.textContent?.trim()).toBe('Filter 2');
  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(view('Erledigt').getAttribute('aria-pressed')).toBe('true');
  expect(
    (screen.getByLabelText('Sortieren nach') as HTMLSelectElement).value,
  ).toBe('title');
  expect((screen.getByLabelText('Eventart') as HTMLSelectElement).value).toBe(
    'Hochzeit',
  );
});

test('the main list merges tasks and due reminders into due groups', async () => {
  api([
    task('later', { dueDate: '2031-07-30', title: 'Bilder übermitteln' }),
    task('week', {
      dueDate: '2031-07-12',
      dueTime: '09:30',
      title: 'Letzte Absprachen',
      description: 'Drucklayout klären',
      eventId: 'event-fair',
      eventName: 'Fictional fair',
      eventDate: '2031-07-19',
      eventTypeName: 'Firmenfeier',
    }),
    task('today', { title: 'Fotobox vorbereiten' }),
  ]);
  render(<TaskBoard csrfToken="csrf" today={today} />);
  const overdue = await screen.findByRole('region', { name: 'Überfällig 1' });
  expect(within(overdue).getByText('Auf Anfrage antworten')).toBeTruthy();
  expect(overdue.textContent).toContain('Seit gestern fällig');
  expect(overdue.textContent).toContain('Erinnerung');
  expect(
    within(overdue).getByRole('link', { name: 'Fictional wedding' }),
  ).toHaveProperty('hash', '#event-event-wedding');
  // Nr. 45: without an event is the normal case and stays unsaid.
  expect(
    within(screen.getByRole('region', { name: 'Heute 1' })).queryByText(
      'Ohne Event',
    ),
  ).toBeNull();
  const week = screen.getByRole('region', { name: 'Nächste 7 Tage 1' });
  expect(week.textContent).toContain('Sa., 12.07.2031, 09:30 Uhr');
  expect(week.textContent).toContain('Drucklayout klären');
  expect(screen.getByRole('region', { name: 'Später 1' })).toBeTruthy();
  // Automatic tasks are decided, not edited.
  expect(
    screen.queryByRole('button', { name: 'Bearbeiten: Auf Anfrage antworten' }),
  ).toBeNull();
  expect(
    screen.getByRole('button', { name: 'Bearbeiten: Fotobox vorbereiten' }),
  ).toBeTruthy();
});

test('search, filters and sorting narrow and order the list', async () => {
  const { calls } = api([
    task('a', {
      title: 'Zubehör packen',
      dueDate: '2031-07-11',
      eventId: 'event-b',
      eventName: 'Fictional b',
      eventDate: '2031-07-01',
      eventTypeName: 'Hochzeit',
    }),
    task('b', {
      title: 'Anrufen',
      dueDate: '2031-07-20',
      eventId: 'event-a',
      eventName: 'Fictional a',
      eventDate: '2031-06-01',
      eventTypeName: 'Firmenfeier',
    }),
    task('c', { title: 'Erledigtes', status: 'done', version: 2 }),
  ]);
  render(<TaskBoard csrfToken="csrf" today={today} />);
  await screen.findByText('Zubehör packen');
  const titles = () =>
    screen
      .getAllByRole('listitem')
      .map((row) => row.querySelector('.task-title')!.textContent);
  fireEvent.change(screen.getByLabelText('Sortieren nach'), {
    target: { value: 'title' },
  });
  expect(titles()).toEqual([
    'Anrufen',
    'Auf Anfrage antworten',
    'Zubehör packen',
  ]);
  expect(screen.queryByRole('region', { name: /Überfällig/ })).toBeNull();
  fireEvent.change(screen.getByLabelText('Sortieren nach'), {
    target: { value: 'event' },
  });
  expect(titles()).toEqual([
    'Anrufen',
    'Zubehör packen',
    'Auf Anfrage antworten',
  ]);
  fireEvent.change(screen.getByLabelText('Eventart'), {
    target: { value: 'Hochzeit' },
  });
  expect(titles()).toEqual(['Zubehör packen']);
  fireEvent.change(screen.getByLabelText('Eventart'), {
    target: { value: '' },
  });
  fireEvent.change(screen.getByLabelText('Herkunft'), {
    target: { value: 'automatic' },
  });
  expect(titles()).toEqual(['Auf Anfrage antworten']);
  fireEvent.change(screen.getByLabelText('Herkunft'), {
    target: { value: 'manual' },
  });
  expect(titles()).toEqual(['Anrufen', 'Zubehör packen']);
  fireEvent.change(screen.getByLabelText('Herkunft'), {
    target: { value: 'all' },
  });
  for (const [due, expected] of [
    ['Überfällig', ['Auf Anfrage antworten']],
    ['Heute', []],
    ['Nächste 7 Tage', ['Zubehör packen']],
  ] as const) {
    fireEvent.click(view(due));
    if (expected.length) expect(titles()).toEqual(expected);
    else
      expect(
        screen.getByText('Keine Aufgaben für diese Auswahl.'),
      ).toBeTruthy();
  }
  fireEvent.click(view('Alle offenen'));
  fireEvent.change(screen.getByLabelText('Suche'), {
    target: { value: 'fictional A' },
  });
  expect(titles()).toEqual(['Anrufen']);
  fireEvent.change(screen.getByLabelText('Suche'), { target: { value: '' } });
  fireEvent.click(view('Erledigt'));
  await screen.findByText('Erledigtes');
  fireEvent.click(view('Verworfen'));
  await screen.findByText('Keine Aufgaben für diese Auswahl.');
  expect(calls.map((call) => call.url)).toEqual(
    expect.arrayContaining([
      '/api/v1/tasks?status=done',
      '/api/v1/reminders?state=open',
      '/api/v1/reminders?state=done',
      '/api/v1/reminders?state=dismissed',
    ]),
  );
});

test('a new task is validated, created without an event and announced', async () => {
  const { calls } = api([], []);
  render(<TaskBoard csrfToken="csrf" today={today} />);
  expect(await screen.findByText('Keine offenen Aufgaben.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Aufgabe hinzufügen' }));
  const title = screen.getByLabelText('Titel');
  await waitFor(() => expect(document.activeElement).toBe(title));
  expect(screen.getByLabelText('Fällig am')).toHaveProperty('value', today);
  expect(
    screen.getByText(
      /^Aufgaben zu einem Event legst du im Event unter „Aufgaben“ an\. Dort stehen auch Mail, Dokument, Status und Anruf als Aktion bereit\.$/,
    ),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Aufgabe anlegen' }));
  expect(screen.getByRole('alert').textContent).toBe('Gib einen Titel ein.');
  expect(title.getAttribute('aria-invalid')).toBe('true');
  fireEvent.change(title, {
    target: { value: '  Druckerpatronen bestellen ' },
  });
  fireEvent.change(screen.getByLabelText('Fällig am'), {
    target: { value: '' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Aufgabe anlegen' }));
  expect(screen.getByRole('alert').textContent).toBe(
    'Wähle ein Fälligkeitsdatum.',
  );
  fireEvent.change(screen.getByLabelText('Fällig am'), {
    target: { value: '2031-07-11' },
  });
  fireEvent.change(screen.getByLabelText('Uhrzeit (optional)'), {
    target: { value: '08:15' },
  });
  fireEvent.change(screen.getByLabelText('Beschreibung (optional)'), {
    target: { value: 'Zwei Sätze' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Aufgabe anlegen' }));
  expect(await screen.findByText('Aufgabe angelegt.')).toBeTruthy();
  expect(calls.find((call) => call.method === 'POST')!.body).toEqual({
    title: 'Druckerpatronen bestellen',
    description: 'Zwei Sätze',
    dueDate: '2031-07-11',
    dueTime: '08:15',
    action: null,
    eventId: null,
  });
  expect(screen.queryByRole('group', { name: 'Neue Aufgabe' })).toBeNull();
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Aufgabe hinzufügen' }),
    ),
  );
  expect(screen.getByText('Druckerpatronen bestellen')).toBeTruthy();
});

test('editing saves with the version and reports a conflict or a failure', async () => {
  const { calls, fetcher } = api([task('a', { title: 'Layout klären' })], []);
  render(<TaskBoard csrfToken="csrf" today={today} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Bearbeiten: Layout klären' }),
  );
  expect(screen.getByLabelText('Titel')).toHaveProperty(
    'value',
    'Layout klären',
  );
  fireEvent.change(screen.getByLabelText('Titel'), {
    target: { value: 'Layout final klären' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(await screen.findByText('Aufgabe gespeichert.')).toBeTruthy();
  expect(calls.find((call) => call.method === 'PUT')).toMatchObject({
    url: '/api/v1/tasks/a',
    body: { title: 'Layout final klären', version: 1, status: 'open' },
  });
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Bearbeiten: Layout final klären' }),
    ),
  );
  // Someone else saved in between: the form stays and says why.
  fireEvent.click(
    screen.getByRole('button', { name: 'Bearbeiten: Layout final klären' }),
  );
  fetcher.mockImplementationOnce(
    async () => new Response(null, { status: 409 }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(
    await screen.findByText(
      'Die Aufgabe wurde inzwischen geändert. Schließe das Formular und öffne sie erneut.',
    ),
  ).toBeTruthy();
  fetcher.mockImplementationOnce(async () => {
    throw new Error('offline');
  });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(
    await screen.findByText(
      'Speichern fehlgeschlagen. Deine Eingabe bleibt erhalten.',
    ),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
  expect(screen.queryByLabelText('Titel')).toBeNull();
});

test('done, dismissed and undo work for tasks and automatic tasks', async () => {
  const { calls, fetcher } = api([task('a', { title: 'Zubehör packen' })]);
  render(<TaskBoard csrfToken="csrf" today={today} />);
  fireEvent.click(
    await screen.findByRole('checkbox', { name: 'Erledigt: Zubehör packen' }),
  );
  expect(await screen.findByText(/Erledigt: Zubehör packen\./)).toBeTruthy();
  await waitFor(() =>
    expect(screen.queryByRole('checkbox', { name: /Zubehör/ })).toBeNull(),
  );
  // Undo reopens the saved copy, so its version is current.
  fireEvent.click(screen.getByRole('button', { name: 'Rückgängig' }));
  expect(await screen.findByText('Wieder offen: Zubehör packen.')).toBeTruthy();
  expect(calls.filter((call) => call.method === 'PUT').at(-1)).toMatchObject({
    body: { status: 'open', version: 2 },
  });
  expect(screen.queryByRole('button', { name: 'Rückgängig' })).toBeNull();
  // Nr. 45: the row itself carries no dismiss action; the menu does.
  expect(
    screen.queryByRole('button', { name: 'Verwerfen: Auf Anfrage antworten' }),
  ).toBeNull();
  await openRowMenu('Auf Anfrage antworten');
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Verwerfen: Auf Anfrage antworten',
    }),
  );
  expect(
    await screen.findByText(/Verworfen: Auf Anfrage antworten\./),
  ).toBeTruthy();
  expect(calls.filter((call) => call.method === 'PUT').at(-1)).toEqual({
    url: '/api/v1/reminders/inquiry/synthetic-inquiry',
    method: 'PUT',
    body: { state: 'dismissed' },
  });
  fireEvent.click(view('Verworfen'));
  await openRowMenu('Auf Anfrage antworten');
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Wieder öffnen: Auf Anfrage antworten',
    }),
  );
  expect(
    await screen.findByText('Wieder offen: Auf Anfrage antworten.'),
  ).toBeTruthy();
  // A stale task and a failed save are said plainly.
  fireEvent.click(view('Alle offenen'));
  const box = await screen.findByRole('checkbox', {
    name: 'Erledigt: Zubehör packen',
  });
  fetcher.mockImplementationOnce(
    async () => new Response(null, { status: 409 }),
  );
  fireEvent.click(box);
  expect(
    await screen.findByText('Inzwischen geändert. Die Liste ist neu geladen.'),
  ).toBeTruthy();
  fetcher.mockImplementationOnce(async () => {
    throw new Error('offline');
  });
  fireEvent.click(
    await screen.findByRole('checkbox', { name: 'Erledigt: Zubehör packen' }),
  );
  expect(
    await screen.findByText(
      'Speichern fehlgeschlagen. Bitte erneut versuchen.',
    ),
  ).toBeTruthy();
});

test('a failed read names itself and can be repeated', async () => {
  let fail = true;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      fail ? new Response(null, { status: 500 }) : Response.json([]),
    ),
  );
  render(<TaskBoard csrfToken="csrf" today={today} />);
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Aufgaben konnten nicht geladen werden.',
  );
  fail = false;
  fireEvent.click(screen.getByRole('button', { name: 'Erneut laden' }));
  expect(await screen.findByText('Keine offenen Aufgaben.')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('the event tab shows only its own tasks and creates them on the event', async () => {
  const { calls } = api(
    [
      task('own', { title: 'Eigene', eventId: 'event-wedding' }),
      task('done', {
        title: 'Schon erledigt',
        eventId: 'event-wedding',
        status: 'done',
        version: 2,
      }),
    ],
    [reminder, { ...reminder, subjectId: 'other', eventId: 'event-other' }],
  );
  const { rerender } = render(
    <TaskBoard
      csrfToken="csrf"
      today={today}
      eventId="event-wedding"
      active={false}
    />,
  );
  await Promise.resolve();
  expect(calls).toEqual([]);
  rerender(
    <TaskBoard csrfToken="csrf" today={today} eventId="event-wedding" active />,
  );
  await screen.findByText('Eigene');
  expect(calls.map((call) => call.url)).toContain(
    '/api/v1/tasks?status=open&eventId=event-wedding',
  );
  expect(screen.getAllByText('Auf Anfrage antworten')).toHaveLength(1);
  expect(screen.queryByLabelText('Sortieren nach')).toBeNull();
  expect(screen.queryByText('Ohne Event')).toBeNull();
  fireEvent.click(screen.getByLabelText('Erledigte und verworfene zeigen'));
  expect(await screen.findByText('Schon erledigt')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Aufgabe hinzufügen' }));
  expect(screen.queryByText(/legst du im Event/)).toBeNull();
  fireEvent.change(screen.getByLabelText('Titel'), {
    target: { value: 'Bilder übermitteln' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Aufgabe anlegen' }));
  await screen.findByText('Aufgabe angelegt.');
  expect(calls.find((call) => call.method === 'POST')!.body).toMatchObject({
    eventId: 'event-wedding',
  });
});

test('the event tab applies a workflow and marks its tasks', async () => {
  const { calls } = api(
    [
      task('pinned', {
        title: 'Letzte Absprachen',
        eventId: 'event-wedding',
        workflowName: 'Hochzeit',
        pinned: true,
      }),
    ],
    [],
    [
      { id: 'flow-wedding', name: 'Hochzeit', applied: false, steps: [] },
      { id: 'broken', name: 'Kaputt', applied: false, steps: [] },
      { id: 'flow-done', name: 'Schon da', applied: true, steps: [] },
    ],
  );
  render(<TaskBoard csrfToken="csrf" today={today} eventId="event-wedding" />);
  const row = (await screen.findByText('Letzte Absprachen')).closest('li')!;
  expect(row.textContent).toContain('Ablauf: Hochzeit');
  expect(row.textContent).toContain('Datum fest');
  expect(screen.getByText('Angewendet: Schon da')).toBeTruthy();
  const choice = screen.getByLabelText('Ablauf') as HTMLSelectElement;
  expect(Array.from(choice.options).map((o) => o.text)).toEqual([
    'Hochzeit',
    'Kaputt',
  ]);
  fireEvent.change(choice, { target: { value: 'broken' } });
  fireEvent.click(screen.getByRole('button', { name: 'Ablauf anwenden' }));
  expect(
    await screen.findByText('Anwenden fehlgeschlagen. Bitte erneut versuchen.'),
  ).toBeTruthy();
  fireEvent.change(choice, { target: { value: 'flow-wedding' } });
  fireEvent.click(screen.getByRole('button', { name: 'Ablauf anwenden' }));
  expect(await screen.findByText('Ablauf „Hochzeit“ angewendet.')).toBeTruthy();
  expect(await screen.findByText('Fotobox vorbereiten')).toBeTruthy();
  expect(screen.getByText('Angewendet: Hochzeit, Schon da')).toBeTruthy();
  expect(
    calls
      .filter((call) => call.url === '/api/v1/events/event-wedding/workflows')
      .map((call) => call.body),
  ).toEqual([{ workflowId: 'broken' }, { workflowId: 'flow-wedding' }]);
  // Editing an unpinned workflow task warns that the date then stays.
  fireEvent.click(
    screen.getByRole('button', { name: 'Bearbeiten: Fotobox vorbereiten' }),
  );
  expect(screen.getByText(/bleibt fest und wandert nicht mehr/)).toBeTruthy();
});

test('the origin filter separates own, workflow and reminder tasks', async () => {
  api([
    task('own', { title: 'Eigene' }),
    task('flow', { title: 'Aus dem Ablauf', workflowName: 'Hochzeit' }),
  ]);
  render(<TaskBoard csrfToken="csrf" today={today} />);
  await screen.findByText('Eigene');
  const titles = () =>
    screen
      .getAllByRole('listitem')
      .map((row) => row.querySelector('.task-title')!.textContent);
  for (const [origin, expected] of [
    ['manual', ['Eigene']],
    ['workflow', ['Aus dem Ablauf']],
    ['automatic', ['Auf Anfrage antworten']],
  ] as const) {
    fireEvent.change(screen.getByLabelText('Herkunft'), {
      target: { value: origin },
    });
    expect(titles()).toEqual(expected);
  }
  // Without any template the main list offers no "apply".
  expect(screen.queryByLabelText('Ablauf')).toBeNull();
});

test('due labels and the reminder mapping read like the mockup', () => {
  expect(dueLabel({ dueDate: today, dueTime: null }, today)).toBe('Heute');
  expect(dueLabel({ dueDate: '2031-07-11', dueTime: '09:00' }, today)).toBe(
    'Morgen, 09:00 Uhr',
  );
  expect(dueLabel({ dueDate: '2031-07-09', dueTime: null }, today)).toBe(
    'Seit gestern fällig',
  );
  expect(dueLabel({ dueDate: '2031-07-05', dueTime: null }, today)).toBe(
    'Seit 5 Tagen fällig',
  );
  expect(localDay(new Date(2031, 0, 5))).toBe('2031-01-05');
  expect(
    fromReminder({
      ...reminder,
      kind: 'offer',
      documentNumber: 'AN-2031-0007',
    } as Parameters<typeof fromReminder>[0]).title,
  ).toBe('Angebot AN-2031-0007 nachhaken');
  expect(
    fromReminder({
      ...reminder,
      kind: 'offer',
    } as Parameters<typeof fromReminder>[0]).title,
  ).toBe('Angebot nachhaken');
});

// TASKS-03: the row offers the task's action; links never send anything.
test('a row action opens its target, a call or link can close the task', async () => {
  window.history.replaceState(null, '', '/#tasks');
  // jsdom cannot follow tel: or external links; the click handlers still run.
  const stop = (event: Event) => event.preventDefault();
  document.addEventListener('click', stop);
  const { calls } = api(
    [
      task('mail', {
        title: 'Layout anfordern',
        eventId: 'event-fair',
        eventName: 'Fictional fair',
        action: { kind: 'mail', completes: true, mailTemplateId: templateId },
      }),
      task('status', {
        title: 'Buchung bestätigen',
        eventId: 'event-fair',
        eventName: 'Fictional fair',
        action: { kind: 'status', completes: true, status: 'booked' },
      }),
      task('call', {
        title: 'Rückruf',
        eventId: 'event-fair',
        eventName: 'Fictional fair',
        contactPhone: '+49 30 000000',
        action: { kind: 'call', completes: true },
      }),
      task('nophone', {
        title: 'Anrufen ohne Nummer',
        eventId: 'event-fair',
        action: { kind: 'call', completes: false },
      }),
      task('link', {
        title: 'Galerie prüfen',
        action: {
          kind: 'link',
          completes: false,
          url: 'https://example.invalid/gallery',
        },
      }),
    ],
    [],
  );
  render(<TaskBoard csrfToken="csrf" today={today} />);
  const mail = await screen.findByRole('link', {
    name: 'Mail schreiben: Layout anfordern',
  });
  expect(mail.getAttribute('href')).toBe(
    `?ta_task=mail&mail=new&ta_template=${templateId}#event-event-fair`,
  );
  expect(
    await screen.findByRole('link', {
      name: 'Status „Gebucht“ setzen: Buchung bestätigen',
    }),
  ).toBeTruthy();
  expect(screen.getByText('Keine Telefonnummer')).toBeTruthy();
  const link = screen.getByRole('link', {
    name: 'Link öffnen: Galerie prüfen (neues Fenster)',
  });
  expect(link.getAttribute('target')).toBe('_blank');
  expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  fireEvent.click(link);
  const call = screen.getByRole('link', { name: 'Anrufen: Rückruf' });
  expect(call.getAttribute('href')).toBe('tel:+4930000000');
  fireEvent.click(call);
  expect(await screen.findByText('Erledigt: Rückruf.')).toBeTruthy();
  // Only the call asked to close its task.
  expect(
    calls.filter((call) => call.method === 'PUT').map((call) => call.url),
  ).toEqual(['/api/v1/tasks/call']);
  fireEvent.click(mail);
  expect(window.location.hash).toBe('#event-event-fair');
  expect(new URLSearchParams(window.location.search).get('ta_template')).toBe(
    templateId,
  );
  document.removeEventListener('click', stop);
  window.history.replaceState(null, '', '/');
});

test('an event task hands its action to the record; a checklist ticks off', async () => {
  const onAction = vi.fn();
  const { calls } = api(
    [
      task('area', {
        title: 'Dateien prüfen',
        eventId: 'event-fair',
        action: { kind: 'area', completes: true, area: 'files' },
      }),
      task('list', {
        title: 'Packen',
        eventId: 'event-fair',
        action: {
          kind: 'checklist',
          completes: true,
          items: [
            { text: 'Akku', done: false },
            { text: 'Papier', done: false },
          ],
        },
      }),
    ],
    [],
  );
  render(
    <TaskBoard
      csrfToken="csrf"
      today={today}
      eventId="event-fair"
      onAction={onAction}
    />,
  );
  fireEvent.click(
    await screen.findByRole('link', { name: 'Dateien öffnen: Dateien prüfen' }),
  );
  expect(onAction).toHaveBeenCalledWith({ area: 'files', taskId: 'area' });
  expect(await screen.findByText('Erledigt: Dateien prüfen.')).toBeTruthy();
  const list = screen.getByRole('list', { name: 'Checkliste: Packen' });
  expect(screen.getByText('0 von 2 abgehakt')).toBeTruthy();
  fireEvent.click(within(list).getByRole('checkbox', { name: 'Akku' }));
  expect(await screen.findByText('1 von 2 abgehakt')).toBeTruthy();
  expect(calls.at(-3)?.body).toMatchObject({
    status: 'open',
    action: { items: [{ done: true }, { done: false }] },
  });
  fireEvent.click(
    within(screen.getByRole('list', { name: 'Checkliste: Packen' })).getByRole(
      'checkbox',
      { name: 'Papier' },
    ),
  );
  expect(await screen.findByText('Erledigt: Packen.')).toBeTruthy();
  expect(
    calls.filter((call) => call.method === 'PUT').at(-1)?.body,
  ).toMatchObject({ status: 'done' });
});

test('the action field offers the kinds of its scope and checks its input', async () => {
  const { calls } = api([], []);
  const view = render(<TaskBoard csrfToken="csrf" today={today} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Aufgabe hinzufügen' }),
  );
  fireEvent.change(screen.getByLabelText('Titel'), {
    target: { value: 'Galerie prüfen' },
  });
  const kind = screen.getByLabelText('Aktion') as HTMLSelectElement;
  // Without an event only a checklist or a link makes sense.
  expect(Array.from(kind.options).map((option) => option.text)).toEqual([
    'Keine',
    'Checkliste',
    'Link öffnen',
  ]);
  fireEvent.change(kind, { target: { value: 'link' } });
  fireEvent.click(screen.getByRole('button', { name: 'Aufgabe anlegen' }));
  expect(
    await screen.findByText('Gib eine Adresse ein, die mit https:// beginnt.'),
  ).toBeTruthy();
  expect(screen.getByLabelText('Adresse').getAttribute('aria-invalid')).toBe(
    'true',
  );
  fireEvent.change(screen.getByLabelText('Adresse'), {
    target: { value: 'https://example.invalid/gallery' },
  });
  fireEvent.click(
    screen.getByRole('checkbox', {
      name: 'Erledigt, sobald die Aktion geöffnet wurde',
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Aufgabe anlegen' }));
  expect(await screen.findByText('Aufgabe angelegt.')).toBeTruthy();
  expect(calls.find((call) => call.method === 'POST')?.body).toMatchObject({
    action: {
      kind: 'link',
      completes: true,
      url: 'https://example.invalid/gallery',
    },
  });
  view.unmount();

  // In the event every kind is offered; a mail lists the active templates.
  const second = api([], []);
  render(<TaskBoard csrfToken="csrf" today={today} eventId="event-fair" />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Aufgabe hinzufügen' }),
  );
  fireEvent.change(screen.getByLabelText('Titel'), {
    target: { value: 'Layout anfordern' },
  });
  const all = screen.getByLabelText('Aktion') as HTMLSelectElement;
  expect(all.options).toHaveLength(8);
  fireEvent.change(all, { target: { value: 'checklist' } });
  fireEvent.click(screen.getByRole('button', { name: 'Aufgabe anlegen' }));
  expect(
    await screen.findByText(
      'Gib mindestens einen Punkt für die Checkliste ein.',
    ),
  ).toBeTruthy();
  fireEvent.change(all, { target: { value: 'mail' } });
  const template = (await screen.findByRole('option', {
    name: 'Fictional layout request',
  })) as HTMLOptionElement;
  expect(
    screen.queryByRole('option', { name: 'Fictional retired' }),
  ).toBeNull();
  fireEvent.change(screen.getByLabelText('Mail-Vorlage'), {
    target: { value: template.value },
  });
  fireEvent.change(all, { target: { value: 'status' } });
  expect(await screen.findByRole('option', { name: 'Gebucht' })).toBeTruthy();
  fireEvent.change(all, { target: { value: 'mail' } });
  fireEvent.change(screen.getByLabelText('Mail-Vorlage'), {
    target: { value: templateId },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Aufgabe anlegen' }));
  expect(await screen.findByText('Aufgabe angelegt.')).toBeTruthy();
  expect(
    second.calls.find((call) => call.method === 'POST')?.body,
  ).toMatchObject({
    eventId: 'event-fair',
    action: { kind: 'mail', completes: true, mailTemplateId: templateId },
  });
});

test('action links round-trip and reject foreign values', () => {
  const task = '66666666-6666-4666-8666-666666666666';
  for (const [action, request] of [
    [
      { kind: 'mail', completes: true, mailTemplateId: null },
      { area: 'mails', taskId: task, mail: { templateId: null } },
    ],
    [
      { kind: 'document', completes: true, documentKind: 'invoice' },
      { area: 'files', taskId: task, create: 'invoice' },
    ],
    [
      { kind: 'status', completes: true, status: 'booked' },
      { area: 'details', taskId: task, status: 'booked' },
    ],
    [
      { kind: 'area', completes: false, area: 'resources' },
      { area: 'resources', taskId: task },
    ],
  ] as const)
    expect(readActionRequest(actionSearch(action, task))).toEqual(request);
  for (const search of [
    '',
    'ta_area=garage',
    'ta_create=contract',
    'ta_status=Gebucht!',
  ])
    expect(readActionRequest(new URLSearchParams(search))).toBeNull();
  expect(
    readActionRequest(new URLSearchParams('mail=new&ta_template=x&ta_task=y')),
  ).toEqual({ area: 'mails', taskId: null, mail: { templateId: null } });
  expect(actionLabel({ kind: 'checklist', completes: true, items: [] })).toBe(
    '',
  );
  expect(
    actionLabel({ kind: 'document', completes: true, documentKind: 'offer' }),
  ).toBe('Angebot erstellen');
  expect(actionLabel({ kind: 'status', completes: true, status: 'x' })).toBe(
    'Status „x“ setzen',
  );
  expect(actionProblem(null)).toBe('');
  expect(
    actionProblem({ kind: 'link', completes: false, url: 'ftp://x' }),
  ).not.toBe('');
});

// TASKS-04: a repeating step shows its round; the system's closing reads
// "Entfallen" instead of "Verworfen".
test('rounds and lapsed tasks name themselves', async () => {
  api(
    [
      task('round', {
        title: 'Angebot nachfassen',
        eventId: 'event-fair',
        workflowName: 'Standardablauf',
        occurrence: 1,
        repeatMax: 3,
      }),
      task('lapsed', {
        title: 'Auf Anfrage antworten',
        status: 'dismissed',
        lapsed: true,
        resolvedAt: '2031-07-09T10:00:00Z',
      }),
      task('gone', {
        title: 'Verworfene Aufgabe',
        status: 'dismissed',
        resolvedAt: '2031-07-09T10:00:00Z',
      }),
    ],
    [],
  );
  render(<TaskBoard csrfToken="csrf" today={today} />);
  const row = (await screen.findByText('Angebot nachfassen')).closest('li')!;
  expect(row.textContent).toContain('Runde 2 von 3');
  fireEvent.click(view('Verworfen'));
  const lapsed = (await screen.findByText('Auf Anfrage antworten')).closest(
    'li',
  )!;
  expect(lapsed.textContent).toContain('Entfallen');
  expect(lapsed.textContent).not.toContain('Verworfen');
  expect(
    screen.getByText('Verworfene Aufgabe').closest('li')!.textContent,
  ).toContain('Verworfen');
});

test('the row title opens editing and the event link stays in the meta', async () => {
  const id = '11111111-1111-4111-8111-111111111111';
  api(
    [
      task(id, {
        eventId: 'event-fair',
        eventName: 'Fictional fair',
        title: 'Fiktive Rückfrage',
      }),
    ],
    [],
  );
  window.history.replaceState(null, '', '/');
  render(<TaskBoard csrfToken="csrf" today={today} />);
  // Nr. 45: the title itself is the edit trigger; the event stays reachable
  // once, through the meta link.
  const title = await screen.findByRole('button', {
    name: 'Bearbeiten: Fiktive Rückfrage',
  });
  expect(title.textContent).toBe('Fiktive Rückfrage');
  const link = screen.getByRole('link', { name: 'Fictional fair' });
  expect(link).toHaveProperty('hash', '#event-event-fair');
  fireEvent.click(title);
  expect(screen.getByLabelText('Titel')).toHaveProperty(
    'value',
    'Fiktive Rückfrage',
  );
  window.history.replaceState(null, '', '/');
});

test('each row keeps the Erledigt check and a further-actions menu', async () => {
  api([task('a', { title: 'Drucker testen' })], []);
  render(<TaskBoard csrfToken="csrf" today={today} />);
  await screen.findByText('Drucker testen');
  // Nr. 45: no repeated row buttons; the menu carries the row actions.
  expect(
    screen.getAllByRole('button', {
      name: 'Weitere Aktionen: Drucker testen',
    }),
  ).toHaveLength(1);
  expect(
    screen.queryByRole('button', { name: /^Verwerfen: |^Zur Quelle: / }),
  ).toBeNull();
});

test('the row menu closes on Escape and on focus leaving', async () => {
  api(
    [
      task('a', {
        title: 'Drucker testen',
        source: { kind: 'note', id: 'note-9' },
      }),
    ],
    [],
  );
  render(<TaskBoard csrfToken="csrf" today={today} />);
  await screen.findByText('Drucker testen');
  // Nr. 45: a source without an event and without the record's callback has
  // nothing to open; the menu names no source action.
  await openRowMenu('Drucker testen');
  expect(
    screen.queryByRole('button', { name: 'Zur Quelle: Drucker testen' }),
  ).toBeNull();
  const panel = screen.getByRole('group', {
    name: 'Aktionen für Drucker testen',
  });
  // Another key leaves the menu open.
  fireEvent.keyDown(panel, { key: 'a' });
  expect(
    screen.getByRole('button', { name: 'Verwerfen: Drucker testen' }),
  ).toBeTruthy();
  // Escape closes it and gives the toggle the focus back.
  fireEvent.keyDown(panel, { key: 'Escape' });
  expect(
    screen.queryByRole('button', { name: 'Verwerfen: Drucker testen' }),
  ).toBeNull();
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: 'Weitere Aktionen: Drucker testen' }),
  );
  // Focus moving out closes it as well.
  await openRowMenu('Drucker testen');
  fireEvent.blur(
    screen.getByRole('group', { name: 'Aktionen für Drucker testen' }),
    { relatedTarget: document.body },
  );
  expect(
    screen.queryByRole('button', { name: 'Verwerfen: Drucker testen' }),
  ).toBeNull();
});

test('linked task focuses after loading without resetting later filters', async () => {
  const id = '11111111-1111-4111-8111-111111111111';
  api([task(id, { eventId: 'event-fair', title: 'Fiktive Rückfrage' })], []);
  const focusTask = { id, request: 0 };
  const view = render(
    <TaskBoard
      csrfToken="csrf"
      today={today}
      eventId="event-fair"
      focusTask={focusTask}
    />,
  );
  const edit = await screen.findByRole('button', {
    name: 'Bearbeiten: Fiktive Rückfrage',
  });
  await waitFor(() => expect(document.activeElement).toBe(edit));
  fireEvent.click(screen.getByLabelText('Erledigte und verworfene zeigen'));
  view.rerender(
    <TaskBoard
      csrfToken="csrf"
      today={today}
      eventId="event-fair"
      active={false}
      focusTask={focusTask}
    />,
  );
  view.rerender(
    <TaskBoard
      csrfToken="csrf"
      today={today}
      eventId="event-fair"
      active
      focusTask={focusTask}
    />,
  );
  expect(
    (
      screen.getByLabelText(
        'Erledigte und verworfene zeigen',
      ) as HTMLInputElement
    ).checked,
  ).toBe(true);
});

test('reschedules one manual task with a dated confirmation and guarded undo', async () => {
  const { calls } = api([
    task('move'),
    task('repeat', { repeatMax: 3 }),
    task('flow', { workflowName: 'Fictional flow' }),
  ]);
  render(<TaskBoard csrfToken="test" today="2031-07-11" />);
  const trigger = await screen.findByRole('button', {
    name: /Fälligkeit ändern: Fictional task move/u,
  });
  expect(trigger.getAttribute('aria-label')).toBe(
    'Seit gestern fällig · Fälligkeit ändern: Fictional task move',
  );
  expect(
    screen.queryByRole('button', {
      name: /Fälligkeit ändern: Fictional task repeat/u,
    }),
  ).toBeNull();
  expect(
    screen.queryByRole('button', {
      name: /Fälligkeit ändern: Fictional task flow/u,
    }),
  ).toBeNull();
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole('button', { name: 'Nächster Werktag' }));
  await screen.findByText('Fälligkeit geändert: Fictional task move.');
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole('button', {
        name: /Fälligkeit ändern: Fictional task move/u,
      }),
    ),
  );
  expect(calls.find((call) => call.method === 'PUT')?.body).toMatchObject({
    dueDate: '2031-07-14',
    version: 1,
  });
  fireEvent.click(screen.getByRole('button', { name: 'Rückgängig' }));
  await waitFor(() =>
    expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(2),
  );
  expect(calls.filter((call) => call.method === 'PUT')[1]?.body).toMatchObject({
    dueDate: '2031-07-10',
    version: 2,
  });
});

test('working days skip weekends and cross month and year boundaries', () => {
  expect(nextTaskDay('2031-07-11', false)).toBe('2031-07-12');
  expect(nextTaskDay('2031-07-11', true)).toBe('2031-07-14');
  expect(nextTaskDay('2031-07-12', true)).toBe('2031-07-14');
  expect(nextTaskDay('2031-07-13', true)).toBe('2031-07-14');
  expect(nextTaskDay('2031-12-31', false)).toBe('2032-01-01');
});

test.each([409, 500])(
  'date change handles HTTP %i without offering undo',
  async (status) => {
    const { fetcher } = api([task('move')], []);
    vi.stubGlobal('fetch', (url: string, options?: RequestInit) =>
      options?.method === 'PUT'
        ? Promise.resolve(new Response(null, { status }))
        : fetcher(url, options),
    );
    render(<TaskBoard csrfToken="test" today="2031-07-11" />);
    fireEvent.click(
      await screen.findByRole('button', {
        name: /Fälligkeit ändern: Fictional task move/u,
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Morgen' }));
    await screen.findByText(
      status === 409
        ? 'Inzwischen geändert. Die Liste ist neu geladen.'
        : 'Speichern fehlgeschlagen. Bitte die Liste neu laden und prüfen.',
    );
    expect(screen.queryByRole('button', { name: 'Rückgängig' })).toBeNull();
  },
);

test('custom date can be cancelled and reopened without saving', async () => {
  const { calls } = api([task('move')], []);
  render(<TaskBoard csrfToken="test" today="2031-07-11" />);
  const trigger = await screen.findByRole('button', {
    name: /Fälligkeit ändern: Fictional task move/u,
  });
  fireEvent.click(trigger);
  fireEvent.focus(window);
  fireEvent.click(trigger);
  expect(screen.queryByLabelText('Datum')).toBeNull();
  fireEvent.click(trigger);
  fireEvent.change(screen.getByLabelText('Datum'), {
    target: { value: '2031-08-03' },
  });
  expect(screen.getByText('Sonntag, 3. August 2031')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
  expect(document.activeElement).toBe(trigger);
  expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(0);
  fireEvent.click(trigger);
  fireEvent.change(screen.getByLabelText('Datum'), { target: { value: '' } });
  expect(
    (
      screen.getByRole('button', {
        name: 'Datum übernehmen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
});

test('quick dates follow the tenant day even when the browser is on another day', async () => {
  vi.setSystemTime(new Date('2031-07-11T23:30:00Z'));
  try {
    const { calls, fetcher } = api([task('move')], []);
    vi.stubGlobal('fetch', async (url: string, options?: RequestInit) => {
      const response = await fetcher(url, options);
      if (url.startsWith('/api/v1/tasks?'))
        response.headers.set('x-tenant-time-zone', 'Europe/Berlin');
      return response;
    });
    render(<TaskBoard csrfToken="test" />);
    fireEvent.click(
      await screen.findByRole('button', {
        name: /Fälligkeit ändern: Fictional task move/u,
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Morgen' }));
    await screen.findByText('Fälligkeit geändert: Fictional task move.');
    expect(calls.find((call) => call.method === 'PUT')?.body).toMatchObject({
      dueDate: '2031-07-13',
    });
  } finally {
    vi.useRealTimers();
  }
});

// DESIGN-58 (Nr. 23): a task created from a note keeps its source; the due
// date stays empty until the operator chooses it deliberately.
test('a task created from a note is prefilled, needs a date and links back', async () => {
  const { calls } = api([]);
  const onCreated = vi.fn();
  const onOpenSource = vi.fn();
  const request = {
    title: 'Rückruf zur Abholung',
    source: { kind: 'note' as const, id: 'note-1' },
    sourceLabel: 'Notiz vom 10.07.2031, 14:32',
  };
  const { rerender } = render(
    <TaskBoard
      csrfToken="csrf"
      eventId="event-wedding"
      today={today}
      createFrom={{ id: 1, ...request }}
      onCreated={onCreated}
      onOpenSource={onOpenSource}
    />,
  );
  // The prefilled form names the source; the date waits for a choice.
  expect(await screen.findByLabelText('Titel')).toHaveProperty(
    'value',
    'Rückruf zur Abholung',
  );
  expect(screen.getByLabelText('Fällig am')).toHaveProperty('value', '');
  expect(screen.getByText('Quelle: Notiz vom 10.07.2031, 14:32')).toBeTruthy();
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByLabelText('Titel')),
  );
  // Cancelling leaves nothing behind.
  fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
  expect(screen.queryByLabelText('Titel')).toBeNull();
  expect(calls.filter((call) => call.method === 'POST')).toHaveLength(0);
  // A second deliberate request reopens the prefilled form.
  rerender(
    <TaskBoard
      csrfToken="csrf"
      eventId="event-wedding"
      today={today}
      createFrom={{ id: 2, ...request }}
      onCreated={onCreated}
      onOpenSource={onOpenSource}
    />,
  );
  expect(screen.getByLabelText('Titel')).toHaveProperty(
    'value',
    'Rückruf zur Abholung',
  );
  fireEvent.change(screen.getByLabelText('Fällig am'), {
    target: { value: '2031-07-12' },
  });
  const submit = screen.getByRole('button', { name: 'Aufgabe anlegen' });
  // A double click saves once.
  fireEvent.click(submit);
  fireEvent.click(submit);
  await screen.findByText('Aufgabe angelegt.');
  expect(calls.filter((call) => call.method === 'POST')).toHaveLength(1);
  expect(calls.find((call) => call.method === 'POST')!.body).toMatchObject({
    title: 'Rückruf zur Abholung',
    eventId: 'event-wedding',
    dueDate: '2031-07-12',
    source: { kind: 'note', id: 'note-1' },
  });
  expect(onCreated).toHaveBeenCalledOnce();
  expect(onCreated.mock.calls[0]![0].task?.source).toEqual({
    kind: 'note',
    id: 'note-1',
  });
  // The saved row links back to its note through the row menu (Nr. 45).
  await openRowMenu('Rückruf zur Abholung');
  fireEvent.click(
    screen.getByRole('button', { name: 'Zur Quelle: Rückruf zur Abholung' }),
  );
  expect(onOpenSource).toHaveBeenCalledWith({ kind: 'note', id: 'note-1' });
});

test('a refused save keeps the input and says so', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) =>
      options?.method === 'POST'
        ? new Response(JSON.stringify({ error: 'forbidden' }), { status: 403 })
        : Response.json([]),
    ),
  );
  render(
    <TaskBoard
      csrfToken="csrf"
      eventId="event-wedding"
      today={today}
      createFrom={{
        id: 1,
        title: 'Rückruf zur Abholung',
        source: { kind: 'note', id: 'note-1' },
        sourceLabel: 'Notiz vom 10.07.2031, 14:32',
      }}
    />,
  );
  await screen.findByLabelText('Titel');
  fireEvent.change(screen.getByLabelText('Fällig am'), {
    target: { value: '2031-07-12' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Aufgabe anlegen' }));
  await screen.findByText(
    'Speichern fehlgeschlagen. Deine Eingabe bleibt erhalten.',
  );
  expect(screen.getByLabelText('Titel')).toHaveProperty(
    'value',
    'Rückruf zur Abholung',
  );
  expect(screen.getByLabelText('Fällig am')).toHaveProperty(
    'value',
    '2031-07-12',
  );
});

test('the row menu links a sourced task to its event', async () => {
  api([
    task('src', {
      title: 'Rückruf zur Abholung',
      eventId: 'event-fair',
      eventName: 'Fictional fair',
      eventDate: '2031-07-19',
      source: { kind: 'note', id: 'note-9' },
    }),
  ]);
  render(<TaskBoard csrfToken="csrf" today={today} />);
  await screen.findByText('Rückruf zur Abholung');
  // Nr. 45: the source link sits in the row's menu, not beside it.
  await openRowMenu('Rückruf zur Abholung');
  const link = screen.getByRole('link', {
    name: 'Zur Quelle: Rückruf zur Abholung',
  });
  expect(link).toHaveProperty('hash', '#event-event-fair');
});
