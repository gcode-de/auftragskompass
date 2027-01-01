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
import { ProductPanel } from '../../apps/admin/src/ProductPanel.js';
import {
  SmallBusinessProvider,
  zeroRate,
} from '../../apps/admin/src/small-business.js';
const summaryText = (value: string) => (_: string, element: Element | null) =>
  element?.classList.contains('product-summary') === true &&
  element.textContent?.replace(/\s+/g, ' ').trim() === value;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const row = {
  id: 'synthetic',
  version: 1,
  name: 'Synthetic product',
  description: 'Fictional',
  unit: 'Stück',
  priceMinor: 1999,
  priceBasis: 'gross',
  taxBasisPoints: 1900,
  state: 'active',
  position: 0,
};
const service = {
  ...row,
  id: 'synthetic-service',
  version: 2,
  name: 'Synthetic service',
  description: 'Stundenweise Betreuung',
  unit: 'Stunde',
  priceMinor: 0,
  priceBasis: 'net',
  taxBasisPoints: 0,
  state: 'inactive',
  position: 1,
};
const retired = {
  ...row,
  id: 'synthetic-retired',
  version: 4,
  name: 'Synthetic retired',
  description: 'Fictional archive',
  unit: 'Pauschale',
  priceMinor: 12345,
  priceBasis: 'gross',
  taxBasisPoints: 700,
  state: 'archived',
  position: 2,
};
const rowText = 'Synthetic product – 19,99 € Brutto – 19 % – Stück – Aktiv';
const serviceText = 'Synthetic service – 0,00 € Netto – 0 % – Stunde – Inaktiv';
const retiredText =
  'Synthetic retired – 123,45 € Brutto – 7 % – Pauschale – Archiviert';
const listFetcher = (rows: (typeof row)[] = [row]) =>
  vi.fn(async (_url: string, options?: RequestInit) =>
    Response.json(options ? rows[0] : rows),
  );
function crudFetcher(initial: (typeof row)[], log?: Record<string, unknown>[]) {
  let rows = [...initial];
  let created = 0;
  return vi.fn(async (url: string, options?: RequestInit) => {
    if (!options) return Response.json(rows);
    const body = JSON.parse(String(options.body)) as Record<string, unknown>;
    log?.push(body);
    if (options.method === 'PUT') {
      const id = String(url).split('/').pop();
      rows = rows.map((entry) =>
        entry.id === id
          ? ({ ...entry, ...body, id: entry.id } as typeof row)
          : entry,
      );
      return Response.json(rows.find((entry) => entry.id === id));
    }
    created += 1;
    const entry = {
      ...row,
      ...body,
      id: 'synthetic-created-' + String(created),
      version: 1,
    } as typeof row;
    rows = [...rows, entry];
    return Response.json(entry);
  });
}
function mutations(fetcher: { mock: { calls: unknown[][] } }) {
  return fetcher.mock.calls.filter((call) => Boolean(call[1]));
}
async function openCreate() {
  fireEvent.click(screen.getByRole('button', { name: 'Produkt anlegen' }));
  return screen.findByRole('dialog', { name: 'Produkt anlegen' });
}
async function openEdit(name: string) {
  const trigger = screen.getByRole('button', {
    name: 'Produkt bearbeiten: ' + name,
  });
  trigger.focus();
  fireEvent.click(trigger);
  return screen.findByRole('dialog', { name: 'Produkt bearbeiten' });
}
function actionToggle(name: string) {
  return screen.getByRole('button', { name: `Weitere Aktionen für ${name}` });
}
function openActions(name: string) {
  const toggle = actionToggle(name);
  if (toggle.getAttribute('aria-expanded') !== 'true') fireEvent.click(toggle);
  return toggle;
}
function form(dialog: HTMLElement) {
  return within(dialog)
    .getByRole('button', { name: /Produkt speichern|Wird gespeichert/ })
    .closest('form')!;
}
function submitSave(dialog: HTMLElement) {
  fireEvent.submit(form(dialog));
}

test('the product page leads with its list, toolbar and no exposed editor', async () => {
  vi.stubGlobal('fetch', listFetcher([row, service, retired]));
  render(<ProductPanel csrfToken="csrf" />);
  const products = screen.getByRole('region', { name: 'Produkte' });
  expect(products.getAttribute('aria-busy')).toBe('true');
  expect(screen.getByText('Produkte werden geladen …')).toBeTruthy();
  await within(products).findByText(summaryText(rowText));
  expect(products.getAttribute('aria-busy')).toBe('false');
  expect(screen.queryByText('Produkte werden geladen …')).toBeNull();
  expect(within(products).getByRole('heading', { level: 2 })).toBeTruthy();
  // The editor exists only while the dialog is open: nothing of it is in the
  // tab path of the section itself.
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByLabelText('Produktname')).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Produkt speichern' }),
  ).toBeNull();
  expect(screen.queryByLabelText('Produktbeschreibung')).toBeNull();
  const search = screen.getByLabelText('Produkte suchen');
  expect(search.closest('form')).toBeNull();
  expect(
    search.closest('.product-toolbar')!.nextElementSibling?.localName,
  ).not.toBe('form');
  expect(screen.getByLabelText('Zustand filtern')).toBeTruthy();
  // DESIGN-92 (UX-Review Nr. 44): the create action carries its visible
  // label because the empty state names it, and the healthy list offers no
  // manual refresh - saving reloads the list itself.
  const create = screen.getByRole('button', { name: 'Produkt anlegen' });
  expect(create.textContent).toBe('Produkt anlegen');
  expect(
    screen.queryByRole('button', { name: 'Produkte aktualisieren' }),
  ).toBeNull();
});

