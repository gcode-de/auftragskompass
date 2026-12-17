import type { ResourceAssignment } from './event-reservations.js';

export function retainedAssignments(
  rows: {
    unitId: string;
    selected: boolean;
    periodSource: string;
    baseStart: string | null;
    baseEnd: string | null;
  }[],
): ResourceAssignment[] {
  return rows
    .filter((row) => row.selected)
    .map((row) =>
      row.periodSource === 'manual'
        ? {
            unitId: row.unitId,
            periodSource: 'manual',
            baseStart: row.baseStart!,
            baseEnd: row.baseEnd!,
          }
        : { unitId: row.unitId, periodSource: 'event' },
    );
}
