import { afterEach, expect, test, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';

const opened = vi.hoisted(() => vi.fn());
vi.mock('../../apps/widget/src/published-settings.js', async (original) => ({
  ...(await original<
    typeof import('../../apps/widget/src/published-settings.js')
  >()),
  openThankYouPage: opened,
}));

import { InquiryForm } from '../../apps/widget/src/InquiryForm.js';
import { loadPublishedSettings } from '../../apps/widget/src/published-settings.js';
import { mountInquiryForm } from '../../apps/widget/src/mount.js';
import { trackInquirySent } from '../../apps/widget/src/data-layer.js';
import {
  defaultInquiryFormSettings,
  inquiryFormStyle,
} from '../../packages/core/src/inquiry-form-settings.js';

// FORM-02: the widget follows the published texts, look and thank-you page.
const origin = 'https://fictional-gateway.example.invalid';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  opened.mockReset();
  delete window.dataLayer;
  document.body.replaceChildren();
});
const published = () => {
  const settings = structuredClone(defaultInquiryFormSettings);
  settings.submitLabel = 'Jetzt anfragen';
  settings.thankYouText = 'Danke! Wir melden uns bald.';
  settings.style.button = {
    align: 'stretch',
    radius: 12,
    background: '#7b2ff7',
    textColor: '#ffffff',
    hoverColor: '',
  };
  settings.style.fontFamily = 'Lato, sans-serif';
  return settings;
};
function fill() {
  for (const [label, value] of [
    ['Vorname *', 'Fictional'],
    ['Nachname *', 'Visitor'],
    ['E-Mail *', 'visitor@example.invalid'],
    ['Veranstaltungsdatum *', '2030-10-27'],
  ] as const)
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

test('published texts and styles replace the built-in ones', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ status: 'received' }, { status: 202 })),
  );
  render(<InquiryForm gatewayOrigin={origin} settings={published()} />);
  const button = screen.getByRole('button', { name: 'Jetzt anfragen' });
  const section = button.closest('section')!;
  expect(section.style.getPropertyValue('--ak-action')).toBe('#7b2ff7');
  expect(section.style.getPropertyValue('--ak-button-width')).toBe('100%');
  expect(section.style.getPropertyValue('font-family')).toBe(
    'Lato, sans-serif',
  );
  expect(
    screen
      .getByLabelText('Vorname *')
      .closest('div')!
      .querySelector('.ak-required')!.textContent,
  ).toBe('*');
  fill();
  fireEvent.submit(button.closest('form')!);
  expect(await screen.findByText('Danke! Wir melden uns bald.')).toBeTruthy();
  expect(opened).not.toHaveBeenCalled();
});

test('a thank-you page opens after the tag manager callback, or after two seconds without one', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ status: 'received' }, { status: 202 })),
  );
  const settings = published();
  settings.thankYouUrl = 'https://fictional-site.example.invalid/danke/';
  // A tag manager that runs the callback once its tags fired.
  window.dataLayer = [];
  const push = window.dataLayer.push.bind(window.dataLayer);
  window.dataLayer.push = (...entries: unknown[]) => {
    const count = push(...entries);
    for (const entry of entries)
      (entry as { eventCallback?: () => void }).eventCallback?.();
    return count;
  };
  render(<InquiryForm gatewayOrigin={origin} settings={settings} />);
  fill();
  fireEvent.submit(
    screen.getByRole('button', { name: 'Jetzt anfragen' }).closest('form')!,
  );
  await waitFor(() =>
    expect(opened).toHaveBeenCalledWith(
      'https://fictional-site.example.invalid/danke/',
    ),
  );
  expect(opened).toHaveBeenCalledTimes(1);
  // Without a tag manager the page still opens, exactly once.
  vi.useFakeTimers();
  const then = vi.fn();
  delete window.dataLayer;
  trackInquirySent(then);
  expect(window.dataLayer).toHaveLength(1);
  expect(then).not.toHaveBeenCalled();
  vi.advanceTimersByTime(2000);
  (window.dataLayer![0] as { eventCallback: () => void }).eventCallback();
  expect(then).toHaveBeenCalledTimes(1);
});

