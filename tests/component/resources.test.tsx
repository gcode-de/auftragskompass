import { hasUnsavedChanges } from '../../apps/admin/src/unsaved-changes.js';
import { afterEach, expect, test, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ResourcePanel } from '../../apps/admin/src/ResourcePanel.js';
const summaryText = (value: string) => (_: string, element: Element | null) =>
  element?.classList.contains('resource-summary') === true &&
  element.textContent?.replace(/\s+/g, ' ').trim() === value;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});
const row = {
  id: 'synthetic',
  version: 1,
  name: 'Synthetic box',
  code: 'SYN-1',
  category: 'Fotobox',
  description: 'Fictional',
  quantity: 1,
  beforeDays: 2,
  afterDays: 2,
  position: 0,
  state: 'active',
  blocked: false,
};
const spare = {
  ...row,
  id: 'synthetic-spare',
  version: 2,
  name: 'Synthetic spare',
  code: 'SYN-2',
  category: 'Zubehör',
  quantity: 2,
  position: 1,
  state: 'inactive',
};
const retired = {
  ...row,
  id: 'synthetic-retired',
  version: 4,
  name: 'Synthetic retired',
  code: 'SYN-3',
  quantity: 3,
  position: 2,
  state: 'archived',
  blocked: true,
};
function listFetcher(rows: (typeof row)[] = [row]) {
  return vi.fn(async (_url: string, options?: RequestInit) =>
    Response.json(options ? rows[0] : rows),
  );
}
async function openCreate() {
  fireEvent.click(screen.getByRole('button', { name: 'Ressource anlegen' }));
  return screen.findByRole('dialog', { name: 'Ressource anlegen' });
}
function openRecord(id: string) {
  act(() => {
    window.history.replaceState(null, '', '/#resource-' + id);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
  return screen.findByRole('region', { name: 'Ressourcen-Akte' });
}
function closeRecord() {
  fireEvent.click(
    screen.getByRole('button', { name: 'Ressourcen – Akte schließen' }),
  );
}
function submitSave(dialog: HTMLElement) {
  fireEvent.submit(
    within(dialog)
      .getByRole('button', { name: 'Ressource speichern' })
      .closest('form')!,
  );
}
function mutations(fetcher: ReturnType<typeof listFetcher>) {
  return fetcher.mock.calls.filter(([, options]) => Boolean(options));
}

test('the resource page starts with the compact toolbar and the list, without an exposed editor', async () => {
  const list = listFetcher([row, spare, retired]);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) =>
      String(url) === '/api/v1/resource-blocks'
        ? Response.json({ timeZone: 'Europe/Berlin', units: [], blocks: [] })
        : list(url, options),
    ),
  );
  render(<ResourcePanel csrfToken="csrf" />);
  const resources = screen.getByRole('region', { name: 'Ressourcen' });
  await within(resources).findByText(
    summaryText('Synthetic box – 1 Stück – Fotobox – Aktiv'),
  );
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByLabelText('Bezeichnung')).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Ressource speichern' }),
  ).toBeNull();
  const search = screen.getByLabelText('Ressourcen suchen');
  // DESIGN-110: search and categories stand in view beside the folded rest.
  expect(search.closest('.resource-filter-column')).toBeTruthy();
  expect(
    screen
      .getByRole('button', { name: 'Ressource anlegen' })
      .closest('.section-heading'),
  ).toBeTruthy();
  expect(
    screen.getByText('Synthetic box').closest('.resource-results'),
  ).toBeTruthy();
  expect(search.closest('form')).toBeNull();
  // RES-BKP-02: Bookitup's filter lists and the archive checkbox.
  expect(screen.getByRole('group', { name: 'Typ' })).toBeTruthy();
  expect(screen.getByRole('group', { name: /^Kategorie/ })).toBeTruthy();
  expect(screen.getByLabelText('Archivierte anzeigen')).toBeTruthy();
  expect(
    screen
      .getByRole('button', { name: 'Ressource anlegen' })
      .getAttribute('title'),
  ).toBe('Ressource anlegen');
  expect(
    screen.queryByRole('button', { name: 'Ressourcen aktualisieren' }),
  ).toBeNull();
  // RES-REC-01: the whole row opens the record; the name is its one link
  // and there is no second edit path beside it.
  expect(screen.getByText('Synthetic box').tagName).toBe('STRONG');
  const item = screen.getByText('Synthetic box').closest('li')!;
  expect(
    within(item)
      .getAllByRole('link')
      .map((link) => [link.textContent, link.getAttribute('href')]),
  ).toEqual([['Synthetic box', '#resource-synthetic']]);
  expect(within(item).queryAllByRole('button')).toEqual([]);
  expect(
    screen.getByText(
      summaryText('Synthetic spare – 2 Stück – Zubehör – Inaktiv'),
    ),
  ).toBeTruthy();
  // Archived ones wait behind "Archivierte anzeigen" (RES-BKP-02).
  expect(screen.queryByText(/Synthetic retired/)).toBeNull();
  fireEvent.click(screen.getByLabelText('Archivierte anzeigen'));
  expect(
    screen.getByText(
      summaryText(
        'Synthetic retired – 3 Stück – Fotobox – Archiviert – Gesperrt',
      ),
    ),
  ).toBeTruthy();
  expect(screen.getByRole('region', { name: 'Ressourcen' })).toBeTruthy();
  // The unchanged block management stays reachable below the list, but only as
  // a deliberate disclosure: the region and its label exist, while the form,
  // its primary action and the overview are not mounted before the opening.
  const blocks = screen.getByRole('region', {
    name: 'Zeitweise Ressourcensperren',
  });
  expect(blocks).toBeTruthy();
  await within(blocks).findByText(/^Sperrverwaltung öffnen$/);
  expect(within(blocks).queryByLabelText('Sperrgrund')).toBeNull();
  expect(
    within(blocks).queryByRole('button', { name: 'Zeitraum sperren' }),
  ).toBeNull();
  expect(
    within(blocks).queryByRole('button', { name: 'Sperren aktualisieren' }),
  ).toBeNull();
});

