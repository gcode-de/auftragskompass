import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AvailabilityWidgetPanel } from '../../apps/admin/src/AvailabilityWidgetPanel.js';

// C032.1: the availability widget settings panel. Everything here is
// synthetic; no module data is touched.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

const defaults = {
  mode: 'month',
  size: 'medium',
  navigation: 'both',
  levels: {
    available: { label: 'Verfügbar', color: '' },
    one_left: { label: 'Nur noch eine Fotobox verfügbar', color: '' },
    on_request: { label: 'Auf Anfrage', color: '' },
    booked: { label: 'Ausgebucht', color: '' },
  },
  legend: { visible: true, placement: 'below' },
  style: {
    background: '',
    ink: '',
    surface: '',
    border: '',
    fontFamily: '',
    fontSize: 15,
    radius: 10,
    padding: 14,
  },
  allowedDomains: [],
  embedKey: '',
  embedKeyRevokedAt: null,
  version: 1,
};

function stubFetcher(
  overrides: {
    settings?: unknown;
    getStatus?: number;
    putStatus?: number;
  } = {},
) {
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') {
      if (overrides.putStatus)
        return new Response('x', { status: overrides.putStatus });
      return Response.json({
        embedKey: '',
        embedKeyRevokedAt: null,
        version: defaults.version + 1,
      });
    }
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as { action: string };
      return Response.json(
        body.action === 'revoke'
          ? {
              embedKey: 'akw_0123456789abcdef',
              embedKeyRevokedAt: '2026-12-22T00:00:00.000Z',
              version: 3,
            }
          : {
              embedKey: 'akw_0123456789abcdef',
              embedKeyRevokedAt: null,
              version: 2,
            },
      );
    }
    if (overrides.getStatus)
      return new Response('x', { status: overrides.getStatus });
    return Response.json(overrides.settings ?? defaults);
  });
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

function putBody(fetcher: ReturnType<typeof stubFetcher>) {
  const call = fetcher.mock.calls.find(
    ([, init]) => (init as RequestInit | undefined)?.method === 'PUT',
  );
  expect(call).toBeTruthy();
  return JSON.parse(String((call![1] as RequestInit).body)) as Record<
    string,
    unknown
  >;
}

test('the widget panel loads the settings and previews the calendar', async () => {
  stubFetcher();
  render(<AvailabilityWidgetPanel csrfToken="csrf-1" />);
  expect(
    ((await screen.findByLabelText('Darstellungsart')) as HTMLSelectElement)
      .value,
  ).toBe('month');
  expect(
    (screen.getByLabelText('Text: verfügbar') as HTMLInputElement).value,
  ).toBe('Verfügbar');
  // The live preview shows the synthetic sample month with its legend.
  expect(screen.getByText('Dezember 2026')).toBeTruthy();
  expect(document.querySelector('.akw-legend')).toBeTruthy();
  expect(document.querySelectorAll('.akw-day')).toHaveLength(31);
});

test('saving sends the edited label with the version and updates the preview', async () => {
  const fetcher = stubFetcher();
  render(<AvailabilityWidgetPanel csrfToken="csrf-1" />);
  fireEvent.change(await screen.findByLabelText('Text: verfügbar'), {
    target: { value: 'Frei' },
  });
  // The preview picks the new label up immediately (WK-05).
  expect(screen.getByText('Frei')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(
    await screen.findByText('Widget-Einstellungen gespeichert.'),
  ).toBeTruthy();
  const body = putBody(fetcher);
  expect(
    (body.levels as Record<string, { label: string }>).available!.label,
  ).toBe('Frei');
  expect(body.version).toBe(defaults.version);
});

test('the preview follows the presentation, size and legend settings', async () => {
  stubFetcher();
  render(<AvailabilityWidgetPanel csrfToken="csrf-1" />);
  await screen.findByLabelText('Darstellungsart');
  // Compact mode swaps the grid for a date field.
  fireEvent.change(screen.getByLabelText('Darstellungsart'), {
    target: { value: 'compact' },
  });
  expect(document.querySelector('.akw-date')).toBeTruthy();
  expect(document.querySelector('.akw-month')).toBeNull();
  // Month mode with a large size sets the day-cell custom property.
  fireEvent.change(screen.getByLabelText('Darstellungsart'), {
    target: { value: 'month' },
  });
  fireEvent.change(screen.getByLabelText('Kalendergröße'), {
    target: { value: 'large' },
  });
  expect(
    (
      document.querySelector('.akw-widget') as HTMLElement
    ).style.getPropertyValue('--akw-day-size'),
  ).toBe('56px');
  // Hiding the legend removes it from the preview.
  fireEvent.click(screen.getByRole('checkbox', { name: 'Legende anzeigen' }));
  expect(document.querySelector('.akw-legend')).toBeNull();
});

test('an empty level label blocks saving and shows a hint', async () => {
  stubFetcher();
  render(<AvailabilityWidgetPanel csrfToken="csrf-1" />);
  fireEvent.change(await screen.findByLabelText('Text: verfügbar'), {
    target: { value: '' },
  });
  expect(screen.getByRole('alert')).toBeTruthy();
  expect(
    (screen.getByRole('button', { name: 'Speichern' }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
});

test('the widget key can be created and revoked', async () => {
  stubFetcher();
  render(<AvailabilityWidgetPanel csrfToken="csrf-1" />);
  expect(await screen.findByText('Noch keine Kennung erzeugt.')).toBeTruthy();
  // Create: the POST carries the rotate action.
  fireEvent.click(screen.getByRole('button', { name: 'Kennung erzeugen' }));
  expect(await screen.findByText('akw_0123456789abcdef')).toBeTruthy();
  expect(await screen.findByText('Neue Widget-Kennung erzeugt.')).toBeTruthy();
  // Revoke: the badge appears and the revoke button disables.
  fireEvent.click(screen.getByRole('button', { name: 'Kennung widerrufen' }));
  expect(await screen.findByText('widerrufen')).toBeTruthy();
  expect(
    (
      screen.getByRole('button', {
        name: 'Kennung widerrufen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
});

test('a refused save keeps the draft and explains', async () => {
  stubFetcher({ putStatus: 400 });
  render(<AvailabilityWidgetPanel csrfToken="csrf-1" />);
  fireEvent.change(await screen.findByLabelText('Text: verfügbar'), {
    target: { value: 'Frei' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(await screen.findByText(/Speichern nicht bestätigt/)).toBeTruthy();
  // The draft survives the failed save.
  expect(
    (screen.getByLabelText('Text: verfügbar') as HTMLInputElement).value,
  ).toBe('Frei');
});

test('the domain field saves as a list', async () => {
  const fetcher = stubFetcher();
  render(<AvailabilityWidgetPanel csrfToken="csrf-1" />);
  fireEvent.change(await screen.findByLabelText('Erlaubte Domains'), {
    target: { value: 'a.example.invalid, b.example.invalid' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(
    await screen.findByText('Widget-Einstellungen gespeichert.'),
  ).toBeTruthy();
  expect(putBody(fetcher).allowedDomains).toEqual([
    'a.example.invalid',
    'b.example.invalid',
  ]);
});

test('a failed load offers a retry', async () => {
  stubFetcher({ getStatus: 500 });
  render(<AvailabilityWidgetPanel csrfToken="csrf-1" />);
  expect(
    await screen.findByText(
      'Die Widget-Einstellungen konnten nicht geladen werden.',
    ),
  ).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Widget-Einstellungen neu laden' }),
  ).toBeTruthy();
});