test('the plus action opens one accessible dialog with focus, trap, dirty guard and focus return', async () => {
  vi.stubGlobal('fetch', listFetcher());
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  const create = screen.getByRole('button', { name: 'Produkt anlegen' });
  create.focus();
  const dialog = await openCreate();
  expect(dialog.tagName).toBe('DIALOG');
  const labelledBy = dialog.getAttribute('aria-labelledby')!;
  expect(document.getElementById(labelledBy)?.textContent).toBe(
    'Produkt anlegen',
  );
  expect(screen.getByLabelText('Produktname')).toBe(document.activeElement);
  const close = within(dialog).getByRole('button', {
    name: 'Dialog schließen',
  });
  expect(close.getAttribute('title')).toBe('Dialog schließen');
  const save = within(dialog).getByRole('button', {
    name: 'Produkt speichern',
  });
  // A native modal dialog: the browser keeps the focus inside and makes the
  // page behind inert, so no own focus trap is needed.
  expect(dialog.tagName).toBe('DIALOG');
  expect(dialog.hasAttribute('open')).toBe(true);
  expect(close).toBeTruthy();
  expect(save).toBeTruthy();
  // An untouched dialog closes without asking and returns focus to its trigger.
  const confirm = vi.fn(() => true);
  vi.stubGlobal('confirm', confirm);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
  expect(confirm).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(create).toBe(document.activeElement);
  const second = await openCreate();
  fireEvent.keyDown(second, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(create).toBe(document.activeElement);
  // A changed draft needs the explicit discard confirmation.
  const third = await openCreate();
  expect(hasUnsavedChanges()).toBe(false);
  fireEvent.change(within(third).getByLabelText('Produktname'), {
    target: { value: 'Fictional unsaved product' },
  });
  expect(hasUnsavedChanges()).toBe(true);
  const deny = vi.fn(() => false);
  vi.stubGlobal('confirm', deny);
  fireEvent.click(within(third).getByRole('button', { name: 'Abbrechen' }));
  expect(deny).toHaveBeenCalledWith(
    'Ungespeicherte Eingaben verwerfen und den Produktdialog schließen?',
  );
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect((screen.getByLabelText('Produktname') as HTMLInputElement).value).toBe(
    'Fictional unsaved product',
  );
  vi.stubGlobal(
    'confirm',
    vi.fn(() => true),
  );
  fireEvent.keyDown(third, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(hasUnsavedChanges()).toBe(false);
});

test('duplicate opens a new record and copies the state one to one', async () => {
  const fetcher = crudFetcher([row, retired]);
  vi.stubGlobal('fetch', fetcher);
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  let dialog = await openEdit('Synthetic product');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  openActions('Synthetic product');
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Produkt duplizieren: Synthetic product',
    }),
  );
  dialog = await screen.findByRole('dialog', { name: 'Produkt anlegen' });
  expect(
    (within(dialog).getByLabelText('Produktname') as HTMLInputElement).value,
  ).toBe('Synthetic product (Kopie)');
  fireEvent.change(within(dialog).getByLabelText('Preis in Euro'), {
    target: { value: '0,01' },
  });
  fireEvent.change(within(dialog).getByLabelText('Preisbasis'), {
    target: { value: 'net' },
  });
  submitSave(dialog);
  await screen.findByText('Produkt gespeichert.');
  await screen.findByText(
    summaryText(
      'Synthetic product (Kopie) – 0,01 € Netto – 19 % – Stück – Aktiv',
    ),
  );
  expect(fetcher).toHaveBeenCalledWith(
    '/api/v1/products',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({
        name: 'Synthetic product (Kopie)',
        description: 'Fictional',
        unit: 'Stück',
        priceMinor: 1,
        priceBasis: 'net',
        taxBasisPoints: 1900,
        position: 0,
        state: 'active',
        printLayout: false,
      }),
    }),
  );
  // The original row is untouched by its copy.
  expect(screen.getByText(summaryText(rowText))).toBeTruthy();
  dialog = await openEdit('Synthetic product (Kopie)');
  fireEvent.change(within(dialog).getByLabelText('Produktzustand'), {
    target: { value: 'archived' },
  });
  submitSave(dialog);
  await screen.findByText(
    summaryText(
      'Synthetic product (Kopie) – 0,01 € Netto – 19 % – Stück – Archiviert',
    ),
  );
  // A copy of an archived product stays archived: no invented activation rule.
  openActions('Synthetic retired');
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Produkt duplizieren: Synthetic retired',
    }),
  );
  const archivedCopy = await screen.findByRole('dialog', {
    name: 'Produkt anlegen',
  });
  expect(
    (within(archivedCopy).getByLabelText('Produktzustand') as HTMLSelectElement)
      .value,
  ).toBe('archived');
  expect(
    (within(archivedCopy).getByLabelText('Produktname') as HTMLInputElement)
      .value,
  ).toBe('Synthetic retired (Kopie)');
});

test('keeps the field contract, its defaults and the 0 and maximum amounts', async () => {
  const posted: Record<string, unknown>[] = [];
  vi.stubGlobal('fetch', crudFetcher([row, retired], posted));
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  let dialog = await openCreate();
  const fields: [string, string, string][] = [
    ['Produktname', '', '120'],
    ['Produktbeschreibung', '', '2000'],
    ['Einheit', 'Stück', '40'],
    ['Preis in Euro', '0.00', '17'],
    ['Steuersatz in Prozent', '19.00', '6'],
  ];
  for (const [label, value, maxLength] of fields) {
    const input = within(dialog).getByLabelText(label) as HTMLInputElement;
    expect(input.value).toBe(value);
    expect(input.maxLength).toBe(Number(maxLength));
    if (label !== 'Produktbeschreibung') expect(input.required).toBe(true);
  }
  expect(
    (within(dialog).getByLabelText('Preisbasis') as HTMLSelectElement).value,
  ).toBe('gross');
  const position = within(dialog).getByLabelText(
    'Produktsortierung',
  ) as HTMLInputElement;
  expect(position.value).toBe('0');
  expect(position.type).toBe('number');
  expect(position.min).toBe('0');
  expect(position.max).toBe('9999');
  expect(position.required).toBe(true);
  expect(
    (within(dialog).getByLabelText('Produktzustand') as HTMLSelectElement)
      .value,
  ).toBe('active');
  // Zero price and zero tax are valid and stay exact.
  fireEvent.change(within(dialog).getByLabelText('Produktname'), {
    target: { value: 'Synthetic free' },
  });
  fireEvent.change(within(dialog).getByLabelText('Produktbeschreibung'), {
    target: { value: 'Fictional free note' },
  });
  fireEvent.change(within(dialog).getByLabelText('Einheit'), {
    target: { value: 'Pauschale' },
  });
  fireEvent.change(within(dialog).getByLabelText('Produktsortierung'), {
    target: { value: '7' },
  });
  fireEvent.change(within(dialog).getByLabelText('Preis in Euro'), {
    target: { value: '0,00' },
  });
  fireEvent.change(within(dialog).getByLabelText('Steuersatz in Prozent'), {
    target: { value: '0' },
  });
  submitSave(dialog);
  await screen.findByText(
    summaryText('Synthetic free – 0,00 € Brutto – 0 % – Pauschale – Aktiv'),
  );
  expect(posted[0]).toMatchObject({
    name: 'Synthetic free',
    description: 'Fictional free note',
    unit: 'Pauschale',
    priceMinor: 0,
    priceBasis: 'gross',
    taxBasisPoints: 0,
    position: 7,
    state: 'active',
    printLayout: false,
  });
  // The largest exact amount and the 100 % ceiling survive unchanged.
  dialog = await openCreate();
  fireEvent.change(within(dialog).getByLabelText('Produktname'), {
    target: { value: 'Synthetic maximum' },
  });
  fireEvent.change(within(dialog).getByLabelText('Preis in Euro'), {
    target: { value: '90071992547409.91' },
  });
  fireEvent.change(within(dialog).getByLabelText('Steuersatz in Prozent'), {
    target: { value: '100' },
  });
  submitSave(dialog);
  await screen.findByText(
    summaryText(
      'Synthetic maximum – 90.071.992.547.409,91 € Brutto – 100 % – Stück – Aktiv',
    ),
  );
  expect(posted[1]!.priceMinor).toBe(Number.MAX_SAFE_INTEGER);
  expect(posted[1]!.taxBasisPoints).toBe(10000);
  expect(posted[1]!.version).toBeUndefined();
  // Editing sends the read version, the chosen state and the PRINT-01 mark.
  dialog = await openEdit('Synthetic product');
  fireEvent.change(within(dialog).getByLabelText('Produktzustand'), {
    target: { value: 'inactive' },
  });
  const layout = within(dialog).getByLabelText(
    'Enthält individuelles Drucklayout',
  ) as HTMLInputElement;
  expect(layout.checked).toBe(false);
  fireEvent.click(layout);
  submitSave(dialog);
  await screen.findByText(
    summaryText('Synthetic product – 19,99 € Brutto – 19 % – Stück – Inaktiv'),
  );
  expect(posted[2]!.version).toBe(1);
  expect(posted[2]!.state).toBe('inactive');
  expect(posted[2]!.printLayout).toBe(true);
});