test('mobile filters disclose without losing selected criteria', async () => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
  vi.stubGlobal('fetch', listFetcher([row, spare]));
  render(<ResourcePanel csrfToken="csrf" />);
  await screen.findByText(
    summaryText('Synthetic box – 1 Stück – Fotobox – Aktiv'),
  );
  const toggle = screen.getByRole('button', {
    name: 'Filter, aktive Kriterien: 0',
  });
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(
    document.getElementById(toggle.getAttribute('aria-controls')!)?.hidden,
  ).toBe(true);
  fireEvent.click(toggle);
  fireEvent.change(screen.getByLabelText('Ressourcen suchen'), {
    target: { value: 'spare' },
  });
  expect(screen.queryByText('Synthetic box')).toBeNull();
  expect(screen.getByText('Synthetic spare')).toBeTruthy();
  // The search shows itself; the count names only what is folded away.
  expect(toggle.getAttribute('aria-label')).toBe('Filter, aktive Kriterien: 0');
  fireEvent.click(screen.getByLabelText('Archivierte anzeigen'));
  expect(toggle.getAttribute('aria-label')).toBe('Filter, aktive Kriterien: 1');
  fireEvent.click(toggle);
  expect(
    document.getElementById(toggle.getAttribute('aria-controls')!)?.hidden,
  ).toBe(true);
  fireEvent.click(toggle);
  expect(
    (screen.getByLabelText('Ressourcen suchen') as HTMLInputElement).value,
  ).toBe('spare');
});
test('resource filters preserve keyboard focus across viewport changes', async () => {
  let listener = () => {};
  const media = {
    matches: true,
    addEventListener: vi.fn((_name: string, callback: () => void) => {
      listener = callback;
    }),
    removeEventListener: vi.fn(),
  };
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => media),
  );
  vi.stubGlobal('fetch', listFetcher());
  render(<ResourcePanel csrfToken="csrf" />);
  await screen.findByText(
    summaryText('Synthetic box – 1 Stück – Fotobox – Aktiv'),
  );
  const archived = screen.getByLabelText('Archivierte anzeigen');
  archived.focus();
  act(() => {
    media.matches = false;
    listener();
  });
  const toggle = screen.getByRole('button', {
    name: 'Filter, aktive Kriterien: 0',
  });
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  expect(document.activeElement).toBe(archived);
  toggle.focus();
  act(() => {
    media.matches = true;
    listener();
  });
  await waitFor(() => expect(document.activeElement).toBe(archived));
});
test('the plus action opens an accessible dialog with focus, focus trap, cancel and Escape return', async () => {
  vi.stubGlobal('fetch', listFetcher());
  render(<ResourcePanel csrfToken="csrf" />);
  await screen.findByText(
    summaryText('Synthetic box – 1 Stück – Fotobox – Aktiv'),
  );
  const create = screen.getByRole('button', { name: 'Ressource anlegen' });
  create.focus();
  const dialog = await openCreate();
  expect(dialog.tagName).toBe('DIALOG');
  const labelledBy = dialog.getAttribute('aria-labelledby')!;
  expect(document.getElementById(labelledBy)?.textContent).toBe(
    'Ressource anlegen',
  );
  expect(screen.getByLabelText('Bezeichnung')).toBe(document.activeElement);
  const close = within(dialog).getByRole('button', {
    name: 'Dialog schließen',
  });
  expect(close.getAttribute('title')).toBe('Dialog schließen');
  const save = within(dialog).getByRole('button', {
    name: 'Ressource speichern',
  });
  // A native modal dialog keeps the focus inside on its own.
  expect(dialog.hasAttribute('open')).toBe(true);
  expect(close).toBeTruthy();
  expect(save).toBeTruthy();
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Ressource abbrechen' }),
  );
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(create).toBe(document.activeElement);
  expect(screen.queryByLabelText('Bezeichnung')).toBeNull();
  const second = await openCreate();
  fireEvent.keyDown(second, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(create).toBe(document.activeElement);
});

