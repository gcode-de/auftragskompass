import { expect, test } from 'vitest';
// C031.1: the widget's snapshot contract is a pure module, so its validation
// and date helpers are unit-tested directly (node environment, no DOM).
import {
  alternatives,
  dayOfWeekMondayFirst,
  daysInMonth,
  formatDayDate,
  formatMonth,
  LEVEL_LABELS,
  LEVELS,
  parseSnapshot,
} from '../../apps/availability-widget/src/snapshot.js';

const validDay = { date: '2026-12-01', freeUnits: 2, level: 'available' };

test('parseSnapshot accepts a well-formed snapshot and defaults the metadata', () => {
  const snapshot = parseSnapshot({ days: [validDay] });
  expect(snapshot).not.toBeNull();
  expect(snapshot!.days).toEqual([validDay]);
  expect(snapshot!.generatedAt).toBe('');
  expect(snapshot!.timeZone).toBe('');
  expect(snapshot!.horizonDays).toBe(1);
});

test('parseSnapshot keeps the provided metadata', () => {
  const snapshot = parseSnapshot({
    generatedAt: '2026-12-01T09:00:00.000Z',
    timeZone: 'Europe/Berlin',
    horizonDays: 62,
    days: [validDay],
  });
  expect(snapshot).toMatchObject({
    generatedAt: '2026-12-01T09:00:00.000Z',
    timeZone: 'Europe/Berlin',
    horizonDays: 62,
  });
});

test('parseSnapshot rejects malformed shapes instead of guessing', () => {
  expect(parseSnapshot(null)).toBeNull();
  expect(parseSnapshot('text')).toBeNull();
  expect(parseSnapshot({})).toBeNull();
  expect(parseSnapshot({ days: 'none' })).toBeNull();
  expect(parseSnapshot({ days: [null] })).toBeNull();
  expect(parseSnapshot({ days: ['nope'] })).toBeNull();
  expect(
    parseSnapshot({ days: [{ ...validDay, date: '01.12.2026' }] }),
  ).toBeNull();
  expect(parseSnapshot({ days: [{ ...validDay, freeUnits: '2' }] })).toBeNull();
  expect(
    parseSnapshot({ days: [{ ...validDay, level: 'unknown' }] }),
  ).toBeNull();
});

test('the date helpers use Monday-first weeks and UTC calendar dates', () => {
  expect(dayOfWeekMondayFirst('2026-11-30')).toBe(0); // Monday
  expect(dayOfWeekMondayFirst('2026-12-01')).toBe(1); // Tuesday
  expect(dayOfWeekMondayFirst('2026-12-06')).toBe(6); // Sunday
  expect(formatDayDate('2026-12-01')).toBe('1. Dezember 2026');
  expect(formatMonth('2026-12')).toBe('Dezember 2026');
  expect(formatMonth('2027-01')).toBe('Januar 2027');
});

test('WIDGET-02: suggestions keep the weekday, stay near and skip taken days', () => {
  const days = Array.from({ length: 90 }, (_, index) => {
    const date = new Date(Date.UTC(2026, 11, 1 + index))
      .toISOString()
      .slice(0, 10);
    const taken = ['2027-01-02', '2027-01-09'].includes(date);
    return {
      date,
      freeUnits: taken ? 0 : 1,
      level: taken ? ('booked' as const) : ('one_left' as const),
    };
  });
  const near = (date: string) => alternatives(days, date).map((d) => d.date);
  expect(near('2027-01-02')).toEqual([
    '2026-12-19',
    '2026-12-26',
    '2027-01-16',
  ]);
  expect(near('2028-01-01')).toEqual([]);
  expect([daysInMonth('2027-02'), daysInMonth('2028-02')]).toEqual([28, 29]);
});

test('every display level has a German label (WK-05)', () => {
  expect(LEVELS).toEqual(['available', 'one_left', 'on_request', 'booked']);
  for (const level of LEVELS) expect(LEVEL_LABELS[level]).toBeTruthy();
  expect(LEVEL_LABELS.available).toBe('Mehrere Fotoboxen verfügbar');
  expect(LEVEL_LABELS.one_left).toBe('Nur noch eine Fotobox verfügbar');
  expect(LEVEL_LABELS.on_request).toBe('Auf Anfrage');
  expect(LEVEL_LABELS.booked).toBe('Keine Fotobox verfügbar');
});
