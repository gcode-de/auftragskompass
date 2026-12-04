import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { InquiryFormsPanel } from '../../apps/admin/src/InquiryFormsPanel.js';
import { formStyle } from '../../apps/admin/src/inquiry-form-style.js';
import { defaultInquiryFormSettings } from '../../packages/core/src/inquiry-forms.js';
import { inquiryFormV1 } from '../../packages/core/src/inquiry-form.js';

// FORM-01: the Kontaktformulare settings page.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const id = '00000000-0000-4000-8000-00000000f001';
const form = {
  id,
  publicId: 'fotobox-bw-main',
  name: 'Website-Anfrage',
  domain: 'https://fotobox.example.invalid',
  settings: defaultInquiryFormSettings,
  fields: inquiryFormV1.fields.map(({ name, label, type, required }) => ({
    name,
    label,
    type,
    required,
    locked: required,
  })),
  version: 1,
  publication: null as {
    revision: number;
    publishedAt: string;
    deliveredAt: string | null;
  } | null,
  changed: true,
};
function server(
  put?: (body: Record<string, unknown>) => Response,
  publish?: (body: Record<string, unknown>) => Response,
) {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, ...(init ? { init } : {}) });
      if (init?.method === 'PUT')
        return put!(JSON.parse(init.body as string) as Record<string, unknown>);
      if (init?.method === 'POST')
        return publish!(
          JSON.parse(init.body as string) as Record<string, unknown>,
        );
      if (url === '/api/v1/inquiry-forms')
        return Response.json([
          {
            id,
            publicId: 'fotobox-bw-main',
            name: 'Website-Anfrage',
            createdAt: '2026-12-04T10:00:00.000Z',
            submissions: 7,
          },
        ]);
      if (url === '/api/v1/inquiry-forms/' + id) return Response.json(form);
      if (url === '/api/v1/website-inquiries/form-definition')
        return Response.json(inquiryFormV1);
      return new Response('{}', { status: 404 });
    }),
  );
  return calls;
}
async function open() {
  render(<InquiryFormsPanel csrfToken="fictional-csrf" />);
  const row = (
    await screen.findByRole('link', { name: 'Website-Anfrage' })
  ).closest('tr')!;
  expect(within(row).getByText('04.12.2026')).toBeTruthy();
  expect(within(row).getByText('7')).toBeTruthy();
  fireEvent.click(within(row).getByRole('link'));
  await screen.findByLabelText('Bezeichnung *');
}

test('a form opens from the list with its areas and saves texts and styles with the CSRF token and version', async () => {
  const calls = server((body) =>
    Response.json({
      ...form,
      ...body,
      version: 2,
    }),
  );
  await open();
  const save = screen.getByRole('button', { name: 'Speichern' });
  expect((save as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Absende-Button-Beschriftung *'), {
    target: { value: 'Jetzt anfragen' },
  });
  // The button sample follows the label at once.
  expect(
    within(
      screen.getByRole('group', { name: 'Vorschau Absendebutton' }),
    ).getByRole('button').textContent,
  ).toBe('Jetzt anfragen');
  fireEvent.change(
    screen.getByLabelText('Vorlagen für oft verwendete Farben'),
    {
      target: { value: 'dark' },
    },
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Linkfarbe: keine Farbe' }),
  );
  fireEvent.change(screen.getByLabelText('Ausrichtung'), {
    target: { value: 'stretch' },
  });
  fireEvent.change(
    screen.getByLabelText('Rundung vom Absendebutton in Pixel'),
    {
      target: { value: '99' },
    },
  );
  fireEvent.submit(save.closest('form')!);
  expect(await screen.findByText('Gespeichert.')).toBeTruthy();
  const put = calls.find((call) => call.init?.method === 'PUT')!;
  expect(put.url).toBe('/api/v1/inquiry-forms/' + id);
  expect((put.init!.headers as Record<string, string>)['x-csrf-token']).toBe(
    'fictional-csrf',
  );
  const body = JSON.parse(put.init!.body as string) as typeof form;
  expect(body.version).toBe(1);
  expect(body.settings.submitLabel).toBe('Jetzt anfragen');
  expect(body.settings.style.form).toMatchObject({
    background: '#1b1f1d',
    linkColor: '',
  });
  expect(body.settings.style.button).toMatchObject({
    background: '#91d3b4',
    align: 'stretch',
    radius: 40,
  });
  expect((save as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Kontaktformulare – Formular schließen',
    }),
  );
  expect(
    await screen.findByRole('heading', { name: 'Kontaktformulare' }),
  ).toBeTruthy();
});