test('creating asks only name, type and category and opens the new record', async () => {
  const saved: { url: string; body: Record<string, unknown> }[] = [];
  let rows = [row];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (url === '/api/v1/resources' && options) {
        const body = JSON.parse(String(options.body)) as Record<
          string,
          unknown
        >;
        saved.push({ url, body });
        const created = {
          ...row,
          ...body,
          id: 'synthetic-new',
          code: 'SYNTHETIC-NEW-BOX',
        };
        rows = [...rows, created];
        return Response.json(created, { status: 201 });
      }
      if (url === '/api/v1/resources') return Response.json(rows);
      return Response.json([]);
    }),
  );
  render(<ResourcePanel csrfToken="csrf" />);
  await screen.findByText(
    summaryText('Synthetic box – 1 Stück – Fotobox – Aktiv'),
  );
  const dialog = await openCreate();
  expect(
    Array.from(dialog.querySelectorAll('input, select, textarea')).map(
      (control) => (control as HTMLInputElement).name,
    ),
  ).toEqual(['name', 'kind', 'category']);
  const name = within(dialog).getByLabelText('Bezeichnung') as HTMLInputElement;
  expect(name.maxLength).toBe(120);
  expect(
    (within(dialog).getByLabelText('Kategorie') as HTMLInputElement).maxLength,
  ).toBe(120);
  expect(within(dialog).getByText(/Wird automatisch angelegt/)).toBeTruthy();
  fireEvent.change(name, { target: { value: ' Synthetic new box ' } });
  fireEvent.change(within(dialog).getByLabelText('Kategorie'), {
    target: { value: 'Fotobox' },
  });
  submitSave(dialog);
  const record = await screen.findByRole('region', {
    name: 'Ressourcen-Akte',
  });
  expect(saved).toEqual([
    {
      url: '/api/v1/resources',
      body: {
        name: 'Synthetic new box',
        category: 'Fotobox',
        kind: 'item',
        description: '',
        quantity: 1,
        // RES-DAY-01: one day before and after is the default.
        beforeDays: 1,
        afterDays: 1,
        position: 0,
        state: 'active',
        blocked: false,
      },
    },
  ]);
  expect(window.location.hash).toBe('#resource-synthetic-new');
  expect(screen.queryByRole('dialog')).toBeNull();
  // The server's derived code is there to change in the record.
  expect(
    (within(record).getByLabelText('Interner Code') as HTMLInputElement).value,
  ).toBe('SYNTHETIC-NEW-BOX');
  closeRecord();
  expect(screen.getByText('Ressource angelegt.')).toBeTruthy();
});

