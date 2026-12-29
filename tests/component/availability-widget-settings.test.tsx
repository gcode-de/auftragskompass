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
  theme: 'light',
  design: 'tiles',
  arrows: { shape: 'chevron', frame: 'none' },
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
    accent: '',
    accentTo: '',
    secondary: '',
    buttonRadius: 10,
    frame: true,
    fontFamily: '',
    fontSize: 15,
    radius: 10,
    padding: 14,
  },
  inquiryUrl: '',
  configuratorUrl: '#konfigurator',
  allowedDomains: [],
  embedKey: '',
  embedKeyRevokedAt: null,
  version: 1,
  embed: { gatewayOrigin: null, scriptUrl: null },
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
        embed:
          (overrides.settings as { embed?: unknown } | undefined)?.embed ??
          defaults.embed,
      });
    }
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as { action: string };
      const embed =
        (overrides.settings as { embed?: unknown } | undefined)?.embed ??
        defaults.embed;
      return Response.json(
        body.action === 'revoke'
          ? {
              embedKey: 'akw_0123456789abcdef',
              embedKeyRevokedAt: '2026-12-22T00:00:00.000Z',
              version: 3,
              embed,
            }
          : {
              embedKey: 'akw_0123456789abcdef',
              embedKeyRevokedAt: null,
              version: 2,
              embed,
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

/** WIDGET-02: the preview is the calendar itself, in its shadow root. */
function preview(): ShadowRoot {
  return document.querySelector('ak-availability-calendar')!.shadowRoot!;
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
  expect(
    preview().querySelector<HTMLSelectElement>('.ak-month-select')!
      .selectedOptions[0]!.textContent,
  ).toBe('Januar 2027');
  expect(preview().querySelector('.ak-legend')).toBeTruthy();
  expect(preview().querySelectorAll('.ak-day')).toHaveLength(31);
  // Both ways on show in the sample, and neither leaves the settings.
  for (const name of ['.ak-inquiry', '.ak-configure']) {
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    preview().querySelector(name)!.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
  }
});

test('saving sends the edited label with the version and updates the preview', async () => {
  const fetcher = stubFetcher();
  render(<AvailabilityWidgetPanel csrfToken="csrf-1" />);
  fireEvent.change(await screen.findByLabelText('Text: verfügbar'), {
    target: { value: 'Frei' },
  });
  // The preview picks the new label up immediately (WK-05).
  expect(preview().querySelector('.ak-legend')!.textContent).toContain('Frei');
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

test('the preview follows the presentation, design and legend settings', async () => {
  stubFetcher();
  render(<AvailabilityWidgetPanel csrfToken="csrf-1" />);
  await screen.findByLabelText('Darstellungsart');
  // Compact mode swaps the grid for a date field.
  fireEvent.change(screen.getByLabelText('Darstellungsart'), {
    target: { value: 'compact' },
  });
  expect(preview().querySelector('.ak-date')).toBeTruthy();
  expect(preview().querySelector('.ak-month')).toBeNull();
  // DESIGN-104: the date check has neither days nor arrows to style.
  expect(screen.queryByLabelText('Design der Tage')).toBeNull();
  fireEvent.change(screen.getByLabelText('Darstellungsart'), {
    target: { value: 'month' },
  });
  fireEvent.change(screen.getByLabelText('Design der Tage'), {
    target: { value: 'dots' },
  });
  fireEvent.change(screen.getByLabelText('Pfeile zum Blättern'), {
    target: { value: 'triangle' },
  });
  fireEvent.change(screen.getByLabelText('Hintergrund der Pfeile'), {
    target: { value: 'circle' },
  });
  const widget = preview().querySelector<HTMLElement>('.ak-widget')!;
  expect(widget.dataset).toMatchObject({ design: 'dots', arrows: 'circle' });
  expect(widget.querySelectorAll('svg[data-shape="triangle"]')).toHaveLength(2);
  // Hiding the legend removes it from the preview.
  fireEvent.click(screen.getByRole('checkbox', { name: 'Legende anzeigen' }));
  expect(preview().querySelector('.ak-legend')).toBeNull();
});

test('WIDGET-02: colour mode, buttons and configurator are settings', async () => {
  const fetcher = stubFetcher();
  render(<AvailabilityWidgetPanel csrfToken="csrf-1" />);
  fireEvent.change(await screen.findByLabelText('Farbmodus'), {
    target: { value: 'auto' },
  });
  // COLOR-01: the exact value of the website, typed as it stands there.
  const typed = (label: string, value: string) => {
    const field = screen.getByLabelText(label + ': Hex-Wert');
    fireEvent.change(field, { target: { value } });
    fireEvent.blur(field);
    return field as HTMLInputElement;
  };
  typed('Anfrage-Knopf', '#DC1200');
  typed('Verlauf zu (optional)', '75539E');
  expect(typed('Konfigurator-Knopf', '444').value).toBe('#444444');
  // A half-typed colour changes nothing.
  expect(typed('Konfigurator-Knopf', '#12').value).toBe('#444444');
  fireEvent.change(screen.getByLabelText('Rundung der Knöpfe'), {
    target: { value: '3' },
  });
  fireEvent.click(
    screen.getByRole('checkbox', { name: 'Rahmen um den Kalender' }),
  );
  const widget = preview().querySelector<HTMLElement>('.ak-widget')!;
  expect(widget.dataset.theme).toBe('auto');
  expect(widget.style.getPropertyValue('--ak-accent-fill')).toBe(
    'linear-gradient(200deg, #dc1200, #75539e)',
  );
  expect(widget.style.getPropertyValue('--ak-button-radius')).toBe('3px');
  expect(widget.hasAttribute('data-frame')).toBe(false);
  const address = screen.getByLabelText('Fotobox-Konfigurator (optional)');
  fireEvent.change(address, { target: { value: 'konfigurator' } });
  expect(screen.getByRole('alert').textContent).toContain('#konfigurator');
  const save = screen.getByRole('button', {
    name: 'Speichern',
  }) as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  fireEvent.change(address, {
    target: { value: 'https://website.example.invalid/#konfigurator' },
  });
  fireEvent.click(save);
  await screen.findByText('Widget-Einstellungen gespeichert.');
  expect(putBody(fetcher)).toMatchObject({
    theme: 'auto',
    configuratorUrl: 'https://website.example.invalid/#konfigurator',
    style: {
      accent: '#dc1200',
      accentTo: '#75539e',
      secondary: '#444444',
      buttonRadius: 3,
      frame: false,
    },
  });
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
  // C033.1: the Code area warns about the revoked key.
  expect(screen.getByText(/Die Kennung ist widerrufen/)).toBeTruthy();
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
    target: { value: 'https://A.example.invalid/kalender, b.example.invalid' },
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

test('the inquiry page is saved and must be an https address', async () => {
  const fetcher = stubFetcher();
  render(<AvailabilityWidgetPanel csrfToken="csrf-1" />);
  const field = await screen.findByLabelText('Anfrageseite (optional)');
  fireEvent.change(field, { target: { value: 'fotobox-beispiel.invalid' } });
  expect(screen.getByRole('alert').textContent).toContain('https://');
  expect(
    (screen.getByRole('button', { name: 'Speichern' }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  fireEvent.change(field, {
    target: { value: 'https://fotobox-beispiel.invalid/anfrage' },
  });
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  await screen.findByText('Widget-Einstellungen gespeichert.');
  expect(putBody(fetcher).inquiryUrl).toBe(
    'https://fotobox-beispiel.invalid/anfrage',
  );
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

// C033.1: the Code area (Muster FORM-05a) - the shortcode for WordPress and
// the HTML-/Script-Block, with the deployment addresses or placeholders.
test('the code area shows shortcode and HTML block with placeholders', async () => {
  stubFetcher();
  render(<AvailabilityWidgetPanel csrfToken="csrf-1" />);
  await screen.findByLabelText('Darstellungsart');
  expect(
    (screen.getByLabelText('WordPress-Shortcode') as HTMLTextAreaElement).value,
  ).toBe(
    '[ak_availability_calendar script="https://www.example.invalid/availability-widget/availability-widget.js" endpoint="https://gateway.example.invalid/public/v1/availability" key=""]',
  );
  expect(
    (screen.getByLabelText('HTML-/Script-Block') as HTMLTextAreaElement).value,
  ).toBe(
    [
      '<ak-availability-calendar',
      '  data-endpoint="https://gateway.example.invalid/public/v1/availability"></ak-availability-calendar>',
      '<script type="module" src="https://www.example.invalid/availability-widget/availability-widget.js"></script>',
    ].join('\n'),
  );
  // Unset deployment addresses stay visible placeholders; without a key the
  // embedded calendar cannot load availability data.
  expect(screen.getByText(/AK_GATEWAY_ORIGIN/)).toBeTruthy();
  expect(screen.getByText(/Erzeuge zuerst eine Widget-Kennung/)).toBeTruthy();
});

test('configured addresses and a fresh key fill the embed code', async () => {
  stubFetcher({
    settings: {
      ...defaults,
      embed: {
        gatewayOrigin: 'https://gateway.example.invalid',
        scriptUrl: 'https://cdn.example.invalid/widget.js',
      },
      embedKey: 'akw_0123456789abcdef',
    },
  });
  render(<AvailabilityWidgetPanel csrfToken="csrf-1" />);
  await screen.findByLabelText('Darstellungsart');
  expect(
    (screen.getByLabelText('WordPress-Shortcode') as HTMLTextAreaElement).value,
  ).toBe(
    '[ak_availability_calendar script="https://cdn.example.invalid/widget.js" endpoint="https://gateway.example.invalid/public/v1/availability" key="akw_0123456789abcdef"]',
  );
  const html = (
    screen.getByLabelText('HTML-/Script-Block') as HTMLTextAreaElement
  ).value;
  expect(html).toContain('data-embed-key="akw_0123456789abcdef"');
  expect(html).toContain('src="https://cdn.example.invalid/widget.js"');
  expect(screen.queryByText(/AK_GATEWAY_ORIGIN/)).toBeNull();
  expect(screen.queryByText(/Erzeuge zuerst eine Widget-Kennung/)).toBeNull();
});

test('the copy buttons report the copied code', async () => {
  const writeText = vi.fn(async () => undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  stubFetcher();
  render(<AvailabilityWidgetPanel csrfToken="csrf-1" />);
  await screen.findByLabelText('Darstellungsart');
  fireEvent.click(screen.getByRole('button', { name: 'Shortcode kopieren' }));
  expect(await screen.findByText('Code kopiert.')).toBeTruthy();
  expect(writeText).toHaveBeenCalledWith(
    expect.stringContaining('[ak_availability_calendar'),
  );
});

test('copying explains a refusal without a working clipboard', async () => {
  vi.stubGlobal('navigator', {
    clipboard: { writeText: vi.fn(async () => Promise.reject(new Error())) },
  });
  stubFetcher();
  render(<AvailabilityWidgetPanel csrfToken="csrf-1" />);
  await screen.findByLabelText('Darstellungsart');
  fireEvent.click(screen.getByRole('button', { name: 'HTML-Code kopieren' }));
  expect(
    await screen.findByText(
      'Kopieren nicht möglich. Bitte den Code markieren.',
    ),
  ).toBeTruthy();
  // Without any clipboard support the same explanation appears.
  cleanup();
  vi.stubGlobal('navigator', {});
  render(<AvailabilityWidgetPanel csrfToken="csrf-1" />);
  await screen.findByLabelText('Darstellungsart');
  fireEvent.click(screen.getByRole('button', { name: 'Shortcode kopieren' }));
  expect(
    await screen.findByText(
      'Kopieren nicht möglich. Bitte den Code markieren.',
    ),
  ).toBeTruthy();
});