test('a conflict and a refused value explain themselves; Verwerfen restores the saved state', async () => {
  let status = 409;
  server(() => new Response('{}', { status }));
  await open();
  const name = screen.getByLabelText('Bezeichnung *') as HTMLInputElement;
  fireEvent.change(name, { target: { value: 'Hochzeit' } });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect((await screen.findByRole('alert')).textContent).toContain(
    'inzwischen geändert',
  );
  status = 400;
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(await screen.findByText(/Bitte die markierten Angaben/)).toBeTruthy();
  status = 403;
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(await screen.findByText(/Nur Administratoren/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Verwerfen' }));
  expect(name.value).toBe('Website-Anfrage');
  expect(screen.queryByRole('button', { name: 'Verwerfen' })).toBeNull();
});

test('FORM-03: the Formular area orders, edits, removes and adds elements; the Webseitenansicht follows', async () => {
  const calls = server((body) =>
    Response.json({ ...form, ...body, version: 2 }),
  );
  await open();
  const areas = screen.getByRole('navigation', { name: 'Formular-Bereiche' });
  fireEvent.click(within(areas).getByRole('button', { name: 'Formular' }));
  const list = () => screen.getByRole('list');
  const names = () =>
    within(list())
      .getAllByRole('listitem')
      .map((item) => item.querySelector('strong')!.textContent);
  expect(names()).toEqual([
    'Vorname',
    'Nachname',
    'E-Mail',
    'Veranstaltungsdatum',
    'Telefonnummer',
    'Veranstaltungsort',
    'Gewünschtes Fotobox-Paket',
    'Details zur Veranstaltung',
  ]);
  // Locked fields stay; their required box is fixed and says why.
  expect(
    screen.queryByRole('button', { name: 'Vorname entfernen' }),
  ).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Vorname bearbeiten' }));
  const locked = screen.getByRole('checkbox', { name: 'Pflichtfeld' });
  expect((locked as HTMLInputElement).disabled).toBe(true);
  expect(locked.getAttribute('aria-describedby')).toBeTruthy();
  expect(
    (
      screen.getByRole('button', {
        name: 'Vorname nach oben',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  // Keyboard reordering announces the new position.
  fireEvent.click(
    screen.getByRole('button', { name: 'Telefonnummer nach oben' }),
  );
  expect(names()[3]).toBe('Telefonnummer');
  expect(
    screen.getByText(/Telefonnummer steht jetzt an Position 4 von 8/),
  ).toBeTruthy();
  fireEvent.click(
    screen.getByRole('button', { name: 'Telefonnummer nach unten' }),
  );
  expect(names()[4]).toBe('Telefonnummer');
  // Dragging the grip of the first element onto the third.
  const rows = within(list()).getAllByRole('listitem');
  const data = { effectAllowed: '', setData: vi.fn() };
  fireEvent.dragStart(rows[0]!.querySelector('[draggable]')!, {
    dataTransfer: data,
  });
  fireEvent.dragOver(rows[2]!);
  fireEvent.drop(rows[2]!);
  expect(names().slice(0, 3)).toEqual(['Nachname', 'E-Mail', 'Vorname']);
  // A drop without a drag changes nothing.
  fireEvent.drop(within(list()).getAllByRole('listitem')[0]!);
  expect(names()[0]).toBe('Nachname');
  // Optional fields become required, get a placeholder and a half width.
  fireEvent.click(
    screen.getByRole('button', { name: 'Telefonnummer bearbeiten' }),
  );
  fireEvent.click(screen.getByRole('checkbox', { name: 'Pflichtfeld' }));
  fireEvent.change(screen.getByLabelText('Platzhalter'), {
    target: { value: '0711 000000' },
  });
  fireEvent.change(screen.getByLabelText('Beschriftung *'), {
    target: { value: 'Telefon' },
  });
  fireEvent.change(screen.getByLabelText('Breite'), {
    target: { value: 'full' },
  });
  // Removing a field offers it again; text elements are added at the end.
  fireEvent.click(
    screen.getByRole('button', { name: 'Details zur Veranstaltung entfernen' }),
  );
  expect(
    screen.getByText('Details zur Veranstaltung wurde entfernt.'),
  ).toBeTruthy();
  const addition = screen.getByLabelText('Element hinzufügen');
  const add = screen.getByRole('button', { name: 'Hinzufügen' });
  expect((add as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(addition, { target: { value: 'comment' } });
  fireEvent.click(add);
  expect(names().at(-1)).toBe('Kommentar');
  fireEvent.change(addition, { target: { value: 'heading' } });
  fireEvent.click(add);
  fireEvent.change(screen.getByLabelText('Text *'), {
    target: { value: 'Deine Veranstaltung' },
  });
  fireEvent.change(addition, { target: { value: 'paragraph' } });
  fireEvent.click(add);
  expect(names().at(-1)).toBe('Absatz');
  fireEvent.submit(
    screen.getByRole('button', { name: 'Speichern' }).closest('form')!,
  );
  expect(await screen.findByText('Gespeichert.')).toBeTruthy();
  const put = calls.find((call) => call.init?.method === 'PUT')!;
  const layout = (JSON.parse(put.init!.body as string) as typeof form).settings
    .layout!;
  expect(
    layout.find((item) => 'name' in item && item.name === 'phone'),
  ).toEqual({
    kind: 'field',
    name: 'phone',
    label: 'Telefon',
    placeholder: '0711 000000',
    required: true,
    width: 'full',
  });
  expect(layout.slice(-3)).toEqual([
    {
      kind: 'field',
      name: 'comment',
      label: 'Kommentar',
      placeholder: '',
      required: false,
      width: 'full',
    },
    { kind: 'heading', text: 'Deine Veranstaltung', width: 'full' },
    { kind: 'paragraph', text: 'Absatz', width: 'full' },
  ]);
  // The Webseitenansicht shows the saved order and texts.
  fireEvent.click(
    within(areas).getByRole('button', { name: 'Webseitenansicht' }),
  );
  expect(
    await screen.findByRole('heading', { name: 'Deine Veranstaltung' }),
  ).toBeTruthy();
  const phone = screen.getByLabelText('Telefon *') as HTMLInputElement;
  expect(phone.required).toBe(true);
  expect(phone.placeholder).toBe('0711 000000');
  expect(screen.getByText('Absatz').className).toBe(
    'site-paragraph inquiry-wide',
  );
});

test('FORM-03: a ready-made layout replaces the elements in one step', async () => {
  server();
  await open();
  fireEvent.click(
    within(
      screen.getByRole('navigation', { name: 'Formular-Bereiche' }),
    ).getByRole('button', { name: 'Formular' }),
  );
  const apply = screen.getByRole('button', { name: 'Übernehmen' });
  expect((apply as HTMLButtonElement).disabled).toBe(true);
  for (const [value, count] of [
    ['compact', 5],
    ['sections', 10],
    ['standard', 8],
  ] as const) {
    fireEvent.change(screen.getByLabelText('Vorgefertigtes Layout'), {
      target: { value },
    });
    fireEvent.click(apply);
    expect(
      within(screen.getByRole('list')).getAllByRole('listitem'),
    ).toHaveLength(count);
  }
  expect(screen.getByText('Layout „Ausführlich“ übernommen.')).toBeTruthy();
  // Every field is in the form again, so only text elements can be added.
  expect(
    within(screen.getByLabelText('Element hinzufügen')).queryByRole('group', {
      name: 'Felder',
    }),
  ).toBeNull();
});

test('FORM-02: publishing freezes the saved state and the bar shows each stage', async () => {
  let answer: Response | (() => Response) = () =>
    Response.json({
      ...form,
      publication: {
        revision: 1,
        publishedAt: '2026-12-04T10:00:00.000Z',
        deliveredAt: null,
      },
      changed: false,
    });
  const calls = server(
    (body) => Response.json({ ...form, ...body, version: 2 }),
    () => (typeof answer === 'function' ? answer() : answer),
  );
  await open();
  expect(
    screen.getByText(/Noch nicht veröffentlicht. Die Webseite zeigt/),
  ).toBeTruthy();
  const publish = screen.getByRole('button', { name: 'Veröffentlichen' });
  // Unsaved changes block publishing and say why.
  fireEvent.change(screen.getByLabelText('Absende-Button-Beschriftung *'), {
    target: { value: 'Jetzt anfragen' },
  });
  expect((publish as HTMLButtonElement).disabled).toBe(true);
  expect(publish.getAttribute('aria-describedby')).toBe('inquiry-publish-hint');
  expect(screen.getByText('Bitte zuerst speichern.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Verwerfen' }));
  answer = new Response('{}', { status: 409 });
  fireEvent.click(publish);
  expect((await screen.findByRole('alert')).textContent).toContain(
    'inzwischen geändert',
  );
  answer = new Response('{}', { status: 403 });
  fireEvent.click(publish);
  expect(
    await screen.findByText(
      /Nur Administratoren können Formulare veröffentlichen/,
    ),
  ).toBeTruthy();
  answer = new Response('{}', { status: 500 });
  fireEvent.click(publish);
  expect(
    await screen.findByText(/Veröffentlichen fehlgeschlagen/),
  ).toBeTruthy();
  answer = () =>
    Response.json({
      ...form,
      publication: {
        revision: 1,
        publishedAt: '2026-12-04T10:00:00.000Z',
        deliveredAt: null,
      },
      changed: false,
    });
  fireEvent.click(publish);
  expect(
    await screen.findByText(
      /Stand 1 veröffentlicht. Er wird bei der nächsten Synchronisierung/,
    ),
  ).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Veröffentlichen' })).toBeNull();
  const post = calls.find((call) => call.init?.method === 'POST')!;
  expect(post.url).toBe('/api/v1/inquiry-forms/' + id + '/publish');
  expect((post.init!.headers as Record<string, string>)['x-csrf-token']).toBe(
    'fictional-csrf',
  );
  expect(JSON.parse(post.init!.body as string)).toEqual({ version: 1 });
});

test('FORM-02: a delivered state is calm; new changes ask to publish again', async () => {
  const delivered = {
    revision: 3,
    publishedAt: '2026-12-04T10:00:00.000Z',
    deliveredAt: '2026-12-04T10:05:00.000Z',
  };
  for (const [changed, text] of [
    [false, /Veröffentlicht am 04\.12\.2026, \d\d:05 \(Stand 3\)/],
    [true, /Änderungen entdeckt/],
  ] as const) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === 'POST') throw new TypeError('offline');
        if (url === '/api/v1/inquiry-forms')
          return Response.json([
            {
              id,
              publicId: 'fotobox-bw-main',
              name: 'Website-Anfrage',
              createdAt: '2026-12-04T10:00:00.000Z',
              submissions: 7,
            },
          ]);
        return Response.json({ ...form, publication: delivered, changed });
      }),
    );
    await open();
    expect(screen.getByText(text)).toBeTruthy();
    if (changed) {
      fireEvent.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
      expect(
        await screen.findByText(/Veröffentlichen fehlgeschlagen/),
      ).toBeTruthy();
    } else
      expect(
        screen.queryByRole('button', { name: 'Veröffentlichen' }),
      ).toBeNull();
    cleanup();
  }
});

test('loading failures offer a retry', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 500 })),
  );
  render(<InquiryFormsPanel csrfToken="fictional-csrf" />);
  expect((await screen.findByRole('alert')).textContent).toContain(
    'nicht geladen',
  );
  server();
  fireEvent.click(screen.getByRole('button', { name: 'Erneut laden' }));
  expect(
    await screen.findByRole('link', { name: 'Website-Anfrage' }),
  ).toBeTruthy();
});

