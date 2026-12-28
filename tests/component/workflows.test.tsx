import { afterEach, expect, test, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  WorkflowSettings,
  conditionText,
  ruleText,
  type Step,
} from '../../apps/admin/src/Workflows.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Row = Record<string, unknown>;
const step = (id: string, extra: Partial<Step> = {}): Row => ({
  id,
  title: 'Fictional step ' + id,
  description: '',
  anchor: 'event_start',
  offsetAmount: 1,
  offsetUnit: 'days',
  direction: 'before',
  dueTime: null,
  action: null,
  statuses: [],
  untilAnchor: null,
  repeatDays: null,
  repeatMax: null,
  ...extra,
});
const wedding: Row = {
  id: 'flow-wedding',
  name: 'Hochzeit',
  trigger: 'booked',
  eventTypeId: 'type-wedding',
  packageId: 'package-big',
  state: 'active',
  version: 3,
  steps: [
    step('prepare', {
      title: 'Fotobox vorbereiten',
      dueTime: '09:00',
    }),
    step('pictures', {
      title: 'Bilder übermitteln',
      anchor: 'event_end',
      direction: 'after',
    }),
  ],
};
const old: Row = {
  id: 'flow-old',
  name: 'Altlast',
  trigger: 'manual',
  eventTypeId: null,
  packageId: null,
  state: 'archived',
  version: 1,
  steps: [step('old', { title: 'Alt' })],
};

function expandStep(index: number) {
  const button = screen.getAllByRole('button', { name: /^Schritt \d+:/ })[
    index
  ]!;
  if (button.getAttribute('aria-expanded') !== 'true') fireEvent.click(button);
  return screen.getByRole('group', { name: 'Schritt ' + (index + 1) });
}

// An in-memory workflow API with the two master-data catalogues.
function api(
  initial: Row[],
  failures: { load?: boolean; previewCount?: number } = {},
) {
  let flows = initial.map((row) => ({ ...row }));
  let gate: Promise<void> | null = null;
  const calls: { url: string; method: string; body?: Row }[] = [];
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    const method = options?.method ?? 'GET';
    const body = options?.body
      ? (JSON.parse(options.body as string) as Row)
      : undefined;
    calls.push({ url, method, ...(body ? { body } : {}) });
    if (url === '/api/v1/master-data/event_type')
      return Response.json([{ id: 'type-wedding', name: 'Hochzeit' }]);
    if (url === '/api/v1/master-data/package')
      return Response.json([{ id: 'package-big', name: 'Groß' }]);
    if (url === '/api/v1/mail-templates') return Response.json([]);
    if (url.endsWith('/preview')) {
      if (failures.load) return new Response(null, { status: 500 });
      return Response.json({
        count: failures.previewCount ?? 2,
        examples: [{ title: 'Fiktive Aufgabe', change: 'Frist: 2031-07-18' }],
      });
    }
    if (url === '/api/v1/workflows' && method === 'GET' && gate) await gate;
    if (url === '/api/v1/workflows' && method === 'GET')
      return failures.load
        ? new Response(null, { status: 500 })
        : Response.json(flows);
    if (url === '/api/v1/workflows' && method === 'POST') {
      if (body!.name === 'Kaputt') return new Response(null, { status: 500 });
      const created = {
        ...body,
        id: 'flow-new',
        version: 1,
        steps: (body!.steps as Row[]).map((row, index) => ({
          ...row,
          id: 'new-' + index,
        })),
      };
      flows.push(created);
      return Response.json(created, { status: 201 });
    }
    const id = url.split('/')[4]!;
    const current = flows.find((row) => row.id === id)!;
    if (url.endsWith('/duplicate')) {
      const copy = {
        ...current,
        id: id + '-copy',
        name: current.name + ' (Kopie)',
        state: 'inactive',
      };
      flows.push(copy);
      return Response.json(copy, { status: 201 });
    }
    if (body!.version !== current.version)
      return new Response(null, { status: 409 });
    const saved = {
      ...current,
      ...body,
      version: (current.version as number) + 1,
    };
    flows = flows.map((row) => (row.id === id ? saved : row));
    return Response.json(saved);
  });
  vi.stubGlobal('fetch', fetcher);
  return {
    calls,
    change: (rows: Row[]) => (flows = rows),
    // Holds the next list reads until the returned release is called.
    hold() {
      let release!: () => void;
      gate = new Promise((resolve) => (release = resolve));
      return () => {
        gate = null;
        release();
      };
    },
  };
}