test('an untouched dialog is not dirty and a changed draft needs an explicit discard confirmation', async () => {
  vi.stubGlobal('fetch', listFetcher());
  const confirm = vi.fn(() => false);
  vi.stubGlobal('confirm', confirm);
  render(<ResourcePanel csrfToken="csrf" />);
  await screen.findByText(
    summaryText('Synthetic box – 1 Stück – Fotobox – Aktiv'),
  );
  let dialog = await openCreate();
  expect(hasUnsavedChanges()).toBe(false);
  fireEvent.change(within(dialog).getByLabelText('Bezeichnung'), {
    target: { value: 'Fictional unsaved box' },
  });
  expect(hasUnsavedChanges()).toBe(true);
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Ressource abbrechen' }),
  );
  expect(confirm).toHaveBeenCalledWith(
    'Ungespeicherte Eingaben verwerfen und den Ressourcendialog schließen?',
  );
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect((screen.getByLabelText('Bezeichnung') as HTMLInputElement).value).toBe(
    'Fictional unsaved box',
  );
  confirm.mockReturnValue(true);
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(hasUnsavedChanges()).toBe(false);
  dialog = await openCreate();
  expect(
    (within(dialog).getByLabelText('Bezeichnung') as HTMLInputElement).value,
  ).toBe('');
  fireEvent.keyDown(dialog, { key: 'Escape' });
});

test('a double submit sends exactly one mutation and holds the dialog open while saving', async () => {
  let finish: (response: Response) => void = () => {};
  let created: typeof row | null = null;
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) =>
    options
      ? new Promise<Response>((resolve) => {
          finish = resolve;
        })
      : Response.json(created ? [row, created] : [row]),
  );
  vi.stubGlobal('fetch', fetcher);
  render(<ResourcePanel csrfToken="csrf" />);
  await screen.findByText(
    summaryText('Synthetic box – 1 Stück – Fotobox – Aktiv'),
  );
  const dialog = await openCreate();
  fireEvent.change(within(dialog).getByLabelText('Bezeichnung'), {
    target: { value: 'Synthetic pending box' },
  });
  fireEvent.change(within(dialog).getByLabelText('Kategorie'), {
    target: { value: 'Fotobox' },
  });
  const form = within(dialog)
    .getByRole('button', { name: 'Ressource speichern' })
    .closest('form')!;
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(dialog.getAttribute('aria-busy')).toBe('true');
  expect(document.activeElement).toBe(dialog);
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Dialog schließen' }),
  );
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(fetcher.mock.calls.filter(([, options]) => options)).toHaveLength(1);
  created = { ...row, id: 'pending', name: 'Synthetic pending box' };
  await act(async () => finish(Response.json(created)));
  await screen.findByRole('region', { name: 'Ressourcen-Akte' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(fetcher.mock.calls.filter(([, options]) => options)).toHaveLength(1);
});

test('keeps entered values after refused and failed creation', async () => {
  let refuse = true;
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (!options) return Response.json([row]);
    if (!refuse) throw Error('offline');
    refuse = false;
    return Response.json({ error: 'invalid' }, { status: 400 });
  });
  vi.stubGlobal('fetch', fetcher);
  render(<ResourcePanel csrfToken="csrf" />);
  await screen.findByText(
    summaryText('Synthetic box – 1 Stück – Fotobox – Aktiv'),
  );
  const dialog = await openCreate();
  fireEvent.change(within(dialog).getByLabelText('Bezeichnung'), {
    target: { value: 'Synthetic draft box' },
  });
  fireEvent.change(within(dialog).getByLabelText('Kategorie'), {
    target: { value: 'Fotobox' },
  });
  for (const text of [/Anlegen fehlgeschlagen/, /Verbindung fehlgeschlagen/]) {
    submitSave(dialog);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(text);
    await waitFor(() => expect(document.activeElement).toBe(alert));
  }
  expect((screen.getByLabelText('Bezeichnung') as HTMLInputElement).value).toBe(
    'Synthetic draft box',
  );
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(mutations(fetcher)).toHaveLength(2);
});

