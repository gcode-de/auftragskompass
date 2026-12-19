import { describe, expect, it } from 'vitest';
import { retainedAssignments } from '../../packages/core/src/schedule-preview.js';

describe('retained assignments', () => {
  it('keeps manual periods and follows the event only for linked units', () => {
    expect(
      retainedAssignments([
        {
          unitId: 'a',
          selected: true,
          periodSource: 'event',
          baseStart: 'old',
          baseEnd: 'old',
        },
        {
          unitId: 'b',
          selected: true,
          periodSource: 'manual',
          baseStart: 'start',
          baseEnd: 'end',
        },
        {
          unitId: 'c',
          selected: false,
          periodSource: 'event',
          baseStart: null,
          baseEnd: null,
        },
      ]),
    ).toEqual([
      { unitId: 'a', periodSource: 'event' },
      {
        unitId: 'b',
        periodSource: 'manual',
        baseStart: 'start',
        baseEnd: 'end',
      },
    ]);
  });
});