test('rules read as plain German sentences', () => {
  const base = step('x') as Step;
  expect(ruleText({ ...base, dueTime: '09:00' })).toBe(
    '1 Tag vor „Event-Beginn“, 09:00 Uhr',
  );
  expect(
    ruleText({
      ...base,
      offsetAmount: 3,
      offsetUnit: 'weeks',
      direction: 'after',
      anchor: 'invoice_paid',
    }),
  ).toBe('3 Wochen nach „Rechnung bezahlt“');
  expect(
    ruleText({
      ...base,
      offsetAmount: 2,
      offsetUnit: 'hours',
      dueTime: '09:00',
    }),
  ).toBe('2 Stunden vor „Event-Beginn“');
  expect(ruleText({ ...base, offsetAmount: 0, anchor: 'booked' })).toBe(
    'Am Tag „Status Gebucht“',
  );
  expect(
    ruleText({ ...base, offsetAmount: 0, offsetUnit: 'hours', anchor: 'x' }),
  ).toBe('Zum Zeitpunkt „x“');
  expect(ruleText({ ...base, offsetAmount: 1, offsetUnit: 'months' })).toBe(
    '1 Monat vor „Event-Beginn“',
  );
});

test('the list shows rules, scope and state, archived ones apart', async () => {
  api([wedding, old]);
  render(<WorkflowSettings csrfToken="csrf" />);
  const list = await screen.findByRole('list', { name: 'Abläufe' });
  const row = within(list).getByRole('heading', { name: 'Hochzeit' })
    .parentElement!.parentElement!;
  expect(row.textContent).toContain('Aktiv');
  expect(row.textContent).toContain(
    'Bei jeder Buchung · Eventart Hochzeit · Paket Groß',
  );
  expect(row.textContent).toContain('1 Tag vor „Event-Beginn“, 09:00 Uhr');
  expect(row.textContent).toContain('1 Tag nach „Event-Ende“');
  expect(within(list).queryByText('Altlast')).toBeNull();
  const archive = screen.getByText('Archiviert (1)').closest('details')!;
  expect(within(archive).getByText('Altlast')).toBeTruthy();
  expect(
    within(archive).queryByRole('button', { name: 'Bearbeiten: Altlast' }),
  ).toBeNull();
  // The standard start is offered only while nothing exists.
  expect(
    screen.queryByRole('button', { name: 'Mit Standardablauf beginnen' }),
  ).toBeNull();
});

