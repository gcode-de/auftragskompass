import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SalutationSettingsPanel } from '../../apps/admin/src/SalutationSettingsPanel.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const defaults = {
  greetingFormal: 'Hallo',
  greetingInformal: 'Hallo',
  closingFormal: 'Mit freundlichen Grüßen',
  closingInformal: 'Viele Grüße',
  suggestSalutation: true,
  version: 0,
};

function stub(
  responses: (() => Response)[],
  load = () => Response.json(defaults),
) {
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) =>
    options?.method === 'PUT' ? responses.shift()!() : load(),
  );
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

test('the words for Sie and Du are edited and saved with their version', async () => {
  const fetcher = stub([
    () =>
      Response.json({
        ...defaults,
        greetingInformal: 'Liebe/r',
        closingInformal: 'Viele Grüße\nDein Kai',
        version: 1,
      }),
    () => new Response('{}', { status: 409 }),
    () => {
      throw new Error('offline');
    },
  ]);
  render(<SalutationSettingsPanel csrfToken="csrf" />);
  const informal = await screen.findByLabelText('Begrüßung bei Du');
  expect(
    (screen.getByLabelText('Schlussformel bei Sie') as HTMLTextAreaElement)
      .value,
  ).toBe('Mit freundlichen Grüßen');
  fireEvent.change(informal, { target: { value: 'Liebe/r' } });
  fireEvent.change(screen.getByLabelText('Schlussformel bei Du'), {
    target: { value: 'Viele Grüße\nDein Kai' },
  });
  fireEvent.click(screen.getByText('Anrede und Grußformel speichern'));
  await screen.findByText('Gespeichert.');
  const put = fetcher.mock.calls.find(([, options]) => options?.method)!;
  expect(put[0]).toBe('/api/v1/settings/salutation');
  expect(JSON.parse(String(put[1]!.body))).toEqual({
    ...defaults,
    greetingInformal: 'Liebe/r',
    closingInformal: 'Viele Grüße\nDein Kai',
    version: 0,
  });
  expect((put[1]!.headers as Record<string, string>)['x-csrf-token']).toBe(
    'csrf',
  );
  fireEvent.click(screen.getByText('Anrede und Grußformel speichern'));
  const conflict = await screen.findByText(
    'Inzwischen geändert. Bitte die Seite neu laden.',
  );
  expect(conflict.getAttribute('role')).toBe('alert');
  fireEvent.click(screen.getByText('Anrede und Grußformel speichern'));
  await screen.findByText(
    'Speichern fehlgeschlagen. Deine Eingabe bleibt erhalten.',
  );
  expect((informal as HTMLInputElement).value).toBe('Liebe/r');
});

test('empty words are refused before any request', async () => {
  const fetcher = stub([]);
  render(<SalutationSettingsPanel csrfToken="csrf" />);
  const formal = await screen.findByLabelText('Begrüßung bei Sie');
  fireEvent.change(formal, { target: { value: '  ' } });
  fireEvent.submit(formal.closest('form')!);
  await screen.findByText('Bitte alle vier Felder ausfüllen.');
  expect(fetcher.mock.calls.some(([, options]) => options?.method)).toBe(false);
});

test('a failed load says so', async () => {
  stub([], () => new Response('{}', { status: 500 }));
  render(<SalutationSettingsPanel csrfToken="csrf" />);
  const failed = await screen.findByText(
    'Anrede-Einstellungen konnten nicht geladen werden.',
  );
  expect(failed.getAttribute('role')).toBe('alert');
});

test('the suggestion switch is saved with the words', async () => {
  const fetcher = stub([
    () => Response.json({ ...defaults, suggestSalutation: false, version: 1 }),
  ]);
  render(<SalutationSettingsPanel csrfToken="csrf" />);
  const toggle = (await screen.findByLabelText(
    'Frau oder Herr aus dem Vornamen vorschlagen',
  )) as HTMLInputElement;
  expect(toggle.checked).toBe(true);
  fireEvent.click(toggle);
  fireEvent.click(screen.getByText('Anrede und Grußformel speichern'));
  await screen.findByText('Gespeichert.');
  const put = fetcher.mock.calls.find(([, options]) => options?.method)!;
  expect(JSON.parse(String(put[1]!.body))).toMatchObject({
    suggestSalutation: false,
  });
  expect(toggle.checked).toBe(false);
});

test('an answer from before the switch reads as switched on', async () => {
  const older: Partial<typeof defaults> = { ...defaults };
  delete older.suggestSalutation;
  stub([], () => Response.json(older));
  render(<SalutationSettingsPanel csrfToken="csrf" />);
  const toggle = (await screen.findByLabelText(
    'Frau oder Herr aus dem Vornamen vorschlagen',
  )) as HTMLInputElement;
  expect(toggle.checked).toBe(true);
});