test('reports invalid decimal values per field and never sends a request', async () => {
  const fetcher = crudFetcher([row]);
  vi.stubGlobal('fetch', fetcher);
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  const dialog = await openCreate();
  fireEvent.change(within(dialog).getByLabelText('Produktname'), {
    target: { value: 'Synthetic decimal' },
  });
  const price = within(dialog).getByLabelText(
    'Preis in Euro',
  ) as HTMLInputElement;
  for (const [value, text] of [
    ['1.001', 'Preis in Euro: höchstens zwei Nachkommastellen erlaubt.'],
    [
      '12,3,4',
      'Preis in Euro: gültige Zahl mit höchstens zwei Nachkommastellen eingeben.',
    ],
    ['999999999999999', 'Preis in Euro: Wert zu groß.'],
    [
      '-1',
      'Preis in Euro: gültige Zahl mit höchstens zwei Nachkommastellen eingeben.',
    ],
  ] as const) {
    fireEvent.change(price, { target: { value } });
    submitSave(dialog);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(text);
    await waitFor(() => expect(document.activeElement).toBe(alert));
    expect(price.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('dialog')).toBeTruthy();
  }
  expect(mutations(fetcher)).toHaveLength(0);
  fireEvent.change(price, { target: { value: '19,99' } });
  expect(price.hasAttribute('aria-invalid')).toBe(false);
  const tax = within(dialog).getByLabelText(
    'Steuersatz in Prozent',
  ) as HTMLInputElement;
  fireEvent.change(tax, { target: { value: '1.001' } });
  submitSave(dialog);
  const taxAlert = await screen.findByRole('alert');
  expect(taxAlert.textContent).toBe(
    'Steuersatz in Prozent: höchstens zwei Nachkommastellen erlaubt.',
  );
  expect(tax.getAttribute('aria-invalid')).toBe('true');
  expect(price.hasAttribute('aria-invalid')).toBe(false);
  expect(mutations(fetcher)).toHaveLength(0);
  fireEvent.change(tax, { target: { value: '19' } });
  submitSave(dialog);
  await screen.findByText('Produkt gespeichert.');
  expect(mutations(fetcher)).toHaveLength(1);
});

test('filters by name, description, unit and state and keeps the filter across editing', async () => {
  vi.stubGlobal('fetch', crudFetcher([row, service, retired]));
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  const search = screen.getByLabelText('Produkte suchen') as HTMLInputElement;
  const state = screen.getByLabelText('Zustand filtern') as HTMLSelectElement;
  expect(search.value).toBe('');
  expect(state.value).toBe('');
  expect(Array.from(state.options).map((option) => option.textContent)).toEqual(
    ['Alle Zustände', 'Aktiv', 'Inaktiv', 'Archiviert'],
  );
  fireEvent.change(search, { target: { value: 'BETREUUNG' } });
  expect(screen.getByText(summaryText(serviceText))).toBeTruthy();
  expect(screen.queryByText(summaryText(rowText))).toBeNull();
  fireEvent.change(search, { target: { value: 'stunde' } });
  expect(screen.getByText(summaryText(serviceText))).toBeTruthy();
  expect(screen.queryByText(summaryText(rowText))).toBeNull();
  fireEvent.change(search, { target: { value: 'retired' } });
  expect(screen.getByText(summaryText(retiredText))).toBeTruthy();
  expect(screen.queryByText(summaryText(serviceText))).toBeNull();
  fireEvent.change(search, { target: { value: 'No such product' } });
  expect(
    screen.getByText('Keine Treffer für die aktuellen Filter.'),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Filter zurücksetzen' }));
  expect(search.value).toBe('');
  expect(screen.getByText(summaryText(rowText))).toBeTruthy();
  fireEvent.change(state, { target: { value: 'archived' } });
  expect(screen.getByText(summaryText(retiredText))).toBeTruthy();
  expect(screen.queryByText(summaryText(rowText))).toBeNull();
  fireEvent.change(state, { target: { value: 'inactive' } });
  expect(screen.getByText(summaryText(serviceText))).toBeTruthy();
  expect(screen.queryByText(summaryText(retiredText))).toBeNull();
  fireEvent.change(state, { target: { value: 'archived' } });
  let dialog = await openEdit('Synthetic retired');
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(search.value).toBe('');
  expect(state.value).toBe('archived');
  dialog = await openEdit('Synthetic retired');
  fireEvent.change(within(dialog).getByLabelText('Produktname'), {
    target: { value: 'Synthetic retired renamed' },
  });
  submitSave(dialog);
  await screen.findByText(
    summaryText(
      'Synthetic retired renamed – 123,45 € Brutto – 7 % – Pauschale – Archiviert',
    ),
  );
  expect(search.value).toBe('');
  expect(state.value).toBe('archived');
  expect(screen.queryByText(summaryText(rowText))).toBeNull();
});

test('separates an empty catalogue from a filter without matches', async () => {
  vi.stubGlobal('fetch', listFetcher([]));
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(/Noch keine Produkte/);
  expect(screen.queryByText(/Keine Treffer/)).toBeNull();
  // DESIGN-92: the empty state names „Produkt anlegen“ and the action it
  // names is visibly labeled; no manual refresh sits in the healthy list.
  expect(
    screen.getByRole('button', { name: 'Produkt anlegen' }).textContent,
  ).toBe('Produkt anlegen');
  expect(
    screen.queryByRole('button', { name: 'Produkte aktualisieren' }),
  ).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Filter zurücksetzen' }),
  ).toBeNull();
  cleanup();
  vi.stubGlobal('fetch', listFetcher([row, service]));
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  fireEvent.change(screen.getByLabelText('Produkte suchen'), {
    target: { value: 'No such product' },
  });
  await screen.findByText(/Keine Treffer/);
  expect(screen.queryByText(/Noch keine Produkte/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Filter zurücksetzen' }));
  expect(screen.getByText(summaryText(rowText))).toBeTruthy();
  expect(screen.queryByText(/Keine Treffer/)).toBeNull();
});

test('names price basis, tax, unit and state in every row', async () => {
  vi.stubGlobal('fetch', listFetcher([row, service, retired]));
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  expect(screen.getByText('Synthetic product').tagName).toBe('STRONG');
  expect(screen.getByText(summaryText(serviceText))).toBeTruthy();
  expect(screen.getByText(summaryText(retiredText))).toBeTruthy();
  for (const item of screen.getAllByRole('listitem'))
    expect(item.textContent).toMatch(/Brutto|Netto/);
});

test('keeps the dialog and its values after a conflict and a rejected save', async () => {
  const errors = ['conflict', 'invalid'];
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (!options) return Response.json([row]);
    return Response.json({ error: errors.shift() }, { status: 409 });
  });
  vi.stubGlobal('fetch', fetcher);
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  const dialog = await openEdit('Synthetic product');
  fireEvent.change(within(dialog).getByLabelText('Produktname'), {
    target: { value: 'Synthetic draft product' },
  });
  for (const text of [/Inzwischen geändert/, /Speichern fehlgeschlagen/]) {
    submitSave(dialog);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(text);
    await waitFor(() => expect(document.activeElement).toBe(alert));
  }
  expect((screen.getByLabelText('Produktname') as HTMLInputElement).value).toBe(
    'Synthetic draft product',
  );
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(mutations(fetcher)).toHaveLength(2);
  const sent = (mutations(fetcher)[0] as unknown[])[1] as RequestInit;
  expect((JSON.parse(String(sent.body)) as { version: number }).version).toBe(
    1,
  );
});

