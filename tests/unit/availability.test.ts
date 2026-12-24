import { describe, expect, test } from 'vitest';
import {
  availabilitySettingsDrafts,
  projectAvailability,
  type AvailabilityReservationRow,
  type AvailabilitySettings,
} from '../../packages/core/src/availability.js';

// C029.1: the public availability projection (Lastenheft 6.21, WK-03 to
// WK-06). Every fixture here is synthetic; no personal data exists in it.
const TZ = 'Europe/Berlin';

function box(id: string, quantity = 1, blocked = false) {
  return { id, category: 'Fotobox', quantity, blocked };
}

function reservation(
  resourceId: string,
  unitId: string,
  startsAt: string,
  endsAt: string,
  state: AvailabilityReservationRow['state'] = 'booked',
  eventStatus: string | null = 'booked',
): AvailabilityReservationRow {
  return { resourceId, unitId, state, eventStatus, startsAt, endsAt };
}

function project(
  reservations: AvailabilityReservationRow[],
  settings: Partial<AvailabilitySettings> = {},
  resources = [box('fb1'), box('fb2')],
  from = '2026-12-20',
) {
  return projectAvailability({
    timeZone: TZ,
    from,
    resources,
    reservations,
    settings: { ...availabilitySettingsDrafts, ...settings },
  });
}

function day(snapshot: ReturnType<typeof project>, date: string) {
  return snapshot.days.find((entry) => entry.date === date)!;
}

