import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { SaveButton } from '../../apps/admin/src/SaveButton.js';

// SAVED-01
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const button = (busy: boolean, saved: boolean) => (
  <SaveButton busy={busy} saved={saved}>
    Fristen speichern
  </SaveButton>
);
const shown = () => screen.queryByText('Gespeichert') !== null;

test('the button confirms a save for a moment and keeps its name', () => {
  const { rerender } = render(button(false, false));
  rerender(button(true, false));
  expect(shown()).toBe(false);
  rerender(button(false, true));
  expect(shown()).toBe(true);
  expect(
    screen.getByRole('button', { name: 'Fristen speichern' }).dataset.saved,
  ).toBe('true');
  act(() => void vi.advanceTimersByTime(2200));
  expect(shown()).toBe(false);
});

test('a failed save and a page that only loaded confirm nothing', () => {
  const { rerender } = render(button(true, false));
  rerender(button(false, false));
  expect(shown()).toBe(false);
  // The next attempt takes an older confirmation away.
  rerender(button(true, false));
  rerender(button(false, true));
  expect(shown()).toBe(true);
  rerender(button(true, false));
  expect(shown()).toBe(false);
});