test('the gateway settings load only over HTTPS and in the expected shape', async () => {
  expect(await loadPublishedSettings('http://fictional.example.invalid')).toBe(
    undefined,
  );
  expect(await loadPublishedSettings('not a url')).toBe(undefined);
  for (const answer of [
    () => new Response('{}', { status: 503 }),
    () => Response.json({ fields: [] }),
    () => Response.json({ settings: { submitLabel: 'x' } }),
    () => {
      throw new TypeError('fictional network failure');
    },
  ]) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => answer()),
    );
    expect(await loadPublishedSettings(origin)).toBe(undefined);
  }
  const fetcher = vi.fn(async () =>
    Response.json({ revision: 2, settings: published() }),
  );
  vi.stubGlobal('fetch', fetcher);
  expect(await loadPublishedSettings(origin + '/')).toEqual(published());
  expect(fetcher).toHaveBeenCalledWith(
    origin + '/public/v1/forms/fotobox-bw-main',
    expect.objectContaining({ credentials: 'omit' }),
  );
});

test('the mounted widget renders with the published settings', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ revision: 1, settings: published() })),
  );
  const host = document.createElement('div');
  document.body.append(host);
  const widget = mountInquiryForm(host, { gatewayOrigin: origin });
  const shadow = host.shadowRoot!;
  await act(async () =>
    shadow.querySelector('link')!.dispatchEvent(new Event('load')),
  );
  await waitFor(() =>
    expect(shadow.querySelector('button')?.textContent).toBe('Jetzt anfragen'),
  );
  await act(async () => widget.unmount());
});

test('the style map covers empty colours and every alignment', () => {
  const style = structuredClone(defaultInquiryFormSettings.style);
  style.form.background = '';
  style.button.background = '';
  style.button.hoverColor = '';
  style.field.border = 'none';
  style.field.labelWeight = 'bold';
  expect(inquiryFormStyle(style)).toMatchObject({
    '--ak-surface': 'transparent',
    '--ak-action-hover': 'transparent',
    '--ak-border-width': '0',
    '--ak-label-weight': '700',
    '--ak-button-margin': '0 auto 0 0',
  });
  expect(inquiryFormStyle(style)['font-family']).toBeUndefined();
  for (const [align, margin] of [
    ['center', '0 auto'],
    ['right', '0 0 0 auto'],
  ] as const) {
    style.button.align = align;
    expect(inquiryFormStyle(style)['--ak-button-margin']).toBe(margin);
  }
});

