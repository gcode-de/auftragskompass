import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { EventNotes } from '../../apps/admin/src/EventNotes.js';
import { hasUnsavedChanges } from '../../apps/admin/src/unsaved-changes.js';

// QW3: the rich editor is covered by its own tests; here a plain field stands
// in for it so the list, the writes and their failures stay in focus.
vi.mock('../../apps/admin/src/MailBodyEditor.js', () => ({
  MailBodyEditor: (props: {
    label: string;
    value: string;
    disabled?: boolean;
    replaceKey?: number;
    onChange: (value: string) => void;
  }) => (
    <textarea
      key={props.replaceKey}
      aria-label={props.label}
      defaultValue={props.value}
      disabled={props.disabled}
      onChange={(event) => props.onChange(event.currentTarget.value)}
    />
  ),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const older = {
  id: 'note-old',
  bodyHtml: '<p>Ältere <strong>Notiz</strong></p>',
  createdAt: '2026-11-20T09:00:00Z',
  author: null,
};
const newer = {
  id: 'note-new',
  bodyHtml: '<p>Neue Notiz</p>',
  createdAt: '2026-11-25T10:00:00Z',
  author: 'notes.owner@example.invalid',
};

function server(initial: unknown[]) {
  let notes = [...initial];
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'POST') {
      const { bodyHtml } = JSON.parse(String(options.body)) as {
        bodyHtml: string;
      };
      if (bodyHtml.includes('zu lang'))
        return Response.json({ error: 'invalid_note' }, { status: 400 });
      notes = [{ ...newer, bodyHtml }, ...notes];
      return Response.json(notes, { status: 201 });
    }
    if (options?.method === 'PUT') {
      const { bodyHtml } = JSON.parse(String(options.body)) as {
        bodyHtml: string;
      };
      notes = notes.map((note) =>
        url.endsWith((note as { id: string }).id)
          ? { ...(note as object), bodyHtml, updatedAt: '2026-11-26T09:00:00Z' }
          : note,
      );
      return Response.json(notes);
    }
    if (options?.method === 'DELETE') {
      notes = notes.filter(
        (note) => !url.endsWith((note as { id: string }).id),
      );
      return Response.json(notes);
    }
    return Response.json(notes);
  });
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

test('notes list newest first, a note is added and the composer empties', async () => {
  const fetcher = server([older]);
  render(<EventNotes eventId="event-1" csrfToken="csrf" />);
  const region = screen.getByRole('region', { name: 'Notizen' });
  expect(await within(region).findByText('Notiz')).toBeTruthy();
  expect(within(region).getByText('Übernommen')).toBeTruthy();

  const draft = screen.getByLabelText('Neue Notiz');
  expect(draft.getAttribute('rows')).toBe('1');
  expect(screen.queryByRole('button', { name: 'Notiz hinzufügen' })).toBeNull();
  fireEvent.focus(draft);
  expect(draft.getAttribute('rows')).toBe('4');
  const add = screen.getByRole('button', { name: 'Änderungen speichern' });
  expect(add).toHaveProperty('disabled', true);
  fireEvent.change(screen.getByLabelText('Neue Notiz'), {
    target: { value: 'Kunde ruft zurück' + String.fromCharCode(10) + '<b>&' },
  });
  expect(hasUnsavedChanges()).toBe(true);
  fireEvent.click(add);
  await screen.findByText('Notiz hinzugefügt.');
  expect(fetcher).toHaveBeenCalledWith(
    '/api/v1/events/event-1/notes',
    expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ 'x-csrf-token': 'csrf' }),
      body: JSON.stringify({
        bodyHtml: '<p>Kunde ruft zurück<br>&lt;b&gt;&amp;</p>',
      }),
    }),
  );
  const items = within(region).getAllByRole('listitem');
  expect(items[0]!.textContent).toContain('Kunde ruft zurück');
  expect(items[0]!.textContent).toContain('notes.owner@example.invalid');
  expect(draft).toHaveProperty('value', '');
  expect(draft.getAttribute('rows')).toBe('1');
  expect(hasUnsavedChanges()).toBe(false);
});