test('reports a saved product honestly when the list load fails and retries with GET only', async () => {
  let listCalls = 0;
  let failList = false;
  let saved = false;
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (options) {
      saved = true;
      return Response.json({
        ...row,
        name: 'Synthetic saved product',
        version: 2,
      });
    }
    listCalls += 1;
    if (failList && listCalls > 1) throw Error('offline');
    return Response.json([
      saved ? { ...row, name: 'Synthetic saved product', version: 2 } : row,
    ]);
  });
  vi.stubGlobal('fetch', fetcher);
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  failList = true;
  const dialog = await openEdit('Synthetic product');
  fireEvent.change(within(dialog).getByLabelText('Produktname'), {
    target: { value: 'Synthetic saved product' },
  });
  submitSave(dialog);
  await screen.findByText('Produkt gespeichert.');
  expect(screen.queryByRole('dialog')).toBeNull();
  // The confirmed row from the response is visible even without the reload.
  expect(
    screen.getByText(
      summaryText(
        'Synthetic saved product – 19,99 € Brutto – 19 % – Stück – Aktiv',
      ),
    ),
  ).toBeTruthy();
  await screen.findByText(
    'Produkt gespeichert, die Liste konnte nicht aktualisiert werden.',
  );
  expect(mutations(fetcher)).toHaveLength(1);
  await waitFor(() =>
    expect(
      screen.getByRole('button', {
        name: 'Produkt bearbeiten: Synthetic saved product',
      }),
    ).toBe(document.activeElement),
  );
  await act(async () => {
    fireEvent.click(
      screen.getByRole('button', { name: 'Produkte erneut laden' }),
    );
  });
  expect(
    screen.getByText(
      'Produkt gespeichert, die Liste konnte nicht aktualisiert werden.',
    ),
  ).toBeTruthy();
  expect(mutations(fetcher)).toHaveLength(1);
  failList = false;
  fireEvent.click(
    screen.getByRole('button', { name: 'Produkte erneut laden' }),
  );
  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: 'Produkte erneut laden' }),
    ).toBeNull(),
  );
  expect(
    screen.getByText(
      summaryText(
        'Synthetic saved product – 19,99 € Brutto – 19 % – Stück – Aktiv',
      ),
    ),
  ).toBeTruthy();
  expect(mutations(fetcher)).toHaveLength(1);
});

test('returns focus to the create action when the filtered row disappears after saving', async () => {
  vi.stubGlobal('fetch', crudFetcher([row, service]));
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  fireEvent.change(screen.getByLabelText('Zustand filtern'), {
    target: { value: 'active' },
  });
  expect(screen.queryByText(summaryText(serviceText))).toBeNull();
  const dialog = await openEdit('Synthetic product');
  fireEvent.change(within(dialog).getByLabelText('Produktzustand'), {
    target: { value: 'archived' },
  });
  submitSave(dialog);
  await screen.findByText('Produkt gespeichert.');
  // The row no longer matches the filter, so focus falls back to the create
  // action instead of being lost with the removed row.
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Produkt anlegen' })).toBe(
      document.activeElement,
    ),
  );
  expect(screen.queryByText(/Synthetic product/)).toBeNull();
  expect(
    (screen.getByLabelText('Zustand filtern') as HTMLSelectElement).value,
  ).toBe('active');
});