describe('the availability projection', () => {
  test('counts the free boxes per day across the configured categories', () => {
    // A Zubehör reservation never touches the public box availability.
    const snapshot = project(
      [
        reservation(
          'zub1',
          'zub-u1',
          '2026-12-22T00:00:00.000Z',
          '2026-12-23T00:00:00.000Z',
        ),
      ],
      {},
      [
        box('fb1'),
        box('fb2'),
        { id: 'zub1', category: 'Zubehör', quantity: 5, blocked: false },
      ],
    );
    expect(snapshot.days).toHaveLength(availabilitySettingsDrafts.horizonDays);
    for (const entry of snapshot.days)
      expect(entry).toEqual({
        date: entry.date,
        freeUnits: 2,
        level: 'available',
      });
  });

  test('day boundaries follow the tenant timezone', () => {
    // 24.12. 23:00 to 25.12. 06:00 Berlin time spans two local days.
    const snapshot = project([
      reservation(
        'fb1',
        'fb1-u1',
        '2026-12-24T22:00:00.000Z',
        '2026-12-25T05:00:00.000Z',
      ),
    ]);
    expect(day(snapshot, '2026-12-23')).toEqual({
      date: '2026-12-23',
      freeUnits: 2,
      level: 'available',
    });
    expect(day(snapshot, '2026-12-24').freeUnits).toBe(1);
    expect(day(snapshot, '2026-12-24').level).toBe('one_left');
    expect(day(snapshot, '2026-12-25').freeUnits).toBe(1);
    expect(day(snapshot, '2026-12-26').level).toBe('available');
  });

  test('the buffered period blocks its buffer days', () => {
    // The stored period already carries the configured Vor-/Nachlaufzeiten
    // (bufferedPeriod runs when the reservation is planned): an event on
    // 11.12. with one buffer day on each side blocks 10., 11. and 12.12.
    const snapshot = project(
      [
        reservation(
          'fb1',
          'fb1-u1',
          '2026-12-10T00:00:00.000Z',
          '2026-12-12T00:00:00.000Z',
        ),
      ],
      {},
      [box('fb1'), box('fb2')],
      '2026-12-09',
    );
    expect(day(snapshot, '2026-12-09').level).toBe('available');
    for (const date of ['2026-12-10', '2026-12-11', '2026-12-12'])
      expect(day(snapshot, date).level).toBe('one_left');
    expect(day(snapshot, '2026-12-13').level).toBe('available');
  });

  test('status rules decide which events reduce availability', () => {
    // One box, one reservation each: the rule set decides the level.
    const cases: Array<[AvailabilityReservationRow, string, number]> = [
      [
        reservation(
          'fb1',
          'u1',
          '2026-12-22T00:00:00.000Z',
          '2026-12-23T00:00:00.000Z',
          'booked',
          'booked',
        ),
        'booked',
        0,
      ],
      // Capacity 1: the free day is by definition "nur noch eine Fotobox".
      [
        reservation(
          'fb1',
          'u1',
          '2026-12-22T00:00:00.000Z',
          '2026-12-23T00:00:00.000Z',
          'hold',
          'inquiry',
        ),
        'one_left',
        1,
      ],
      [
        reservation(
          'fb1',
          'u1',
          '2026-12-22T00:00:00.000Z',
          '2026-12-23T00:00:00.000Z',
          'hold',
          'option',
        ),
        'on_request',
        0,
      ],
      [
        reservation(
          'fb1',
          'u1',
          '2026-12-22T00:00:00.000Z',
          '2026-12-23T00:00:00.000Z',
          'hold',
          'cancelled',
        ),
        'one_left',
        1,
      ],
      // An eventless hold or block still reduces: safety before data bugs.
      [
        reservation(
          'fb1',
          'u1',
          '2026-12-22T00:00:00.000Z',
          '2026-12-23T00:00:00.000Z',
          'hold',
          null,
        ),
        'on_request',
        0,
      ],
      [
        reservation(
          'fb1',
          'u1',
          '2026-12-22T00:00:00.000Z',
          '2026-12-23T00:00:00.000Z',
          'blocked',
          null,
        ),
        'booked',
        0,
      ],
      [
        reservation(
          'fb1',
          'u1',
          '2026-12-22T00:00:00.000Z',
          '2026-12-23T00:00:00.000Z',
          'hold',
          'unavailable',
        ),
        'booked',
        0,
      ],
    ];
    for (const [row, level, freeUnits] of cases) {
      const entry = day(project([row], {}, [box('fb1')]), '2026-12-22');
      expect([entry.level, entry.freeUnits]).toEqual([level, freeUnits]);
    }
    // A custom rule set flips the defaults: only booked reduces, blocks do not.
    const only = project(
      [
        reservation(
          'fb1',
          'u1',
          '2026-12-22T00:00:00.000Z',
          '2026-12-23T00:00:00.000Z',
          'blocked',
          null,
        ),
        reservation(
          'fb2',
          'u2',
          '2026-12-22T00:00:00.000Z',
          '2026-12-23T00:00:00.000Z',
          'hold',
          'option',
        ),
      ],
      { reducingStatuses: ['booked'] },
    );
    expect(day(only, '2026-12-22')).toEqual({
      date: '2026-12-22',
      freeUnits: 2,
      level: 'available',
    });
  });

  test('levels downgrade as the boxes fill up', () => {
    const on = (
      id: string,
      unit: string,
      state: AvailabilityReservationRow['state'],
      status: string,
    ) =>
      reservation(
        id,
        unit,
        '2026-12-22T00:00:00.000Z',
        '2026-12-23T00:00:00.000Z',
        state,
        status,
      );
    expect(day(project([]), '2026-12-22').level).toBe('available');
    expect(
      day(project([on('fb1', 'u1', 'booked', 'booked')]), '2026-12-22').level,
    ).toBe('one_left');
    expect(
      day(
        project([
          on('fb1', 'u1', 'booked', 'booked'),
          on('fb2', 'u2', 'booked', 'booked'),
        ]),
        '2026-12-22',
      ),
    ).toEqual({ date: '2026-12-22', freeUnits: 0, level: 'booked' });
    // Only soft occupants (options, holds): the day stays open for inquiries.
    expect(
      day(
        project([
          on('fb1', 'u1', 'hold', 'option'),
          on('fb2', 'u2', 'hold', 'option'),
        ]),
        '2026-12-22',
      ),
    ).toEqual({ date: '2026-12-22', freeUnits: 0, level: 'on_request' });
    // One confirmed occupant makes the day ausgebucht even beside a hold.
    expect(
      day(
        project([
          on('fb1', 'u1', 'booked', 'booked'),
          on('fb2', 'u2', 'hold', 'option'),
        ]),
        '2026-12-22',
      ).level,
    ).toBe('booked');
  });

  test('an event without a resource still takes one box', () => {
    const waiting = (eventStatus: string) => ({
      eventStatus,
      startsAt: '2026-12-22T00:00:00.000Z',
      endsAt: '2026-12-22T22:00:00.000Z',
    });
    const levels = (
      statuses: string[],
      reservations: AvailabilityReservationRow[] = [],
    ) => {
      const entry = day(
        projectAvailability({
          timeZone: TZ,
          from: '2026-12-20',
          resources: [box('fb1'), box('fb2')],
          reservations,
          unassigned: statuses.map(waiting),
          settings: availabilitySettingsDrafts,
        }),
        '2026-12-22',
      );
      return [entry.freeUnits, entry.level];
    };
    expect(levels(['booked'])).toEqual([1, 'one_left']);
    expect(levels(['booked', 'booked'])).toEqual([0, 'booked']);
    expect(levels(['booked', 'booked', 'booked'])).toEqual([0, 'booked']);
    expect(levels(['option', 'option'])).toEqual([0, 'on_request']);
    // The status rules apply as for assigned events.
    expect(levels(['inquiry', 'inquiry'])).toEqual([2, 'available']);
    expect(
      levels(
        ['booked'],
        [
          reservation(
            'fb1',
            'u1',
            '2026-12-22T00:00:00.000Z',
            '2026-12-22T22:00:00.000Z',
          ),
        ],
      ),
    ).toEqual([0, 'booked']);
  });

  test('a booked accessory never turns soft occupants into booked', () => {
    const at = [
      '2026-12-22T00:00:00.000Z',
      '2026-12-23T00:00:00.000Z',
    ] as const;
    const snapshot = project(
      [
        reservation('fb1', 'u1', ...at, 'hold', 'option'),
        reservation('zub1', 'z1', ...at),
      ],
      {},
      [
        box('fb1'),
        { id: 'zub1', category: 'Zubehör', quantity: 1, blocked: false },
      ],
    );
    expect(day(snapshot, '2026-12-22').level).toBe('on_request');
  });

  test('released and expired reservations never reduce', () => {
    const snapshot = project([
      reservation(
        'fb1',
        'u1',
        '2026-12-22T00:00:00.000Z',
        '2026-12-23T00:00:00.000Z',
        'released',
        'booked',
      ),
      reservation(
        'fb1',
        'u1',
        '2026-12-22T00:00:00.000Z',
        '2026-12-23T00:00:00.000Z',
        'expired',
        'booked',
      ),
    ]);
    expect(day(snapshot, '2026-12-22')).toEqual({
      date: '2026-12-22',
      freeUnits: 2,
      level: 'available',
    });
  });

  test('a blocked resource is not publicly available', () => {
    const blocked = project(
      [],
      { reducingStatuses: availabilitySettingsDrafts.reducingStatuses },
      [box('fb1', 1, true), box('fb2')],
    );
    expect(day(blocked, '2026-12-20').level).toBe('one_left');
    // With the blocking rule off the operator counts the blocked box again.
    const open = project([], { reducingStatuses: ['booked'] }, [
      box('fb1', 1, true),
      box('fb2'),
    ]);
    expect(day(open, '2026-12-20').level).toBe('available');
  });

  test('the snapshot carries no personal data', () => {
    const row = {
      ...reservation(
        'fb1',
        'u1',
        '2026-12-22T00:00:00.000Z',
        '2026-12-23T00:00:00.000Z',
      ),
      customerName: 'Fictional Brautpaar',
      eventName: 'Fictional Hochzeit im Gasthaus',
      blockReason: 'Fictionial interner Grund',
    } as AvailabilityReservationRow;
    const snapshot = project([row]);
    const text = JSON.stringify(snapshot);
    expect(text).not.toContain('Fictional');
    expect(text).not.toContain('Gasthaus');
    expect(Object.keys(snapshot).sort()).toEqual([
      'days',
      'generatedAt',
      'horizonDays',
      'timeZone',
    ]);
    for (const entry of snapshot.days)
      expect(Object.keys(entry).sort()).toEqual(['date', 'freeUnits', 'level']);
  });

  test('the horizon limits the window and starts at the given day', () => {
    const snapshot = project([], { horizonDays: 3 });
    expect(snapshot.days.map((entry) => entry.date)).toEqual([
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
    ]);
  });
});
