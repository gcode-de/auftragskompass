import { plainDateText } from './calendar-range.js';
import type { EventArea } from './TaskActions.js';

export type OpenTask = { id: string; title: string; dueDate: string };
export type OpenPoint = {
  key: string;
  label: string;
  reason: string;
  area: EventArea;
  taskId?: string;
};
type Facts = {
  status: string;
  eventDate: string | null;
  primaryContactId: string | null;
  resources?: { conflict: boolean; assigned: number };
};
export function eventOpenPoints(
  event: Facts,
  tasks: OpenTask[] = [],
): OpenPoint[] {
  if (event.status === 'cancelled' || event.status === 'unavailable') return [];
  const points: OpenPoint[] = [];
  if (event.resources?.conflict)
    points.push({
      key: 'conflict',
      label: 'Ressourcen prüfen',
      reason: 'Ressourcenkonflikt erfasst',
      area: 'resources',
    });
  if (!event.eventDate)
    points.push({
      key: 'date',
      label: 'Datum ergänzen',
      reason: 'Für die Verfügbarkeitsprüfung',
      area: 'details',
    });
  if (!event.primaryContactId)
    points.push({
      key: 'contact',
      label: 'Kontakt prüfen',
      reason: 'Hauptkontakt nicht zugeordnet',
      area: 'details',
    });
  if (event.status === 'booked' && event.resources && !event.resources.assigned)
    points.push({
      key: 'resource',
      label: 'Ressourcen prüfen',
      reason: 'Keine Ressource zugeordnet',
      area: 'resources',
    });
  for (const task of tasks)
    points.push({
      key: 'task:' + task.id,
      label: task.title,
      reason: 'Offene Aufgabe · ' + plainDateText(task.dueDate),
      area: 'tasks',
      taskId: task.id,
    });
  return points;
}