test('a double submit sends exactly one mutation and holds the dialog open while saving', async () => {
  let finish: (response: Response) => void = () => {};
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) =>
    options
      ? new Promise<Response>((resolve) => {
          finish = resolve;
        })
      : Response.json([row]),
  );
  vi.stubGlobal('fetch', fetcher);
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  const dialog = await openEdit('Synthetic product');
  fireEvent.change(within(dialog).getByLabelText('Produktname'), {
    target: { value: 'Synthetic pending product' },
  });
  const edit = screen.getByRole('button', {
    name: 'Produkt bearbeiten: Synthetic product',
  });
  const creation = screen.getByRole('button', { name: 'Produkt anlegen' });
  fireEvent.submit(form(dialog));
  fireEvent.submit(form(dialog));
  expect(dialog.getAttribute('aria-busy')).toBe('true');
  expect(document.activeElement).toBe(dialog);
  expect((edit as HTMLButtonElement).disabled).toBe(true);
  expect((creation as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Dialog schließen' }),
  );
  fireEvent.keyDown(dialog, { key: 'Escape' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(mutations(fetcher)).toHaveLength(1);
  await act(async () =>
    finish(
      Response.json({
        ...row,
        name: 'Synthetic pending product',
        version: 2,
      }),
    ),
  );
  await screen.findByText('Produkt gespeichert.');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(mutations(fetcher)).toHaveLength(1);
});

test('locks saving after an unknown outcome and never repeats the mutation', async () => {
  let posted = 0;
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (!options) return Response.json([row]);
    posted += 1;
    throw Error('offline');
  });
  vi.stubGlobal('fetch', fetcher);
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  const dialog = await openCreate();
  fireEvent.change(within(dialog).getByLabelText('Produktname'), {
    target: { value: 'Synthetic unclear product' },
  });
  fireEvent.submit(form(dialog));
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toBe(
    'Ausgang unklar. Vor erneutem Speichern die Liste neu laden.',
  );
  await waitFor(() => expect(document.activeElement).toBe(alert));
  expect(posted).toBe(1);
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect((screen.getByLabelText('Produktname') as HTMLInputElement).value).toBe(
    'Synthetic unclear product',
  );
  const save = within(dialog).getByRole('button', {
    name: 'Produkt speichern',
  });
  expect((save as HTMLButtonElement).disabled).toBe(true);
  fireEvent.submit(form(dialog));
  fireEvent.click(save);
  expect(posted).toBe(1);
  await act(async () => {
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Liste neu laden' }),
    );
  });
  expect(posted).toBe(1);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(
    (
      within(dialog).getByRole('button', {
        name: 'Produkt speichern',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(false);
  expect(
    screen.getByText(
      'Liste neu geladen. Prüfe, ob das Produkt gespeichert wurde.',
    ),
  ).toBeTruthy();
});

test('reports loading, list failures and a retry without inventing rows', async () => {
  let fail = true;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      fail ? Promise.reject(Error('offline')) : Response.json([row]),
    ),
  );
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText('Produkte konnten nicht geladen werden.');
  expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  expect(screen.queryByText(/Noch keine Produkte/)).toBeNull();
  fail = false;
  fireEvent.click(
    screen.getByRole('button', { name: 'Produkte aktualisieren' }),
  );
  await screen.findByText(summaryText(rowText));
  expect(
    screen.queryByText('Produkte konnten nicht geladen werden.'),
  ).toBeNull();
  // DESIGN-92: the healthy list offers no manual refresh of its own; saving
  // reloads it, and a failed load or reload carries its own retry.
  expect(
    screen.queryByRole('button', { name: 'Produkte aktualisieren' }),
  ).toBeNull();
  cleanup();
  // A 403 is reported as a load failure, not as an empty catalogue.
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        Response.json({ error: 'forbidden' }, { status: 403 }),
      ),
  );
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText('Produkte konnten nicht geladen werden.');
  expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  expect(screen.queryByText(/Noch keine Produkte/)).toBeNull();
});

type ProductWrite = {
  url: string;
  method: string;
  body: Record<string, unknown>;
};
function archiveFetcher(
  rows: (typeof row)[],
  reply?: (body: Record<string, unknown>) => Response | Promise<Response>,
) {
  let current = rows.map((entry) => ({ ...entry }));
  const writes: ProductWrite[] = [];
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (!options) return Response.json(current);
    const body = JSON.parse(String(options.body)) as Record<string, unknown>;
    writes.push({ url, method: String(options.method), body });
    if (reply) return reply(body);
    const id = String(url).split('/').pop();
    const stored = {
      ...current.find((entry) => entry.id === id)!,
      ...body,
      id: id!,
      version: Number(body.version) + 1,
    };
    current = current.map((entry) => (entry.id === id ? stored : entry));
    return Response.json(stored);
  });
  vi.stubGlobal('fetch', fetcher);
  return { fetcher, writes };
}