test('reports a saved resource honestly when the following list load fails and retries with GET only', async () => {
  let listCalls = 0;
  let failList = false;
  let saved = false;
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (options) {
      saved = true;
      return Response.json({
        ...row,
        id: 'synthetic-saved',
        name: 'Synthetic saved box',
      });
    }
    listCalls += 1;
    if (failList && listCalls > 1) throw Error('offline');
    return Response.json(
      saved
        ? [row, { ...row, id: 'synthetic-saved', name: 'Synthetic saved box' }]
        : [row],
    );
  });
  vi.stubGlobal('fetch', fetcher);
  render(<ResourcePanel csrfToken="csrf" />);
  await screen.findByText(
    summaryText('Synthetic box – 1 Stück – Fotobox – Aktiv'),
  );
  failList = true;
  const dialog = await openCreate();
  fireEvent.change(within(dialog).getByLabelText('Bezeichnung'), {
    target: { value: 'Synthetic saved box' },
  });
  fireEvent.change(within(dialog).getByLabelText('Kategorie'), {
    target: { value: 'Fotobox' },
  });
  submitSave(dialog);
  await screen.findByRole('region', { name: 'Ressourcen-Akte' });
  closeRecord();
  await screen.findByText(
    'Ressource gespeichert, die Liste konnte nicht neu geladen werden.',
  );
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(mutations(fetcher)).toHaveLength(1);
  expect(screen.getByText('Ressource angelegt.')).toBeTruthy();
  // A failing retry keeps the warning and still sends no second mutation.
  await act(async () => {
    fireEvent.click(
      screen.getByRole('button', { name: 'Ressourcen erneut laden' }),
    );
  });
  expect(
    screen.getByText(
      'Ressource gespeichert, die Liste konnte nicht neu geladen werden.',
    ),
  ).toBeTruthy();
  expect(mutations(fetcher)).toHaveLength(1);
  failList = false;
  fireEvent.click(
    screen.getByRole('button', { name: 'Ressourcen erneut laden' }),
  );
  // CI-FLAKE-02: the confirmed save already shows the new row, so wait for
  // the reload itself - the warning going away - not for the row.
  await waitFor(() =>
    expect(
      screen.queryByText(
        'Ressource gespeichert, die Liste konnte nicht neu geladen werden.',
      ),
    ).toBeNull(),
  );
  expect(
    screen.getByText(
      summaryText('Synthetic saved box – 1 Stück – Fotobox – Aktiv'),
    ),
  ).toBeTruthy();
  expect(mutations(fetcher)).toHaveLength(1);
  expect(
    screen.queryByRole('button', { name: 'Ressourcen erneut laden' }),
  ).toBeNull();
});

