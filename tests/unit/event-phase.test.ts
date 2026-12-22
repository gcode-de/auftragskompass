import { expect, test } from 'vitest';
import { eventPhase } from '../../apps/admin/src/event-phase.js';

// DESIGN-88 (UX-Review Nr. 40): the record's phase derives from the base
// status and the event date. The planning phase keeps the aside to the cards
// that count before a booking; a booked event turns past once its date has
// passed in the event's own timezone.
test('planning statuses stay in the plan phase whatever the date says', () => {
  for (const status of ['inquiry', 'option', 'unavailable', 'cancelled'])
    expect(eventPhase(status, '2020-01-01', '2026-12-20')).toBe('plan');
  expect(eventPhase('inquiry', '2099-12-31', '2026-12-20')).toBe('plan');
});
test('a booked event turns past once its date passed in the event zone', () => {
  expect(eventPhase('booked', '2020-01-01', '2026-12-20')).toBe('past');
  expect(eventPhase('booked', '2026-12-19', '2026-12-20')).toBe('past');
});
test('a booked event without a passed date stays booked', () => {
  // The event day itself still counts as booked, not as past.
  expect(eventPhase('booked', '2026-12-20', '2026-12-20')).toBe('booked');
  expect(eventPhase('booked', '2026-12-21', '2026-12-20')).toBe('booked');
  expect(eventPhase('booked', '2099-12-31', '2026-12-20')).toBe('booked');
  expect(eventPhase('booked', null, '2026-12-20')).toBe('booked');
  expect(eventPhase('booked', undefined, '2026-12-20')).toBe('booked');
});
