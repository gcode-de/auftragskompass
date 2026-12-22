import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react';
import { FeatureSettingsProvider } from '../../apps/admin/src/feature-settings.js';
import { FeatureSettingsPanel } from '../../apps/admin/src/FeatureSettingsPanel.js';
import { SettingsNavigation } from '../../apps/admin/src/Navigation.js';
import { EventPhotoRelease } from '../../apps/admin/src/EventPhotoRelease.js';

// DESIGN-89 (UX-Review Nr. 41): the per-tenant feature switches. Everything
// here is synthetic; no module data is touched.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

// jsdom has no dialog implementation; the established shim opens it.
function shimDialog() {
  HTMLDialogElement.prototype.showModal = vi.fn(function (
    this: HTMLDialogElement,
  ) {
    this.open = true;
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  });
}

const allOn = {
  logistics: true,
  printLayoutReleases: true,
  galleryLink: true,
  websiteInquiries: true,
};

function stubFeatures(features: Record<string, unknown>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ ...allOn, ...features, version: 1 })),
  );
}

test('the features panel loads the switches and saves them with the version', async () => {
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PUT')
      return Response.json({ ...allOn, logistics: false, version: 4 });
    return Response.json({ ...allOn, version: 3 });
  });
  vi.stubGlobal('fetch', fetcher);
  render(
    <FeatureSettingsProvider csrfToken="csrf-1">
      <FeatureSettingsPanel />
    </FeatureSettingsProvider>,
  );
  const logistics = (await screen.findByRole('checkbox', {
    name: 'Logistik',
  })) as HTMLInputElement;
  expect(logistics.checked).toBe(true);
  // Turn logistics off and save; the PUT carries the loaded version.
  fireEvent.click(logistics);
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(await screen.findByText('Funktionen gespeichert.')).toBeTruthy();
  const put = fetcher.mock.calls.find(([, init]) => init?.method === 'PUT');
  expect(JSON.parse(String(put![1]!.body))).toEqual({
    ...allOn,
    logistics: false,
    version: 3,
  });
  expect(put![1]!.headers).toMatchObject({ 'x-csrf-token': 'csrf-1' });
});

test('the features panel reports a failed load and reloads on demand', async () => {
  let fail = true;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      fail
        ? new Response('x', { status: 500 })
        : Response.json({ ...allOn, version: 1 }),
    ),
  );
  render(
    <FeatureSettingsProvider csrfToken="csrf-1">
      <FeatureSettingsPanel />
    </FeatureSettingsProvider>,
  );
  const retry = await screen.findByRole('button', {
    name: 'Funktionen neu laden',
  });
  fail = false;
  fireEvent.click(retry);
  expect(
    await screen.findByRole('checkbox', { name: 'Drucklayout-Freigaben' }),
  ).toBeTruthy();
});

test('DESIGN-89: switched-off website inquiries leave navigation and search', async () => {
  shimDialog();
  window.history.replaceState(null, '', '/#settings');
  stubFeatures({ websiteInquiries: false });
  render(
    <FeatureSettingsProvider csrfToken="csrf-1">
      <SettingsNavigation />
    </FeatureSettingsProvider>,
  );
  const nav = screen.getByRole('navigation', { name: 'Einstellungen' });
  // The module is visible until the settings load, then disappears.
  await waitFor(() =>
    expect(
      within(nav).queryByRole('link', { name: 'Kontaktformulare' }),
    ).toBeNull(),
  );
  const select = within(nav).getByRole('combobox', {
    name: 'Einstellungsbereich',
  }) as HTMLSelectElement;
  expect(
    Array.from(select.options).some(
      (option) => option.value === '#settings-inquiry',
    ),
  ).toBe(false);
  // The search no longer offers it either: only the inquiry area matched it.
  fireEvent.click(screen.getByRole('button', { name: 'Einstellungen suchen' }));
  const dialog = screen.getByRole('dialog', { name: 'Einstellungen suchen' });
  fireEvent.change(within(dialog).getByRole('searchbox'), {
    target: { value: 'kontakt' },
  });
  expect(
    within(dialog).queryByRole('link', { name: /Kontaktformulare/ }),
  ).toBeNull();
  expect(within(dialog).getByText(/Kein Bereich gefunden/)).toBeTruthy();
});

test('DESIGN-89: switched-off gallery link leaves the photo card', async () => {
  stubFeatures({ galleryLink: false });
  const fetcher = vi.fn(async (url: string) =>
    String(url).includes('/settings/features')
      ? Response.json({ ...allOn, galleryLink: false, version: 1 })
      : Response.json({
          delivery: {
            state: 'released',
            problem: null,
            files: 2,
            bytes: 1024 ** 2,
            releasedAt: '2031-06-20T10:00:00.000Z',
            mail: 'queued',
          },
        }),
  );
  vi.stubGlobal('fetch', fetcher);
  render(
    <FeatureSettingsProvider csrfToken="csrf-1">
      <EventPhotoRelease eventId="event-1" csrfToken="csrf-1" />
    </FeatureSettingsProvider>,
  );
  // The photos are live (the button renames itself), but the gallery stays off.
  expect(
    await screen.findByRole('button', { name: 'Fotos neu einlesen' }),
  ).toBeTruthy();
  expect(screen.queryByLabelText('Galerie-Link für Gäste')).toBeNull();
});
