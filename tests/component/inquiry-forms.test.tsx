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
  // Every observed field is in the form again; only the optional Anrede
  // (SAL-03) is left to add besides text elements.
  const left = within(screen.getByLabelText('Element hinzufügen')).getByRole(
    'group',
    { name: 'Felder' },
  );
  expect(
    within(left)
      .getAllByRole('option')
      .map((option) => option.textContent),
  ).toEqual(['Anrede']);
});

// DESIGN-66 (Nr. 31): the publish act waits for the changes dialog; the
// helper performs the confirmation inside it.
async function confirmPublish() {
  fireEvent.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
  const dialog = await screen.findByRole('dialog', {
    name: 'Änderungen vor der Veröffentlichung',
  });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Veröffentlichen' }),
  );
}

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
  await confirmPublish();
  expect((await screen.findByRole('alert')).textContent).toContain(
    'inzwischen geändert',
  );
  answer = new Response('{}', { status: 403 });
  await confirmPublish();
  expect(
    await screen.findByText(
      /Nur Administratoren können Formulare veröffentlichen/,
    ),
  ).toBeTruthy();
  answer = new Response('{}', { status: 500 });
  await confirmPublish();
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
  await confirmPublish();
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
      await confirmPublish();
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

test('DESIGN-66: publishing first lists the changes and waits for a confirmation', async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  let changesStatus = 200;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, ...(init ? { init } : {}) });
      if (init?.method === 'POST')
        return Response.json({
          ...form,
          // The draft still differs, so the bar keeps offering the act.
          publication: {
            revision: 1,
            publishedAt: '2026-12-04T10:00:00.000Z',
            deliveredAt: null,
          },
          changed: true,
        });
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
      if (url === '/api/v1/inquiry-forms/' + id + '/changes')
        return changesStatus === 200
          ? Response.json({
              published: false,
              revision: null,
              publishedAt: null,
              rows: [
                {
                  status: 'changed',
                  kind: 'field',
                  name: 'phone',
                  label: 'Telefonnummer',
                  changes: ['required'],
                },
                {
                  status: 'added',
                  kind: 'custom',
                  name: 'c_11111111',
                  label: 'Fiktive Botschaft',
                  changes: [],
                },
                {
                  status: 'removed',
                  kind: 'text',
                  label: 'Fiktive Überschrift',
                  changes: [],
                },
              ],
            })
          : new Response('{}', { status: 500 });
      if (url === '/api/v1/inquiry-forms/' + id) return Response.json(form);
      if (url === '/api/v1/website-inquiries/form-definition')
        return Response.json(inquiryFormV1);
      return new Response('{}', { status: 404 });
    }),
  );
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
  const dialog = await screen.findByRole('dialog', {
    name: 'Änderungen vor der Veröffentlichung',
  });
  expect(dialog.textContent).toContain('Geändert: Telefonnummer – Pflicht');
  expect(dialog.textContent).toContain('Neu: Fiktive Botschaft');
  expect(dialog.textContent).toContain('Entfernt: Fiktive Überschrift');
  // Cancelling changes nothing and publishes nothing.
  fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
  expect(
    screen.queryByRole('dialog', {
      name: 'Änderungen vor der Veröffentlichung',
    }),
  ).toBeNull();
  expect(calls.some((call) => call.init?.method === 'POST')).toBe(false);
  // The confirmation inside the dialog is the publishing act.
  fireEvent.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
  const confirmed = await screen.findByRole('dialog', {
    name: 'Änderungen vor der Veröffentlichung',
  });
  fireEvent.click(
    within(confirmed).getByRole('button', { name: 'Veröffentlichen' }),
  );
  const post = calls.find((call) => call.init?.method === 'POST')!;
  expect(post.url).toBe('/api/v1/inquiry-forms/' + id + '/publish');
  expect((post.init!.headers as Record<string, string>)['x-csrf-token']).toBe(
    'fictional-csrf',
  );
  // The bar shows the published state once the act finished.
  await screen.findByText(/Änderungen entdeckt/);
  // A failing comparison stays inside the dialog and never publishes.
  changesStatus = 500;
  fireEvent.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
  const failed = await screen.findByRole('dialog', {
    name: 'Änderungen vor der Veröffentlichung',
  });
  expect(failed.textContent).toContain(
    'Die Änderungen konnten nicht geladen werden.',
  );
  expect(calls.filter((call) => call.init?.method === 'POST')).toHaveLength(1);
  fireEvent.click(within(failed).getByRole('button', { name: 'Abbrechen' }));
});

