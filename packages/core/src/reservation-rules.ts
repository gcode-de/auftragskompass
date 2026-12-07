import { Temporal } from '@js-temporal/polyfill';
export type ReservationState =
  'hold' | 'booked' | 'blocked' | 'released' | 'expired';
export function bufferedPeriod(
  start: string | null,
  end: string | null,
  timeZone: string,
  beforeDays: number,
  afterDays: number,
) {
  try {
    if (
      !start ||
      !end ||
      ![beforeDays, afterDays].every(
        (value) => Number.isInteger(value) && value >= 0 && value <= 365,
      )
    )
      throw Error();
    const first = Temporal.Instant.from(start),
      last = Temporal.Instant.from(end);
    if (first.epochMilliseconds >= last.epochMilliseconds) throw Error();
    return {
      startsAt: new Date(
        first.toZonedDateTimeISO(timeZone).subtract({ days: beforeDays })
          .epochMilliseconds,
      ),
      endsAt: new Date(
        last.toZonedDateTimeISO(timeZone).add({ days: afterDays })
          .epochMilliseconds,
      ),
    };
  } catch {
    throw Error('invalid_period');
  }
}
// RES-DAY-01: the period an event lends its resources. With a start and an end
// that is the event's own time; with only a date it is the whole local day, so
// a dated event can take a box without times. Without either it stays open.
export function eventBasePeriod(event: {
  startsAt: Date | null;
  endsAt: Date | null;
  eventDate?: string | null;
  timeZone: string;
}): [string | null, string | null] {
  if (event.startsAt && event.endsAt)
    return [event.startsAt.toISOString(), event.endsAt.toISOString()];
  if (!event.eventDate) return [null, null];
  try {
    const day = Temporal.PlainDate.from(event.eventDate),
      at = (date: Temporal.PlainDate) =>
        new Date(
          date.toZonedDateTime(event.timeZone).epochMilliseconds,
        ).toISOString();
    return [at(day), at(day.add({ days: 1 }))];
  } catch {
    return [null, null];
  }
}
export function effectiveState(
  state: ReservationState,
  expiresAt: Date | null,
  now: Date,
): ReservationState {
  return state === 'hold' && expiresAt && expiresAt <= now ? 'expired' : state;
}
export function stateAfterEvent(
  previous: string,
  next: string,
  state: ReservationState,
  endsAt: Date,
  now: Date,
): ReservationState {
  if (endsAt <= now || state === 'released' || state === 'expired')
    return state;
  if (next === 'cancelled' || next === 'unavailable') return 'released';
  if (
    previous === 'booked' &&
    (next === 'inquiry' || next === 'option') &&
    state === 'booked'
  )
    return 'hold';
  return state;
}