test('filters by name, code, category and state and keeps the filter state while editing and saving', async () => {
  let rows: (typeof row)[] = [row, spare, retired];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (!options) return Response.json(rows);
      const body = JSON.parse(String(options.body)) as Partial<typeof row>;
      const id = url.split('/').pop();
      rows = rows.map((entry) =>
        entry.id === id
          ? { ...entry, ...body, id: entry.id, version: entry.version + 1 }
          : entry,
      );
      return Response.json(rows.find((entry) => entry.id === id));
    }),
  );
  render(<ResourcePanel csrfToken="csrf" />);
  await screen.findByText(
    summaryText('Synthetic box – 1 Stück – Fotobox – Aktiv'),
  );
  const search = screen.getByLabelText('Ressourcen suchen') as HTMLInputElement;
  // RES-BKP-02: Typ and Kategorie are Bookitup's lists; archived resources
  // only show with "Archivierte anzeigen".
  const categories = screen.getByRole('group', { name: /^Kategorie/ });
  const archived = screen.getByLabelText(
    'Archivierte anzeigen',
  ) as HTMLInputElement;
  expect(archived.checked).toBe(false);
  expect(
    within(categories)
      .getAllByRole('button')
      .map((button) => button.textContent),
  ).toEqual(['Alle 2', 'Fotobox 1', 'Zubehör 1']);
  expect(
    screen
      .getByRole('link', { name: 'Kategorien bearbeiten' })
      .getAttribute('href'),
  ).toBe('#settings-resources');
  expect(screen.queryByText(/Synthetic retired/)).toBeNull();
  fireEvent.change(search, { target: { value: 'SPARE' } });
  expect(screen.queryByText('Synthetic box')).toBeNull();
  expect(
    screen.getByText(
      summaryText('Synthetic spare – 2 Stück – Zubehör – Inaktiv'),
    ),
  ).toBeTruthy();
  fireEvent.change(search, { target: { value: 'syn-1' } });
  expect(
    screen.getByText(summaryText('Synthetic box – 1 Stück – Fotobox – Aktiv')),
  ).toBeTruthy();
  expect(screen.queryByText(/Synthetic spare/)).toBeNull();
  fireEvent.change(search, { target: { value: 'zubehör' } });
  expect(
    screen.getByText(
      summaryText('Synthetic spare – 2 Stück – Zubehör – Inaktiv'),
    ),
  ).toBeTruthy();
  expect(screen.queryByText('Synthetic box')).toBeNull();
  fireEvent.change(search, { target: { value: 'retired' } });
  expect(screen.queryByText(/Synthetic retired/)).toBeNull();
  fireEvent.click(archived);
  expect(
    screen.getByText(
      summaryText(
        'Synthetic retired – 3 Stück – Fotobox – Archiviert – Gesperrt',
      ),
    ),
  ).toBeTruthy();
  await openRecord('synthetic-retired');
  closeRecord();
  expect(search.value).toBe('retired');
  expect(archived.checked).toBe(true);
  fireEvent.change(search, { target: { value: '' } });
  const fotobox = within(categories).getByRole('button', { name: /^Fotobox/ });
  fireEvent.click(fotobox);
  expect(fotobox.getAttribute('aria-pressed')).toBe('true');
  expect(
    screen.getByText(
      summaryText(
        'Synthetic retired – 3 Stück – Fotobox – Archiviert – Gesperrt',
      ),
    ),
  ).toBeTruthy();
  expect(screen.queryByText(/Synthetic spare/)).toBeNull();
  // The type list narrows as well; a second click clears it again.
  const set = within(screen.getByRole('group', { name: 'Typ' })).getByRole(
    'button',
    { name: 'Set' },
  );
  fireEvent.click(set);
  expect(screen.queryByText(/Synthetic retired/)).toBeNull();
  fireEvent.click(set);
  expect(set.getAttribute('aria-pressed')).toBe('false');
  // Renaming in the record keeps the list's filters.
  const record = await openRecord('synthetic-retired');
  const name = within(record).getByLabelText('Name');
  fireEvent.change(name, { target: { value: 'Synthetic retired renamed' } });
  fireEvent.blur(name);
  await within(record).findByRole('heading', {
    level: 2,
    name: 'Synthetic retired renamed',
  });
  closeRecord();
  expect(search.value).toBe('');
  expect(fotobox.getAttribute('aria-pressed')).toBe('true');
  expect(archived.checked).toBe(true);
  expect(
    screen.getByText(
      summaryText(
        'Synthetic retired renamed – 3 Stück – Fotobox – Archiviert – Gesperrt',
      ),
    ),
  ).toBeTruthy();
  expect(screen.queryByText(/Synthetic spare/)).toBeNull();
});

