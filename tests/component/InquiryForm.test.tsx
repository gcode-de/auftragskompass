import { afterEach, test, expect, vi } from 'vitest';
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
} from '@testing-library/react';
import { InquiryForm } from '../../apps/widget/src/InquiryForm.js';
import {
  defaultInquiryFormLayout,
  defaultInquiryFormSettings,
} from '../../packages/core/src/inquiry-form-settings.js';
const origin = 'https://fictional-gateway.example.invalid';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function fill() {
  fireEvent.change(screen.getByLabelText('Vorname *'), {
    target: { value: 'Fictional' },
  });
  fireEvent.change(screen.getByLabelText('Nachname *'), {
    target: { value: 'Visitor' },
  });
  fireEvent.change(screen.getByLabelText('E-Mail *'), {
    target: { value: 'visitor@example.invalid' },
  });
  fireEvent.change(screen.getByLabelText('Veranstaltungsdatum *'), {
    target: { value: '2030-10-27' },
  });
}
function submit() {
  fireEvent.submit(
    screen
      .getByRole('button', {
        name: /Anfrage senden|Erneut senden|Wird gesendet/,
      })
      .closest('form')!,
  );
}
test('all eight original labels, required flags, package values and privacy remain readable without adding visible fields', () => {
  render(<InquiryForm gatewayOrigin={origin} />);
  for (const label of [
    'Vorname *',
    'Nachname *',
    'E-Mail *',
    'Veranstaltungsdatum *',
  ])
    expect((screen.getByLabelText(label) as HTMLInputElement).required).toBe(
      true,
    );
  for (const label of [
    'Telefonnummer (optional)',
    'Veranstaltungsort (optional)',
    'Gewünschtes Fotobox-Paket (optional)',
    'Details zur Veranstaltung (optional)',
  ])
    expect((screen.getByLabelText(label) as HTMLInputElement).required).toBe(
      false,
    );
  expect(
    screen.getByRole('option', {
      name: 'easy print+ (400 Ausdrucke, Drucklayout)',
    }),
  ).toBeTruthy();
  expect(
    screen
      .getByRole('link', { name: 'Datenschutzerklärung' })
      .getAttribute('href'),
  ).toBe('https://fotobox-bw.de/impressum-datenschutz/');
  expect(screen.queryByLabelText(/Land/)).toBeNull();
});
test('uncertain receipt keeps the same frozen request and disables editing until the retry is confirmed, without echoing inputs', async () => {
  const bodies: string[] = [];
  let first = true;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: unknown, options?: RequestInit) => {
      bodies.push(options!.body as string);
      if (first) {
        first = false;
        throw new Error('fictional private failure');
      }
      return Response.json({ status: 'received' }, { status: 202 });
    }),
  );
  render(<InquiryForm gatewayOrigin={origin} />);
  fill();
  submit();
  await screen.findByText(/Eingang ist noch unklar/);
  expect(
    (screen.getByLabelText('Vorname *') as HTMLInputElement).readOnly,
  ).toBe(true);
  expect(screen.getByRole('alert').textContent).not.toContain(
    'fictional private failure',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Erneut senden' }));
  await screen.findByText(/Ihre Anfrage ist eingegangen/);
  expect(bodies).toHaveLength(2);
  expect(bodies[1]).toBe(bodies[0]);
  expect(screen.queryByLabelText('Vorname *')).toBeNull();
  expect(screen.getByRole('status').textContent).not.toContain('Visitor');
  expect(screen.getByRole('status').textContent).toContain(
    'Wir melden uns innerhalb von 24 Stunden!',
  );
});
test('server rejection permits correction; rate limiting preserves the existing attempt and explains recovery', async () => {
  const fetcher = vi.fn(async () => new Response('{}', { status: 400 }));
  vi.stubGlobal('fetch', fetcher);
  render(<InquiryForm gatewayOrigin={origin} />);
  fill();
  submit();
  await screen.findByText(/Bitte prüfen Sie Ihre Angaben/);
  expect((screen.getByLabelText('E-Mail *') as HTMLInputElement).readOnly).toBe(
    false,
  );
  fireEvent.change(screen.getByLabelText('E-Mail *'), {
    target: { value: 'corrected@example.invalid' },
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 429 })),
  );
  submit();
  await screen.findByText(/Bitte warten Sie etwas/);
  expect((screen.getByLabelText('E-Mail *') as HTMLInputElement).readOnly).toBe(
    true,
  );
});
test('invalid configuration never sends and an unmounted form ignores late completion', async () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  const view = render(
    <InquiryForm gatewayOrigin="http://fictional.example.invalid" />,
  );
  fill();
  submit();
  await screen.findByText(/Formular ist momentan nicht verfügbar/);
  expect(fetcher).not.toHaveBeenCalled();
  view.unmount();
  let complete!: (response: Response) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Promise<Response>((resolve) => {
          complete = resolve;
        }),
    ),
  );
  const other = render(<InquiryForm gatewayOrigin={origin} />);
  fill();
  submit();
  await waitFor(() =>
    expect(
      (
        screen.getByRole('button', {
          name: 'Wird gesendet …',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true),
  );
  other.unmount();
  complete(Response.json({ status: 'received' }, { status: 202 }));
});

test('the selected package remains fully readable on narrow screens and can return to undecided without changing the original option labels', () => {
  render(<InquiryForm gatewayOrigin={origin} />);
  const select = screen.getByLabelText('Gewünschtes Fotobox-Paket (optional)');
  fireEvent.change(select, { target: { value: 'easy-print-plus' } });
  expect(document.querySelector('.ak-package-choice')).toBeNull();
  fireEvent.change(select, { target: { value: '' } });
  expect(document.querySelector('.ak-package-choice')).toBeNull();
});
test('a concurrent submit gesture does not create a second attempt; a conflict keeps the unchanged text copyable for a later retry', async () => {
  let complete!: (response: Response) => void;
  const fetcher = vi.fn(
    async () =>
      new Promise<Response>((resolve) => {
        complete = resolve;
      }),
  );
  vi.stubGlobal('fetch', fetcher);
  render(<InquiryForm gatewayOrigin={origin} />);
  fill();
  submit();
  submit();
  expect(fetcher).toHaveBeenCalledTimes(1);
  complete(new Response('{}', { status: 409 }));
  await screen.findByText(/nicht eindeutig bestätigt/);
  expect(
    (screen.getByLabelText('Vorname *') as HTMLInputElement).readOnly,
  ).toBe(true);
  expect(screen.getByLabelText('Vorname *').matches(':disabled')).toBe(false);
});
test('a confirmed inquiry pushes exactly one anonymous anfrage_gesendet event to the GTM dataLayer', async () => {
  window.dataLayer = [{ event: 'gtm.js' }];
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ status: 'received' }, { status: 202 })),
  );
  render(<InquiryForm gatewayOrigin={origin} />);
  fill();
  submit();
  await screen.findByText(/Ihre Anfrage ist eingegangen/);
  const events = window.dataLayer.filter(
    (entry) => (entry as { event?: string }).event === 'anfrage_gesendet',
  );
  expect(events).toEqual([
    {
      event: 'anfrage_gesendet',
      inquiryFormId: 'fotobox-bw-main',
      inquiryFormVersion: 1,
      pagePath: location.pathname,
    },
  ]);
  expect(JSON.stringify(window.dataLayer)).not.toMatch(
    /Fictional|Visitor|example\.invalid|2030|submission/i,
  );
  delete window.dataLayer;
});
test('a missing dataLayer is created; a throwing one never disturbs the confirmation', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ status: 'received' }, { status: 202 })),
  );
  render(<InquiryForm gatewayOrigin={origin} />);
  fill();
  submit();
  await screen.findByText(/Ihre Anfrage ist eingegangen/);
  expect(window.dataLayer).toHaveLength(1);
  cleanup();
  Object.defineProperty(window, 'dataLayer', {
    configurable: true,
    get() {
      throw new Error('fictional tracking failure');
    },
  });
  render(<InquiryForm gatewayOrigin={origin} />);
  fill();
  submit();
  await screen.findByText(/Ihre Anfrage ist eingegangen/);
  delete window.dataLayer;
});
test.each([
  ['rejected', () => new Response('{}', { status: 400 })],
  ['conflict', () => new Response('{}', { status: 409 })],
  ['rate limited', () => new Response('{}', { status: 429 })],
  ['server error', () => new Response('{}', { status: 500 })],
  [
    'timeout',
    () => {
      throw new DOMException('fictional timeout', 'TimeoutError');
    },
  ],
])(
  'no anfrage_gesendet event after a %s answer or its failed retry',
  async (_name, answer) => {
    window.dataLayer = [];
    const fetcher = vi.fn(async () => answer());
    vi.stubGlobal('fetch', fetcher);
    render(<InquiryForm gatewayOrigin={origin} />);
    fill();
    submit();
    await screen.findByRole('alert');
    submit();
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    await screen.findByRole('alert');
    expect(window.dataLayer).toEqual([]);
    delete window.dataLayer;
  },
);