test('an older note is edited in place and cancelling keeps it', async () => {
  const fetcher = server([newer, older]);
  render(<EventNotes eventId="event-1" csrfToken="csrf" />);
  const [, editOlder] = await screen.findAllByRole('button', {
    name: /^Bearbeiten: Notiz vom /,
  });
  fireEvent.click(editOlder!);
  const field = screen.getByLabelText(
    'Notiz bearbeiten',
  ) as HTMLTextAreaElement;
  expect(field.value).toBe(older.bodyHtml);
  fireEvent.change(field, { target: { value: '<p>Neu formuliert</p>' } });
  expect(hasUnsavedChanges()).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
  expect(screen.queryByLabelText('Notiz bearbeiten')).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(1);
  fireEvent.click(
    screen.getAllByRole('button', { name: /^Bearbeiten: Notiz vom / })[1]!,
  );
  fireEvent.change(screen.getByLabelText('Notiz bearbeiten'), {
    target: { value: '<p>Neu formuliert</p>' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Notiz gespeichert.');
  expect(fetcher).toHaveBeenCalledWith(
    '/api/v1/events/event-1/notes/note-old',
    expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ bodyHtml: '<p>Neu formuliert</p>' }),
    }),
  );
  const items = screen.getAllByRole('listitem');
  expect(items[1]!.textContent).toContain('Neu formuliert');
  expect(items[1]!.textContent).toContain('bearbeitet');
  expect(screen.queryByLabelText('Notiz bearbeiten')).toBeNull();
});

test('deleting asks first and a refused or failed write keeps the draft', async () => {
  const fetcher = server([newer, older]);
  const confirm = vi.fn(() => false);
  vi.stubGlobal('confirm', confirm);
  render(<EventNotes eventId="event-1" csrfToken="csrf" />);
  const [remove] = await screen.findAllByRole('button', {
    name: /^Event-Notiz löschen: Notiz vom /,
  });
  fireEvent.click(remove!);
  expect(confirm).toHaveBeenCalledOnce();
  expect(fetcher).toHaveBeenCalledTimes(1);
  confirm.mockReturnValue(true);
  fireEvent.click(
    screen.getAllByRole('button', { name: /^Event-Notiz löschen:/ })[0]!,
  );
  await screen.findByText('Notiz gelöscht.');
  expect(fetcher).toHaveBeenCalledWith(
    '/api/v1/events/event-1/notes/note-new',
    expect.objectContaining({ method: 'DELETE' }),
  );
  expect(screen.getAllByRole('listitem')).toHaveLength(1);

  fireEvent.focus(screen.getByLabelText('Neue Notiz'));
  fireEvent.change(screen.getByLabelText('Neue Notiz'), {
    target: { value: 'zu lang' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Die Notiz ist zu lang.');
  expect(
    (screen.getByLabelText('Neue Notiz') as HTMLTextAreaElement).value,
  ).toBe('zu lang');

  fetcher.mockRejectedValueOnce(new Error('offline'));
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText(/Verbindung fehlgeschlagen/);
  fetcher.mockResolvedValueOnce(new Response('', { status: 500 }));
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText(/konnte nicht gespeichert werden/);
});

test('an empty list says so and a failed load offers a retry', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(new Response('', { status: 503 }))
    .mockResolvedValueOnce(Response.json([]));
  vi.stubGlobal('fetch', fetcher);
  render(<EventNotes eventId="event-1" csrfToken="csrf" />);
  expect(screen.getByText('Notizen werden geladen …')).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: 'Erneut laden' }));
  expect(await screen.findByText('Noch keine Notizen.')).toBeTruthy();
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
});

