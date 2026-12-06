import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { DocumentDeadlinesForm } from '../../apps/admin/src/DocumentDeadlinesForm.js';
import { hasUnsavedChanges } from '../../apps/admin/src/unsaved-changes.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Row = {
  offerValidityDays: number;
  invoicePaymentTermDays: number | null;
  version: number;
};
const stored: Row = {
  offerValidityDays: 14,
  invoicePaymentTermDays: null,
  version: 0,
};

function api(handler: (body: Row | null) => Response | null = () => null) {
  let current = { ...stored };
  const writes: Row[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (url !== '/api/v1/document-deadlines')
        throw new Error(`Unexpected ${url}`);
      if (!options?.method) return handler(null) ?? Response.json(current);
      expect(options.headers).toMatchObject({ 'x-csrf-token': 'csrf' });
      const body = JSON.parse(String(options.body)) as Row;
      writes.push(body);
      const custom = handler(body);
      if (custom) return custom;
      current = { ...body, version: current.version + 1 };
      return Response.json(current);
    }),
  );
  return writes;
}

const validity = () =>
    screen.getByLabelText('Gültigkeit eines Angebots (in Tagen)'),
  term = () => screen.getByLabelText('Fälligkeit einer Rechnung (in Tagen)'),
  save = () => screen.getByRole('button', { name: 'Fristen speichern' });

test('loads the defaults and saves both deadlines with the version', async () => {
  const writes = api();
  render(<DocumentDeadlinesForm csrfToken="csrf" />);
  expect(
    (
      (await screen.findByLabelText(
        /Gültigkeit eines Angebots/,
      )) as HTMLInputElement
    ).value,
  ).toBe('14');
  expect((term() as HTMLInputElement).value).toBe('');
  expect((save() as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(validity(), { target: { value: '30' } });
  fireEvent.change(term(), { target: { value: '10' } });
  expect(hasUnsavedChanges()).toBe(true);
  fireEvent.click(save());
  expect((await screen.findByRole('status')).textContent).toContain(
    'Fristen gespeichert.',
  );
  expect(writes).toEqual([
    { offerValidityDays: 30, invoicePaymentTermDays: 10, version: 0 },
  ]);
  expect(hasUnsavedChanges()).toBe(false);
  // Clearing the term sends null - "ohne Zahlungsziel".
  fireEvent.change(term(), { target: { value: ' ' } });
  fireEvent.click(save());
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[1]).toEqual({
    offerValidityDays: 30,
    invoicePaymentTermDays: null,
    version: 1,
  });
});

test('refuses days outside 0 to 365 without a request', async () => {
  const writes = api();
  render(<DocumentDeadlinesForm csrfToken="csrf" />);
  await screen.findByLabelText(/Gültigkeit eines Angebots/);
  for (const [field, value] of [
    [validity, '366'],
    [validity, ''],
    [term, '1,5'],
  ] as const) {
    fireEvent.change(validity(), { target: { value: '14' } });
    fireEvent.change(term(), { target: { value: '' } });
    fireEvent.change(field(), { target: { value } });
    fireEvent.submit(save().closest('form')!);
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Bitte ganze Tage zwischen 0 und 365 eingeben.',
    );
  }
  expect(writes).toHaveLength(0);
});

test('a conflict locks the form until it is reloaded', async () => {
  let conflict = true;
  api((body) =>
    body && conflict
      ? ((conflict = false),
        Response.json({ error: 'conflict' }, { status: 409 }))
      : null,
  );
  render(<DocumentDeadlinesForm csrfToken="csrf" />);
  await screen.findByLabelText(/Gültigkeit eines Angebots/);
  fireEvent.change(validity(), { target: { value: '21' } });
  fireEvent.click(save());
  expect((await screen.findByRole('alert')).textContent).toContain(
    'inzwischen geändert',
  );
  expect(validity().closest('fieldset')!.disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Neu laden' }));
  await waitFor(() =>
    expect(validity().closest('fieldset')!.disabled).toBe(false),
  );
  expect((validity() as HTMLInputElement).value).toBe('14');
});

test('a server error or a broken answer marks the state unclear', async () => {
  let reply: Response | null = new Response('', { status: 503 });
  api((body) => (body ? reply : null));
  render(<DocumentDeadlinesForm csrfToken="csrf" />);
  await screen.findByLabelText(/Gültigkeit eines Angebots/);
  fireEvent.change(validity(), { target: { value: '21' } });
  fireEvent.click(save());
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Speicherstand ist unklar',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Neu laden' }));
  await screen.findByLabelText(/Gültigkeit eines Angebots/);
  reply = Response.json({ offerValidityDays: 21 });
  fireEvent.change(validity(), { target: { value: '21' } });
  fireEvent.click(save());
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Speicherantwort war unvollständig',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Neu laden' }));
  await screen.findByLabelText(/Gültigkeit eines Angebots/);
  reply = Response.json({ error: 'invalid_days' }, { status: 400 });
  fireEvent.change(validity(), { target: { value: '21' } });
  fireEvent.click(save());
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Speichern abgelehnt',
  );
  expect(validity().closest('fieldset')!.disabled).toBe(false);
  reply = null;
  vi.mocked(fetch).mockRejectedValueOnce(new Error('offline'));
  fireEvent.click(save());
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Speicherstand ist unklar',
  );
});

test('a failed load offers a retry', async () => {
  let fail = true;
  api((body) =>
    !body && fail ? ((fail = false), new Response('', { status: 500 })) : null,
  );
  render(<DocumentDeadlinesForm csrfToken="csrf" />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Fristen erneut laden' }),
  );
  expect(
    (
      (await screen.findByLabelText(
        /Gültigkeit eines Angebots/,
      )) as HTMLInputElement
    ).value,
  ).toBe('14');
});