test('rare row actions stay behind one named disclosure until it is opened', async () => {
  vi.stubGlobal('fetch', listFetcher([row, service, retired]));
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  const toggle = actionToggle('Synthetic product');
  expect(toggle.getAttribute('title')).toBe('Weitere Aktionen');
  expect(toggle.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(
    document.getElementById(toggle.getAttribute('aria-controls')!),
  ).toBeTruthy();
  expect(
    screen.queryByRole('button', {
      name: 'Produkt duplizieren: Synthetic product',
    }),
  ).toBeNull();
  expect(
    screen.queryByRole('button', {
      name: 'Produkt archivieren: Synthetic product',
    }),
  ).toBeNull();
  // The frequent action stays directly reachable and named.
  expect(
    screen
      .getByRole('button', {
        name: 'Produkt bearbeiten: Synthetic product',
      })
      .getAttribute('title'),
  ).toBe('Produkt bearbeiten');
  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  expect(
    screen.getByRole('group', { name: 'Aktionen für Synthetic product' }),
  ).toBeTruthy();
  expect(
    screen.getByRole('button', {
      name: 'Produkt duplizieren: Synthetic product',
    }).textContent,
  ).toBe('Duplizieren');
  expect(
    screen.getByRole('button', {
      name: 'Produkt archivieren: Synthetic product',
    }).textContent,
  ).toBe('Archivieren');
  // An archived row cannot be archived twice; its reactivation stays possible.
  openActions('Synthetic retired');
  expect(
    (
      screen.getByRole('button', {
        name: 'Produkt archivieren: Synthetic retired',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect(
    screen.getByRole('button', {
      name: 'Produkt bearbeiten: Synthetic retired',
    }),
  ).toBeTruthy();
});

// UI-NATIVE-02: a press elsewhere is the native popover's light dismiss,
// covered in Chromium; one-open-at-a-time and Escape stay in the state.
test('only one row menu is open and Escape closes it back to its trigger', async () => {
  vi.stubGlobal('fetch', listFetcher([row, service]));
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  const first = actionToggle('Synthetic product');
  const second = actionToggle('Synthetic service');
  fireEvent.click(first);
  expect(first.getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(second);
  expect(first.getAttribute('aria-expanded')).toBe('false');
  expect(second.getAttribute('aria-expanded')).toBe('true');
  const secondArchive = screen.getByRole('button', {
    name: 'Produkt archivieren: Synthetic service',
  });
  secondArchive.focus();
  // Escape closes it and returns focus to its trigger.
  fireEvent.keyDown(secondArchive, { key: 'Escape' });
  expect(second.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(second);
});

test('archiving sends the versioned PUT, updates only that row and keeps its trigger reachable', async () => {
  const { writes } = archiveFetcher([row, service]);
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  const toggle = openActions('Synthetic product');
  const archive = screen.getByRole('button', {
    name: 'Produkt archivieren: Synthetic product',
  });
  archive.focus();
  expect(document.activeElement).toBe(archive);
  fireEvent.click(archive);

  expect(await screen.findByText('Produkt archiviert.')).toBeTruthy();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toEqual({
    url: '/api/v1/products/synthetic',
    method: 'PUT',
    body: {
      name: 'Synthetic product',
      description: 'Fictional',
      unit: 'Stück',
      priceMinor: 1999,
      priceBasis: 'gross',
      taxBasisPoints: 1900,
      position: 0,
      state: 'archived',
      version: 1,
    },
  });
  expect(
    screen.getByText(
      summaryText(
        'Synthetic product – 19,99 € Brutto – 19 % – Stück – Archiviert',
      ),
    ),
  ).toBeTruthy();
  // Only the archived row changed; the neighbour keeps its price and state.
  expect(screen.getByText(summaryText(serviceText))).toBeTruthy();
  expect(screen.queryByText(summaryText(rowText))).toBeNull();
  // The disclosure closed and its trigger stays visible and focused.
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  await waitFor(() => expect(document.activeElement).toBe(toggle));
  // No second disclosure was opened by the archive action.
  expect(
    screen.queryByRole('button', {
      name: 'Produkt duplizieren: Synthetic product',
    }),
  ).toBeNull();
  // UNDO-01: the message leads back with the version just stored.
  fireEvent.click(screen.getByRole('button', { name: 'Rückgängig' }));
  expect(await screen.findByText('Produkt wiederhergestellt.')).toBeTruthy();
  expect(writes[1]!.body).toMatchObject({ state: 'active', version: 2 });
  expect(screen.getByText(summaryText(rowText))).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Rückgängig' })).toBeNull();
});

test('a version conflict while archiving explains it and keeps the row and its actions visible', async () => {
  const { writes } = archiveFetcher([row], () =>
    Response.json({ error: 'conflict' }, { status: 409 }),
  );
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  const toggle = openActions('Synthetic product');
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Produkt archivieren: Synthetic product',
    }),
  );

  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toBe(
    'Inzwischen geändert. Produkte aktualisieren und erneut bearbeiten.',
  );
  expect(writes).toHaveLength(1);
  // The row and its data stay exactly as they were read.
  expect(screen.getByText(summaryText(rowText))).toBeTruthy();
  // The action is visible again so the user can retry after reloading.
  const retry = screen.getByRole('button', {
    name: 'Produkt archivieren: Synthetic product',
  });
  await waitFor(() => expect(document.activeElement).toBe(toggle));
  fireEvent.click(retry);
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[1]!.body.version).toBe(1);
  expect(writes[1]!.body.state).toBe('archived');
});

test('an archive click sends one request and a rejected archive restores the visible actions', async () => {
  let finish: (response: Response) => void = () => {};
  const writes: ProductWrite[] = [];
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (!options) return Response.json([row]);
    writes.push({
      url: String(_url),
      method: String(options.method),
      body: JSON.parse(String(options.body)) as Record<string, unknown>,
    });
    if (writes.length === 1)
      return new Promise<Response>((resolve) => {
        finish = resolve;
      });
    throw Error('offline');
  });
  vi.stubGlobal('fetch', fetcher);
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  const toggle = openActions('Synthetic product');
  const archive = screen.getByRole('button', {
    name: 'Produkt archivieren: Synthetic product',
  });
  fireEvent.click(archive);
  fireEvent.click(archive);
  expect(writes).toHaveLength(1);
  // While the write is pending every row action is disabled and the
  // disclosure cannot be used to fire a second archive.
  expect((toggle as HTMLButtonElement).disabled).toBe(true);
  expect(
    screen.queryByRole('button', {
      name: 'Produkt archivieren: Synthetic product',
    }),
  ).toBeNull();
  await act(async () =>
    finish(Response.json({ error: 'unavailable' }, { status: 503 })),
  );
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toBe(
    'Archivieren fehlgeschlagen. Produkt und Berechtigung prüfen.',
  );
  expect(screen.getByText(summaryText(rowText))).toBeTruthy();
  expect(writes).toHaveLength(1);
  // The actions are visible again; a retry without a response is reported
  // honestly instead of pretending the product was archived.
  const retry = screen.getByRole('button', {
    name: 'Produkt archivieren: Synthetic product',
  });
  fireEvent.click(retry);
  await waitFor(() =>
    expect(
      screen.getByText(
        'Archivierungsstand unklar. Bitte Produkte neu laden, bevor du erneut archivierst.',
      ),
    ).toBeTruthy(),
  );
  expect(writes).toHaveLength(2);
  expect(screen.getByText(summaryText(rowText))).toBeTruthy();
});

test('an archived product can still be reactivated through the edit dialog', async () => {
  const { writes } = archiveFetcher([row]);
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  openActions('Synthetic product');
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Produkt archivieren: Synthetic product',
    }),
  );
  await screen.findByText(
    summaryText(
      'Synthetic product – 19,99 € Brutto – 19 % – Stück – Archiviert',
    ),
  );
  const dialog = await openEdit('Synthetic product');
  expect(
    (within(dialog).getByLabelText('Produktzustand') as HTMLSelectElement)
      .value,
  ).toBe('archived');
  fireEvent.change(within(dialog).getByLabelText('Produktzustand'), {
    target: { value: 'active' },
  });
  submitSave(dialog);
  await screen.findByText(
    summaryText('Synthetic product – 19,99 € Brutto – 19 % – Stück – Aktiv'),
  );
  expect(writes).toHaveLength(2);
  expect(writes[1]!.body.version).toBe(2);
  expect(writes[1]!.body.state).toBe('active');
});

test('archiving a filtered row hands the focus to the create action', async () => {
  const { writes } = archiveFetcher([row, service]);
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  fireEvent.change(screen.getByLabelText('Zustand filtern'), {
    target: { value: 'active' },
  });
  openActions('Synthetic product');
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Produkt archivieren: Synthetic product',
    }),
  );
  await screen.findByText('Produkt archiviert.');
  expect(writes).toHaveLength(1);
  // The archived row no longer matches the filter, so the focus goes to the
  // create action instead of being lost with the removed row.
  expect(screen.queryByText(summaryText(rowText))).toBeNull();
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Produkt anlegen' })).toBe(
      document.activeElement,
    ),
  );
  expect(
    (screen.getByLabelText('Zustand filtern') as HTMLSelectElement).value,
  ).toBe('active');
});

