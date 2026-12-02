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
} from '../../apps/admin/src/Tasks.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const today = '2031-07-10';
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
  expect(
    within(screen.getByRole('region', { name: 'Heute 1' })).getByText(
      'Ohne Event',
    ),
  ).toBeTruthy();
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
    ['overdue', ['Auf Anfrage antworten']],
    ['today', []],
    ['week', ['Zubehör packen']],
  ] as const) {
    fireEvent.change(screen.getByLabelText('Fällig'), {
      target: { value: due },
    });
    if (expected.length) expect(titles()).toEqual(expected);
    else
      expect(
        screen.getByText('Keine Aufgaben für diese Auswahl.'),
      ).toBeTruthy();
  }
  fireEvent.change(screen.getByLabelText('Fällig'), {
    target: { value: 'all' },
  });
  fireEvent.change(screen.getByLabelText('Suche'), {
    target: { value: 'fictional A' },
  });
  expect(titles()).toEqual(['Anrufen']);
  fireEvent.change(screen.getByLabelText('Suche'), { target: { value: '' } });
  fireEvent.change(screen.getByLabelText('Status'), {
    target: { value: 'all' },
  });
  await screen.findByText('Erledigtes');
  expect(calls.map((call) => call.url)).toEqual(
    expect.arrayContaining([
      '/api/v1/tasks?status=all',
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
      'Aufgaben zu einem Event legst du im Event unter „Aufgaben“ an.',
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
  fireEvent.click(
    await screen.findByRole('button', {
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
  fireEvent.change(screen.getByLabelText('Status'), {
    target: { value: 'dismissed' },
  });
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Wieder öffnen: Auf Anfrage antworten',
    }),
  );
  expect(
    await screen.findByText('Wieder offen: Auf Anfrage antworten.'),
  ).toBeTruthy();
  // A stale task and a failed save are said plainly.
  fireEvent.change(screen.getByLabelText('Status'), {
    target: { value: 'open' },
  });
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
