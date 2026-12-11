import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  StatusNamesProvider,
  useSetStatusNames,
  useStatusNames,
  type EventState,
} from '../../apps/admin/src/status-names.js';
import { conditionText, ruleText } from '../../apps/admin/src/Workflows.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// STATUS-02: views outside the event file name statuses as the tenant does.
const state = (overrides: Partial<EventState>): EventState => ({
  id: 's',
  baseStatus: 'booked',
  name: 'Gebucht',
  emoji: '',
  position: 2,
  version: 1,
  ...overrides,
});
const tenantStates = [
  state({ id: 'b-1', name: 'Fest zugesagt', emoji: '🎉', position: 0 }),
  state({ id: 'b-2', name: 'Gebucht', position: 2 }),
  state({ id: 'o-1', baseStatus: 'option', name: 'Option', position: 1 }),
  state({
    id: 'o-2',
    baseStatus: 'option',
    name: 'Vertrag offen',
    position: 5,
  }),
];

function Names() {
  const name = useStatusNames(),
    set = useSetStatusNames();
  return (
    <>
      <p data-testid="names">
        {[
          name('booked'),
          name('option', 'o-2'),
          name('inquiry'),
          name('odd'),
        ].join(' | ')}
      </p>
      <button
        type="button"
        onClick={() =>
          set([state({ id: 'x', baseStatus: 'inquiry', name: 'Neu' })])
        }
      >
        Neu setzen
      </button>
    </>
  );
}

test('without the provider the five fixed names stay', () => {
  render(<Names />);
  expect(screen.getByTestId('names').textContent).toBe(
    'Gebucht | Option | Anfrage | odd',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Neu setzen' }));
});

test('the provider loads the names once and the settings refresh them', async () => {
  const fetcher = vi.fn(async () => Response.json(tenantStates));
  vi.stubGlobal('fetch', fetcher);
  render(
    <StatusNamesProvider>
      <Names />
    </StatusNamesProvider>,
  );
  await vi.waitFor(() =>
    expect(screen.getByTestId('names').textContent).toBe(
      '🎉 Fest zugesagt | Vertrag offen | Anfrage | odd',
    ),
  );
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher).toHaveBeenCalledWith('/api/v1/event-states');
  fireEvent.click(screen.getByRole('button', { name: 'Neu setzen' }));
  expect(screen.getByTestId('names').textContent).toBe(
    'Gebucht | Option | Neu | odd',
  );
});

test('a failed or odd answer keeps the fixed names', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('x', { status: 500 })),
  );
  render(
    <StatusNamesProvider>
      <Names />
    </StatusNamesProvider>,
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(screen.getByTestId('names').textContent).toBe(
    'Gebucht | Option | Anfrage | odd',
  );
  cleanup();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ not: 'a list' })),
  );
  render(
    <StatusNamesProvider>
      <Names />
    </StatusNamesProvider>,
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(screen.getByTestId('names').textContent).toBe(
    'Gebucht | Option | Anfrage | odd',
  );
  cleanup();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new Error('offline');
    }),
  );
  render(
    <StatusNamesProvider>
      <Names />
    </StatusNamesProvider>,
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(screen.getByTestId('names').textContent).toContain('Gebucht');
});

test('workflow rules name status anchors and conditions as the tenant does', () => {
  const names = (status: string) =>
    status === 'booked' ? '🎉 Fest zugesagt' : status;
  const step = {
    anchor: 'booked',
    direction: 'after',
    offsetAmount: 0,
    offsetUnit: 'days',
    dueTime: null,
    statuses: ['booked'],
    untilAnchor: 'booked',
    repeatDays: null,
    repeatMax: null,
  } as unknown as Parameters<typeof ruleText>[0];
  expect(ruleText(step, names)).toBe('Am Tag „Status 🎉 Fest zugesagt“');
  expect(conditionText(step, names)).toBe(
    'nur bei 🎉 Fest zugesagt · entfällt bei „Status 🎉 Fest zugesagt“',
  );
  expect(ruleText(step)).toBe('Am Tag „Status Gebucht“');
  expect(ruleText({ ...step, anchor: 'event_start' }, names)).toBe(
    'Am Tag „Event-Beginn“',
  );
});