test('a new workflow is validated, built step by step and saved', async () => {
  const { calls } = api([]);
  render(<WorkflowSettings csrfToken="csrf" />);
  expect(await screen.findByText('Noch keine Abläufe.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Ablauf anlegen' }));
  expect(document.activeElement).toBe(screen.getByLabelText('Name'));
  fireEvent.click(screen.getByRole('button', { name: 'Ablauf anlegen' }));
  expect(screen.getByRole('alert').textContent).toBe(
    'Gib dem Ablauf einen Namen.',
  );
  fireEvent.change(screen.getByLabelText('Name'), {
    target: { value: '  Firmenfeier  ' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Ablauf anlegen' }));
  expect(screen.getByRole('alert').textContent).toBe(
    'Gib Schritt 1 einen Titel.',
  );
  expect(document.activeElement?.id).toMatch(/step-0-title$/);
  const first = screen.getByRole('group', { name: 'Schritt 1' });
  fireEvent.change(within(first).getByLabelText('Titel'), {
    target: { value: 'Aufbau' },
  });
  fireEvent.change(within(first).getByLabelText('Abstand'), {
    target: { value: '2' },
  });
  fireEvent.change(within(first).getByLabelText('Einheit'), {
    target: { value: 'hours' },
  });
  // An hour offset carries its own time.
  expect(within(first).queryByLabelText('Uhrzeit (optional)')).toBeNull();
  expect(first.textContent).toContain('Fällig: 2 Stunden vor „Event-Beginn“');
  fireEvent.click(screen.getByRole('button', { name: 'Schritt hinzufügen' }));
  const second = screen.getByRole('group', { name: 'Schritt 2' });
  expect(document.activeElement).toBe(within(second).getByLabelText('Titel'));
  fireEvent.change(within(second).getByLabelText('Titel'), {
    target: { value: 'Bilder übermitteln' },
  });
  fireEvent.change(within(second).getByLabelText('Richtung'), {
    target: { value: 'after' },
  });
  fireEvent.change(within(second).getByLabelText('Bezugspunkt'), {
    target: { value: 'event_end' },
  });
  fireEvent.change(within(second).getByLabelText('Uhrzeit (optional)'), {
    target: { value: '10:00' },
  });
  fireEvent.change(within(second).getByLabelText('Abstand'), {
    target: { value: '-4' },
  });
  expect(second.textContent).toContain(
    'Fällig: Am Tag „Event-Ende“, 10:00 Uhr',
  );
  fireEvent.change(within(second).getByLabelText('Abstand'), {
    target: { value: '1' },
  });
  // Reorder and back, then drop a third, empty step.
  fireEvent.click(
    screen.getByRole('button', { name: 'Nach oben: Bilder übermitteln' }),
  );
  expect(document.activeElement?.textContent).toBe('Nach unten');
  expect(
    within(screen.getByRole('group', { name: 'Schritt 1' })).getByLabelText(
      'Titel',
    ),
  ).toHaveProperty('value', 'Bilder übermitteln');
  fireEvent.click(
    screen.getByRole('button', { name: 'Nach unten: Bilder übermitteln' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Schritt hinzufügen' }));
  fireEvent.click(screen.getByRole('button', { name: 'Entfernen: Schritt 3' }));
  expect(screen.queryByRole('group', { name: 'Schritt 3' })).toBeNull();
  fireEvent.change(screen.getByLabelText('Anwenden'), {
    target: { value: 'inquiry' },
  });
  fireEvent.change(screen.getByLabelText('Nur für Eventart'), {
    target: { value: 'type-wedding' },
  });
  fireEvent.change(screen.getByLabelText('Nur für Paket'), {
    target: { value: 'package-big' },
  });
  fireEvent.click(screen.getByRole('switch', { name: /Aktiv/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Ablauf anlegen' }));
  expect(
    await screen.findByText('Ablauf „Firmenfeier“ gespeichert.'),
  ).toBeTruthy();
  expect(calls.find((call) => call.method === 'POST')!.body).toEqual({
    name: 'Firmenfeier',
    trigger: 'inquiry',
    eventTypeId: 'type-wedding',
    packageId: 'package-big',
    state: 'active',
    steps: [
      {
        title: 'Aufbau',
        description: '',
        anchor: 'event_start',
        offsetAmount: 2,
        offsetUnit: 'hours',
        direction: 'before',
        dueTime: null,
        action: null,
        statuses: [],
        untilAnchor: null,
        repeatDays: null,
        repeatMax: null,
      },
      {
        title: 'Bilder übermitteln',
        description: '',
        anchor: 'event_end',
        offsetAmount: 1,
        offsetUnit: 'days',
        direction: 'after',
        dueTime: '10:00',
        action: null,
        statuses: [],
        untilAnchor: null,
        repeatDays: null,
        repeatMax: null,
      },
    ],
  });
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Bearbeiten: Firmenfeier' }),
    ),
  );
});

test('the standard workflow starts prefilled; failures keep the input', async () => {
  api([]);
  render(<WorkflowSettings csrfToken="csrf" />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Mit Standardablauf beginnen' }),
  );
  expect(screen.getByLabelText('Name')).toHaveProperty(
    'value',
    'Standardablauf',
  );
  expect(screen.getAllByRole('button', { name: /^Schritt \d+:/ })).toHaveLength(
    9,
  );
  expect(screen.getByLabelText('Anwenden')).toHaveProperty('value', 'inquiry');
  // Removing every step asks for one before saving.
  for (let left = 9; left > 0; left--) {
    expandStep(0);
    fireEvent.click(screen.getByRole('button', { name: /^Entfernen: / }));
  }
  fireEvent.click(screen.getByRole('button', { name: 'Ablauf anlegen' }));
  expect(screen.getByRole('alert').textContent).toBe(
    'Füge mindestens einen Schritt hinzu.',
  );
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: 'Schritt hinzufügen' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Schritt hinzufügen' }));
  fireEvent.change(screen.getByLabelText('Titel'), {
    target: { value: 'Etwas' },
  });
  fireEvent.change(screen.getByLabelText('Name'), {
    target: { value: 'Kaputt' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Ablauf anlegen' }));
  expect(
    await screen.findByText(
      'Speichern fehlgeschlagen. Deine Eingabe bleibt erhalten.',
    ),
  ).toBeTruthy();
  expect(screen.getByLabelText('Name')).toHaveProperty('value', 'Kaputt');
  fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: 'Ablauf anlegen' }),
  );
});

test('editing saves with the version and names a conflict', async () => {
  const { calls, change, hold } = api([wedding]);
  render(<WorkflowSettings csrfToken="csrf" />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Bearbeiten: Hochzeit' }),
  );
  expect(screen.getByText(/entfernter Schritt lässt seine/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Name'), {
    target: { value: 'Hochzeit groß' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  await screen.findByText('Ablauf „Hochzeit groß“ gespeichert.');
  const put = calls.find((call) => call.method === 'PUT')!;
  expect(put.url).toBe('/api/v1/workflows/flow-wedding');
  expect(put.body).toMatchObject({
    name: 'Hochzeit groß',
    version: 3,
    steps: [{ id: 'prepare' }, { id: 'pictures' }],
  });
  fireEvent.click(
    screen.getByRole('button', { name: 'Bearbeiten: Hochzeit groß' }),
  );
  change([{ ...wedding, name: 'Hochzeit groß', version: 9 }]);
  const release = hold();
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(
    await screen.findByText(/Der Ablauf wurde inzwischen geändert/),
  ).toBeTruthy();
  // Closed while the reload still runs: the row button is disabled, so the
  // focus waits for it instead of getting lost.
  fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
  const edit = screen.getByRole('button', {
    name: 'Bearbeiten: Hochzeit groß',
  });
  expect(edit).toHaveProperty('disabled', true);
  expect(document.activeElement).not.toBe(edit);
  release();
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Bearbeiten: Hochzeit groß' }),
    ),
  );
});

test('duplicate, activate, archive and restore act from the list', async () => {
  const inactive = { ...wedding, state: 'inactive' };
  const { calls, change } = api([inactive, old]);
  render(<WorkflowSettings csrfToken="csrf" />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Aktivieren: Hochzeit' }),
  );
  expect(await screen.findByText('„Hochzeit“ aktiviert.')).toBeTruthy();
  // UNDO-01: the message leads back to the state before, once.
  fireEvent.click(await screen.findByRole('button', { name: 'Rückgängig' }));
  expect(
    await screen.findByText('„Hochzeit“ ist wieder inaktiv.'),
  ).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Rückgängig' })).toBeNull();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Aktivieren: Hochzeit' }),
  );
  await screen.findByText('„Hochzeit“ aktiviert.');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Deaktivieren: Hochzeit' }),
  );
  expect(await screen.findByText('„Hochzeit“ deaktiviert.')).toBeTruthy();
  fireEvent.click(
    screen.getByRole('button', { name: 'Duplizieren: Hochzeit' }),
  );
  expect(
    await screen.findByText('Kopie von „Hochzeit“ angelegt (inaktiv).'),
  ).toBeTruthy();
  expect(screen.getByText('Hochzeit (Kopie)')).toBeTruthy();
  fireEvent.click(
    screen.getByRole('button', { name: 'Archivieren: Hochzeit (Kopie)' }),
  );
  expect(
    await screen.findByText('„Hochzeit (Kopie)“ archiviert.'),
  ).toBeTruthy();
  fireEvent.click(
    screen.getByRole('button', { name: 'Wiederherstellen: Altlast' }),
  );
  expect(
    await screen.findByText('„Altlast“ wiederhergestellt (inaktiv).'),
  ).toBeTruthy();
  expect(
    calls
      .filter((call) => call.method === 'PUT')
      .map((call) => [call.url, call.body!.state]),
  ).toEqual([
    ['/api/v1/workflows/flow-wedding', 'active'],
    ['/api/v1/workflows/flow-wedding', 'inactive'],
    ['/api/v1/workflows/flow-wedding', 'active'],
    ['/api/v1/workflows/flow-wedding', 'inactive'],
    ['/api/v1/workflows/flow-wedding-copy', 'archived'],
    ['/api/v1/workflows/flow-old', 'inactive'],
  ]);
  // A stale row reloads instead of overwriting.
  change([{ ...inactive, version: 99 }]);
  fireEvent.click(screen.getByRole('button', { name: 'Aktivieren: Hochzeit' }));
  expect(
    await screen.findByText('Inzwischen geändert. Die Liste ist neu geladen.'),
  ).toBeTruthy();
});

test('a failed read names itself and can be repeated', async () => {
  api([], { load: true });
  render(<WorkflowSettings csrfToken="csrf" />);
  expect(
    await screen.findByText(/Abläufe konnten nicht geladen werden/),
  ).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Ablauf anlegen' })).toHaveProperty(
    'disabled',
    true,
  );
  api([wedding]);
  fireEvent.click(screen.getByRole('button', { name: 'Erneut laden' }));
  expect(await screen.findByText('Hochzeit')).toBeTruthy();
  expect(screen.queryByText(/konnten nicht geladen/)).toBeNull();
});

// TASKS-03: a step carries an action; the standard workflow shows examples.
test('steps carry an action that follows a move and is checked before saving', async () => {
  const { calls } = api([]);
  render(<WorkflowSettings csrfToken="csrf" />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Mit Standardablauf beginnen' }),
  );
  const kindOf = (index: number) =>
    (within(expandStep(index)).getByLabelText('Aktion') as HTMLSelectElement)
      .value;
  expect(Array.from({ length: 9 }, (_, index) => kindOf(index))).toEqual([
    'mail',
    'mail',
    'mail',
    '',
    '',
    'checklist',
    '',
    '',
    'document',
  ]);
  expect(
    (
      within(expandStep(5)).getByLabelText(
        'Punkte, einer pro Zeile',
      ) as HTMLTextAreaElement
    ).value,
  ).toBe('Fotobox testen\nZubehör packen\nAufbau vorbereiten');
  expect(
    (within(expandStep(8)).getByLabelText('Dokumentart') as HTMLSelectElement)
      .value,
  ).toBe('invoice');
  // The checklist travels with its step.
  expandStep(5);
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Nach oben: Fotobox und Accessoires vorbereiten',
    }),
  );
  expect(kindOf(4)).toBe('checklist');
  expect(
    (
      within(expandStep(4)).getByLabelText(
        'Punkte, einer pro Zeile',
      ) as HTMLTextAreaElement
    ).value,
  ).toBe('Fotobox testen\nZubehör packen\nAufbau vorbereiten');
  fireEvent.change(within(expandStep(3)).getByLabelText('Aktion'), {
    target: { value: 'link' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Ablauf anlegen' }));
  expect(screen.getByRole('alert').textContent).toBe(
    'Schritt 4: Gib eine Adresse ein, die mit https:// beginnt.',
  );
  expect(document.activeElement).toBe(
    within(expandStep(3)).getByLabelText('Aktion'),
  );
  fireEvent.change(within(expandStep(3)).getByLabelText('Aktion'), {
    target: { value: '' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Ablauf anlegen' }));
  expect(
    await screen.findByText('Ablauf „Standardablauf“ gespeichert.'),
  ).toBeTruthy();
  const sent = calls.find((call) => call.method === 'POST')!.body!
    .steps as Row[];
  expect(sent.map((row) => (row.action as Row | null)?.kind ?? null)).toEqual([
    'mail',
    'mail',
    'mail',
    null,
    'checklist',
    null,
    null,
    null,
    'document',
  ]);
  // The list names each step's action after its rule.
  const list = await screen.findByRole('list', { name: 'Abläufe' });
  expect(list.textContent).toContain('Mail schreiben');
  expect(list.textContent).toContain('Checkliste');
});

// TASKS-04: the rules fold under each step and read as one line.
test('step rules read as a line and are edited in their disclosure', async () => {
  const plain = step('x') as unknown as Step;
  expect(conditionText(plain)).toBe('');
  expect(
    conditionText({
      ...plain,
      statuses: ['inquiry', 'option'],
      untilAnchor: 'customer_reply',
      repeatDays: 7,
      repeatMax: 3,
    }),
  ).toBe(
    'nur bei Anfrage, Option · entfällt bei „Kundenantwort“ · alle 7 Tage, höchstens 3-mal',
  );
  expect(conditionText({ ...plain, repeatDays: 1, repeatMax: 2 })).toBe(
    'täglich, höchstens 2-mal',
  );
  const { calls } = api([]);
  render(<WorkflowSettings csrfToken="csrf" />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Mit Standardablauf beginnen' }),
  );
  expect(expandStep(0).querySelector('summary')!.textContent).toBe(
    'Regeln: nur bei Anfrage · entfällt bei „Erste Antwort“',
  );
  expect(expandStep(2).querySelector('summary')!.textContent).toBe(
    'Regeln: nur bei Gebucht',
  );
  // Rules of a fresh step.
  fireEvent.click(screen.getByRole('button', { name: 'Schritt hinzufügen' }));
  const fresh = screen.getAllByRole('group', { name: /^Schritt / }).at(-1)!;
  fireEvent.change(within(fresh).getByLabelText('Titel'), {
    target: { value: 'Zahlung prüfen' },
  });
  expect(fresh.querySelector('summary')!.textContent).toBe('Regeln');
  const statuses = within(fresh).getByRole('group', {
    name: 'Nur bei Status (leer: immer)',
  });
  fireEvent.click(within(statuses).getByLabelText('Gebucht'));
  fireEvent.click(within(statuses).getByLabelText('Option'));
  fireEvent.click(within(statuses).getByLabelText('Gebucht'));
  fireEvent.click(within(statuses).getByLabelText('Gebucht'));
  fireEvent.change(within(fresh).getByLabelText('Entfällt, sobald eintritt'), {
    target: { value: 'invoice_paid' },
  });
  fireEvent.click(
    within(fresh).getByLabelText('Nach dem Erledigen wiederholen'),
  );
  fireEvent.change(within(fresh).getByLabelText('Abstand in Tagen'), {
    target: { value: '200' },
  });
  fireEvent.change(within(fresh).getByLabelText('Höchstens, insgesamt'), {
    target: { value: '4' },
  });
  expect(fresh.querySelector('summary')!.textContent).toBe(
    'Regeln: nur bei Option, Gebucht · entfällt bei „Rechnung bezahlt“ · alle 90 Tage, höchstens 4-mal',
  );
  fireEvent.change(within(fresh).getByLabelText('Abstand in Tagen'), {
    target: { value: '' },
  });
  fireEvent.change(within(fresh).getByLabelText('Höchstens, insgesamt'), {
    target: { value: '1' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Ablauf anlegen' }));
  expect(
    await screen.findByText('Ablauf „Standardablauf“ gespeichert.'),
  ).toBeTruthy();
  const sent = calls.find((call) => call.method === 'POST')!.body!;
  expect(sent.trigger).toBe('inquiry');
  expect((sent.steps as Row[]).at(-1)).toMatchObject({
    statuses: ['option', 'booked'],
    untilAnchor: 'invoice_paid',
    repeatDays: 1,
    repeatMax: 2,
  });
  expect((sent.steps as Row[])[1]).toMatchObject({
    statuses: ['inquiry', 'option'],
    untilAnchor: 'customer_reply',
    repeatDays: 7,
    repeatMax: 3,
  });
  // The list names the rules after the rule of the due date.
  const list = await screen.findByRole('list', { name: 'Abläufe' });
  expect(list.textContent).toContain('alle 7 Tage, höchstens 3-mal');
  // Switching the repeat off clears both numbers.
  fireEvent.click(
    screen.getByRole('button', { name: 'Bearbeiten: Standardablauf' }),
  );
  const again = expandStep(1);
  fireEvent.click(
    within(again).getByLabelText('Nach dem Erledigen wiederholen'),
  );
  expect(within(again).queryByLabelText('Abstand in Tagen')).toBeNull();
  fireEvent.change(within(again).getByLabelText('Entfällt, sobald eintritt'), {
    target: { value: '' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  await screen.findByText('Ablauf „Standardablauf“ gespeichert.');
  const put = calls.find((call) => call.method === 'PUT')!.body!;
  expect((put.steps as Row[])[1]).toMatchObject({
    untilAnchor: null,
    repeatDays: null,
    repeatMax: null,
  });
});

test('editing starts with compact steps and expands one at a time', async () => {
  api([wedding]);
  render(<WorkflowSettings csrfToken="csrf" />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Bearbeiten: Hochzeit' }),
  );
  expect(screen.queryByLabelText('Titel')).toBeNull();
  fireEvent.click(
    screen.getByRole('button', { name: /Schritt 1.*Fotobox vorbereiten/ }),
  );
  expect(screen.getByLabelText('Titel')).toBeTruthy();
  fireEvent.click(
    screen.getByRole('button', { name: /Schritt 2.*Bilder übermitteln/ }),
  );
  expect(screen.getAllByLabelText('Titel')).toHaveLength(1);
  expect((screen.getByLabelText('Titel') as HTMLInputElement).value).toBe(
    'Bilder übermitteln',
  );
});

test('impact preview shows examples and is cleared after edits', async () => {
  const { calls } = api([wedding]);
  render(<WorkflowSettings csrfToken="csrf" />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Bearbeiten: Hochzeit' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Auswirkungen prüfen' }));
  expect(
    await screen.findByText('2 bestehende offene Aufgaben betroffen.'),
  ).toBeTruthy();
  expect(screen.getByText('Fiktive Aufgabe · Frist: 2031-07-18')).toBeTruthy();
  expect(
    calls.find((call) => call.url.endsWith('/preview'))?.body?.version,
  ).toBe(3);
  fireEvent.change(screen.getByLabelText('Name'), {
    target: { value: 'Andere Hochzeit' },
  });
  expect(
    screen.queryByText('2 bestehende offene Aufgaben betroffen.'),
  ).toBeNull();
});

test('failed impact preview reports uncertainty and can be retried', async () => {
  const failures = { load: false };
  api([wedding], failures);
  render(<WorkflowSettings csrfToken="csrf" />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Bearbeiten: Hochzeit' }),
  );
  failures.load = true;
  fireEvent.click(screen.getByRole('button', { name: 'Auswirkungen prüfen' }));
  expect(await screen.findByText(/Vorschau nicht verfügbar/)).toBeTruthy();
  failures.load = false;
  fireEvent.click(screen.getByRole('button', { name: 'Auswirkungen prüfen' }));
  expect(
    await screen.findByText('2 bestehende offene Aufgaben betroffen.'),
  ).toBeTruthy();
});

test('a single impact is named and steps can be closed', async () => {
  const options = { previewCount: 1 };
  api([wedding], options);
  render(<WorkflowSettings csrfToken="csrf" />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Bearbeiten: Hochzeit' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Auswirkungen prüfen' }));
  expect(
    await screen.findByText('1 bestehende offene Aufgabe betroffen.'),
  ).toBeTruthy();
  const first = screen.getByRole('button', { name: /Schritt 1:/ });
  fireEvent.click(first);
  fireEvent.click(first);
  expect(first.getAttribute('aria-expanded')).toBe('false');
});

test('outdated preview responses are ignored after editing', async () => {
  api([wedding]);
  const original = globalThis.fetch;
  let finish!: (response: Response) => void;
  vi.stubGlobal('fetch', (url: string, options?: RequestInit) =>
    url.endsWith('/preview')
      ? new Promise<Response>((resolve) => {
          finish = resolve;
        })
      : original(url, options),
  );
  render(<WorkflowSettings csrfToken="csrf" />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Bearbeiten: Hochzeit' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Auswirkungen prüfen' }));
  fireEvent.change(screen.getByLabelText('Name'), {
    target: { value: 'Neuer Name' },
  });
  await act(async () => {
    finish(Response.json({ count: 2, examples: [] }));
  });
  expect(
    (
      screen.getByRole('button', {
        name: 'Auswirkungen prüfen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(false);
  expect(
    screen.queryByText('2 bestehende offene Aufgaben betroffen.'),
  ).toBeNull();
});
