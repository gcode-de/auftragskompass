// C031.1: the public availability snapshot contract (Lastenheft 6.21, WK-05
// and WK-06). The gateway route (C030.1) serves exactly this shape; the widget
// keeps its own minimal copy so the bundle stays framework-free and light.
// Only counts and levels travel outward - never names, places or booking
// details (WK-06).
export type AvailabilityLevel =
  'available' | 'one_left' | 'on_request' | 'booked';

export type AvailabilityDay = {
  date: string;
  freeUnits: number;
  level: AvailabilityLevel;
};

export type AvailabilitySnapshot = {
  generatedAt: string;
  timeZone: string;
  horizonDays: number;
  days: AvailabilityDay[];
  /** AVAIL-03: seconds since the core last confirmed this stand. */
  ageSeconds: number;
};

/** Default display labels per level (WK-05); C032.1 makes them configurable. */
export const LEVEL_LABELS: Record<AvailabilityLevel, string> = {
  available: 'Mehrere Fotoboxen verfügbar',
  one_left: 'Nur noch eine Fotobox verfügbar',
  on_request: 'Auf Anfrage',
  booked: 'Keine Fotobox verfügbar',
};

export const LEVELS: readonly AvailabilityLevel[] = [
  'available',
  'one_left',
  'on_request',
  'booked',
];

const LEVEL_SET = new Set<string>(LEVELS);
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Validates the wire shape loosely; a malformed snapshot is rejected. */
export function parseSnapshot(value: unknown): AvailabilitySnapshot | null {
  if (typeof value !== 'object' || value === null) return null;
  const candidate = value as Partial<AvailabilitySnapshot>;
  if (!Array.isArray(candidate.days)) return null;
  const days: AvailabilityDay[] = [];
  for (const day of candidate.days) {
    if (typeof day !== 'object' || day === null) return null;
    const { date, freeUnits, level } = day as Partial<AvailabilityDay>;
    if (
      typeof date !== 'string' ||
      !DATE_PATTERN.test(date) ||
      typeof freeUnits !== 'number' ||
      typeof level !== 'string' ||
      !LEVEL_SET.has(level)
    )
      return null;
    days.push({ date, freeUnits, level: level as AvailabilityLevel });
  }
  return {
    generatedAt:
      typeof candidate.generatedAt === 'string' ? candidate.generatedAt : '',
    timeZone: typeof candidate.timeZone === 'string' ? candidate.timeZone : '',
    horizonDays:
      typeof candidate.horizonDays === 'number'
        ? candidate.horizonDays
        : days.length,
    days,
    ageSeconds:
      typeof candidate.ageSeconds === 'number' && candidate.ageSeconds > 0
        ? candidate.ageSeconds
        : 0,
  };
}

/** Monday-first weekday index (0 = Monday ... 6 = Sunday) of a UTC date. */
export function dayOfWeekMondayFirst(date: string): number {
  return (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
}

/** "1. Dezember 2026" in the browser locale, independent of the run timezone. */
export function formatDayDate(date: string): string {
  return new Intl.DateTimeFormat('de-DE', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

/** "Samstag, 20. Februar 2027": people plan by the day of the week. */
export function formatLongDate(date: string): string {
  return new Intl.DateTimeFormat('de-DE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

/** "Sa., 20. Feb." for the tooltip and the short suggestions. */
export function formatShortDate(date: string): string {
  return new Intl.DateTimeFormat('de-DE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

/** The number of days of a YYYY-MM month key. */
export function daysInMonth(monthKey: string): number {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(Date.UTC(year ?? 1970, month ?? 1, 0)).getUTCDate();
}

/** WIDGET-02: a taken day points at free ones, the same weekday first. */
export function alternatives(
  days: readonly AvailabilityDay[],
  date: string,
  limit = 3,
): AvailabilityDay[] {
  const chosen = Date.parse(`${date}T00:00:00Z`);
  const distance = (day: AvailabilityDay) =>
    Math.round((Date.parse(`${day.date}T00:00:00Z`) - chosen) / 86_400_000);
  return days
    .filter((day) => {
      const away = distance(day);
      return day.freeUnits > 0 && away % 7 === 0 && Math.abs(away) <= 35;
    })
    .sort((a, b) => Math.abs(distance(a)) - Math.abs(distance(b)))
    .slice(0, limit)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** "Dezember 2026" from a YYYY-MM month key. */
export function formatMonth(monthKey: string): string {
  const parts = monthKey.split('-');
  const year = parts[0] ?? '1970';
  const month = parts[1] ?? '01';
  return new Intl.DateTimeFormat('de-DE', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${year}-${month}-01T00:00:00Z`));
}
