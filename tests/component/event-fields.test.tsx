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
  EventCustomFields,
  EventFieldsPanel,
  refreshBuiltinFields,
} from '../../apps/admin/src/EventFields.js';
import { EventInlineEditor } from '../../apps/admin/src/EventInlineEditor.js';

afterEach(() => {
  cleanup();
  refreshBuiltinFields();
  vi.unstubAllGlobals();
});

function field(id: string, label: string, kind: string, extra = {}) {
  return {
    id,
    label,
    kind,
    options: [],
    position: 0,
    version: 1,
    valueCount: 0,
    ...extra,
  };
}

test('fields are added with their kind, renamed, and deleted with or without moving values', async () => {
  let rows = [
    field('f-guests', 'Gäste', 'number', { valueCount: 3 }),
    field('f-people', 'Personen', 'number'),
    field('f-color', 'Farbe', 'select', { options: ['Rot', 'Blau'] }),
  ];
  const calls: { url: string; method: string; body?: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      const method = options?.method ?? 'GET';
      if (method === 'GET') return Response.json(rows);
      const body = options?.body ? JSON.parse(String(options.body)) : undefined;
      calls.push({ url, method, body });
      if (method === 'POST') {
        if (body.label === 'Gäste')
          return Response.json({ error: 'label_exists' }, { status: 409 });
        rows = [...rows, field('f-new', body.label, body.kind, body)];
        return Response.json(rows.at(-1), { status: 201 });
      }
      if (method === 'PUT') {
        rows = rows.map((row) =>
          url.endsWith(row.id) ? { ...row, ...body, version: 2 } : row,
        );
        return Response.json(rows.find((row) => url.endsWith(row.id)));
      }
      rows = rows.filter((row) => !url.includes('/' + row.id + '?'));
      return new Response(null, { status: 204 });
    }),
  );
  render(<EventFieldsPanel csrfToken="csrf" />);
  expect(await screen.findByText(/Auswahl: Rot, Blau/)).toBeTruthy();
  expect(screen.getByText(/Zahl · 3 Events/)).toBeTruthy();

  fireEvent.change(screen.getByLabelText('Feldname'), {
    target: { value: 'Gäste' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(
    await screen.findByText('Diesen Feldnamen gibt es schon.'),
  ).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Feldname'), {
    target: { value: 'Hintergrund' },
  });
  fireEvent.change(screen.getByLabelText('Art'), {
    target: { value: 'select' },
  });
  fireEvent.change(screen.getByLabelText('Optionen (eine pro Zeile)'), {
    target: { value: 'Weiß\n\n Glitzer \n' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  await screen.findByRole('button', { name: 'Bearbeiten: Hintergrund' });
  expect(calls.at(-1)).toMatchObject({
    method: 'POST',
    body: {
      label: 'Hintergrund',
      kind: 'select',
      options: ['Weiß', 'Glitzer'],
    },
  });

  fireEvent.click(screen.getByRole('button', { name: 'Bearbeiten: Farbe' }));
  expect((screen.getByLabelText('Art') as HTMLSelectElement).disabled).toBe(
    true,
  );
  expect(
    (screen.getByLabelText('Optionen (eine pro Zeile)') as HTMLTextAreaElement)
      .value,
  ).toBe('Rot\nBlau');
  fireEvent.change(screen.getByLabelText('Feldname'), {
    target: { value: 'Rahmenfarbe' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  await screen.findByRole('button', { name: 'Bearbeiten: Rahmenfarbe' });
  expect(calls.at(-1)).toEqual({
    url: '/api/v1/event-fields/f-color',
    method: 'PUT',
    body: {
      label: 'Rahmenfarbe',
      options: ['Rot', 'Blau'],
      position: 0,
      version: 1,
    },
  });

  // A field without values just goes; one with values may hand them over.
  fireEvent.click(screen.getByRole('button', { name: 'Löschen: Personen' }));
  expect(screen.getByText('Kein Event hat hier einen Wert.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
  fireEvent.click(screen.getByRole('button', { name: 'Löschen: Gäste' }));
  const group = screen.getByRole('group', { name: '„Gäste“ löschen' });
  const choice = within(group).getByLabelText(
    /Werte aus 3 Events/,
  ) as HTMLSelectElement;
  expect(Array.from(choice.options).map((option) => option.text)).toEqual([
    'verwerfen',
    'übernehmen in „Personen“',
  ]);
  fireEvent.change(choice, { target: { value: 'f-people' } });
  fireEvent.click(
    within(group).getByRole('button', { name: 'Endgültig löschen' }),
  );
  expect(await screen.findByText('„Gäste“ gelöscht.')).toBeTruthy();
  expect(calls.at(-1)).toMatchObject({
    url: '/api/v1/event-fields/f-guests?version=1&targetId=f-people',
    method: 'DELETE',
  });
  fireEvent.click(screen.getByRole('button', { name: 'Löschen: Personen' }));
  fireEvent.click(screen.getByRole('button', { name: 'Endgültig löschen' }));
  await screen.findByText('„Personen“ gelöscht.');
  expect(calls.at(-1)!.url).toBe('/api/v1/event-fields/f-people?version=1');
});

test('the settings show load and connection failures', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  render(<EventFieldsPanel csrfToken="csrf" />);
  expect(await screen.findByRole('alert')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Feldname'), {
    target: { value: 'Neu' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(await screen.findByText(/Verbindung fehlgeschlagen/)).toBeTruthy();
});

test('the event record fills in each kind and saves a value when it is left', async () => {
  let values: Record<string, unknown> = { 'f-color': 'Grün', 'f-note': 'Alt' };
  const patches: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (!options)
        return Response.json({
          fields: [
            field('f-motto', 'Motto', 'text'),
            field('f-note', 'Hinweis', 'textarea'),
            field('f-guests', 'Gäste', 'number'),
            field('f-day', 'Probetermin', 'date'),
            field('f-color', 'Farbe', 'select', { options: ['Rot', 'Blau'] }),
            field('f-print', 'Druck', 'checkbox'),
          ],
          values,
        });
      const body = JSON.parse(String(options.body));
      patches.push(body);
      if (body.value === 'Fehler') return Response.json({}, { status: 400 });
      values = { ...values, [body.fieldId]: body.value };
      if (body.value === null) delete values[body.fieldId];
      return Response.json({ values });
    }),
  );
  render(<EventCustomFields eventId="e1" csrfToken="csrf" />);
  const motto = (await screen.findByLabelText('Motto')) as HTMLInputElement;
  // A removed option stays readable.
  expect(
    (screen.getByLabelText('Farbe') as HTMLSelectElement).selectedOptions[0]!
      .text,
  ).toBe('Grün (entfernt)');

  fireEvent.change(motto, { target: { value: 'Wilder Westen' } });
  fireEvent.blur(motto);
  await screen.findByText('„Motto“ gespeichert.');
  fireEvent.blur(motto);
  expect(patches).toHaveLength(1);

  const guests = screen.getByLabelText('Gäste');
  fireEvent.change(guests, { target: { value: 'viele' } });
  fireEvent.blur(guests);
  expect(await screen.findByText('„Gäste“ braucht eine Zahl.')).toBeTruthy();
  expect(guests.getAttribute('aria-invalid')).toBe('true');
  fireEvent.change(guests, { target: { value: '80,5' } });
  fireEvent.blur(guests);
  await screen.findByText('„Gäste“ gespeichert.');
  fireEvent.change(guests, { target: { value: '' } });
  fireEvent.blur(guests);
  await waitFor(() =>
    expect(patches.at(-1)).toEqual({ fieldId: 'f-guests', value: null }),
  );

  fireEvent.change(screen.getByLabelText('Probetermin'), {
    target: { value: '2027-03-01' },
  });
  fireEvent.blur(screen.getByLabelText('Probetermin'));
  fireEvent.change(screen.getByLabelText('Farbe'), {
    target: { value: 'Rot' },
  });
  fireEvent.click(screen.getByLabelText('Druck'));
  await waitFor(() => expect(patches).toHaveLength(6));
  expect(patches.slice(1)).toEqual([
    { fieldId: 'f-guests', value: 80.5 },
    { fieldId: 'f-guests', value: null },
    { fieldId: 'f-day', value: '2027-03-01' },
    { fieldId: 'f-color', value: 'Rot' },
    { fieldId: 'f-print', value: true },
  ]);
  await waitFor(() =>
    expect((screen.getByLabelText('Druck') as HTMLInputElement).checked).toBe(
      true,
    ),
  );
  fireEvent.click(screen.getByLabelText('Druck'));
  await waitFor(() =>
    expect(patches.at(-1)).toEqual({ fieldId: 'f-print', value: null }),
  );

  const note = screen.getByLabelText('Hinweis');
  fireEvent.change(note, { target: { value: 'Fehler' } });
  fireEvent.blur(note);
  expect(await screen.findByText(/„Hinweis“ nicht gespeichert/)).toBeTruthy();
  expect((note as HTMLTextAreaElement).value).toBe('Fehler');
});

test('the event record shows nothing without fields and a note when loading fails', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ fields: [], values: {} })),
  );
  const { container } = render(
    <EventCustomFields eventId="e1" csrfToken="csrf" />,
  );
  await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
  expect(container.innerHTML).toBe('');
  cleanup();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 500 })),
  );
  render(<EventCustomFields eventId="e1" csrfToken="csrf" />);
  expect(await screen.findByText('Eigene Felder nicht geladen.')).toBeTruthy();
});

