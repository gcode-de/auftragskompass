import { updateUrlSearch } from '../../apps/admin/src/url-state.js';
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
import { ContactPanel } from '../../apps/admin/src/ContactPanel.js';
import { openRowMenu } from '../helpers/row-menu.js';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});
const row = {
  id: 'synthetic',
  version: 1,
  kind: 'company',
  name: 'Synthetic Company',
  firstName: '',
  contactPerson: 'Fictional',
  street: 'Synthetic Street 1',
  postalCode: '00000',
  city: 'Fictional City',
  country: 'DE',
  email: 'synthetic@example.invalid',
  phone: '030 000000',
  mobile: '',
  state: 'active',
};
const person = {
  id: 'fictional-person',
  version: 3,
  kind: 'private',
  name: 'Fictional Person',
  firstName: '',
  contactPerson: '',
  street: '',
  postalCode: '',
  city: '',
  country: 'AT',
  email: 'person@example.invalid',
  phone: '',
  mobile: '',
  state: 'archived',
};
function listFetcher(rows: (typeof row)[] = [row]) {
  return vi.fn(async (_url: string, options?: RequestInit) =>
    Response.json(options ? rows[0] : rows),
  );
}
async function openCreate() {
  fireEvent.click(screen.getByRole('button', { name: 'Kontakt anlegen' }));
  return screen.findByRole('dialog', { name: 'Kontakt anlegen' });
}
async function openEdit(name: string) {
  await openRowMenu(name);
  const trigger = screen.getByRole('button', {
    name: 'Kontakt bearbeiten: ' + name,
  });
  trigger.focus();
  fireEvent.click(trigger);
  return screen.findByRole('dialog', { name: 'Kontakt bearbeiten' });
}
function submitSave(dialog: HTMLElement) {
  fireEvent.submit(
    within(dialog)
      .getByRole('button', { name: 'Kontakt speichern' })
      .closest('form')!,
  );
}
test('deleting a contact requires confirmation and removes only the confirmed row', async () => {
  let deleted = false;
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/v1/contacts/' + row.id && init?.method === 'DELETE') {
      deleted = true;
      return new Response(null, { status: 204 });
    }
    return Response.json(deleted ? [] : [row]);
  });
  vi.stubGlobal('fetch', fetcher);
  render(<ContactPanel csrfToken="csrf" />);
  await openRowMenu(row.name);
  fireEvent.click(
    screen.getByRole('button', { name: 'Kontakt löschen: ' + row.name }),
  );
  const confirm = screen.getByRole('dialog', { name: 'Kontakt löschen?' });
  expect(confirm.textContent).toContain(
    'Bestehende Zuordnungen bleiben erhalten.',
  );
  fireEvent.click(within(confirm).getByRole('button', { name: 'Löschen' }));
  await screen.findByText('Kontakt gelöscht.');
  expect(screen.queryByRole('link', { name: row.name })).toBeNull();
  expect(fetcher).toHaveBeenCalledWith(
    '/api/v1/contacts/' + row.id,
    expect.objectContaining({
      method: 'DELETE',
      body: JSON.stringify({ version: row.version }),
      headers: expect.objectContaining({ 'x-csrf-token': 'csrf' }),
    }),
  );
});