test('DESIGN-66: the example shows the path to the event takeover', async () => {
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
      if (url === '/api/v1/inquiry-forms/' + id + '/changes')
        return Response.json({
          published: false,
          revision: null,
          publishedAt: null,
          rows: [
            {
              status: 'added',
              kind: 'custom',
              name: 'c_11111111',
              label: 'Fiktive Botschaft',
              changes: [],
            },
          ],
        });
      if (url === '/api/v1/inquiry-forms/' + id) return Response.json(form);
      if (url === '/api/v1/website-inquiries/form-definition')
        return Response.json(inquiryFormV1);
      return new Response('{}', { status: 404 });
    }),
  );
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
  const dialog = await screen.findByRole('dialog', {
    name: 'Änderungen vor der Veröffentlichung',
  });
  expect(dialog.textContent).toContain('Neu: Fiktive Botschaft');
  // The example is folded away and names every answer's target field.
  const details = dialog.querySelector('details')!;
  expect(details.open).toBe(false);
  fireEvent.click(
    within(dialog).getByText('Beispiel: Weg bis zur Eventübernahme'),
  );
  expect(details.open).toBe(true);
  expect(dialog.textContent).toContain(
    'Fiktive Botschaft → Event: Beschreibung',
  );
  expect(dialog.textContent).toContain('Kontakt: Name');
  expect(dialog.textContent).toContain('Event: Veranstaltungsdatum');
  expect(dialog.textContent).toContain('Event: Beschreibung (Paketwunsch)');
  expect(dialog.textContent).toContain(
    'Nur im Original (vollständige Anfrage)',
  );
  expect(dialog.textContent).toContain('es wird keine Anfrage gesendet');
});

test('DESIGN-66: an unchanged draft says that there are no field changes', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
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
      if (url === '/api/v1/inquiry-forms/' + id + '/changes')
        return Response.json({
          published: false,
          revision: null,
          publishedAt: null,
          rows: [],
        });
      if (url === '/api/v1/inquiry-forms/' + id) return Response.json(form);
      if (url === '/api/v1/website-inquiries/form-definition')
        return Response.json(inquiryFormV1);
      return new Response('{}', { status: 404 });
    }),
  );
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
  const dialog = await screen.findByRole('dialog', {
    name: 'Änderungen vor der Veröffentlichung',
  });
  expect(dialog.textContent).toContain('Keine Feldänderungen.');
  // The example stays available even without field changes.
  expect(dialog.querySelector('details')).toBeTruthy();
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

// FORM-05a: several forms - create, duplicate, archive, restore and the Code area.
function many(record: (url: string, init?: RequestInit) => Response | null) {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, ...(init ? { init } : {}) });
      const answer = record(url, init);
      if (answer) return answer;
      if (url === '/api/v1/inquiry-forms')
        return Response.json([
          {
            id,
            publicId: 'fotobox-bw-main',
            name: 'Website-Anfrage',
            createdAt: '2026-12-04T10:00:00.000Z',
            submissions: 7,
            archived: false,
          },
          {
            id: copyId,
            publicId: 'alt-x1',
            name: 'Altes Formular',
            createdAt: '2026-12-01T10:00:00.000Z',
            submissions: 0,
            archived: true,
          },
        ]);
      return new Response('{}', { status: 404 });
    }),
  );
  return calls;
}
const copyId = '00000000-0000-4000-8000-00000000f002';
const full = (over: Record<string, unknown> = {}) => ({
  ...form,
  archived: false,
  embed: { gatewayOrigin: null, scriptUrl: null },
  ...over,
});