test('FORM-03: the published layout orders, labels and trims the form; removed fields are not sent', async () => {
  const sent = vi.fn(async (_url: string, init?: RequestInit) => {
    void init;
    return Response.json({ status: 'received' }, { status: 202 });
  });
  vi.stubGlobal('fetch', sent);
  const settings = published();
  settings.layout = [
    { kind: 'heading', text: 'Über dich', width: 'full' },
    { kind: 'label', text: 'Pflichtangaben', width: 'half' },
    {
      kind: 'field',
      name: 'email',
      label: 'Deine E-Mail',
      placeholder: 'name@example.invalid',
      required: true,
      width: 'full',
    },
    ...(['firstName', 'lastName', 'eventDate'] as const).map((name) => ({
      kind: 'field' as const,
      name,
      label: {
        firstName: 'Vorname',
        lastName: 'Nachname',
        eventDate: 'Veranstaltungsdatum',
      }[name],
      placeholder: '',
      required: true,
      width: 'half' as const,
    })),
    { kind: 'paragraph', text: 'Wir melden uns schnell.', width: 'full' },
    {
      kind: 'field',
      name: 'package',
      label: 'Paket',
      placeholder: 'Bitte wählen',
      required: true,
      width: 'half',
    },
  ];
  render(<InquiryForm gatewayOrigin={origin} settings={settings} />);
  expect(screen.getByRole('heading', { name: 'Über dich' })).toBeTruthy();
  expect(screen.getByText('Pflichtangaben').className).toBe('ak-label');
  expect(screen.getByText('Wir melden uns schnell.').className).toBe(
    'ak-paragraph ak-wide',
  );
  const email = screen.getByLabelText('Deine E-Mail *') as HTMLInputElement;
  expect(email.placeholder).toBe('name@example.invalid');
  expect(email.closest('div')!.className).toBe('ak-field ak-wide');
  // The order follows the layout: the e-mail comes before the name.
  const labels = Array.from(document.querySelectorAll('label')).map(
    (label) => label.textContent,
  );
  expect(labels.slice(0, 2)).toEqual(['Deine E-Mail *', 'Vorname *']);
  expect(screen.queryByLabelText(/Telefonnummer/)).toBeNull();
  expect(screen.queryByLabelText(/Kommentar|Details/)).toBeNull();
  const select = screen.getByLabelText('Paket *') as HTMLSelectElement;
  expect(select.options[0]!.textContent).toBe('Bitte wählen');
  for (const [label, value] of [
    ['Vorname *', 'Fictional'],
    ['Nachname *', 'Visitor'],
    ['Veranstaltungsdatum *', '2030-10-27'],
  ] as const)
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.change(email, { target: { value: 'visitor@example.invalid' } });
  // A field made required on the website must be chosen before sending.
  fireEvent.submit(select.closest('form')!);
  expect(
    await screen.findByText('Bitte füllen Sie dieses Pflichtfeld aus.'),
  ).toBeTruthy();
  expect(document.activeElement).toBe(select);
  expect(sent).not.toHaveBeenCalled();
  fireEvent.change(select, { target: { value: 'easy-print' } });
  fireEvent.submit(select.closest('form')!);
  expect(await screen.findByText('Danke! Wir melden uns bald.')).toBeTruthy();
  const body = JSON.parse(sent.mock.calls[0]![1]!.body as string) as {
    submission: { fields: Record<string, string> };
  };
  expect(body.submission.fields).toMatchObject({
    email: 'visitor@example.invalid',
    package: 'easy-print',
    phone: '',
    comment: '',
  });
});

test('FORM-03: a published layout that breaks the rules is ignored', async () => {
  const settings = published();
  for (const layout of [
    'not a list',
    settings.layout!.filter(
      (item) => item.kind !== 'field' || item.name !== 'email',
    ),
    [...settings.layout!, settings.layout![0]],
  ]) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ revision: 3, settings: { ...settings, layout } }),
      ),
    );
    expect(await loadPublishedSettings(origin)).toBe(undefined);
  }
  const { layout, ...older } = settings;
  void layout;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ revision: 1, settings: older })),
  );
  expect(await loadPublishedSettings(origin)).toEqual(older);
});