test('separates an empty inventory from a filter without matches and offers a reset', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json([])),
  );
  render(<ResourcePanel csrfToken="csrf" />);
  await screen.findByText(/Noch keine Ressourcen/);
  expect(screen.queryByText(/Keine Treffer/)).toBeNull();
  // DESIGN-110: the empty inventory offers the first step itself; no manual
  // refresh sits in the healthy list.
  fireEvent.click(
    screen.getByRole('button', { name: 'Erste Ressource anlegen' }),
  );
  expect(
    screen.getByRole('dialog', { name: 'Ressource anlegen' }),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Ressource abbrechen' }));
  expect(
    screen.queryByRole('button', { name: 'Ressourcen aktualisieren' }),
  ).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Filter zurücksetzen' }),
  ).toBeNull();
  cleanup();
  vi.stubGlobal('fetch', listFetcher([row, spare]));
  render(<ResourcePanel csrfToken="csrf" />);
  await screen.findByText(
    summaryText('Synthetic box – 1 Stück – Fotobox – Aktiv'),
  );
  fireEvent.change(screen.getByLabelText('Ressourcen suchen'), {
    target: { value: 'Synthetic missing' },
  });
  await screen.findByText(/Keine Treffer/);
  expect(screen.queryByText(/Noch keine Ressourcen/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Filter zurücksetzen' }));
  expect(
    (screen.getByLabelText('Ressourcen suchen') as HTMLInputElement).value,
  ).toBe('');
  expect(
    screen.getByText(summaryText('Synthetic box – 1 Stück – Fotobox – Aktiv')),
  ).toBeTruthy();
  expect(screen.queryByText(/Keine Treffer/)).toBeNull();
});

test('reports loading until the list is there and keeps a retry on load failures', async () => {
  let finish: (response: Response) => void = () => {};
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      url === '/api/v1/resource-categories'
        ? Promise.resolve(Response.json([]))
        : new Promise<Response>((resolve) => {
            finish = resolve;
          }),
    ),
  );
  render(<ResourcePanel csrfToken="csrf" />);
  const resources = screen.getByRole('region', { name: 'Ressourcen' });
  expect(resources.getAttribute('aria-busy')).toBe('true');
  expect(screen.getByText('Ressourcen werden geladen …')).toBeTruthy();
  await act(async () => finish(Response.json([row])));
  await screen.findByText(
    summaryText('Synthetic box – 1 Stück – Fotobox – Aktiv'),
  );
  expect(resources.getAttribute('aria-busy')).toBe('false');
  expect(screen.queryByText('Ressourcen werden geladen …')).toBeNull();
  cleanup();
  let fail = true;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      fail ? Promise.reject(Error('offline')) : Response.json([row]),
    ),
  );
  render(<ResourcePanel csrfToken="csrf" />);
  await screen.findByText('Ressourcen konnten nicht geladen werden.');
  expect(
    screen.getByRole('button', { name: 'Ressourcen aktualisieren' }),
  ).toBeTruthy();
  fail = false;
  fireEvent.click(
    screen.getByRole('button', { name: 'Ressourcen aktualisieren' }),
  );
  await screen.findByText(
    summaryText('Synthetic box – 1 Stück – Fotobox – Aktiv'),
  );
  expect(
    screen.queryByText('Ressourcen konnten nicht geladen werden.'),
  ).toBeNull();
});

test('a list that cannot be loaded permits a reload', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response(null, { status: 500 })),
  );
  render(<ResourcePanel csrfToken="csrf" />);
  await screen.findByText(/Ressourcen konnten nicht geladen/);
  fireEvent.click(
    screen.getByRole('button', { name: 'Ressourcen aktualisieren' }),
  );
  await screen.findByText(/Ressourcen konnten nicht geladen/);
});