// DESIGN-58 (Nr. 23): "Als Aufgabe" hands a prefilled request to the task
// board; a created task links back with "Zur Aufgabe".
test('a note hands a prefilled task request and links back after creation', async () => {
  server([newer, older]);
  const onCreateTask = vi.fn();
  const onOpenTask = vi.fn();
  render(
    <EventNotes
      eventId="event-1"
      csrfToken="csrf"
      onCreateTask={onCreateTask}
      taskLinks={{ 'note-new': 'task-1' }}
      onOpenTask={onOpenTask}
    />,
  );
  const taskButtons = await screen.findAllByRole('button', {
    name: /^Als Aufgabe: Notiz vom /,
  });
  expect(taskButtons).toHaveLength(2);
  // Newest first: the request names note and short title, never a guess.
  fireEvent.click(taskButtons[0]!);
  expect(onCreateTask).toHaveBeenCalledWith({
    title: 'Neue Notiz',
    source: { kind: 'note', id: 'note-new' },
    sourceLabel: expect.stringMatching(/^Notiz vom /),
  });
  // Markup becomes a plain excerpt of the note.
  fireEvent.click(taskButtons[1]!);
  expect(onCreateTask).toHaveBeenLastCalledWith(
    expect.objectContaining({
      title: 'Ältere Notiz',
      source: { kind: 'note', id: 'note-old' },
    }),
  );
  // Only the note with a created task offers the way back.
  const back = screen.getByRole('button', {
    name: /^Zur Aufgabe: Notiz vom /,
  });
  fireEvent.click(back);
  expect(onOpenTask).toHaveBeenCalledWith('task-1');
  expect(onOpenTask).toHaveBeenCalledOnce();
});

test('a long note keeps its task title short', async () => {
  server([
    {
      id: 'note-long',
      bodyHtml: '<p>' + 'W'.repeat(250) + '</p>',
      createdAt: '2026-11-26T10:00:00Z',
      author: null,
    },
  ]);
  const onCreateTask = vi.fn();
  render(
    <EventNotes
      eventId="event-1"
      csrfToken="csrf"
      onCreateTask={onCreateTask}
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: /^Als Aufgabe: Notiz vom / }),
  );
  const request = onCreateTask.mock.calls[0]![0] as { title: string };
  expect(request.title).toHaveLength(200);
  expect(request.title.endsWith('…')).toBe(true);
});

test('without a task board the notes stay plain', async () => {
  server([newer]);
  render(<EventNotes eventId="event-1" csrfToken="csrf" />);
  await screen.findByText('Neue Notiz');
  expect(screen.queryByRole('button', { name: /^Als Aufgabe: / })).toBeNull();
  expect(screen.queryByRole('button', { name: /^Zur Aufgabe: / })).toBeNull();
});

test('saving an existing note leaves a new draft marked open', async () => {
  let complete!: (response: Response) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) =>
      options?.method === 'PUT'
        ? new Promise<Response>((resolve) => {
            complete = resolve;
          })
        : Response.json([older]),
    ),
  );
  render(<EventNotes eventId="event-1" csrfToken="csrf" />);
  fireEvent.change(screen.getByLabelText('Neue Notiz'), {
    target: { value: 'Unsubmitted' },
  });
  fireEvent.click(
    await screen.findByRole('button', { name: /Bearbeiten: Notiz/ }),
  );
  const editor = screen
    .getByLabelText('Notiz bearbeiten')
    .closest('.event-note-composer') as HTMLElement;
  fireEvent.click(
    within(editor).getByRole('button', { name: 'Änderungen speichern' }),
  );
  expect(within(editor).getByText('Wird gespeichert')).toBeTruthy();
  const composer = screen.getByLabelText('Neue Notiz').closest('form')!;
  expect(within(composer).getByText('Noch offen')).toBeTruthy();
  complete(Response.json([older]));
  await waitFor(() =>
    expect(screen.queryByLabelText('Notiz bearbeiten')).toBeNull(),
  );
  expect(
    (screen.getByLabelText('Neue Notiz') as HTMLTextAreaElement).value,
  ).toBe('Unsubmitted');
});
