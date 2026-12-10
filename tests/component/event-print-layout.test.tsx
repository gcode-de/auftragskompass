import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import {
  EventPrintLayout,
  printLayoutReason,
  type PrintLayoutState,
} from '../../apps/admin/src/EventPrintLayout.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const source = {
  documentId: '00000000-0000-4000-8000-000000000401',
  kind: 'order_confirmation' as const,
  number: 'AB-SYN-1',
  products: ['Fictional Print Plus'],
};

test('the reason names the deciding document or the hand override', () => {
  const auto = (included: boolean, products: string[] = []) =>
    printLayoutReason({
      mode: 'auto',
      included,
      source: { ...source, products },
    });
  expect(auto(true, ['Fictional Print Plus'])).toBe(
    'Ja, laut Auftragsbestätigung AB-SYN-1: Fictional Print Plus.',
  );
  expect(auto(false)).toBe('Nein, laut Auftragsbestätigung AB-SYN-1.');
  expect(
    printLayoutReason({ mode: 'auto', included: false, source: null }),
  ).toContain('Noch offen');
  expect(printLayoutReason({ mode: 'yes', included: true, source: null })).toBe(
    'Ja, von Hand festgelegt.',
  );
  expect(printLayoutReason({ mode: 'no', included: false, source })).toBe(
    'Nein, von Hand festgelegt.',
  );
});

test('the switch saves a hand decision and reports a failure', async () => {
  let state: PrintLayoutState = { mode: 'auto', included: true, source };
  let fail = false;
  const calls: { method: string; body?: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      const method = options?.method ?? 'GET';
      const body = options?.body ? JSON.parse(String(options.body)) : undefined;
      calls.push({ method, body });
      if (method === 'PUT') {
        if (fail) return Response.json({ error: 'x' }, { status: 500 });
        state = { ...state, mode: body.mode, included: body.mode === 'yes' };
      }
      return Response.json(state);
    }),
  );
  render(<EventPrintLayout eventId="event-1" csrfToken="csrf-1" />);
  expect(
    await screen.findByText(
      'Ja, laut Auftragsbestätigung AB-SYN-1: Fictional Print Plus.',
    ),
  ).toBeTruthy();
  const select = screen.getByLabelText('Festlegung') as HTMLSelectElement;
  expect(select.value).toBe('auto');
  fireEvent.change(select, { target: { value: 'no' } });
  expect(await screen.findByText('Nein, von Hand festgelegt.')).toBeTruthy();
  expect(calls.at(-1)).toEqual({ method: 'PUT', body: { mode: 'no' } });
  fail = true;
  fireEvent.change(select, { target: { value: 'yes' } });
  await waitFor(() =>
    expect(screen.getByRole('status').textContent).toBe(
      'Nicht gespeichert. Bitte erneut versuchen.',
    ),
  );
  expect(screen.getByText('Nein, von Hand festgelegt.')).toBeTruthy();
});

test('an unreadable answer leaves only a short notice', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('nope', { status: 500 })),
  );
  render(<EventPrintLayout eventId="event-1" csrfToken="csrf-1" />);
  await waitFor(() =>
    expect(screen.getByRole('status').textContent).toBe(
      'Drucklayout nicht geladen.',
    ),
  );
});
