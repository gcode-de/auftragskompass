import { expect, test } from 'vitest';
import { suggestResources } from '../../apps/admin/src/resource-suggestion.js';

test('suggests only free units for a single linked demand and protects manual changes', () => {
  const units = [
    {
      unitId: 'a',
      resourceId: 'box',
      available: true,
      reason: null,
      conflicts: [],
    },
    {
      unitId: 'b',
      resourceId: 'light',
      available: true,
      reason: null,
      conflicts: [],
    },
  ];
  const documents = [
    {
      id: 'doc',
      name: 'Fictional offer',
      demand: [
        { resourceId: 'box', quantity: 1 },
        { resourceId: 'light', quantity: 1 },
      ],
    },
  ];
  expect(
    suggestResources(documents, units, true, new Set(['b']), new Set(['b']))
      .units,
  ).toEqual(['a']);
});

test('refuses incomplete, ambiguous, conflicting and deliberately unchecked sets', () => {
  const unit = {
    unitId: 'a',
    resourceId: 'box',
    available: true,
    reason: null,
    conflicts: [],
  };
  const doc = {
    id: 'doc',
    name: 'Fictional offer',
    demand: [{ resourceId: 'box', quantity: 1 }],
  };
  expect(suggestResources([doc], [unit], false, new Set()).reason).toMatch(
    /datum/i,
  );
  expect(suggestResources([], [unit], true, new Set()).reason).toMatch(/Keine/);
  expect(suggestResources([doc, doc], [unit], true, new Set()).reason).toMatch(
    /Mehrere/,
  );
  for (const units of [
    [],
    [{ ...unit, available: false }],
    [{ ...unit, reason: 'blocked' }],
    [{ ...unit, conflicts: [{}] }],
  ])
    expect(suggestResources([doc], units, true, new Set()).units).toEqual([]);
  expect(suggestResources([doc], [unit], true, new Set(['a'])).units).toEqual(
    [],
  );
  expect(
    suggestResources([doc], [unit], true, new Set(), new Set(['a'])).reason,
  ).toMatch(/bereits/);
  expect(
    suggestResources([{ ...doc, demand: [] }], [unit], true, new Set()).reason,
  ).toMatch(/Keine Ressourcen/);
  expect(
    suggestResources(
      [doc],
      [{ ...unit, conflicts: [{}] }],
      true,
      new Set(),
      new Set(['a']),
    ).reason,
  ).toMatch(/gewählte/);
  expect(
    suggestResources(
      [{ ...doc, demand: [{ resourceId: 'box', quantity: 2 }] }],
      [unit],
      true,
      new Set(),
    ).units,
  ).toEqual([]);
});

import { afterEach, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { ResourceAssignments } from '../../apps/admin/src/ResourceAssignments.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const event = {
  id: 'synthetic-event',
  version: 1,
  name: 'Fiktives Fest',
  status: 'option',
  eventTypeId: null,
  packageId: null,
  locationId: null,
  venue: null,
  venueOverride: false,
  primaryContactId: null,
  additionalContactIds: [],
  source: 'Fiktiv',
  eventDate: '2031-07-12',
  startsAt: null,
  endsAt: null,
  timeZone: 'Europe/Berlin',
  description: '',
  notesHtml: '',
};
const units = ['box', 'light', 'stand'].map((id) => ({
  unitId: id,
  resourceId: id,
  name: 'Fiktiv ' + id,
  code: id,
  category: 'Fiktiv',
  ordinal: 1,
  selected: false,
  periodSource: 'event',
  baseStart: null,
  baseEnd: null,
  beforeDays: 0,
  afterDays: 0,
  startsAt: null,
  endsAt: null,
  available: true,
  reason: null,
  conflicts: [],
}));
const doc = {
  id: 'doc',
  name: 'Fiktives Angebot',
  demand: units.map((u) => ({ resourceId: u.resourceId, quantity: 1 })),
};

test('opens read-only, preserves unchecked units and applies a complete set only on explicit action', async () => {
  const dirty = vi.fn();
  const fetcher = vi.fn(async (url: string, options?: RequestInit) =>
    options?.method === 'PUT'
      ? Response.json(event)
      : url.endsWith('/resource-suggestions')
        ? Response.json({ documents: [doc], products: [doc], wish: 'Fiktiv' })
        : Response.json(units),
  );
  vi.stubGlobal('fetch', fetcher);
  render(
    <ResourceAssignments
      event={event}
      csrfToken="synthetic"
      onDirtyChange={dirty}
      onChanged={async () => {}}
    />,
  );
  const box = await screen.findByLabelText('Fiktiv box · Einheit 1 zuweisen');
  fireEvent.click(box);
  fireEvent.click(box);
  const summary = screen.getByText('Passendes Set vorschlagen');
  (summary.parentElement as HTMLDetailsElement).open = true;
  fireEvent(summary.parentElement!, new Event('toggle'));
  await screen.findByText(/Paketwunsch der Website, unbestätigt/);
  expect(
    screen.queryByRole('button', { name: 'Vorschlag auswählen' }),
  ).toBeNull();
  const picker = screen.getByLabelText('Produkt');
  dirty.mockClear();
  fireEvent.change(picker, { target: { value: 'doc' } });
  expect(dirty).not.toHaveBeenCalled();
  expect(
    screen.queryByRole('button', { name: 'Vorschlag auswählen' }),
  ).toBeNull();
  expect(fetcher.mock.calls.every(([, options]) => !options?.method)).toBe(
    true,
  );
});

test('applies a complete set without saving and retries failed suggestion reads', async () => {
  let tries = 0;
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'PUT') return Response.json(event);
    if (!url.endsWith('/resource-suggestions')) return Response.json(units);
    if (++tries === 1) return Response.json({}, { status: 503 });
    return Response.json({ documents: [doc], products: [], wish: null });
  });
  vi.stubGlobal('fetch', fetcher);
  render(
    <ResourceAssignments
      event={event}
      csrfToken="synthetic"
      onChanged={async () => {}}
    />,
  );
  await screen.findByLabelText('Fiktiv box · Einheit 1 zuweisen');
  const summary = screen.getByText('Passendes Set vorschlagen');
  (summary.parentElement as HTMLDetailsElement).open = true;
  fireEvent(summary.parentElement!, new Event('toggle'));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Vorschläge erneut laden' }),
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Vorschlag auswählen' }),
  );
  expect(screen.getByText('3 ausgewählt')).toBeTruthy();
  expect(
    (
      screen.getByLabelText(
        'Fiktiv box · Einheit 1 zuweisen',
      ) as HTMLInputElement
    ).checked,
  ).toBe(true);
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
  fireEvent.click(screen.getByLabelText('Fiktiv light · Einheit 1 zuweisen'));
  fireEvent.submit(
    screen
      .getByRole('button', { name: 'Zuweisung speichern' })
      .closest('form')!,
  );
  await screen.findByText('Zuweisung gespeichert.');
  const put = fetcher.mock.calls.find(
    ([, options]) => options?.method === 'PUT',
  )!;
  expect(JSON.parse(String(put[1]?.body)).assignments).toEqual([
    { unitId: 'box', periodSource: 'event' },
    { unitId: 'stand', periodSource: 'event' },
  ]);
});
