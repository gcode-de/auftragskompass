// DESIGN-88 (UX-Review Nr. 40): the event record's aside grows with the
// event's phase, and only the phase decides which cards rest and which fold
// into „Weitere Bereiche". The base status and the event date are enough:
// planning covers inquiry, option, unavailable and cancelled; a booked event
// turns past once its date has passed in the event's own timezone. ISO dates
// compare as strings, so the event day itself still counts as booked.
export type EventPhase = 'plan' | 'booked' | 'past';

export function eventPhase(
  status: string,
  eventDate: string | null | undefined,
  today: string,
): EventPhase {
  if (status !== 'booked') return 'plan';
  return eventDate && eventDate < today ? 'past' : 'booked';
}

/** The current calendar date in the given IANA timezone, as YYYY-MM-DD. */
export function todayInZone(timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