test('FORM-05a: a new form is created with its name and opens at once', async () => {
  const calls = many((url, init) =>
    init?.method === 'POST'
      ? Response.json(full({ id: copyId, name: 'Hochzeit' }), { status: 201 })
      : url === '/api/v1/inquiry-forms/' + copyId
        ? Response.json(full({ id: copyId, name: 'Hochzeit' }))
        : null,
  );
  render(<InquiryFormsPanel csrfToken="fictional-csrf" />);
  await screen.findByRole('link', { name: 'Website-Anfrage' });
  // Archived forms stay hidden until asked for.
  expect(screen.queryByText('Altes Formular')).toBeNull();
  fireEvent.click(screen.getByLabelText('Archivierte Formulare anzeigen'));
  expect(screen.getByText('Archiviert')).toBeTruthy();
  fireEvent.click(
    screen.getByRole('button', { name: 'Neues Kontaktformular' }),
  );
  const create = screen.getByRole('form', { name: 'Neues Kontaktformular' });
  const submit = within(create).getByRole('button', { name: 'Anlegen' });
  expect((submit as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(within(create).getByLabelText('Bezeichnung *'), {
    target: { value: 'Hochzeit' },
  });
  fireEvent.submit(create);
  expect(
    await screen.findByText('Hochzeit', {
      selector: '.contact-record-crumb-current',
    }),
  ).toBeTruthy();
  const post = calls.find((call) => call.init?.method === 'POST')!;
  expect(post.url).toBe('/api/v1/inquiry-forms');
  expect(JSON.parse(post.init!.body as string)).toEqual({ name: 'Hochzeit' });
  expect((post.init!.headers as Record<string, string>)['x-csrf-token']).toBe(
    'fictional-csrf',
  );
});

test('FORM-05a: a refused new form explains itself and can be cancelled', async () => {
  many((_url, init) =>
    init?.method === 'POST' ? new Response('{}', { status: 403 }) : null,
  );
  render(<InquiryFormsPanel csrfToken="fictional-csrf" />);
  await screen.findByRole('link', { name: 'Website-Anfrage' });
  fireEvent.click(
    screen.getByRole('button', { name: 'Neues Kontaktformular' }),
  );
  fireEvent.change(screen.getByLabelText('Bezeichnung *'), {
    target: { value: 'Hochzeit' },
  });
  fireEvent.submit(screen.getByRole('form', { name: 'Neues Kontaktformular' }));
  expect(
    await screen.findByText('Nur Administratoren können Formulare anlegen.'),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
  expect(
    screen.queryByRole('form', { name: 'Neues Kontaktformular' }),
  ).toBeNull();
});

test('FORM-05a: duplicate opens the copy; archive freezes and restore returns the form', async () => {
  let current = full();
  const calls = many((url) => {
    if (url.endsWith('/duplicate'))
      return Response.json(
        full({ id: copyId, name: 'Website-Anfrage (Kopie)' }),
        {
          status: 201,
        },
      );
    if (url.endsWith('/archive') || url.endsWith('/restore')) {
      current = full({
        archived: url.endsWith('/archive'),
        version: current.version + 1,
      });
      return Response.json(current);
    }
    if (url === '/api/v1/inquiry-forms/' + id) return Response.json(current);
    if (url === '/api/v1/inquiry-forms/' + copyId)
      return Response.json(
        full({ id: copyId, name: 'Website-Anfrage (Kopie)' }),
      );
    return null;
  });
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Archivieren' }));
  expect(await screen.findByText(/Archiviert\. Das Formular/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Archivieren' })).toBeNull();
  const archive = calls.find((call) => call.url.endsWith('/archive'))!;
  expect(JSON.parse(archive.init!.body as string)).toEqual({ version: 1 });
  fireEvent.click(screen.getByRole('button', { name: 'Wiederherstellen' }));
  expect(
    await screen.findByRole('button', { name: 'Archivieren' }),
  ).toBeTruthy();
  const restore = calls.find((call) => call.url.endsWith('/restore'))!;
  expect(JSON.parse(restore.init!.body as string)).toEqual({ version: 2 });
  fireEvent.click(screen.getByRole('button', { name: 'Duplizieren' }));
  expect(
    await screen.findByText('Website-Anfrage (Kopie)', {
      selector: '.contact-record-crumb-current',
    }),
  ).toBeTruthy();
});

test('FORM-05a: a changed form cannot be archived; a refused action explains itself', async () => {
  many((url, init) =>
    url.endsWith('/duplicate')
      ? new Response('{}', { status: 409 })
      : url === '/api/v1/inquiry-forms/' + id && !init
        ? Response.json(full())
        : null,
  );
  await open();
  fireEvent.change(screen.getByLabelText('Absende-Button-Beschriftung *'), {
    target: { value: 'Jetzt anfragen' },
  });
  expect(
    (screen.getByRole('button', { name: 'Archivieren' }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Duplizieren' }));
  expect(
    await screen.findByText(
      'Das Formular wurde inzwischen geändert. Bitte die Seite neu laden.',
    ),
  ).toBeTruthy();
});

test('FORM-05a: the Code area shows the embed code with the form id and copies it', async () => {
  many((url) =>
    url === '/api/v1/inquiry-forms/' + id
      ? Response.json(
          full({
            embed: {
              gatewayOrigin: 'https://gateway.example.invalid',
              scriptUrl: 'https://www.example.invalid/w/inquiry-widget.js',
            },
          }),
        )
      : null,
  );
  const writeText = vi.fn(async () => undefined);
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Code' }));
  const code = screen.getByLabelText(
    'Code für Website-Anfrage',
  ) as HTMLTextAreaElement;
  expect(code.value).toContain('<div id="ak-anfrage-fotobox-bw-main"></div>');
  expect(code.value).toContain(
    "import { mountInquiryForm } from 'https://www.example.invalid/w/inquiry-widget.js';",
  );
  expect(code.value).toContain("formId: 'fotobox-bw-main'");
  expect(screen.queryByText(/noch nicht eingerichtet/)).toBeNull();
  expect(
    screen.getByText(/Noch nicht veröffentlicht: Das Formular/),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Code kopieren' }));
  expect(await screen.findByText('Code kopiert.')).toBeTruthy();
  expect(writeText).toHaveBeenCalledWith(code.value);
});

test('FORM-05a: without configured addresses the code keeps placeholders; no clipboard falls back', async () => {
  many((url) =>
    url === '/api/v1/inquiry-forms/' + id ? Response.json(full()) : null,
  );
  vi.stubGlobal('navigator', {});
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Code' }));
  expect(
    (screen.getByLabelText('Code für Website-Anfrage') as HTMLTextAreaElement)
      .value,
  ).toContain("gatewayOrigin: 'https://gateway.example.invalid'");
  expect(screen.getByText(/noch nicht eingerichtet/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Code kopieren' }));
  expect(
    await screen.findByText(
      'Kopieren nicht möglich. Bitte den Code markieren.',
    ),
  ).toBeTruthy();
});

test('FORM-05b: a step is added, titled and moved; a step without a field is flagged', async () => {
  const calls = server((body) =>
    Response.json({ ...form, ...body, version: 2 }),
  );
  await open();
  const areas = screen.getByRole('navigation', { name: 'Formular-Bereiche' });
  fireEvent.click(within(areas).getByRole('button', { name: 'Formular' }));
  fireEvent.change(screen.getByLabelText('Element hinzufügen'), {
    target: { value: 'step' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Hinzufügen' }));
  // At the end the new step has no field yet.
  expect(
    screen.getByText('Neuer Schritt – beginnt eine neue Seite'),
  ).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toBe(
    'Jeder Schritt braucht mindestens ein Feld. Ohne Feld: Schritt 2.',
  );
  // A step has a title but no width.
  expect(screen.queryByLabelText('Breite')).toBeNull();
  fireEvent.change(screen.getByLabelText('Titel des Schritts *'), {
    target: { value: 'Deine Veranstaltung' },
  });
  for (let i = 0; i < 2; i += 1)
    fireEvent.click(
      screen.getByRole('button', { name: 'Deine Veranstaltung nach oben' }),
    );
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.submit(
    screen.getByRole('button', { name: 'Speichern' }).closest('form')!,
  );
  expect(await screen.findByText('Gespeichert.')).toBeTruthy();
  const put = calls.find((call) => call.init?.method === 'PUT')!;
  const layout = (JSON.parse(put.init!.body as string) as typeof form).settings
    .layout!;
  expect(layout.at(-3)).toEqual({
    kind: 'step',
    text: 'Deine Veranstaltung',
    width: 'full',
  });
  fireEvent.click(
    within(areas).getByRole('button', { name: 'Webseitenansicht' }),
  );
  expect(
    await screen.findByText('Neuer Schritt: Deine Veranstaltung'),
  ).toBeTruthy();
});

test('FORM-05c: a field shows only under an earlier own answer; moving or removing the source is handled', async () => {
  const calls = server((body) =>
    Response.json({ ...form, ...body, version: 2 }),
  );
  await open();
  const areas = screen.getByRole('navigation', { name: 'Formular-Bereiche' });
  fireEvent.click(within(areas).getByRole('button', { name: 'Formular' }));
  // Without an own choice before it, a field explains how conditions work.
  fireEvent.click(
    screen.getByRole('button', { name: 'Telefonnummer bearbeiten' }),
  );
  expect(screen.getByText(/Bedingt anzeigen lässt sich ein Feld/)).toBeTruthy();
  for (const value of ['own-select', 'own-text']) {
    fireEvent.change(screen.getByLabelText('Element hinzufügen'), {
      target: { value },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Hinzufügen' }));
  }
  // The own text field (open now) follows the choice.
  fireEvent.change(screen.getByLabelText('Anzeigen'), {
    target: {
      value: screen
        .getByRole('option', { name: 'Nur wenn „Eigene Auswahl“ …' })
        .getAttribute('value'),
    },
  });
  fireEvent.change(screen.getByLabelText('… diese Antwort hat'), {
    target: { value: 'Möglichkeit 2' },
  });
  expect(
    screen.getByText(/Eigenes Feld: Text · Optional · Bedingt/),
  ).toBeTruthy();
  // Moving it above its source breaks the condition.
  fireEvent.click(
    screen.getByRole('button', { name: 'Eigenes Textfeld nach oben' }),
  );
  expect(screen.getByRole('alert').textContent).toContain(
    'Bitte prüfen: Eigenes Textfeld.',
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Eigenes Textfeld nach unten' }),
  );
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.submit(
    screen.getByRole('button', { name: 'Speichern' }).closest('form')!,
  );
  expect(await screen.findByText('Gespeichert.')).toBeTruthy();
  const put = calls.find((call) => call.init?.method === 'PUT')!;
  const layout = (JSON.parse(put.init!.body as string) as typeof form).settings
    .layout! as Record<string, unknown>[];
  const [source, target] = layout.slice(-2);
  expect(target!.when).toEqual({ key: source!.key, value: 'Möglichkeit 2' });
  // The website view notes the condition.
  fireEvent.click(
    within(areas).getByRole('button', { name: 'Webseitenansicht' }),
  );
  expect(
    await screen.findByText(
      'Nur sichtbar, wenn „Eigene Auswahl“: Möglichkeit 2',
    ),
  ).toBeTruthy();
  fireEvent.click(within(areas).getByRole('button', { name: 'Formular' }));
  // Removing the source shows the field always again.
  fireEvent.click(
    screen.getByRole('button', { name: 'Eigene Auswahl entfernen' }),
  );
  expect(screen.queryByText(/· Bedingt/)).toBeNull();
});

test('FORM-05c: the Code area lists the prefill parameter of every field', async () => {
  const layout = [
    ...defaultInquiryFormSettings.layout!,
    {
      kind: 'custom',
      key: 'c_art00001',
      type: 'select',
      label: 'Anlass',
      options: ['Hochzeit'],
      placeholder: '',
      required: false,
      width: 'full',
    },
    { kind: 'heading', text: 'Ohne Parameter', width: 'full' },
  ];
  many((url) =>
    url === '/api/v1/inquiry-forms/' + id
      ? Response.json(
          full({ settings: { ...defaultInquiryFormSettings, layout } }),
        )
      : null,
  );
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Code' }));
  const table = screen.getByRole('table');
  const rows = within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => row.textContent);
  expect(rows).toHaveLength(9);
  expect(rows[0]).toBe('VornamefirstName');
  expect(rows.at(-1)).toBe('Anlassc_art00001');
  expect(screen.getByText('?firstName=…')).toBeTruthy();
});
