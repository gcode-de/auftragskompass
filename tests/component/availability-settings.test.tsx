import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AvailabilitySettingsPanel } from '../../apps/admin/src/AvailabilitySettingsPanel.js';

// C029.1/C029.2: the public availability calendar settings. Everything here
// is synthetic; no module data is touched.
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

// The managed resource categories (C029.2 picker suggestions), synthetic.
const categories = [
  { id: 'c1', name: 'Fotobox', parentId: null, version: 1, usage: 2 },
  { id: 'c2', name: 'Glamour', parentId: null, version: 1, usage: 1 },
  { id: 'c3', name: 'Schwarzwald', parentId: null, version: 1, usage: 0 },
];

// Route the two GET endpoints the panel reads plus the settings PUT.
function stubFetcher(
  overrides: Partial<{
    settings: unknown;
    categories: unknown;
    settingsStatus: number;
    putStatus: number;
  }> = {},
) {
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes('/resource-categories'))
      return Response.json(overrides.categories ?? categories);
    if (init?.method === 'PUT') {
      if (overrides.putStatus)
        return new Response('x', { status: overrides.putStatus });
      return Response.json(overrides.settings ?? defaults);
    }
    if (overrides.settingsStatus)
      return new Response('x', { status: overrides.settingsStatus });
    return Response.json(overrides.settings ?? defaults);
  });
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

test('the availability panel loads the rules and saves them with the version', async () => {
  const fetcher = stubFetcher();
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
  // DESIGN-100: released states offer no choice, and the box leads its text.
  for (const name of ['Nicht verfügbar', 'Annulliert', 'Annullierung'])
    expect(screen.queryByRole('checkbox', { name })).toBeNull();
  expect(
    screen.getByRole('checkbox', { name: 'Gebucht' }).nextElementSibling
      ?.textContent,
  ).toBe('Gebucht');
  // C029.2: the stored category is offered as a pressed chip.
  expect(
    (await screen.findByRole('button', { name: 'Fotobox' })).getAttribute(
      'aria-pressed',
    ),
  ).toBe('true');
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

test('the category chips add and remove categories by click (C029.2)', async () => {
  stubFetcher();
  render(<AvailabilitySettingsPanel csrfToken="csrf-1" />);
  // Suggestions come from the managed categories; only the stored one is on.
  const glamour = await screen.findByRole('button', { name: 'Glamour' });
  expect(glamour.getAttribute('aria-pressed')).toBe('false');
  expect(
    screen
      .getByRole('button', { name: 'Schwarzwald' })
      .getAttribute('aria-pressed'),
  ).toBe('false');
  // Click adds it to the selection ...
  fireEvent.click(glamour);
  expect(glamour.getAttribute('aria-pressed')).toBe('true');
  // ... and removing the stored one leaves an empty selection.
  fireEvent.click(screen.getByRole('button', { name: 'Fotobox' }));
  expect(
    screen
      .getByRole('button', { name: 'Fotobox' })
      .getAttribute('aria-pressed'),
  ).toBe('false');
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(await screen.findByText('Verfügbarkeit gespeichert.')).toBeTruthy();
});

test('a stored category that is no longer managed stays visible and removable', async () => {
  // The settings keep a category that the managed list no longer offers.
  const fetcher = stubFetcher({
    settings: { ...defaults, boxCategories: ['AlteKategorie'] },
    categories: [],
  });
  render(<AvailabilitySettingsPanel csrfToken="csrf-1" />);
  const chip = await screen.findByRole('button', { name: 'AlteKategorie' });
  expect(chip.getAttribute('aria-pressed')).toBe('true');
  // Removing it drops it from the selection; the save reflects that.
  fireEvent.click(chip);
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(await screen.findByText('Verfügbarkeit gespeichert.')).toBeTruthy();
  const put = fetcher.mock.calls.find(([, init]) => init?.method === 'PUT');
  expect(JSON.parse(String(put![1]!.body)).boxCategories).toEqual([]);
});

test('an empty selection explains where the categories come from', async () => {
  stubFetcher({
    settings: { ...defaults, boxCategories: [] },
    categories: [],
  });
  render(<AvailabilitySettingsPanel csrfToken="csrf-1" />);
  expect(
    await screen.findByText(/Noch keine Kategorien ausgewählt/),
  ).toBeTruthy();
});

test('a failing category list still shows the stored selection', async () => {
  // The category endpoint is best-effort: its failure must not hide the
  // stored photo-box categories.
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes('/resource-categories')) throw new Error('offline');
    if (init?.method === 'PUT') return Response.json(defaults);
    return Response.json(defaults);
  });
  vi.stubGlobal('fetch', fetcher);
  render(<AvailabilitySettingsPanel csrfToken="csrf-1" />);
  const chip = await screen.findByRole('button', { name: 'Fotobox' });
  expect(chip.getAttribute('aria-pressed')).toBe('true');
});

test('unchecking a status removes it from the saved selection', async () => {
  const fetcher = stubFetcher();
  render(<AvailabilitySettingsPanel csrfToken="csrf-1" />);
  const booked = (await screen.findByRole('checkbox', {
    name: 'Gebucht',
  })) as HTMLInputElement;
  expect(booked.checked).toBe(true);
  fireEvent.click(booked);
  expect(booked.checked).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(await screen.findByText('Verfügbarkeit gespeichert.')).toBeTruthy();
  const put = fetcher.mock.calls.find(([, init]) => init?.method === 'PUT');
  expect(JSON.parse(String(put![1]!.body)).reducingStatuses).not.toContain(
    'booked',
  );
});

test('the availability panel reports a failed load and a refused save', async () => {
  let fail = true;
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes('/resource-categories')) return Response.json(categories);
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