// FIELDS-02: renamed and hidden built-in fields.
test('package and source are renamed and hidden in the settings and the forms follow', async () => {
  let builtins = [
    { key: 'package', label: 'Fotobox-Paket', hidden: false, version: 0 },
    { key: 'source', label: 'Anfragequelle', hidden: false, version: 0 },
  ];
  const puts: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (url.endsWith('/event-fields')) return Response.json([]);
      if (!options) return Response.json(builtins);
      const body = JSON.parse(String(options.body));
      puts.push({ url, body });
      if (body.label === 'Kaputt')
        return Response.json({ error: 'conflict' }, { status: 409 });
      builtins = builtins.map((row) =>
        url.endsWith(row.key)
          ? { ...row, ...body, version: row.version + 1 }
          : row,
      );
      return Response.json(builtins.find((row) => url.endsWith(row.key)));
    }),
  );
  render(<EventFieldsPanel csrfToken="csrf" />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Umbenennen: Fotobox-Paket' }),
  );
  const form = screen.getByRole('form', {
    name: 'Feld „Fotobox-Paket“ bearbeiten',
  });
  fireEvent.change(within(form).getByLabelText('Feldname'), {
    target: { value: 'Kaputt' },
  });
  fireEvent.click(within(form).getByRole('button', { name: 'Speichern' }));
  expect(await screen.findByText(/Inzwischen geändert/)).toBeTruthy();
  fireEvent.change(within(form).getByLabelText('Feldname'), {
    target: { value: 'Paket' },
  });
  fireEvent.click(within(form).getByRole('button', { name: 'Speichern' }));
  await screen.findByRole('button', { name: 'Umbenennen: Paket' });
  fireEvent.click(
    screen.getByRole('button', { name: 'Ausblenden: Anfragequelle' }),
  );
  await screen.findByRole('button', { name: 'Einblenden: Anfragequelle' });
  expect(screen.getByText(/eingebaut · ausgeblendet/)).toBeTruthy();
  expect(puts.slice(1)).toEqual([
    {
      url: '/api/v1/event-builtin-fields/package',
      body: { label: 'Paket', hidden: false, version: 0 },
    },
    {
      url: '/api/v1/event-builtin-fields/source',
      body: { label: 'Anfragequelle', hidden: true, version: 0 },
    },
  ]);
  fireEvent.click(screen.getByRole('button', { name: 'Umbenennen: Paket' }));
  fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
  expect(screen.queryByRole('form', { name: /bearbeiten/ })).toBeNull();
  cleanup();

  // The event form shows the new name and keeps the hidden field's value.
  render(
    <EventInlineEditor
      event={{
        id: 'e1',
        version: 1,
        name: 'Synthetic builtin event',
        status: 'inquiry',
        eventTypeId: null,
        packageId: null,
        locationId: null,
        venue: null,
        venueOverride: false,
        primaryContactId: null,
        additionalContactIds: [],
        source: 'Fictional source',
        eventDate: null,
        startsAt: null,
        endsAt: null,
        timeZone: 'Europe/Berlin',
        description: '',
        notesHtml: '',
      }}
      csrfToken="csrf"
      types={[]}
      packages={[]}
      locations={[]}
      locked={false}
      canEdit={() => true}
      onDirtyChange={() => {}}
      onConfirmed={() => {}}
    />,
  );
  expect(await screen.findByLabelText('Paket')).toBeTruthy();
  const source = screen.getByDisplayValue('Fictional source');
  expect(source.closest('.inline-field')!.hasAttribute('hidden')).toBe(true);
  expect(screen.queryByRole('textbox', { name: 'Anfragequelle' })).toBeNull();
  expect(
    source.closest('.inline-field')!.querySelector('[role="status"]'),
  ).toBeNull();
});
