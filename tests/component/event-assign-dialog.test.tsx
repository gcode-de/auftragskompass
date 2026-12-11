import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import {
  EventAssignDialog,
  eventChoiceText,
} from '../../apps/admin/src/EventAssignDialog.js';

// IMAP-03a: the search box of "Event zuweisen"; every event is fictional.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const events = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    id: 'fictional-' + index,
    name: 'Fiktives Event ' + index,
    status: 'inquiry',
    eventDate: null,
  }));

test('a short term waits, no hit says so and a long list asks to narrow it', async () => {
  let answer: Response | Error = Response.json({ events: [] });
  const fetcher = vi.fn(async () => {
    if (answer instanceof Error) throw answer;
    return answer.clone();
  });
  vi.stubGlobal('fetch', fetcher);
  const onAssign = vi.fn();
  render(
    <EventAssignDialog
      initialQuery=""
      assigned
      busy={false}
      error=""
      onAssign={onAssign}
      onClose={vi.fn()}
    />,
  );
  const search = screen.getByLabelText('Event suchen');
  fireEvent.change(search, { target: { value: 'F' } });
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.change(search, { target: { value: 'Fiktiv' } });
  expect(
    await screen.findByText('Kein passendes Event gefunden.'),
  ).toBeTruthy();
  answer = Response.json({ events: events(25) });
  fireEvent.change(search, { target: { value: 'Fiktive' } });
  expect(
    await screen.findByText('20 von 25 Treffern. Bitte die Suche eingrenzen.'),
  ).toBeTruthy();
  expect(
    screen.getAllByRole('button', { name: /Fiktives Event/ }),
  ).toHaveLength(20);
  answer = new Error('offline');
  fireEvent.change(search, { target: { value: 'Fiktives' } });
  expect(
    await screen.findByText(
      'Die Suche ist gerade nicht möglich. Bitte erneut versuchen.',
    ),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Zuordnung lösen' }));
  expect(onAssign).toHaveBeenCalledWith(null);
});

test('a choice names its date or "ohne Datum" with the status', () => {
  // STATUS-02: the tenant's name, its own status before its base.
  const names = (status: string, stateId?: string | null) =>
    stateId === 's-1'
      ? '⭐ Option fest'
      : status === 'option'
        ? 'Option'
        : status;
  expect(
    eventChoiceText(
      { id: 'a', name: 'x', status: 'option', eventDate: '2030-12-31' },
      names,
    ),
  ).toBe('31.12.2030 · Option');
  expect(
    eventChoiceText(
      { id: 'a', name: 'x', status: 'option', stateId: 's-1', eventDate: null },
      names,
    ),
  ).toBe('ohne Datum · ⭐ Option fest');
  expect(
    eventChoiceText(
      { id: 'a', name: 'x', status: 'odd', eventDate: null },
      names,
    ),
  ).toBe('ohne Datum · odd');
});
