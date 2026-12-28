import type { EventRow } from './EventPanel.js';

// EVENT-ROW-01: what a row says beyond date, name and state. A booking far
// ahead may miss a detail without anyone having to act; close to the day it is
// a task. A clash or an overdue task speaks up at any distance.
const soonDays = 14;

export type DueTask = { title: string };

export function eventOpenPoints(
  row: EventRow,
  today: string,
  place: string,
  overdue: DueTask[] = [],
): string[] {
  if (['cancelled', 'unavailable'].includes(row.status)) return [];
  if (row.eventDate && row.eventDate < today) return [];
  const points: string[] = [],
    units = row.resources?.units ?? [];
  if (row.resources?.conflict) points.push('Ressource doppelt belegt');
  const blocked = units.find(
    (unit) =>
      unit.resourceBlocked ||
      !unit.unitEnabled ||
      unit.resourceState !== 'active',
  );
  if (blocked) points.push(blocked.name + ' nicht einsatzbereit');
  const lapsed = units.find((unit) => unit.stale);
  if (lapsed) points.push('Vormerkung abgelaufen: ' + lapsed.name);
  if (row.status === 'booked' && row.eventDate) {
    const left =
      (Date.parse(row.eventDate + 'T00:00:00Z') -
        Date.parse(today + 'T00:00:00Z')) /
      86_400_000;
    if (left <= soonDays) {
      if (row.resources && !units.length) points.push('Keine Ressource');
      if (!row.startsAt) points.push('Uhrzeit fehlt');
      if (!place) points.push('Ort fehlt');
    }
  }
  if (overdue.length)
    points.push(
      overdue.length === 1
        ? 'Überfällig: ' + overdue[0]!.title
        : overdue.length + ' Aufgaben überfällig',
    );
  return points;
}