type DeleteWrite = {
  url: string;
  method: string;
  body: Record<string, unknown>;
  headers: Record<string, string>;
};
function deletionFetcher(
  rows: (typeof row)[],
  reply?: (method: string) => Response | Promise<Response>,
) {
  let current = rows.map((entry) => ({ ...entry }));
  const writes: DeleteWrite[] = [];
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (!options) return Response.json(current);
    const method = String(options.method);
    writes.push({
      url: String(url),
      method,
      body: JSON.parse(String(options.body)) as Record<string, unknown>,
      headers: { ...(options.headers as Record<string, string>) },
    });
    const response = reply
      ? await reply(method)
      : new Response(null, { status: 204 });
    if (method === 'DELETE' && response.status === 204)
      current = current.filter(
        (entry) => '/api/v1/products/' + entry.id !== url,
      );
    return response;
  });
  vi.stubGlobal('fetch', fetcher);
  return { fetcher, writes };
}
async function openDelete(name: string) {
  openActions(name);
  fireEvent.click(
    screen.getByRole('button', { name: `Produkt löschen: ${name}` }),
  );
  return screen.findByRole('dialog', { name: 'Produkt löschen?' });
}
function confirmDelete(dialog: HTMLElement) {
  fireEvent.click(within(dialog).getByRole('button', { name: 'Löschen' }));
}

test('deleting asks first; cancel, Escape and the backdrop keep the row and return the focus', async () => {
  const { writes } = deletionFetcher([row, service]);
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  const toggle = actionToggle('Synthetic product');
  let dialog = await openDelete('Synthetic product');
  expect(dialog.textContent).toContain('Synthetic product');
  const cancel = within(dialog).getByRole('button', { name: 'Abbrechen' });
  // The safe choice owns the first focus, never the destructive one.
  await waitFor(() => expect(document.activeElement).toBe(cancel));
  expect(writes).toHaveLength(0);
  fireEvent.click(cancel);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText(summaryText(rowText))).toBeTruthy();
  await waitFor(() => expect(document.activeElement).toBe(toggle));
  dialog = await openDelete('Synthetic product');
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText(summaryText(rowText))).toBeTruthy();
  await waitFor(() => expect(document.activeElement).toBe(toggle));
  dialog = await openDelete('Synthetic product');
  fireEvent.mouseDown(dialog, { clientX: -10, clientY: -10 });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(writes).toHaveLength(0);
  expect(screen.getByText(summaryText(serviceText))).toBeTruthy();
});

test('a confirmed delete sends one versioned request, removes the row and reconciles the list', async () => {
  const { fetcher, writes } = deletionFetcher([row, service]);
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  const dialog = await openDelete('Synthetic product');
  confirmDelete(dialog);
  await screen.findByText('Produkt gelöscht.');
  // DESIGN-64 (Nr. 29): a deletion is not reversible from the surface, so
  // no undo is offered for it.
  expect(screen.queryByRole('button', { name: 'Rückgängig' })).toBeNull();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({
    url: '/api/v1/products/synthetic',
    method: 'DELETE',
    body: { version: 1 },
    headers: { 'x-csrf-token': 'csrf' },
  });
  await waitFor(() =>
    expect(screen.queryByText(summaryText(rowText))).toBeNull(),
  );
  expect(screen.getByText(summaryText(serviceText))).toBeTruthy();
  // The saved list is read once more instead of trusting the local removal.
  expect(fetcher.mock.calls.filter((call) => !call[1]).length).toBeGreaterThan(
    1,
  );
  // The deleted row is gone, so the focus falls back to the create action.
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Produkt anlegen' })).toBe(
      document.activeElement,
    ),
  );
});

// DESIGN-64 (Nr. 29): the catalog delete dialog names what stays, what goes
// and the follow-up step. Removing a product leaves the catalogue without a
// UI way back, while existing document and template lines keep their
// reference and saved values; archiving stays the reversible alternative.
test('the delete dialog names what stays, what goes and the follow-up step', async () => {
  const { writes } = deletionFetcher([row]);
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  const dialog = await openDelete('Synthetic product');
  expect(dialog.textContent).toContain('Synthetic product');
  expect(dialog.textContent).toMatch(/nicht wiederherstellen/);
  expect(dialog.textContent).toMatch(/gespeicherten Werte/);
  expect(dialog.textContent).toMatch(/archivieren/);
  expect(writes).toHaveLength(0);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText(summaryText(rowText))).toBeTruthy();
});

test('a stale delete version is explained and keeps the row', async () => {
  const { writes } = deletionFetcher([row], () =>
    Response.json({ error: 'conflict' }, { status: 409 }),
  );
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  const dialog = await openDelete('Synthetic product');
  confirmDelete(dialog);
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toBe(
    'Inzwischen geändert. Produkte aktualisieren und erneut löschen.',
  );
  expect(writes).toHaveLength(1);
  expect(screen.getByText(summaryText(rowText))).toBeTruthy();
});