test('the style map gives every website setting a custom property', () => {
  const style = structuredClone(defaultInquiryFormSettings.style);
  style.form.background = '';
  style.field.border = 'none';
  style.button.hoverColor = '';
  style.button.align = 'right';
  const vars = formStyle(style) as Record<string, string>;
  expect(vars).toMatchObject({
    '--site-surface': 'transparent',
    '--site-border-width': '0',
    '--site-action-hover': '#176b52',
    '--site-button-margin': 'auto 0',
    '--site-button-width': 'auto',
    fontSize: '16px',
  });
  expect(vars.fontFamily).toBeUndefined();
  style.fontFamily = 'Lato';
  style.field.labelWeight = 'bold';
  expect(formStyle(style)).toMatchObject({
    fontFamily: 'Lato',
    '--site-label-weight': '700',
  });
});

test('FORM-04: own fields are added with a stable key, options and required flag', async () => {
  const calls = server((body) =>
    Response.json({ ...form, ...body, version: 2 }),
  );
  await open();
  const areas = screen.getByRole('navigation', { name: 'Formular-Bereiche' });
  fireEvent.click(within(areas).getByRole('button', { name: 'Formular' }));
  const addition = screen.getByLabelText('Element hinzufügen');
  const add = screen.getByRole('button', { name: 'Hinzufügen' });
  for (const value of [
    'own-multiselect',
    'own-checkbox',
    'own-text',
    'own-select',
  ]) {
    fireEvent.change(addition, { target: { value } });
    fireEvent.click(add);
  }
  // The last one stays open: an own choice with two starting options.
  expect(screen.getByText('Eigenes Feld: Auswahl · Optional')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Beschriftung *'), {
    target: { value: 'Hintergrund' },
  });
  fireEvent.change(screen.getByLabelText('Platzhalter'), {
    target: { value: 'Farbe wählen' },
  });
  const options = screen.getByLabelText('Möglichkeiten *');
  expect(options.getAttribute('aria-describedby')).toBeTruthy();
  fireEvent.change(options, {
    target: { value: ' Weiß \n\nGold\nGold\n' + 'x'.repeat(120) },
  });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Pflichtfeld' }));
  // A checkbox has neither placeholder nor options.
  fireEvent.click(
    screen.getByRole('button', { name: 'Eigene Checkbox bearbeiten' }),
  );
  expect(screen.queryByLabelText('Platzhalter')).toBeNull();
  expect(screen.queryByLabelText('Möglichkeiten *')).toBeNull();
  fireEvent.submit(
    screen.getByRole('button', { name: 'Speichern' }).closest('form')!,
  );
  expect(await screen.findByText('Gespeichert.')).toBeTruthy();
  const put = calls.find((call) => call.init?.method === 'PUT')!;
  const layout = (JSON.parse(put.init!.body as string) as typeof form).settings
    .layout!;
  const added = layout.slice(-4) as Record<string, unknown>[];
  expect(added.map((item) => item.type)).toEqual([
    'multiselect',
    'checkbox',
    'text',
    'select',
  ]);
  for (const item of added) expect(item.key).toMatch(/^c_[a-z0-9]{8}$/);
  expect(new Set(added.map((item) => item.key)).size).toBe(4);
  expect(added[1]).toMatchObject({ options: [], label: 'Eigene Checkbox' });
  expect(added[3]).toMatchObject({
    kind: 'custom',
    label: 'Hintergrund',
    placeholder: 'Farbe wählen',
    options: ['Weiß', 'Gold', 'x'.repeat(100)],
    required: true,
  });
  // The website view shows them as the widget will.
  fireEvent.click(
    within(areas).getByRole('button', { name: 'Webseitenansicht' }),
  );
  const select = (await screen.findByLabelText(
    'Hintergrund *',
  )) as HTMLSelectElement;
  expect(select.options[0]!.textContent).toBe('Farbe wählen');
  expect(
    screen.getByRole('group', { name: 'Eigene Mehrfachauswahl (optional)' }),
  ).toBeTruthy();
  expect(screen.getByRole('checkbox', { name: 'Möglichkeit 2' })).toBeTruthy();
  expect(
    screen.getByRole('checkbox', { name: 'Eigene Checkbox (optional)' }),
  ).toBeTruthy();
  expect(screen.getByLabelText('Eigenes Textfeld (optional)')).toBeTruthy();
});