test.each([409, 500, 'offline', 404] as const)(
  'handles an unsuccessful or obsolete deletion response %s',
  async (status) => {
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method !== 'DELETE') return Response.json([row]);
      if (status === 'offline') throw new Error('Synthetic offline');
      return new Response(null, { status });
    });
    vi.stubGlobal('fetch', fetcher);
    render(<ContactPanel csrfToken="csrf" />);
    async function ask() {
      await openRowMenu(row.name);
      fireEvent.click(
        screen.getByRole('button', { name: 'Kontakt löschen: ' + row.name }),
      );
      return screen.getByRole('dialog', { name: 'Kontakt löschen?' });
    }
    fireEvent.click(
      within(await ask()).getByRole('button', { name: 'Abbrechen' }),
    );
    expect(
      fetcher.mock.calls.some(([, init]) => init?.method === 'DELETE'),
    ).toBe(false);
    fireEvent.click(
      within(await ask()).getByRole('button', { name: 'Löschen' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    if (status === 404) {
      await screen.findByText('Kontakt bereits entfernt.');
      expect(screen.queryByRole('link', { name: row.name })).toBeNull();
      return;
    }
    expect(screen.getByRole('link', { name: row.name })).toBeTruthy();
    if (status === 409 || status === 'offline') {
      fireEvent.click(
        screen.getByRole('button', { name: 'Kontakte erneut laden' }),
      );
      await waitFor(() =>
        expect(
          screen.queryByRole('button', { name: 'Kontakte erneut laden' }),
        ).toBeNull(),
      );
    } else {
      await screen.findByText('Der Kontakt konnte nicht gelöscht werden.');
    }
    expect(await ask()).toBeTruthy();
  },
);

test('fills a new company from an address suggestion and saves the edited address', async () => {
  const fetcher = vi.fn(async (url: string, init?: RequestInit) =>
    url === '/api/v1/address-suggestions'
      ? Response.json([
          {
            ...row,
            formatted: 'Synthetic Company, Fictional City',
            attribution: 'Geoapify · OpenStreetMap',
          },
        ])
      : Response.json(init ? row : [row]),
  );
  vi.stubGlobal('fetch', fetcher);
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  const dialog = await openCreate();
  const form = within(dialog);
  fireEvent.click(form.getByLabelText('Firma'));
  const name = form.getByLabelText('Firmenname');
  const street = form.getByLabelText<HTMLInputElement>('Straße und Hausnummer');
  const resultName = /Synthetic Company, Fictional City/;
  fireEvent.change(name, { target: { value: 'Synthetic Co' } });
  await form.findByRole('button', { name: resultName });
  fireEvent.focusOut(name, { relatedTarget: street });
  expect(form.queryByRole('button', { name: resultName })).toBeNull();
  fireEvent.change(name, {
    target: { value: 'Synthetic Com' },
  });
  const result = await form.findByRole('button', { name: resultName });
  fireEvent.pointerDown(result, { pointerType: 'touch' });
  expect(fireEvent.mouseDown(result)).toBe(false);
  fireEvent.click(result);
  expect(street.value).toBe(row.street);
  fireEvent.change(form.getByLabelText('Straße und Hausnummer'), {
    target: { value: 'Fictional corrected address' },
  });
  submitSave(dialog);
  await waitFor(() =>
    expect(
      fetcher.mock.calls.some(
        ([url, init]) =>
          url === '/api/v1/contacts' &&
          init?.method === 'POST' &&
          JSON.parse(init.body as string).street ===
            'Fictional corrected address' &&
          JSON.parse(init.body as string).addressAttribution ===
            'Geoapify · OpenStreetMap',
      ),
    ).toBe(true),
  );
});

test('private contacts stay manual and a provider failure leaves company input editable', async () => {
  const fetcher = vi.fn(async (url: string) =>
    url === '/api/v1/address-suggestions'
      ? Response.json({}, { status: 502 })
      : Response.json([row]),
  );
  vi.stubGlobal('fetch', fetcher);
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  const form = within(await openCreate());
  fireEvent.change(form.getByLabelText('Nachname'), {
    target: { value: 'Fiktive Privatperson' },
  });
  await waitFor(() =>
    expect(form.getByLabelText<HTMLInputElement>('Nachname').value).toBe(
      'Fiktive Privatperson',
    ),
  );
  expect(
    fetcher.mock.calls.some(([url]) => url === '/api/v1/address-suggestions'),
  ).toBe(false);
  fireEvent.click(form.getByLabelText('Firma'));
  const name = form.getByLabelText<HTMLInputElement>('Firmenname');
  fireEvent.change(name, { target: { value: 'Fiktives Unternehmen' } });
  expect(
    await form.findByText(/Adressvorschläge sind gerade nicht verfügbar/),
  ).toBeTruthy();
  expect(name.value).toBe('Fiktives Unternehmen');
  fireEvent.blur(name, {
    relatedTarget: form.getByLabelText('Straße und Hausnummer'),
  });
  expect(
    form.queryByText(/Adressvorschläge sind gerade nicht verfügbar/),
  ).toBeNull();
});

test('the contact page starts with the search toolbar and the list directly below, without an exposed form', async () => {
  vi.stubGlobal('fetch', listFetcher());
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  const search = screen.getByLabelText('Kontakte suchen');
  const list = screen.getByRole('list');
  // UI-BKP-12: search and plus sit in the context column, the list beside it.
  const column = search.closest('aside')!;
  expect(column.getAttribute('aria-label')).toBe('Kontaktsuche');
  expect(list.closest('.contacts-results')?.previousElementSibling).toBe(
    column,
  );
  expect(screen.queryByLabelText('Nachname')).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Kontakt speichern' }),
  ).toBeNull();
  const create = screen.getByRole('button', { name: 'Kontakt anlegen' });
  expect(create.getAttribute('title')).toBe('Kontakt anlegen');
  expect(create.getAttribute('aria-label')).toBe('Kontakt anlegen');
  expect(create.textContent).toBe('');
  // BKP011.1: the name itself is the reading entry; the icon row keeps only
  // the edit action, which must still name itself and hide its glyph.
  const nameLink = screen.getByRole('link', { name: 'Synthetic Company' });
  expect(nameLink.getAttribute('href')).toBe('#contact-synthetic');
  const action = screen.getByRole('button', {
    name: 'Weitere Aktionen: Synthetic Company',
  });
  expect(action.getAttribute('title')).toBe('Weitere Aktionen');
  expect(action.textContent).toBe('');
  expect(action.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  // Like Bookitup the edit sits behind the row's ⋯ menu.
  fireEvent.click(action);
  expect(
    screen.getByRole('button', {
      name: 'Kontakt bearbeiten: Synthetic Company',
    }).textContent,
  ).toBe('Bearbeiten');
  expect(screen.queryByRole('button', { name: /Events anzeigen/ })).toBeNull();
  expect(screen.getByRole('region', { name: 'Kontakte' })).toBeTruthy();
});
test('clearing a submitted contact search reloads all results and returns focus to search', async () => {
  const fetcher = vi.fn(async (url: string) =>
    Response.json(
      url.includes('?q=')
        ? [row]
        : [row, { ...row, id: 'second', name: 'Synthetic Second' }],
    ),
  );
  vi.stubGlobal('fetch', fetcher);
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  const input = screen.getByLabelText('Kontakte suchen') as HTMLInputElement;
  fireEvent.change(input, { target: { value: 'synthetic' } });
  fireEvent.submit(input.closest('form')!);
  await waitFor(() =>
    expect(fetcher).toHaveBeenLastCalledWith('/api/v1/contacts?q=synthetic'),
  );
  fireEvent.change(input, { target: { value: '' } });
  const reset = screen.getByRole('button', {
    name: 'Kontaktsuche zurücksetzen',
  });
  fireEvent.click(reset);
  await screen.findByText('Synthetic Second');
  expect(input.value).toBe('');
  expect(document.activeElement).toBe(input);
  expect(fetcher).toHaveBeenLastCalledWith('/api/v1/contacts');
  expect(screen.getByText('2 Kontakte')).toBeTruthy();
});
test('resetting contact search keeps the active inline edit protected', async () => {
  const fetcher = vi.fn(async () => Response.json([row]));
  vi.stubGlobal('fetch', fetcher);
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  const input = screen.getByLabelText('Kontakte suchen');
  fireEvent.change(input, { target: { value: 'synthetic' } });
  fireEvent.submit(input.closest('form')!);
  await screen.findByText('Synthetic Company');
  fireEvent.click(screen.getByRole('link', { name: 'Synthetic Company' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Kontaktdaten bearbeiten' }),
  );
  fireEvent.change(screen.getByLabelText('Name / Firma'), {
    target: { value: 'Synthetic Draft' },
  });
  fireEvent.change(input, { target: { value: '' } });
  const beforeReset = fetcher.mock.calls.length;
  fireEvent.click(
    screen.getByRole('button', { name: 'Kontaktsuche zurücksetzen' }),
  );
  expect(
    (screen.getByLabelText('Name / Firma') as HTMLInputElement).value,
  ).toBe('Synthetic Draft');
  expect(
    screen.getByText(
      'Bitte die Kontaktänderungen zuerst speichern oder abgleichen.',
    ),
  ).toBeTruthy();
  expect(fetcher).toHaveBeenCalledTimes(beforeReset);
});
test('the plus action opens an accessible dialog with focus, focus trap, cancel and focus return', async () => {
  vi.stubGlobal('fetch', listFetcher());
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  const create = screen.getByRole('button', { name: 'Kontakt anlegen' });
  create.focus();
  const dialog = await openCreate();
  expect(dialog.tagName).toBe('DIALOG');
  const labelledBy = dialog.getAttribute('aria-labelledby')!;
  expect(document.getElementById(labelledBy)?.textContent).toBe(
    'Kontakt anlegen',
  );
  expect(screen.getByLabelText('Privat')).toBe(document.activeElement);
  const close = within(dialog).getByRole('button', {
    name: 'Dialog schließen',
  });
  expect(close.getAttribute('title')).toBe('Dialog schließen');
  const save = within(dialog).getByRole('button', {
    name: 'Kontakt speichern',
  });
  // A native modal dialog keeps the focus inside on its own.
  expect(dialog.hasAttribute('open')).toBe(true);
  expect(close).toBeTruthy();
  expect(save).toBeTruthy();
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(create).toBe(document.activeElement);
  expect(screen.queryByLabelText('Nachname')).toBeNull();
});
test('creates private and company contacts with the existing fields and country default', async () => {
  const mutations: {
    url: string;
    method: string | undefined;
    body: Record<string, string>;
    csrf: string | null;
  }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (options) {
        mutations.push({
          url,
          method: options.method,
          body: JSON.parse(String(options.body)),
          csrf: new Headers(options.headers).get('x-csrf-token'),
        });
        return Response.json({ ...row, id: 'synthetic-new', version: 1 });
      }
      return Response.json([]);
    }),
  );
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Keine Kontakte gefunden.');
  let dialog = await openCreate();
  expect((screen.getByLabelText('Ländercode') as HTMLInputElement).value).toBe(
    'DE',
  );
  expect((screen.getByLabelText('Privat') as HTMLInputElement).checked).toBe(
    true,
  );
  fireEvent.change(screen.getByLabelText('Nachname'), {
    target: { value: 'Fictional Private' },
  });
  submitSave(dialog);
  await screen.findByText('Kontakt gespeichert.');
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Kontakt anlegen' })).toBe(
      document.activeElement,
    ),
  );
  expect(mutations[0]).toEqual({
    url: '/api/v1/contacts',
    method: 'POST',
    csrf: 'csrf',
    body: {
      kind: 'private',
      name: 'Fictional Private',
      firstName: '',
      contactPerson: '',
      street: '',
      postalCode: '',
      city: '',
      country: 'DE',
      email: '',
      phone: '',
      mobile: '',
      state: 'active',
      salutation: '',
      addressForm: 'formal',
      greeting: '',
    },
  });
  dialog = await openCreate();
  fireEvent.click(screen.getByLabelText('Firma'));
  fireEvent.change(screen.getByLabelText('Firmenname'), {
    target: { value: 'Fictional Company' },
  });
  fireEvent.change(screen.getByLabelText('E-Mail-Adresse'), {
    target: { value: 'company@example.invalid' },
  });
  submitSave(dialog);
  await screen.findByText('Kontakt gespeichert.');
  expect(mutations[1]!.body).toMatchObject({
    kind: 'company',
    name: 'Fictional Company',
    email: 'company@example.invalid',
  });
  expect(mutations[1]!.body.version).toBeUndefined();
});
test('the dialog edits the separate contact first name as its own field', async () => {
  const mutations: Record<string, unknown>[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (options) {
        mutations.push(JSON.parse(String(options.body)));
        return Response.json({ ...row, firstName: 'Erika', version: 2 });
      }
      return Response.json([row]);
    }),
  );
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  const dialog = await openEdit('Synthetic Company');
  const firstName = within(dialog).getByLabelText(
    'Vorname',
  ) as HTMLInputElement;
  // The empty stored value is shown honestly and never guessed from the name.
  expect(firstName.value).toBe('');
  fireEvent.change(firstName, { target: { value: ' Erika ' } });
  submitSave(dialog);
  await screen.findByText('Kontakt gespeichert.');
  expect(mutations[0]).toMatchObject({ firstName: 'Erika' });
});
// SAL-01: Anrede, Ansprache and an own greeting line travel with the contact.
test('the dialog edits how the contact is addressed in mails', async () => {
  const mutations: Record<string, unknown>[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (options) {
        mutations.push(JSON.parse(String(options.body)));
        return Response.json({ ...row, salutation: 'mr', version: 2 });
      }
      return Response.json([
        { ...row, salutation: 'ms', addressForm: 'formal' },
      ]);
    }),
  );
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  const dialog = await openEdit('Synthetic Company');
  const salutation = within(dialog).getByLabelText(
    'Anrede',
  ) as HTMLSelectElement;
  expect(salutation.value).toBe('ms');
  fireEvent.change(salutation, { target: { value: 'mr' } });
  fireEvent.change(within(dialog).getByLabelText('Ansprache'), {
    target: { value: 'informal' },
  });
  fireEvent.change(within(dialog).getByLabelText('Eigene Grußzeile'), {
    target: { value: ' Moin Kai ' },
  });
  submitSave(dialog);
  await screen.findByText('Kontakt gespeichert.');
  expect(mutations[0]).toMatchObject({
    salutation: 'mr',
    addressForm: 'informal',
    greeting: 'Moin Kai',
  });
});
// SAL-02: a clear suggestion from the first name is taken over with a click;
// an unclear or failed one shows nothing.
test('the dialog suggests Frau or Herr from the first name', async () => {
  const mutations: Record<string, unknown>[] = [];
  const asked: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (url.startsWith('/api/v1/salutation-suggestion')) {
        asked.push(url);
        if (url.endsWith('Kim')) return new Response('{}', { status: 502 });
        return Response.json({
          salutation: url.endsWith('Erika') ? 'ms' : null,
          probability: url.endsWith('Erika') ? 0.98 : null,
          unavailable: false,
          enabled: true,
        });
      }
      if (options) {
        mutations.push(JSON.parse(String(options.body)));
        return Response.json({ ...row, salutation: 'ms', version: 2 });
      }
      return Response.json([row]);
    }),
  );
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  const dialog = await openEdit('Synthetic Company');
  const firstName = within(dialog).getByLabelText('Vorname');
  fireEvent.change(firstName, { target: { value: 'Kim' } });
  await waitFor(() => expect(asked).toHaveLength(1));
  fireEvent.change(firstName, { target: { value: 'Erika' } });
  await within(dialog).findByText(/genderize\.io, 98 %/);
  expect(asked.at(-1)).toBe('/api/v1/salutation-suggestion?firstName=Erika');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Übernehmen' }));
  expect(
    (within(dialog).getByLabelText('Anrede') as HTMLSelectElement).value,
  ).toBe('ms');
  // A chosen Anrede needs no suggestion.
  expect(within(dialog).queryByText(/Vorschlag/)).toBeNull();
  submitSave(dialog);
  await screen.findByText('Kontakt gespeichert.');
  expect(mutations[0]).toMatchObject({ firstName: 'Erika', salutation: 'ms' });
});
// CONTACT-EDIT-01: one person (Vorname + Nachname) moves between Hauptperson
// and Haupt-Ansprechpartner; Firmenname exists only for a company.
function savingFetcher(rows: Record<string, unknown>[]) {
  const bodies: Record<string, unknown>[] = [];
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (!options) return Response.json(rows);
    const body = JSON.parse(String(options.body)) as Record<string, unknown>;
    bodies.push(body);
    return Response.json({ ...rows[0], ...body, version: 9 });
  });
  return { fetcher, bodies };
}
test('switching a company to private makes its contact person the main person', async () => {
  const company = {
    ...row,
    firstName: 'Erika',
    contactPerson: 'Erika Example',
  };
  const { fetcher, bodies } = savingFetcher([company]);
  vi.stubGlobal('fetch', fetcher);
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  const dialog = await openEdit('Synthetic Company');
  const form = within(dialog);
  expect(
    form.getByRole<HTMLInputElement>('radio', { name: 'Firma' }).checked,
  ).toBe(true);
  expect(form.getByLabelText<HTMLInputElement>('Firmenname').value).toBe(
    'Synthetic Company',
  );
  const person = within(
    form.getByRole('group', { name: 'Haupt-Ansprechpartner' }),
  );
  expect(person.getByLabelText<HTMLInputElement>('Vorname').value).toBe(
    'Erika',
  );
  expect(person.getByLabelText<HTMLInputElement>('Nachname').value).toBe(
    'Example',
  );
  fireEvent.click(form.getByLabelText('Privat'));
  expect(form.queryByLabelText('Firmenname')).toBeNull();
  expect(
    form.queryByRole('group', { name: 'Haupt-Ansprechpartner' }),
  ).toBeNull();
  expect(form.getByLabelText<HTMLInputElement>('Vorname').value).toBe('Erika');
  expect(form.getByLabelText<HTMLInputElement>('Nachname').value).toBe(
    'Example',
  );
  submitSave(dialog);
  await screen.findByText('Kontakt gespeichert.');
  expect(bodies[0]).toMatchObject({
    kind: 'private',
    name: 'Erika Example',
    firstName: 'Erika',
    contactPerson: '',
    version: 1,
  });
});
test('switching a private contact to company keeps the person as contact person', async () => {
  const { fetcher, bodies } = savingFetcher([
    { ...person, firstName: 'Fictional', contactPerson: '' },
  ]);
  vi.stubGlobal('fetch', fetcher);
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText(/Fictional Person/);
  const dialog = await openEdit('Fictional Person');
  const form = within(dialog);
  expect(form.queryByLabelText('Firmenname')).toBeNull();
  expect(form.getByLabelText<HTMLInputElement>('Nachname').value).toBe(
    'Person',
  );
  fireEvent.click(form.getByLabelText('Firma'));
  const company = form.getByLabelText<HTMLInputElement>('Firmenname');
  expect(company.value).toBe('');
  expect(company.required).toBe(true);
  fireEvent.change(company, { target: { value: 'Fictional Events' } });
  submitSave(dialog);
  await screen.findByText('Kontakt gespeichert.');
  expect(bodies[0]).toMatchObject({
    kind: 'company',
    name: 'Fictional Events',
    firstName: 'Fictional',
    contactPerson: 'Fictional Person',
  });
});
test('an untouched person keeps its stored spelling and a private contact needs a name', async () => {
  const { fetcher, bodies } = savingFetcher([
    {
      ...person,
      name: 'Dr. Fictional Person',
      firstName: 'Fictional',
      contactPerson: 'Kept Assistant',
    },
  ]);
  vi.stubGlobal('fetch', fetcher);
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText(/Dr. Fictional Person/);
  const dialog = await openEdit('Dr. Fictional Person');
  const form = within(dialog);
  // The full name does not start with the first name: it stays whole.
  expect(form.getByLabelText<HTMLInputElement>('Vorname').value).toBe(
    'Fictional',
  );
  const last = form.getByLabelText<HTMLInputElement>('Nachname');
  expect(last.value).toBe('Dr. Fictional Person');
  expect(last.required).toBe(false);
  fireEvent.change(form.getByLabelText('Vorname'), { target: { value: '' } });
  expect(last.required).toBe(true);
  fireEvent.change(form.getByLabelText('Vorname'), {
    target: { value: 'Fictional' },
  });
  fireEvent.change(form.getByLabelText('Ort'), {
    target: { value: 'Fictional Town' },
  });
  submitSave(dialog);
  await screen.findByText('Kontakt gespeichert.');
  expect(bodies[0]).toMatchObject({
    name: 'Dr. Fictional Person',
    contactPerson: 'Kept Assistant',
    city: 'Fictional Town',
  });
});
test('edits a contact with its version and never reuses stale values when switching targets', async () => {
  const mutations: {
    url: string;
    method: string | undefined;
    body: Record<string, unknown>;
  }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (options) {
        mutations.push({
          url,
          method: options.method,
          body: JSON.parse(String(options.body)),
        });
        return Response.json(row);
      }
      return Response.json([row, person]);
    }),
  );
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText(/Fictional Person/);
  let dialog = await openEdit('Fictional Person');
  expect((screen.getByLabelText('Nachname') as HTMLInputElement).value).toBe(
    'Fictional Person',
  );
  expect((screen.getByLabelText('Ländercode') as HTMLInputElement).value).toBe(
    'AT',
  );
  expect(
    (screen.getByLabelText('Kontaktzustand') as HTMLSelectElement).value,
  ).toBe('archived');
  fireEvent.change(screen.getByLabelText('Ort'), {
    target: { value: 'Fictional Town' },
  });
  submitSave(dialog);
  await screen.findByText('Kontakt gespeichert.');
  await waitFor(() =>
    expect(
      screen.getByRole('button', {
        name: 'Weitere Aktionen: Fictional Person',
      }),
    ).toBe(document.activeElement),
  );
  expect(mutations[0]!.url).toBe('/api/v1/contacts/fictional-person');
  expect(mutations[0]!.method).toBe('PUT');
  expect(mutations[0]!.body).toMatchObject({
    version: 3,
    kind: 'private',
    name: 'Fictional Person',
    country: 'AT',
    city: 'Fictional Town',
    state: 'archived',
  });
  expect(screen.queryByRole('dialog')).toBeNull();
  dialog = await openCreate();
  expect((screen.getByLabelText('Nachname') as HTMLInputElement).value).toBe(
    '',
  );
  expect((screen.getByLabelText('Ländercode') as HTMLInputElement).value).toBe(
    'DE',
  );
  fireEvent.keyDown(dialog, { key: 'Escape' });
  dialog = await openEdit('Synthetic Company');
  expect((screen.getByLabelText('Firmenname') as HTMLInputElement).value).toBe(
    'Synthetic Company',
  );
  expect((screen.getByLabelText('Ländercode') as HTMLInputElement).value).toBe(
    'DE',
  );
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
});
test('keeps the search text, result list and list state while the dialog opens and closes', async () => {
  const fetcher = vi.fn(async (url: string) =>
    Response.json(
      url.includes('q=Person')
        ? [{ ...person, name: 'Fictional Person' }]
        : [row, person],
    ),
  );
  vi.stubGlobal('fetch', fetcher);
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  fireEvent.change(screen.getByLabelText('Kontakte suchen'), {
    target: { value: 'Person' },
  });
  fireEvent.submit(screen.getByLabelText('Kontakte suchen').closest('form')!);
  await screen.findByText(/Fictional Person/);
  expect(screen.queryByText(/Synthetic Company/)).toBeNull();
  const before = fetcher.mock.calls.length;
  const dialog = await openEdit('Fictional Person');
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(
    (screen.getByLabelText('Kontakte suchen') as HTMLInputElement).value,
  ).toBe('Person');
  expect(screen.getByText(/Fictional Person/)).toBeTruthy();
  expect(screen.queryByText(/Synthetic Company/)).toBeNull();
  expect(fetcher.mock.calls.length).toBe(before);
});
test('an untouched dialog is not dirty and a changed draft needs an explicit discard confirmation', async () => {
  vi.stubGlobal('fetch', listFetcher());
  const confirm = vi.fn(() => false);
  vi.stubGlobal('confirm', confirm);
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  let dialog = await openCreate();
  expect(hasUnsavedChanges()).toBe(false);
  fireEvent.change(screen.getByLabelText('Nachname'), {
    target: { value: 'Fictional unsaved' },
  });
  expect(hasUnsavedChanges()).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
  expect(confirm).toHaveBeenCalledWith(
    'Ungespeicherte Eingaben verwerfen und den Kontaktdialog schließen?',
  );
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect((screen.getByLabelText('Nachname') as HTMLInputElement).value).toBe(
    'Fictional unsaved',
  );
  confirm.mockReturnValue(true);
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(hasUnsavedChanges()).toBe(false);
  dialog = await openCreate();
  expect((screen.getByLabelText('Nachname') as HTMLInputElement).value).toBe(
    '',
  );
  fireEvent.keyDown(dialog, { key: 'Escape' });
});
test('keeps entered values after validation, conflict, load and connection errors', async () => {
  const errors = ['conflict', 'invalid'];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (!options) return Response.json([row]);
      if (!errors.length) throw Error('offline');
      return Response.json({ error: errors.shift() }, { status: 409 });
    }),
  );
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  const dialog = await openEdit('Synthetic Company');
  fireEvent.change(screen.getByLabelText('Nachname'), {
    target: { value: 'Synthetic draft' },
  });
  for (const text of [
    /Inzwischen geändert/,
    /Speichern fehlgeschlagen/,
    /Verbindung fehlgeschlagen/,
  ]) {
    submitSave(dialog);
    await screen.findByText(text);
  }
  expect((screen.getByLabelText('Nachname') as HTMLInputElement).value).toBe(
    'Synthetic draft',
  );
  expect(screen.getByRole('dialog')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Dubletten prüfen' }));
  await screen.findByText(/Dublettenprüfung fehlgeschlagen/);
  cleanup();
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(Error('offline')));
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText(/Kontakte konnten nicht geladen/);
  fireEvent.submit(screen.getByLabelText('Kontakte suchen').closest('form')!);
  await screen.findByText(/Kontakte konnten nicht geladen/);
});
test('keeps focus inside the modal while a save is pending and accepts no close or Escape', async () => {
  let finish: (response: Response) => void = () => {};
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) =>
    options
      ? new Promise<Response>((resolve) => {
          finish = resolve;
        })
      : Response.json([row]),
  );
  vi.stubGlobal('fetch', fetcher);
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  const dialog = await openEdit('Synthetic Company');
  fireEvent.change(screen.getByLabelText('Nachname'), {
    target: { value: 'Synthetic pending' },
  });
  const form = within(dialog)
    .getByRole('button', { name: 'Kontakt speichern' })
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
  expect(fetcher.mock.calls.filter(([, options]) => options).length).toBe(1);
  await act(async () =>
    finish(Response.json({ error: 'invalid' }, { status: 500 })),
  );
  await screen.findByText(/Speichern fehlgeschlagen/);
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect((screen.getByLabelText('Nachname') as HTMLInputElement).value).toBe(
    'Synthetic pending',
  );
  const alert = screen.getByRole('alert');
  expect(dialog.contains(alert)).toBe(true);
  await waitFor(() => expect(document.activeElement).toBe(alert));
});
test('reports a saved contact honestly when the following list load fails and retries with GET only', async () => {
  let listCalls = 0;
  let failList = false;
  let saved = false;
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options) {
      saved = true;
      return Response.json({ ...row, name: 'Synthetic saved', version: 2 });
    }
    listCalls += 1;
    if (failList && listCalls > 1) throw Error('offline');
    return Response.json([saved ? { ...row, name: 'Synthetic saved' } : row]);
  });
  vi.stubGlobal('fetch', fetcher);
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  failList = true;
  const dialog = await openEdit('Synthetic Company');
  fireEvent.change(screen.getByLabelText('Nachname'), {
    target: { value: 'Synthetic saved' },
  });
  submitSave(dialog);
  await screen.findByText(
    'Kontakt gespeichert, die Liste konnte nicht neu geladen werden.',
  );
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('link', { name: 'Synthetic saved' })).toBeTruthy();
  const posts = () => fetcher.mock.calls.filter(([, options]) => options);
  expect(posts().length).toBe(1);
  failList = false;
  fireEvent.click(
    screen.getByRole('button', { name: 'Kontakte erneut laden' }),
  );
  await screen.findByText('Synthetic saved');
  expect(posts().length).toBe(1);
  expect(
    screen.queryByText(
      'Kontakt gespeichert, die Liste konnte nicht neu geladen werden.',
    ),
  ).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Kontakte erneut laden' }),
  ).toBeNull();
});
test('a confirmed new contact stays visible when the following list load fails', async () => {
  let created = false;
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (options?.method === 'POST') {
      created = true;
      return Response.json({
        ...row,
        id: 'synthetic-new',
        name: 'Synthetic new',
      });
    }
    if (created) throw Error('offline');
    return Response.json([row]);
  });
  vi.stubGlobal('fetch', fetcher);
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  const dialog = await openCreate();
  fireEvent.change(within(dialog).getByLabelText('Nachname'), {
    target: { value: 'Synthetic new' },
  });
  submitSave(dialog);
  await screen.findByText(
    'Kontakt gespeichert, die Liste konnte nicht neu geladen werden.',
  );
  expect(screen.getByRole('link', { name: 'Synthetic new' })).toBeTruthy();
  expect(
    fetcher.mock.calls.filter(([, options]) => options?.method === 'POST'),
  ).toHaveLength(1);
});

