// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { EventPlacePicker } from '../../apps/admin/src/EventPlacePicker.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const saved = {
  id: 'synthetic-place',
  name: 'Fiktive Scheune',
  street: 'Feldweg 2',
  postalCode: '00000',
  city: 'Beispielstadt',
  state: 'active',
};
const found = {
  formatted: 'Fiktivhalle, Hallenweg 1, 00000 Beispielstadt',
  name: 'Fiktivhalle',
  street: 'Hallenweg 1',
  postalCode: '00000',
  city: 'Beispielstadt',
  country: 'DE',
  attribution: 'Geoapify · synthetic',
};
function show(
  answers: { suggestions?: Response; create?: Response | Error } = {},
  selected: string | null = null,
) {
  const fetcher = vi.fn(async (url: string, _init?: RequestInit) => {
    void _init;
    if (url === '/api/v1/address-suggestions')
      return (answers.suggestions ?? Response.json([])).clone();
    const reply =
      answers.create ??
      Response.json({ id: 'created', name: 'x' }, { status: 201 });
    if (reply instanceof Error) throw reply;
    return reply.clone();
  });
  vi.stubGlobal('fetch', fetcher);
  const props = {
    onChoose: vi.fn(),
    onCreated: vi.fn(),
    onClose: vi.fn(),
  };
  render(
    <EventPlacePicker
      csrfToken="synthetic"
      locations={[
        saved,
        { ...saved, id: 'old', name: 'Alt', state: 'archived' },
      ]}
      selected={selected}
      {...props}
    />,
  );
  const field = screen.getByLabelText('Ort suchen oder neu eingeben');
  const type = (value: string) =>
    fireEvent.change(field, { target: { value } });
  const created = () =>
    fetcher.mock.calls
      .filter(([url]) => url === '/api/v1/locations')
      .map(([, init]) => JSON.parse(String(init?.body)));
  return { ...props, field, type, created };
}

test('saved places are offered at once and narrowed while typing', () => {
  const { onChoose, type, field, created } = show({}, saved.id);
  expect(screen.queryByText('Alt')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Fiktive Scheune/ }));
  expect(onChoose).toHaveBeenLastCalledWith(saved.id);
  type('beispielstadt scheune');
  expect(screen.getByRole('button', { name: /Feldweg 2/ })).toBeTruthy();
  type('Woanders');
  expect(screen.queryByRole('button', { name: /Feldweg 2/ })).toBeNull();
  // The exact name of a saved place never creates a second one.
  type(' fiktive scheune ');
  expect(screen.queryByText(/als neuen Ort/)).toBeNull();
  fireEvent.keyDown(field, { key: 'Enter' });
  expect(onChoose).toHaveBeenCalledTimes(2);
  expect(created()).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: 'Ort entfernen' }));
  expect(onChoose).toHaveBeenLastCalledWith(null);
});

test('a found place brings its address, arrows reach it', async () => {
  const { onCreated, type, field, created, onClose } = show({
    suggestions: Response.json([found]),
  });
  type('Fiktivha');
  const hit = await screen.findByRole('button', { name: /Hallenweg 1/ });
  field.focus();
  fireEvent.keyDown(field, { key: 'ArrowDown' });
  expect(document.activeElement).toBe(hit);
  fireEvent.keyDown(hit, { key: 'ArrowUp' });
  expect(document.activeElement).toBe(field);
  fireEvent.click(hit);
  await waitFor(() => expect(onCreated).toHaveBeenCalled());
  expect(created()).toEqual([
    {
      name: 'Fiktivhalle',
      street: 'Hallenweg 1',
      postalCode: '00000',
      city: 'Beispielstadt',
      country: 'DE',
      state: 'active',
      addressAttribution: found.attribution,
    },
  ]);
  fireEvent.keyDown(field, { key: 'Escape' });
  expect(onClose).toHaveBeenCalled();
});

test('any other text becomes a place without an address', async () => {
  const { onCreated, type, field, created } = show();
  fireEvent.keyDown(field, { key: 'Enter' });
  type('Fiktiver Hof');
  expect(await screen.findByText(/Keine Vorschläge gefunden/)).toBeTruthy();
  fireEvent.keyDown(field, { key: 'Enter' });
  await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
  expect(created()).toEqual([
    {
      name: 'Fiktiver Hof',
      street: '',
      postalCode: '',
      city: '',
      country: 'DE',
      state: 'active',
    },
  ]);
});

test.each([
  [503, /nicht eingerichtet/],
  [502, /gerade nicht verfügbar/],
])('a search answered with %i says why', async (status, text) => {
  const { type } = show({ suggestions: Response.json({}, { status }) });
  type('Fiktivhalle');
  expect(await screen.findByText(text)).toBeTruthy();
});

test.each([
  [Response.json({}, { status: 403 }), /keine Berechtigung/],
  [Response.json({}, { status: 500 }), /konnte nicht angelegt werden/],
  [new Error('synthetic'), /nicht bestätigt/],
])('a failed creation keeps the text', async (create, text) => {
  const { type, field, onCreated } = show({ create });
  type('Fiktiver Hof');
  fireEvent.keyDown(field, { key: 'Enter' });
  expect(await screen.findByText(text)).toBeTruthy();
  expect((field as HTMLInputElement).value).toBe('Fiktiver Hof');
  expect(onCreated).not.toHaveBeenCalled();
});