test('FORM-04: own fields render, validate and travel as typed answers', async () => {
  const sent = vi.fn(async (_url: string, init?: RequestInit) => {
    void init;
    return Response.json({ status: 'received' }, { status: 202 });
  });
  vi.stubGlobal('fetch', sent);
  const settings = published();
  const own = (
    key: string,
    type: 'text' | 'select' | 'checkbox' | 'multiselect',
    label: string,
    options: string[] = [],
    required = true,
  ) => ({
    kind: 'custom' as const,
    key,
    type,
    label,
    options,
    placeholder: type === 'select' ? 'Farbe wählen' : '',
    required,
    width: 'full' as const,
  });
  settings.layout = [
    ...settings.layout!,
    own('c_aaaaaaaa', 'text', 'Anlass'),
    own('c_bbbbbbbb', 'select', 'Hintergrund', ['Weiß', 'Gold']),
    own('c_cccccccc', 'checkbox', 'Gästebuch'),
    own('c_dddddddd', 'multiselect', 'Extras', ['Props', 'Licht']),
    own('c_eeeeeeee', 'checkbox', 'Newsletter', [], false),
    own('c_ffffffff', 'multiselect', 'Optional', ['A'], false),
  ];
  render(<InquiryForm gatewayOrigin={origin} settings={settings} />);
  fill();
  const form = screen
    .getByRole('button', { name: 'Jetzt anfragen' })
    .closest('form')!;
  fireEvent.submit(form);
  // Every required own field explains itself; the first gets the focus.
  expect(
    await screen.findByText('Bitte wählen Sie mindestens eine Möglichkeit.'),
  ).toBeTruthy();
  expect(screen.getByText('Bitte bestätigen Sie diese Angabe.')).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByLabelText('Anlass *'));
  expect(sent).not.toHaveBeenCalled();
  const group = screen.getByRole('group', { name: 'Extras *' });
  expect(group.getAttribute('aria-describedby')).toContain('-error');
  fireEvent.change(screen.getByLabelText('Anlass *'), {
    target: { value: 'Hochzeit' },
  });
  fireEvent.blur(screen.getByLabelText('Anlass *'));
  fireEvent.change(screen.getByLabelText('Hintergrund *'), {
    target: { value: 'Gold' },
  });
  const guestbook = screen.getByRole('checkbox', { name: 'Gästebuch *' });
  fireEvent.click(guestbook);
  fireEvent.input(guestbook);
  expect(screen.queryByText('Bitte bestätigen Sie diese Angabe.')).toBeNull();
  const light = screen.getByRole('checkbox', { name: 'Licht' });
  fireEvent.click(light);
  fireEvent.input(light);
  expect(
    screen.queryByText('Bitte wählen Sie mindestens eine Möglichkeit.'),
  ).toBeNull();
  fireEvent.blur(light);
  fireEvent.submit(form);
  expect(await screen.findByText('Danke! Wir melden uns bald.')).toBeTruthy();
  const body = JSON.parse(sent.mock.calls[0]![1]!.body as string) as {
    submission: { custom: Record<string, unknown> };
  };
  expect(body.submission.custom).toEqual({
    c_aaaaaaaa: 'Hochzeit',
    c_bbbbbbbb: 'Gold',
    c_cccccccc: true,
    c_dddddddd: ['Licht'],
    c_eeeeeeee: false,
    c_ffffffff: [],
  });
});

test('FORM-04: a form without own fields sends no custom answers', async () => {
  const sent = vi.fn(async (_url: string, init?: RequestInit) => {
    void init;
    return Response.json({ status: 'received' }, { status: 202 });
  });
  vi.stubGlobal('fetch', sent);
  render(<InquiryForm gatewayOrigin={origin} settings={published()} />);
  fill();
  fireEvent.submit(
    screen.getByRole('button', { name: 'Jetzt anfragen' }).closest('form')!,
  );
  expect(await screen.findByText('Danke! Wir melden uns bald.')).toBeTruthy();
  expect(
    'custom' in
      (
        JSON.parse(sent.mock.calls[0]![1]!.body as string) as {
          submission: object;
        }
      ).submission,
  ).toBe(false);
});

// FORM-05a: a further form embeds with its own id.
test('FORM-05a: a further form loads, sends and reports under its own id', async () => {
  const calls: string[] = [];
  const bodies: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(url);
      if (init?.body) {
        bodies.push(JSON.parse(String(init.body)));
        return Response.json({ status: 'received' }, { status: 202 });
      }
      return Response.json({ revision: 2, settings: published() });
    }),
  );
  const host = document.createElement('div');
  document.body.append(host);
  const widget = mountInquiryForm(host, {
    gatewayOrigin: origin,
    formId: 'hochzeit-ab12',
  });
  const shadow = host.shadowRoot!;
  await act(async () =>
    shadow.querySelector('link')!.dispatchEvent(new Event('load')),
  );
  await waitFor(() =>
    expect(shadow.querySelector('button')?.textContent).toBe('Jetzt anfragen'),
  );
  expect(calls[0]).toBe(origin + '/public/v1/forms/hochzeit-ab12');
  await act(async () => widget.unmount());
  render(
    <InquiryForm
      gatewayOrigin={origin}
      formId="hochzeit-ab12"
      settings={published()}
    />,
  );
  fill();
  fireEvent.click(screen.getByRole('button', { name: 'Jetzt anfragen' }));
  expect(await screen.findByText('Danke! Wir melden uns bald.')).toBeTruthy();
  expect(calls.at(-1)).toBe(
    origin + '/public/v1/forms/hochzeit-ab12/inquiries',
  );
  expect(bodies[0]).toMatchObject({ submission: { formId: 'hochzeit-ab12' } });
  expect(window.dataLayer?.[0]).toMatchObject({
    event: 'anfrage_gesendet',
    inquiryFormId: 'hochzeit-ab12',
  });
});