// SAL-03: the Anrede appears only where a layout places it; empty it is not
// sent at all, chosen it travels as its value.
test('the optional Anrede shows only when placed and is sent only when chosen', async () => {
  const bodies: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: unknown, options?: RequestInit) => {
      bodies.push(options!.body as string);
      return Response.json({ status: 'received' }, { status: 202 });
    }),
  );
  const { unmount } = render(<InquiryForm gatewayOrigin={origin} />);
  expect(screen.queryByLabelText(/Anrede/)).toBeNull();
  fill();
  submit();
  await screen.findByText(/Ihre Anfrage ist eingegangen/);
  expect(JSON.parse(bodies[0]!).submission.fields).not.toHaveProperty(
    'salutation',
  );
  unmount();
  const settings = {
    ...defaultInquiryFormSettings,
    layout: [
      {
        kind: 'field' as const,
        name: 'salutation' as const,
        label: 'Anrede',
        placeholder: '',
        required: false,
        width: 'half' as const,
      },
      ...defaultInquiryFormLayout,
    ],
  };
  render(<InquiryForm gatewayOrigin={origin} settings={settings} />);
  const salutation = screen.getByLabelText(
    'Anrede (optional)',
  ) as HTMLSelectElement;
  expect(
    Array.from(salutation.options).map((option) => option.textContent),
  ).toEqual(['Keine Angabe', 'Frau', 'Herr']);
  fill();
  fireEvent.change(salutation, { target: { value: 'ms' } });
  submit();
  await waitFor(() => expect(bodies).toHaveLength(2));
  expect(JSON.parse(bodies[1]!).submission.fields.salutation).toBe('ms');
});