test('an unknown delete outcome blocks a blind retry until the list is read again', async () => {
  let attempt = 0;
  const { writes } = deletionFetcher([row], () => {
    attempt += 1;
    if (attempt === 1) throw Error('offline');
    return new Response(null, { status: 204 });
  });
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  let dialog = await openDelete('Synthetic product');
  confirmDelete(dialog);
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toBe(
    'Löschung unklar. Bitte Produkte neu laden, bevor du erneut löschst.',
  );
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText(summaryText(rowText))).toBeTruthy();
  expect(writes).toHaveLength(1);
  // The delete action stays locked: no second confirmation, no second request.
  openActions('Synthetic product');
  const locked = screen.getByRole('button', {
    name: 'Produkt löschen: Synthetic product',
  }) as HTMLButtonElement;
  expect(locked.disabled).toBe(true);
  fireEvent.click(locked);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(writes).toHaveLength(1);
  // Only a fresh list read unlocks the action; then the retry may delete.
  await act(async () => {
    fireEvent.click(
      screen.getByRole('button', { name: 'Produkte erneut laden' }),
    );
  });
  await waitFor(() =>
    expect(
      (
        screen.getByRole('button', {
          name: 'Produkt löschen: Synthetic product',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false),
  );
  dialog = await openDelete('Synthetic product');
  confirmDelete(dialog);
  await screen.findByText('Produkt gelöscht.');
  await waitFor(() =>
    expect(screen.queryByText(summaryText(rowText))).toBeNull(),
  );
  expect(writes).toHaveLength(2);
});

test('a rejected delete keeps the row and reopens its actions for a later attempt', async () => {
  const { writes } = deletionFetcher([row], () =>
    Response.json({ error: 'unavailable' }, { status: 503 }),
  );
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  const dialog = await openDelete('Synthetic product');
  confirmDelete(dialog);
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toBe(
    'Löschen fehlgeschlagen. Produkt und Berechtigung prüfen.',
  );
  expect(writes).toHaveLength(1);
  expect(screen.getByText(summaryText(rowText))).toBeTruthy();
  const toggle = actionToggle('Synthetic product');
  await waitFor(() =>
    expect(toggle.getAttribute('aria-expanded')).toBe('true'),
  );
  await waitFor(() => expect(document.activeElement).toBe(toggle));
});

// DESIGN-64 (Nr. 29): a delete that meets an already gone product reports it
// honestly and never repeats the deletion; the message survives the failing
// reconciliation read.
test('a delete that meets an already gone product reports it without retrying', async () => {
  let deleted = false;
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (!options) {
      if (deleted) throw Error('offline');
      return Response.json([row]);
    }
    deleted = true;
    return Response.json({ error: 'not_found' }, { status: 404 });
  });
  vi.stubGlobal('fetch', fetcher);
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  const dialog = await openDelete('Synthetic product');
  confirmDelete(dialog);
  expect(
    await screen.findByText(
      'Produkt nicht mehr vorhanden. Bitte Produkte aktualisieren.',
    ),
  ).toBeTruthy();
  // The deletion is not sent again.
  expect(fetcher.mock.calls.filter((call) => Boolean(call[1]))).toHaveLength(1);
});

test('a deleted row is reported honestly when the following list read fails', async () => {
  let deleted = false;
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (!options) {
      if (deleted) throw Error('offline');
      return Response.json([row]);
    }
    deleted = true;
    return new Response(null, { status: 204 });
  });
  vi.stubGlobal('fetch', fetcher);
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  const dialog = await openDelete('Synthetic product');
  confirmDelete(dialog);
  await screen.findByText(
    'Produkt gelöscht, die Liste konnte nicht aktualisiert werden.',
  );
  expect(screen.queryByText(summaryText(rowText))).toBeNull();
  // The confirmed deletion is not sent again.
  expect(fetcher.mock.calls.filter((call) => Boolean(call[1]))).toHaveLength(1);
});

test('a double confirmation sends exactly one delete and holds the dialog while busy', async () => {
  let finish: (response: Response) => void = () => {};
  const writes: DeleteWrite[] = [];
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (!options) return Response.json([row]);
    writes.push({
      url: String(_url),
      method: String(options.method),
      body: JSON.parse(String(options.body)) as Record<string, unknown>,
      headers: { ...(options.headers as Record<string, string>) },
    });
    return new Promise<Response>((resolve) => {
      finish = resolve;
    });
  });
  vi.stubGlobal('fetch', fetcher);
  render(<ProductPanel csrfToken="csrf" />);
  await screen.findByText(summaryText(rowText));
  const dialog = await openDelete('Synthetic product');
  const confirm = within(dialog).getByRole('button', { name: 'Löschen' });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(writes).toHaveLength(1);
  expect(dialog.getAttribute('aria-busy')).toBe('true');
  expect(
    (
      within(dialog).getByRole('button', {
        name: 'Abbrechen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(screen.getByRole('dialog')).toBeTruthy();
  await act(async () => finish(new Response(null, { status: 204 })));
  await screen.findByText('Produkt gelöscht.');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(writes).toHaveLength(1);
});

// KU-02: the product editor follows the layout's § 19 switch.
test('under the small business rule products start at 0 % and hide basis and rate', async () => {
  const posted: Record<string, unknown>[] = [];
  const crud = crudFetcher([row, service], posted);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) =>
      url === '/api/v1/vat-settings'
        ? Response.json({ smallBusiness: true })
        : crud(url, options),
    ),
  );
  render(
    <SmallBusinessProvider>
      <ProductPanel csrfToken="fictional-csrf" />
    </SmallBusinessProvider>,
  );
  // An untaxed product reads without basis and rate; a taxed one keeps both.
  expect(
    await screen.findByText(
      summaryText('Synthetic service – 0,00 € – Stunde – Inaktiv'),
    ),
  ).toBeTruthy();
  expect(screen.getByText(summaryText(rowText))).toBeTruthy();

  let dialog = await openCreate();
  expect(within(dialog).queryByLabelText('Steuersatz in Prozent')).toBeNull();
  expect(within(dialog).queryByLabelText('Preisbasis')).toBeNull();
  fireEvent.change(within(dialog).getByLabelText('Produktname'), {
    target: { value: 'Synthetic untaxed' },
  });
  fireEvent.change(within(dialog).getByLabelText('Preis in Euro'), {
    target: { value: '50,00' },
  });
  submitSave(dialog);
  await screen.findByText('Produkt gespeichert.');
  expect(posted[0]).toMatchObject({
    name: 'Synthetic untaxed',
    priceMinor: 5000,
    taxBasisPoints: 0,
  });

  // A product that still carries a rate shows it, so it can be corrected.
  dialog = await openEdit('Synthetic product');
  expect(
    within(dialog).getByLabelText<HTMLInputElement>('Steuersatz in Prozent')
      .value,
  ).toBe('19.00');
});

test('a rate counts as zero in every spelling and nothing else does', () => {
  for (const text of ['0', '0,00', '0.0', ' 00 ', '0.'])
    expect(zeroRate(text), text).toBe(true);
  for (const text of ['', ',', '19', '0,5', '0.01', 'x'])
    expect(zeroRate(text), text).toBe(false);
});

test('a new product starts with the general VAT rate', async () => {
  const crud = crudFetcher([row]);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) =>
      url === '/api/v1/vat-settings'
        ? Response.json({ smallBusiness: false, vatBasisPoints: 700 })
        : crud(url, options),
    ),
  );
  render(
    <SmallBusinessProvider>
      <ProductPanel csrfToken="fictional-csrf" />
    </SmallBusinessProvider>,
  );
  await screen.findByText(summaryText(rowText));
  await waitFor(async () => {
    const dialog = await openCreate();
    expect(
      within(dialog).getByLabelText<HTMLInputElement>('Steuersatz in Prozent')
        .value,
    ).toBe('7.00');
  });
});