// RES-BKP-02: Bookitup's type and the managed categories in the dialog.
test('the dialog chooses the type with its explanation and suggests the managed categories', async () => {
  let created: typeof row | null = null;
  let categoriesAnswer: () => Promise<Response> = async () =>
    Response.json([
      { id: 'c1', name: 'Hintergründe', parentId: null, version: 1, usage: 0 },
    ]);
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === '/api/v1/resource-categories') return categoriesAnswer();
    if (options) {
      created = { ...row, ...JSON.parse(String(options.body)), id: 'created' };
      return Response.json(created);
    }
    return Response.json(created ? [row, created] : [row]);
  });
  vi.stubGlobal('fetch', fetcher);
  render(<ResourcePanel csrfToken="csrf" />);
  await screen.findByText(
    summaryText('Synthetic box – 1 Stück – Fotobox – Aktiv'),
  );
  // The row names its type first.
  expect(screen.getByText('Synthetic box').closest('li')!.textContent).toMatch(
    /^Item: /,
  );
  await waitFor(() =>
    expect(
      within(screen.getByRole('group', { name: /^Kategorie/ }))
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Alle 1', 'Fotobox 1', 'Hintergründe']),
  );
  const dialog = await openCreate();
  const kind = within(dialog).getByLabelText('Typ') as HTMLSelectElement;
  expect(kind.value).toBe('item');
  expect(
    document.getElementById(kind.getAttribute('aria-describedby')!)!
      .textContent,
  ).toMatch(/einzelne Ressource/);
  fireEvent.change(kind, { target: { value: 'case' } });
  expect(
    document.getElementById(kind.getAttribute('aria-describedby')!)!
      .textContent,
  ).toMatch(/nur zusammen genutzt/);
  const category = within(dialog).getByLabelText(
    'Kategorie',
  ) as HTMLInputElement;
  expect(
    Array.from(
      document
        .getElementById(category.getAttribute('list')!)!
        .querySelectorAll('option'),
    ).map((option) => option.getAttribute('value')),
  ).toEqual(['Fotobox', 'Hintergründe']);
  fireEvent.change(within(dialog).getByLabelText('Bezeichnung'), {
    target: { value: 'Synthetic mirror' },
  });
  fireEvent.change(category, { target: { value: 'Spiegel' } });
  submitSave(dialog);
  await screen.findByRole('region', { name: 'Ressourcen-Akte' });
  const body = JSON.parse(
    String(
      fetcher.mock.calls.find(([, options]) => options?.method === 'POST')![1]!
        .body,
    ),
  );
  expect(body).toMatchObject({ kind: 'case', category: 'Spiegel' });
  // Without the category list (failure or none) the list's own ones remain.
  cleanup();
  window.history.replaceState(null, '', '/');
  created = null;
  categoriesAnswer = async () => new Response(null, { status: 500 });
  render(<ResourcePanel csrfToken="csrf" />);
  await screen.findByText(
    summaryText('Synthetic box – 1 Stück – Fotobox – Aktiv'),
  );
  expect(
    within(screen.getByRole('group', { name: /^Kategorie/ }))
      .getAllByRole('button')
      .map((button) => button.textContent),
  ).toEqual(['Alle 1', 'Fotobox 1']);
  cleanup();
  categoriesAnswer = async () => {
    throw Error('offline');
  };
  render(<ResourcePanel csrfToken="csrf" />);
  await screen.findByText(
    summaryText('Synthetic box – 1 Stück – Fotobox – Aktiv'),
  );
  expect(screen.queryByRole('alert')).toBeNull();
});

test('one card per category names the next use, and narrowing leaves an open record', async () => {
  vi.stubGlobal(
    'fetch',
    listFetcher([
      {
        ...row,
        nextUse: {
          eventId: 'event-one',
          eventName: 'Fictional party',
          date: '2031-07-12',
          confirmed: false,
        },
      } as typeof row,
      spare,
    ]),
  );
  render(<ResourcePanel csrfToken="csrf" />);
  const card = await screen.findByRole('region', { name: 'Fotobox' });
  expect(within(card).getByRole('heading', { level: 3 }).textContent).toBe(
    'Fotobox 1',
  );
  const next = within(card).getByRole('link', {
    name: '12.07.2031 Fictional party',
  });
  expect(next.getAttribute('href')).toBe('#event-event-one');
  expect(next.getAttribute('data-status')).toBe('option');
  await openRecord('synthetic');
  fireEvent.click(screen.getByRole('button', { name: 'Zubehör 1' }));
  expect(screen.queryByRole('region', { name: 'Ressourcen-Akte' })).toBeNull();
  expect(window.location.hash).toBe('#resources');
  expect(screen.getByText('Synthetic spare')).toBeTruthy();
  expect(screen.queryByText('Synthetic box')).toBeNull();
});
