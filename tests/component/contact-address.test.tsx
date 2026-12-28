// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { ContactDialog } from '../../apps/admin/src/ContactDialog.js';
import { ContactInlineEditor } from '../../apps/admin/src/ContactInlineEditor.js';
import { suggestedStreet } from '../../apps/admin/src/address-suggestions.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const contact = {
  id: '44444444-4444-4444-8444-444444444444',
  version: 1,
  kind: 'company',
  name: 'Fiktive Schule',
  firstName: '',
  contactPerson: '',
  street: 'Amtsstraße 1',
  postalCode: '00001',
  city: 'Altstadt',
  country: 'DE',
  email: '',
  phone: '',
  mobile: '',
  state: 'active',
};
const found = {
  formatted: 'Fiktiv-Gymnasium, Schulweg 3, 00000 Beispielstadt',
  name: 'Fiktiv-Gymnasium',
  street: 'Schulweg 3',
  postalCode: '00000',
  city: 'Beispielstadt',
  country: 'DE',
  attribution: 'Geoapify · synthetic',
};
function server(suggestion = found) {
  const searches: unknown[] = [],
    saves: Record<string, unknown>[] = [];
  let version = 1;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      if (url === '/api/v1/address-suggestions') {
        searches.push(body);
        return Response.json([suggestion]);
      }
      saves.push(body);
      return Response.json({ ...contact, ...body, version: ++version });
    }),
  );
  return { searches, saves };
}
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const press = async (name: string | RegExp) =>
  fireEvent.click(await screen.findByRole('button', { name }));
const dialog = (row?: typeof contact) =>
  render(
    <ContactDialog
      csrfToken="synthetic"
      {...(row && { contact: row })}
      onClose={vi.fn()}
      onSaved={vi.fn()}
    />,
  );

test('the dialog keeps a known address until the suggested one is wanted', async () => {
  const { saves } = server();
  dialog(contact);
  type('Firmenname', 'Fiktiv-Gym');
  await press(/Schulweg 3/);
  expect(field('Firmenname').value).toBe('Fiktiv-Gymnasium');
  expect(field('Straße und Hausnummer').value).toBe('Amtsstraße 1');
  expect(screen.getByText(/Deine Anschrift bleibt/)).toBeTruthy();
  await press('Anschrift übernehmen');
  expect(field('Straße und Hausnummer').value).toBe('Schulweg 3');
  await press('Nur den Namen übernehmen');
  expect(field('Ort').value).toBe('Altstadt');
  // Changing the name later leaves the address alone, too.
  type('Firmenname', 'Fiktiv-Gymnasium, Förderverein');
  await press('Kontakt speichern');
  await waitFor(() => expect(saves).toHaveLength(1));
  expect(saves[0]).toMatchObject({
    name: 'Fiktiv-Gymnasium, Förderverein',
    street: 'Amtsstraße 1',
    postalCode: '00001',
  });
  expect(saves[0]).not.toHaveProperty('addressAttribution');
});

test('an empty address is filled and can be emptied again', async () => {
  server();
  dialog();
  fireEvent.click(screen.getByLabelText('Firma'));
  type('Firmenname', 'Fiktiv-Gym');
  await press(/Schulweg 3/);
  expect(field('Postleitzahl').value).toBe('00000');
  await press('Nur den Namen übernehmen');
  expect(field('Straße und Hausnummer').value).toBe('');
  expect(field('Firmenname').value).toBe('Fiktiv-Gymnasium');
  await press('Anschrift übernehmen');
  // A correction by hand settles the question.
  type('Ort', 'Neustadt');
  expect(screen.queryByText(/Vorschlag eingetragen/)).toBeNull();
  expect(field('Straße und Hausnummer').value).toBe('Schulweg 3');
});

test('ignored suggestions stay away until the field is left', async () => {
  const { searches } = server();
  dialog(contact);
  type('Firmenname', 'Fiktiv-Gym');
  await press('Vorschläge ignorieren');
  expect(document.activeElement).toBe(field('Firmenname'));
  type('Firmenname', 'Fiktiv-Gymnasium Süd');
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(searches).toHaveLength(1);
  expect(screen.queryByRole('button', { name: /Schulweg 3/ })).toBeNull();
  fireEvent.blur(field('Firmenname'));
  type('Firmenname', 'Fiktiv-Gymnasium');
  expect(
    await screen.findByRole('button', { name: /Schulweg 3/ }),
  ).toBeTruthy();
});

test('a private person is found by street and never by name', async () => {
  const { searches } = server({ ...found, name: '', street: 'Rathausgasse' });
  dialog();
  type('Nachname', 'Beispielperson');
  type('Straße und Hausnummer', 'Rathausga 12a');
  await press(/00000 Beispielstadt/);
  expect(field('Straße und Hausnummer').value).toBe('Rathausgasse 12a');
  expect(field('Ort').value).toBe('Beispielstadt');
  expect(field('Nachname').value).toBe('Beispielperson');
  expect(searches).toEqual([{ query: 'Rathausga 12a', scope: 'address' }]);
});

test('the record saves the name alone, the address on request with its source', async () => {
  const { saves } = server();
  render(
    <ContactInlineEditor
      contact={contact}
      csrfToken="synthetic"
      onConfirmed={vi.fn()}
    />,
  );
  await press('Kontaktdaten bearbeiten');
  type('Name / Firma', 'Fiktiv-Gym');
  await press(/Schulweg 3/);
  await waitFor(() => expect(saves).toHaveLength(1));
  expect(saves[0]).toMatchObject({
    name: 'Fiktiv-Gymnasium',
    street: 'Amtsstraße 1',
  });
  await waitFor(() =>
    expect(
      screen.getByRole<HTMLButtonElement>('button', {
        name: 'Anschrift übernehmen',
      }).disabled,
    ).toBe(false),
  );
  await press('Anschrift übernehmen');
  await waitFor(() => expect(saves).toHaveLength(2));
  expect(saves[1]).toMatchObject({
    street: 'Schulweg 3',
    city: 'Beispielstadt',
    addressAttribution: found.attribution,
  });
  const back = await screen.findByRole<HTMLButtonElement>('button', {
    name: 'Nur den Namen übernehmen',
  });
  await waitFor(() => expect(back.disabled).toBe(false));
  fireEvent.click(back);
  await waitFor(() => expect(saves).toHaveLength(3));
  expect(saves[2]).toMatchObject({
    name: 'Fiktiv-Gymnasium',
    street: 'Amtsstraße 1',
    addressAttribution: null,
  });
});

test('a street picked in the record saves the whole address at once', async () => {
  const { saves } = server();
  render(
    <ContactInlineEditor
      contact={{ ...contact, kind: 'private' }}
      csrfToken="synthetic"
      onConfirmed={vi.fn()}
    />,
  );
  type('Straße und Hausnummer', 'Schulw');
  await press(/Schulweg 3/);
  await waitFor(() => expect(saves).toHaveLength(1));
  expect(saves[0]).toMatchObject({
    name: 'Fiktive Schule',
    street: 'Schulweg 3',
    postalCode: '00000',
  });
});

test.each([
  ['Rathausgasse', 'Rathausg 5', 'Rathausgasse 5'],
  ['Rathausgasse', 'Rathausg 5-7', 'Rathausgasse 5-7'],
  ['Rathausgasse 5', 'Rathausg 7', 'Rathausgasse 5'],
  ['Rathausgasse', 'Rathausg', 'Rathausgasse'],
])('%s for "%s" becomes %s', (street, typed, expected) => {
  expect(suggestedStreet({ ...found, street }, typed).street).toBe(expected);
});
