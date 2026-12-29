import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import {
  CompanyPanel,
  companySavedEvent,
} from '../../apps/admin/src/CompanyPanel.js';
import { hasUnsavedChanges } from '../../apps/admin/src/unsaved-changes.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const row = {
  name: 'Fiktive Fotobox',
  street: '',
  postalCode: '',
  city: '',
  phone: '',
  email: '',
  websiteUrl: '',
  reviewUrl: '',
  taxNumber: '',
  bankAccount: '',
  mailAddress: 'post@example.invalid',
  version: 3,
};
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));

// COMPANY-01: entered once, checked before it travels, and announced to the
// pages that share the stored version.
test('the business is checked, saved with its version and announced', async () => {
  let status = 200;
  const sent: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (!options) return Response.json(row);
      const { version, ...body } = JSON.parse(String(options.body));
      sent.push({ version, ...body });
      return Response.json(
        { ...row, ...body, version: version + 1 },
        { status },
      );
    }),
  );
  const announced = vi.fn();
  window.addEventListener(companySavedEvent, announced);
  render(<CompanyPanel csrfToken="csrf-1" active />);
  const email = (await screen.findByLabelText('E-Mail')) as HTMLInputElement;
  // The mail account's address stands in, visibly.
  expect(email.placeholder).toBe('post@example.invalid');
  for (const [label, wrong, right, message] of [
    ['Name', ' ', 'Neue Fotobox', /Namen deines Betriebs/],
    ['Telefon', 'abends', '+49 000 1234', /nur Ziffern/],
    ['E-Mail', 'fictional@invalid', 'hallo@example.invalid', /gültige E-Mail/],
    ['Webseite', 'example.invalid', 'https://example.invalid', /https:/],
    ['Bankverbindung', 'x'.repeat(49), 'Fiktivbank\nIBAN DE00', /vier Zeilen/],
  ] as const) {
    fill(label, wrong);
    save();
    expect(screen.getByRole('alert').textContent).toMatch(message);
    fill(label, right);
  }
  expect(sent).toHaveLength(0);
  expect(hasUnsavedChanges()).toBe(true);
  save();
  await screen.findByText('Gespeichert.');
  expect(sent[0]).toMatchObject({
    name: 'Neue Fotobox',
    phone: '+49 000 1234',
    websiteUrl: 'https://example.invalid',
    bankAccount: 'Fiktivbank\nIBAN DE00',
    version: 3,
  });
  expect(announced).toHaveBeenCalledTimes(1);
  expect(hasUnsavedChanges()).toBe(false);
  for (const [code, message] of [
    [409, /inzwischen geändert/],
    [500, /Eingaben bleiben erhalten/],
  ] as const) {
    status = code;
    fill('Ort', 'Fiktivstadt ' + code);
    save();
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toMatch(message),
    );
  }
  expect((screen.getByLabelText('Ort') as HTMLInputElement).value).toBe(
    'Fiktivstadt 500',
  );
  window.removeEventListener(companySavedEvent, announced);
});

test('a failed load offers another try; opening again keeps an entry', async () => {
  let ok = false;
  const fetched = vi.fn(async () =>
    ok ? Response.json(row) : new Response('x', { status: 500 }),
  );
  vi.stubGlobal('fetch', fetched);
  const { rerender } = render(<CompanyPanel csrfToken="csrf-1" active />);
  await screen.findByText('Stammdaten nicht geladen.');
  ok = true;
  fireEvent.click(screen.getByRole('button', { name: 'Erneut laden' }));
  await screen.findByLabelText('Name');
  fill('Name', 'Halb fertig');
  rerender(<CompanyPanel csrfToken="csrf-1" active={false} />);
  rerender(<CompanyPanel csrfToken="csrf-1" active />);
  expect(fetched).toHaveBeenCalledTimes(2);
  expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe(
    'Halb fertig',
  );
});