test('FORM-05a: an unpublished further form says it is unavailable; a bad id never mounts', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ error: 'not_found' }, { status: 404 })),
  );
  const host = document.createElement('div');
  document.body.append(host);
  const widget = mountInquiryForm(host, {
    gatewayOrigin: origin,
    formId: 'entwurf-zz99',
  });
  const shadow = host.shadowRoot!;
  await act(async () =>
    shadow.querySelector('link')!.dispatchEvent(new Event('load')),
  );
  await waitFor(() =>
    expect(shadow.querySelector('[role="alert"]')?.textContent).toContain(
      'momentan nicht verfügbar',
    ),
  );
  expect(shadow.querySelector('form')).toBeNull();
  await act(async () => widget.unmount());
  for (const formId of ['../x', 'Großbuchstaben', ''])
    expect(() =>
      mountInquiryForm(document.createElement('div'), {
        gatewayOrigin: origin,
        formId,
      }),
    ).toThrow('Inquiry form unavailable');
});

// FORM-05b: steps with a progress bar; each step checks its own fields.
test('FORM-05b: a stepped form moves on only with valid fields and sends on the last step', async () => {
  const bodies: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init!.body)));
      return Response.json({ status: 'received' }, { status: 202 });
    }),
  );
  const settings = published();
  const items = settings.layout!;
  const by = (name: string) =>
    items.find((item) => item.kind === 'field' && item.name === name)!;
  settings.layout = [
    by('firstName'),
    by('lastName'),
    { kind: 'step', text: 'Kontakt', width: 'full' },
    by('email'),
    by('phone'),
    { kind: 'step', text: 'Veranstaltung', width: 'full' },
    by('eventDate'),
    by('comment'),
  ];
  render(<InquiryForm gatewayOrigin={origin} settings={settings} />);
  const progress = () => screen.getByRole('progressbar');
  expect(screen.getByText('Schritt 1 von 3')).toBeTruthy();
  expect(progress().getAttribute('value')).toBe('1');
  expect(screen.queryByRole('button', { name: 'Jetzt anfragen' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Zurück' })).toBeNull();
  // Later steps stay hidden but in the form.
  expect(screen.getByLabelText('E-Mail *').closest('[hidden]')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Weiter' }));
  expect(screen.getByText('Schritt 1 von 3')).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByLabelText('Vorname *'));
  expect(
    screen.getAllByText('Bitte füllen Sie dieses Pflichtfeld aus.'),
  ).toHaveLength(2);
  fireEvent.change(screen.getByLabelText('Vorname *'), {
    target: { value: 'Fictional' },
  });
  fireEvent.change(screen.getByLabelText('Nachname *'), {
    target: { value: 'Visitor' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Weiter' }));
  expect(screen.getByText('Schritt 2 von 3')).toBeTruthy();
  expect(document.activeElement).toBe(
    screen.getByRole('heading', { name: 'Kontakt' }),
  );
  expect(progress().getAttribute('value')).toBe('2');
  expect(screen.getByRole('heading', { name: 'Kontakt' })).toBeTruthy();
  expect(screen.getByLabelText('Vorname *').closest('[hidden]')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Zurück' }));
  expect(screen.getByText('Schritt 1 von 3')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Weiter' }));
  fireEvent.change(screen.getByLabelText('E-Mail *'), {
    target: { value: 'visitor@example.invalid' },
  });
  // Enter on an earlier step moves on instead of sending.
  fireEvent.submit(screen.getByLabelText('E-Mail *').closest('form')!);
  expect(screen.getByText('Schritt 3 von 3')).toBeTruthy();
  expect(bodies).toHaveLength(0);
  fireEvent.change(screen.getByLabelText('Veranstaltungsdatum *'), {
    target: { value: '2030-10-27' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Jetzt anfragen' }));
  expect(await screen.findByText('Danke! Wir melden uns bald.')).toBeTruthy();
  expect(bodies[0]).toMatchObject({
    submission: {
      fields: {
        firstName: 'Fictional',
        lastName: 'Visitor',
        email: 'visitor@example.invalid',
        eventDate: '2030-10-27',
      },
    },
  });
});

test('FORM-05b: sending with an error on an earlier step returns to that step', async () => {
  const sent = vi.fn();
  vi.stubGlobal('fetch', sent);
  const settings = published();
  const items = settings.layout!;
  settings.layout = [
    ...items.filter(
      (item) => item.kind === 'field' && item.name !== 'eventDate',
    ),
    { kind: 'step', text: 'Datum', width: 'full' },
    items.find((item) => item.kind === 'field' && item.name === 'eventDate')!,
  ];
  render(<InquiryForm gatewayOrigin={origin} settings={settings} />);
  fill();
  fireEvent.click(screen.getByRole('button', { name: 'Weiter' }));
  expect(screen.getByText('Schritt 2 von 2')).toBeTruthy();
  // The first step's field was emptied meanwhile (e.g. by the browser).
  fireEvent.change(screen.getByLabelText('E-Mail *'), {
    target: { value: '' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Jetzt anfragen' }));
  expect(screen.getByText('Schritt 1 von 2')).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByLabelText('E-Mail *'));
  expect(sent).not.toHaveBeenCalled();
});

// FORM-05c: conditional fields and values from the page address.
test('FORM-05c: a conditional field shows with its answer and is neither checked nor sent while hidden', async () => {
  const bodies: Record<string, unknown>[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init!.body)));
      return Response.json({ status: 'received' }, { status: 202 });
    }),
  );
  const settings = published();
  const own = {
    kind: 'custom' as const,
    placeholder: '',
    width: 'full' as const,
  };
  settings.layout = [
    ...settings.layout!.filter(
      (item) => item.kind !== 'field' || item.name !== 'location',
    ),
    {
      ...own,
      key: 'c_art00001',
      type: 'select',
      label: 'Anlass',
      options: ['Hochzeit', 'Firmenfeier'],
      required: false,
    },
    {
      ...own,
      key: 'c_firma001',
      type: 'text',
      label: 'Firmenname',
      options: [],
      required: true,
      when: { key: 'c_art00001', value: 'Firmenfeier' },
    },
    {
      kind: 'field',
      name: 'location',
      label: 'Ort der Feier',
      placeholder: '',
      required: false,
      width: 'full',
      when: { key: 'c_art00001', value: 'Firmenfeier' },
    },
  ];
  render(<InquiryForm gatewayOrigin={origin} settings={settings} />);
  expect(screen.queryByLabelText('Firmenname *')).toBeNull();
  expect(screen.queryByLabelText('Ort der Feier (optional)')).toBeNull();
  fireEvent.change(screen.getByLabelText('Anlass (optional)'), {
    target: { value: 'Firmenfeier' },
  });
  expect(screen.getByLabelText('Firmenname *')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Ort der Feier (optional)'), {
    target: { value: 'Fiktive Halle' },
  });
  fill();
  // Shown, the required own field is checked.
  fireEvent.click(screen.getByRole('button', { name: 'Jetzt anfragen' }));
  expect(
    await screen.findByText('Bitte füllen Sie dieses Pflichtfeld aus.'),
  ).toBeTruthy();
  expect(bodies).toHaveLength(0);
  // Hidden again, it is neither checked nor sent.
  fireEvent.change(screen.getByLabelText('Anlass (optional)'), {
    target: { value: 'Hochzeit' },
  });
  expect(screen.queryByLabelText('Firmenname *')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Jetzt anfragen' }));
  expect(await screen.findByText('Danke! Wir melden uns bald.')).toBeTruthy();
  expect(bodies[0]).toMatchObject({
    submission: {
      fields: { location: '' },
      custom: { c_art00001: 'Hochzeit' },
    },
  });
  expect(
    (bodies[0]!.submission as { custom: object }).custom,
  ).not.toHaveProperty('c_firma001');
});

test('FORM-05c: the page address prefills matching fields and ignores the rest', async () => {
  const settings = published();
  const own = {
    kind: 'custom' as const,
    placeholder: '',
    required: false,
    width: 'full' as const,
  };
  settings.layout = [
    ...settings.layout!,
    {
      ...own,
      key: 'c_art00001',
      type: 'select',
      label: 'Anlass',
      options: ['Hochzeit', 'Firmenfeier'],
    },
    {
      ...own,
      key: 'c_extras01',
      type: 'multiselect',
      label: 'Extras',
      options: ['Gästebuch', 'Requisiten'],
    },
    {
      ...own,
      key: 'c_box00001',
      type: 'checkbox',
      label: 'Rückruf',
      options: [],
    },
    { ...own, key: 'c_note0001', type: 'text', label: 'Notiz', options: [] },
    {
      ...own,
      key: 'c_firma001',
      type: 'text',
      label: 'Firmenname',
      options: [],
      when: { key: 'c_art00001', value: 'Firmenfeier' },
    },
  ];
  const { readPrefill } = await import('../../apps/widget/src/InquiryForm.js');
  expect(
    readPrefill(
      settings.layout,
      '?email=+visitor%40example.invalid+&eventDate=27.10.2030&package=premium&c_art00001=Verein&c_box00001=Nein&firstName=' +
        'x'.repeat(150),
    ),
  ).toEqual({
    email: 'visitor@example.invalid',
    firstName: 'x'.repeat(100),
    c_box00001: false,
  });
  history.replaceState(
    null,
    '',
    '/?firstName=Fictional&eventDate=2030-10-27&package=easy-print&c_art00001=Firmenfeier&c_extras01=Requisiten&c_extras01=Konfetti&c_box00001=ja&c_note0001=Bis%20bald&website=bot',
  );
  try {
    render(<InquiryForm gatewayOrigin={origin} settings={settings} />);
    expect((screen.getByLabelText('Vorname *') as HTMLInputElement).value).toBe(
      'Fictional',
    );
    expect(
      (screen.getByLabelText('Veranstaltungsdatum *') as HTMLInputElement)
        .value,
    ).toBe('2030-10-27');
    expect(
      (
        screen.getByLabelText(
          'Gewünschtes Fotobox-Paket (optional)',
        ) as HTMLSelectElement
      ).value,
    ).toBe('easy-print');
    expect(
      (screen.getByLabelText('Anlass (optional)') as HTMLSelectElement).value,
    ).toBe('Firmenfeier');
    // The prefilled answer already shows the conditional field.
    expect(screen.getByLabelText('Firmenname (optional)')).toBeTruthy();
    expect(
      (screen.getByRole('checkbox', { name: 'Requisiten' }) as HTMLInputElement)
        .checked,
    ).toBe(true);
    expect(
      (screen.getByRole('checkbox', { name: 'Gästebuch' }) as HTMLInputElement)
        .checked,
    ).toBe(false);
    expect(
      (
        screen.getByRole('checkbox', {
          name: 'Rückruf (optional)',
        }) as HTMLInputElement
      ).checked,
    ).toBe(true);
    expect(
      (screen.getByLabelText('Notiz (optional)') as HTMLInputElement).value,
    ).toBe('Bis bald');
    expect(
      (document.querySelector('input[name="website"]') as HTMLInputElement)
        .value,
    ).toBe('');
  } finally {
    history.replaceState(null, '', '/');
  }
});
