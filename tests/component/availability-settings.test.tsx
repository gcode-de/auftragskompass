import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AvailabilitySettingsPanel } from '../../apps/admin/src/AvailabilitySettingsPanel.js';

// C029.1: the public availability calendar settings. Everything here is
// synthetic; no module data is touched.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

const defaults = {
  reducingStatuses: ['option', 'booked', 'unavailable', 'blocked'],
  boxCategories: ['Fotobox'],
  horizonDays: 90,
  version: 1,
};

test('the availability panel loads the rules and saves them with the version', async () => {
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PUT')
      return Response.json({ ...defaults, horizonDays: 120, version: 2 });
    return Response.json(defaults);
  });
  vi.stubGlobal('fetch', fetcher);
  render(<AvailabilitySettingsPanel csrfToken="csrf-1" />);
  // The defaults arrive: confirmed states and blocks reduce, inquiries do not.
  expect(
    (
      (await screen.findByRole('checkbox', {
        name: 'Gebucht',
      })) as HTMLInputElement
    ).checked,
  ).toBe(true);
  expect(
    (screen.getByRole('checkbox', { name: 'Anfrage' }) as HTMLInputElement)
      .checked,
  ).toBe(false);
  expect(
    (screen.getByLabelText('Zeitraum in Tagen') as HTMLInputElement).value,
  ).toBe('90');
  expect(
    (screen.getByLabelText('Fotoboxen-Kategorien') as HTMLInputElement).value,
  ).toBe('Fotobox');
  // Turn inquiries on, widen the horizon and save; the PUT carries the version.
  fireEvent.click(screen.getByRole('checkbox', { name: 'Anfrage' }));
  fireEvent.change(screen.getByLabelText('Zeitraum in Tagen'), {
    target: { value: '120' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(await screen.findByText('Verfügbarkeit gespeichert.')).toBeTruthy();
  const put = fetcher.mock.calls.find(([, init]) => init?.method === 'PUT');
  expect(JSON.parse(String(put![1]!.body))).toEqual({
    reducingStatuses: ['option', 'booked', 'unavailable', 'blocked', 'inquiry'],
    boxCategories: ['Fotobox'],
    horizonDays: 120,
    version: 1,
  });
  expect(put![1]!.headers).toMatchObject({ 'x-csrf-token': 'csrf-1' });
});

test('the availability panel reports a failed load and a refused save', async () => {
  let fail = true;
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') return new Response('x', { status: 409 });
    if (fail) return new Response('x', { status: 500 });
    return Response.json(defaults);
  });
  vi.stubGlobal('fetch', fetcher);
  render(<AvailabilitySettingsPanel csrfToken="csrf-1" />);
  // A failed load offers the reload.
  expect(await screen.findByText(/konnten nicht geladen werden/)).toBeTruthy();
  fail = false;
  fireEvent.click(
    await screen.findByRole('button', { name: 'Verfügbarkeit neu laden' }),
  );
  expect(await screen.findByRole('checkbox', { name: 'Gebucht' })).toBeTruthy();
  // A refused save keeps the draft and names the recovery.
  fireEvent.click(screen.getByRole('checkbox', { name: 'Anfrage' }));
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(await screen.findByText(/Speichern nicht bestätigt/)).toBeTruthy();
});