test('a successful filter reload clears a saved-but-not-reloaded warning', async () => {
  let saved = false;
  let failNextList = false;
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options) {
      saved = true;
      return Response.json({ ...row, name: 'Synthetic saved' });
    }
    if (failNextList) {
      failNextList = false;
      throw Error('offline');
    }
    return Response.json([saved ? { ...row, name: 'Synthetic saved' } : row]);
  });
  vi.stubGlobal('fetch', fetcher);
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  const dialog = await openEdit('Synthetic Company');
  fireEvent.change(screen.getByLabelText('Nachname'), {
    target: { value: 'Synthetic saved' },
  });
  failNextList = true;
  submitSave(dialog);
  await screen.findByText(
    'Kontakt gespeichert, die Liste konnte nicht neu geladen werden.',
  );
  expect(
    screen.getByRole('button', { name: 'Kontakte erneut laden' }),
  ).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Kontakte suchen'), {
    target: { value: 'Synthetic' },
  });
  fireEvent.submit(screen.getByLabelText('Kontakte suchen').closest('form')!);
  await screen.findByText('Synthetic saved');
  expect(
    screen.queryByText(
      'Kontakt gespeichert, die Liste konnte nicht neu geladen werden.',
    ),
  ).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Kontakte erneut laden' }),
  ).toBeNull();
});
test('a stale list response cannot clear a newer reload warning', async () => {
  let finishSave: (response: Response) => void = () => {};
  let finishStale: (response: Response) => void = () => {};
  let listCalls = 0;
  const fetcher = vi.fn((url: string, options?: RequestInit) => {
    if (options)
      return new Promise<Response>((resolve) => {
        finishSave = resolve;
      });
    if (url.includes('q=stale'))
      return new Promise<Response>((resolve) => {
        finishStale = resolve;
      });
    listCalls += 1;
    if (listCalls === 1) return Promise.resolve(Response.json([row]));
    return Promise.reject(Error('offline'));
  });
  vi.stubGlobal('fetch', fetcher);
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  const dialog = await openEdit('Synthetic Company');
  fireEvent.change(screen.getByLabelText('Nachname'), {
    target: { value: 'Synthetic changed' },
  });
  submitSave(dialog);
  fireEvent.change(screen.getByLabelText('Kontakte suchen'), {
    target: { value: 'stale' },
  });
  fireEvent.submit(screen.getByLabelText('Kontakte suchen').closest('form')!);
  await act(async () => finishSave(Response.json(row)));
  await screen.findByText(
    'Kontakt gespeichert, die Liste konnte nicht neu geladen werden.',
  );
  await act(async () =>
    finishStale(Response.json([{ ...row, name: 'Stale list' }])),
  );
  expect(
    screen.getByText(
      'Kontakt gespeichert, die Liste konnte nicht neu geladen werden.',
    ),
  ).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Kontakte erneut laden' }),
  ).toBeTruthy();
  expect(screen.queryByText('Stale list')).toBeNull();
  expect(screen.getByText('Synthetic Company')).toBeTruthy();
});
test('duplicate-check success is a polite status while failures stay alerts', async () => {
  let duplicateCalls = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (!url.endsWith('/duplicates'))
        return Response.json(options ? row : [row]);
      duplicateCalls += 1;
      if (duplicateCalls > 1)
        return Response.json({ error: 'unavailable' }, { status: 503 });
      return Response.json([]);
    }),
  );
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  const dialog = await openEdit('Synthetic Company');
  fireEvent.click(screen.getByRole('button', { name: 'Dubletten prüfen' }));
  const success = await screen.findByText(
    'Keine möglichen Dubletten gefunden.',
  );
  expect(success.getAttribute('role')).toBe('status');
  expect(success.classList.contains('field-error')).toBe(false);
  expect(success.closest('[role="alert"]')).toBeNull();
  fireEvent.change(screen.getByLabelText('E-Mail-Adresse'), {
    target: { value: 'changed@example.invalid' },
  });
  expect(screen.queryByText('Keine möglichen Dubletten gefunden.')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Dubletten prüfen' }));
  const failure = await screen.findByText('Dublettenprüfung fehlgeschlagen.');
  expect(failure.getAttribute('role')).toBe('alert');
  expect(failure.classList.contains('field-error')).toBe(true);
  expect(dialog.contains(failure)).toBe(true);
});
test('returns focus to the plus action when the edited row disappears after saving', async () => {
  let saved = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (options) {
        saved = true;
        return Response.json(row);
      }
      return Response.json(saved ? [] : [row]);
    }),
  );
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  const dialog = await openEdit('Synthetic Company');
  fireEvent.change(screen.getByLabelText('Nachname'), {
    target: { value: 'Synthetic gone' },
  });
  submitSave(dialog);
  await screen.findByText('Kontakt gespeichert.');
  expect(await screen.findByText('Keine Kontakte gefunden.')).toBeTruthy();
  // Save, reload and focus return are one async chain; under the coverage
  // run on a loaded machine it took longer than the 1s default (flaky gate).
  await waitFor(
    () =>
      expect(screen.getByRole('button', { name: 'Kontakt anlegen' })).toBe(
        document.activeElement,
      ),
    { timeout: 4000 },
  );
});
test('deep links without a matching row stay honest and never open a stale editor', async () => {
  vi.stubGlobal('fetch', listFetcher());
  window.history.replaceState(null, '', '/#contact-does-not-exist');
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  expect(screen.queryByRole('dialog')).toBeNull();
  cleanup();
  window.history.replaceState(null, '', '/?q=nomatch#contact-synthetic');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json([])),
  );
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Keine Kontakte gefunden.');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByText('Synthetic Company')).toBeNull();
});
test('the contact name opens its record and the related events stay honest for one, none and unavailable answers', async () => {
  let calls = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (!url.endsWith('/events')) return Response.json([row]);
      if (calls++ === 0)
        return Response.json([
          {
            id: 'synthetic-event',
            name: 'Fictional linked event',
            eventDate: '2026-10-16',
          },
        ]);
      if (calls === 2) return Response.json([]);
      return new Response(null, { status: 500 });
    }),
  );
  render(<ContactPanel csrfToken="csrf" />);
  const link = await screen.findByRole('link', { name: 'Synthetic Company' });
  fireEvent.click(link);
  const details = await screen.findByRole('region', {
    name: 'Kontakt-Details',
  });
  expect(
    (
      await within(details).findByRole('link', {
        name: 'Fictional linked event',
      })
    ).getAttribute('href'),
  ).toBe('#event-synthetic-event');
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Kontakte – Kontakt-Details schließen',
    }),
  );
  await waitFor(() => expect(window.location.hash).toBe('#contacts'));
  fireEvent.click(screen.getByRole('link', { name: 'Synthetic Company' }));
  await within(
    await screen.findByRole('region', { name: 'Kontakt-Details' }),
  ).findByText('Keine zugeordneten Events.');
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Kontakte – Kontakt-Details schließen',
    }),
  );
  await waitFor(() => expect(window.location.hash).toBe('#contacts'));
  fireEvent.click(screen.getByRole('link', { name: 'Synthetic Company' }));
  await within(
    await screen.findByRole('region', { name: 'Kontakt-Details' }),
  ).findByText('Zugeordnete Events konnten nicht geladen werden.');
  // The old panel-wide block under the list is gone with the event action.
  expect(
    screen.queryByRole('navigation', { name: 'Zugeordnete Events' }),
  ).toBeNull();
});
test('contact search keeps the newest result when an older request finishes later', async () => {
  let resolveOld!: (response: Response) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      url === '/api/v1/contacts'
        ? new Promise<Response>((resolve) => {
            resolveOld = resolve;
          })
        : Promise.resolve(
            Response.json([{ ...row, name: 'Synthetic fresh contact' }]),
          ),
    ),
  );
  render(<ContactPanel csrfToken="csrf" />);
  fireEvent.change(screen.getByLabelText('Kontakte suchen'), {
    target: { value: 'fresh' },
  });
  fireEvent.submit(screen.getByLabelText('Kontakte suchen').closest('form')!);
  await screen.findByText('Synthetic fresh contact');
  await act(async () => resolveOld(Response.json([row])));
  expect(screen.queryByText('Synthetic Company')).toBeNull();
});
test('reapplying the global query resets a local contact search even when the URL is unchanged', async () => {
  window.history.replaceState(null, '', '/?q=Synthetic');
  const fetcher = vi.fn().mockImplementation(async () => Response.json([row]));
  vi.stubGlobal('fetch', fetcher);
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  fireEvent.change(screen.getByLabelText('Kontakte suchen'), {
    target: { value: 'local' },
  });
  fireEvent.submit(screen.getByLabelText('Kontakte suchen').closest('form')!);
  act(() => updateUrlSearch({ q: 'Synthetic' }));
  expect(
    (screen.getByLabelText('Kontakte suchen') as HTMLInputElement).value,
  ).toBe('Synthetic');
});
test('a contact deep link opens the matching record and keeps its editor reachable', async () => {
  window.history.replaceState(null, '', '/#contact-synthetic');
  vi.stubGlobal('fetch', listFetcher());
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  expect(document.getElementById('contact-synthetic')).toBeTruthy();
  // BKP011.1: the hash does not only scroll, it opens the reading record.
  const details = await screen.findByRole('region', {
    name: 'Kontakt-Details',
  });
  expect(
    within(details).getByRole('heading', { name: 'Synthetic Company' }),
  ).toBeTruthy();
  // The open record hides its row and offers its own edit action.
  fireEvent.click(
    within(details).getByRole('button', { name: 'Kontaktdaten bearbeiten' }),
  );
  fireEvent.click(
    within(details).getByRole('button', {
      name: 'Adresse suchen oder Dubletten prüfen',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Kontakt bearbeiten',
  });
  expect((screen.getByLabelText('Firmenname') as HTMLInputElement).value).toBe(
    'Synthetic Company',
  );
  fireEvent.keyDown(dialog, { key: 'Escape' });
});
test('typed placeholders never replace stored contact input on focus', async () => {
  vi.stubGlobal('fetch', listFetcher([row]));
  vi.stubGlobal(
    'confirm',
    vi.fn(() => true),
  );
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  const dialog = await openEdit('Synthetic Company');
  const email = screen.getByLabelText('E-Mail-Adresse') as HTMLInputElement;
  const name = screen.getByLabelText('Firmenname') as HTMLInputElement;
  const street = screen.getByLabelText(
    'Straße und Hausnummer',
  ) as HTMLInputElement;
  expect([name.placeholder, email.placeholder, street.placeholder]).toEqual([
    '',
    '',
    '',
  ]);
  name.focus();
  email.focus();
  fireEvent.change(email, {
    target: { value: email.value + '.extra' },
  });
  expect(name.value).toBe('Synthetic Company');
  expect(street.value).toBe('Synthetic Street 1');
  expect(email.value).toBe('synthetic@example.invalid.extra');
  fireEvent.keyDown(dialog, { key: 'Escape' });
});
test('retains the existing CSV export in the quiet toolbar', async () => {
  vi.stubGlobal('fetch', listFetcher());
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  const exportLink = screen.getByRole('link', {
    name: 'Kontakte als CSV exportieren',
  });
  expect(exportLink.getAttribute('href')).toBe('/api/v1/contacts/export.csv');
  // The file keeps its name even if the response header is lost on the way.
  expect(exportLink.getAttribute('download')).toBe('contacts.csv');
});
test('contacts suggest duplicates and archive through the edit dialog with direct communication links', async () => {
  let rows = [row];
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url.endsWith('/duplicates')) return Response.json([row]);
    if (options) rows = [{ ...row, ...JSON.parse(String(options.body)) }];
    return Response.json(options ? rows[0] : rows);
  });
  vi.stubGlobal('fetch', fetcher);
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  const dialog = await openEdit('Synthetic Company');
  // BKP011.1: `@` stays literal (RFC 6068) and the number reaches the dialler
  // without the formatting characters of the stored value.
  // UI-BKP-12: the table shows the address and the number themselves.
  expect(
    screen
      .getByRole('link', { name: 'synthetic@example.invalid' })
      .getAttribute('href'),
  ).toBe('mailto:synthetic@example.invalid');
  expect(
    screen.getByRole('link', { name: '030 000000' }).getAttribute('href'),
  ).toBe('tel:030000000');
  fireEvent.click(screen.getByRole('button', { name: 'Dubletten prüfen' }));
  await screen.findByText('Mögliche Dubletten: Synthetic Company');
  fireEvent.change(screen.getByLabelText('Kontaktzustand'), {
    target: { value: 'archived' },
  });
  submitSave(dialog);
  await screen.findByText('Synthetic Company');
  expect(screen.getByText('Archiviert')).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
});
test('shows separate labeled call targets for landline and mobile without duplicating a number', async () => {
  vi.stubGlobal(
    'fetch',
    listFetcher([{ ...row, phone: '+49 30 000', mobile: '+49 170 000' }]),
  );
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  expect(screen.getByText('Festnetz')).toBeTruthy();
  expect(screen.getByText('Mobil')).toBeTruthy();
  expect(
    screen.getByRole('link', { name: '+49 30 000' }).getAttribute('href'),
  ).toBe('tel:+4930000');
  expect(
    screen.getByRole('link', { name: '+49 170 000' }).getAttribute('href'),
  ).toBe('tel:+49170000');
});
test('the row menu closes on Escape back to its toggle', async () => {
  vi.stubGlobal('fetch', listFetcher());
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  const toggle = screen.getByRole('button', {
    name: 'Weitere Aktionen: Synthetic Company',
  });
  fireEvent.click(toggle);
  const edit = screen.getByRole('button', {
    name: 'Kontakt bearbeiten: Synthetic Company',
  });
  edit.focus();
  fireEvent.keyDown(edit, { key: 'Enter' });
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  fireEvent.keyDown(edit, { key: 'Escape' });
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(toggle);
});
// DESIGN-108: letters, the archive at the end, and views that only narrow.
test('the directory groups by letter, keeps the archive last and narrows by view', async () => {
  const rows = [
    { ...row, id: 'a', name: 'Ärztehaus Fiktiv' },
    { ...row, id: 'b', name: 'Beispiel, Bea', kind: 'private' },
    { ...row, id: 'n', name: '3 Fiktive Brüder' },
    { ...row, id: 'z', name: 'Archivierte Firma', state: 'archived' },
  ].map((entry, index) => ({
    ...entry,
    nextEvent:
      index === 1
        ? {
            id: 'event-one',
            name: 'Fictional party',
            date: '2031-07-12',
            status: 'booked',
          }
        : null,
  }));
  vi.stubGlobal('fetch', listFetcher(rows));
  render(<ContactPanel csrfToken="csrf" showHeading={false} />);
  await screen.findByText('Ärztehaus Fiktiv');
  expect(
    screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
  ).toEqual(['A 1', 'B 1', '# 1', 'Archiviert 1']);
  const next = screen.getByRole('link', { name: '12.07.2031 Fictional party' });
  expect(next.getAttribute('href')).toBe('#event-event-one');
  const views = screen.getByRole('group', { name: 'Ansicht' });
  fireEvent.click(
    within(views).getByRole('button', { name: 'Mit kommendem Event 1' }),
  );
  expect(screen.queryByText('Ärztehaus Fiktiv')).toBeNull();
  expect(screen.getByText('Beispiel, Bea')).toBeTruthy();
  fireEvent.click(within(views).getByRole('button', { name: 'Firmen 3' }));
  expect(screen.queryByText('Beispiel, Bea')).toBeNull();
  expect(screen.getByText('3 Kontakte')).toBeTruthy();
});
test('an empty view offers the way back to all contacts', async () => {
  vi.stubGlobal('fetch', listFetcher());
  render(<ContactPanel csrfToken="csrf" showHeading={false} />);
  await screen.findByText('Synthetic Company');
  fireEvent.click(screen.getByRole('button', { name: /^Privat/ }));
  expect(screen.getByText('Keine Kontakte gefunden.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Alle Kontakte zeigen' }));
  expect(screen.getByText('Synthetic Company')).toBeTruthy();
});
test('the list follows the typing, and an open record steps aside for the hits', async () => {
  const fetcher = vi.fn(async (url: string) =>
    Response.json(
      url.endsWith('/events')
        ? []
        : url.includes('?q=')
          ? [{ ...row, id: 'second', name: 'Synthetic Second' }]
          : [row],
    ),
  );
  vi.stubGlobal('fetch', fetcher);
  render(<ContactPanel csrfToken="csrf" showHeading={false} />);
  await screen.findByText('Synthetic Company');
  window.location.hash = 'contact-synthetic';
  await screen.findByRole('region', { name: 'Kontakt-Details' });
  const input = screen.getByLabelText('Kontakte suchen');
  input.focus();
  fireEvent.change(input, { target: { value: 'second' } });
  await screen.findByText('Synthetic Second');
  expect(fetcher).toHaveBeenLastCalledWith('/api/v1/contacts?q=second');
  expect(screen.queryByRole('region', { name: 'Kontakt-Details' })).toBeNull();
  expect(window.location.hash).toBe('#contacts');
  expect(document.activeElement).toBe(input);
});
test('the row menu offers every stored number', async () => {
  vi.stubGlobal(
    'fetch',
    listFetcher([{ ...row, phone: '+49 30 000', mobile: '+49 170 000' }]),
  );
  render(<ContactPanel csrfToken="csrf" />);
  await screen.findByText('Synthetic Company');
  await openRowMenu('Synthetic Company');
  expect(
    screen
      .getByRole('link', { name: 'Festnetz anrufen: +49 30 000' })
      .getAttribute('href'),
  ).toBe('tel:+4930000');
  expect(
    screen.getByRole('link', { name: 'Mobil anrufen: +49 170 000' }),
  ).toBeTruthy();
  // The quick action dials the mobile number.
  expect(
    screen
      .getByRole('link', { name: 'Anrufen: Synthetic Company' })
      .getAttribute('href'),
  ).toBe('tel:+49170000');
});