test('FORM-04: at most ten own fields', async () => {
  const many = structuredClone(form);
  many.settings = {
    ...many.settings,
    layout: [
      ...many.settings.layout!,
      ...Array.from({ length: 10 }, (_, index) => ({
        kind: 'custom' as const,
        key: 'c_' + String(index).padStart(8, 'a'),
        type: 'text' as const,
        label: 'Eigenes ' + index,
        options: [],
        placeholder: '',
        required: false,
        width: 'full' as const,
      })),
    ],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === '/api/v1/inquiry-forms'
        ? Response.json([
            {
              id,
              publicId: 'fotobox-bw-main',
              name: 'Website-Anfrage',
              createdAt: '2026-12-04T10:00:00.000Z',
              submissions: 7,
            },
          ])
        : Response.json(many),
    ),
  );
  await open();
  fireEvent.click(
    within(
      screen.getByRole('navigation', { name: 'Formular-Bereiche' }),
    ).getByRole('button', { name: 'Formular' }),
  );
  const own = within(
    within(screen.getByLabelText('Element hinzufügen')).getByRole('group', {
      name: 'Eigene Felder',
    }),
  ).getAllByRole('option') as HTMLOptionElement[];
  expect(own.map((option) => option.disabled)).toEqual([
    true,
    true,
    true,
    true,
  ]);
});
