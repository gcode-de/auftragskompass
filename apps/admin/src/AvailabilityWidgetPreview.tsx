import { useEffect, useRef } from 'react';
// WIDGET-02: the preview is the calendar itself, not a drawing of it, so it
// can never promise a look the website does not get.
import { AvailabilityCalendar } from '../../availability-widget/src/index.js';
import type { AvailabilitySnapshot } from '../../availability-widget/src/snapshot.js';
import type { WidgetSettings } from './availability-widget-style.js';

/** Fixed, synthetic days: mostly free, some weekends short or taken. */
function sample(): AvailabilitySnapshot {
  const days: AvailabilitySnapshot['days'] = [];
  for (let offset = 0; offset < 120; offset++) {
    const date = new Date(Date.UTC(2027, 0, 1 + offset));
    const weekend = date.getUTCDay() === 6 || date.getUTCDay() === 5;
    const taken = weekend && offset % 4 === 1;
    const short = weekend && offset % 4 === 0;
    days.push({
      date: date.toISOString().slice(0, 10),
      freeUnits: taken ? 0 : short ? 1 : 2,
      level: taken ? 'booked' : short ? 'one_left' : 'available',
    });
  }
  return {
    generatedAt: '2027-01-01T00:00:00.000Z',
    timeZone: 'Europe/Berlin',
    horizonDays: days.length,
    days,
    ageSeconds: 0,
  };
}

export function AvailabilityWidgetPreview({
  settings,
}: {
  settings: WidgetSettings;
}) {
  const host = useRef<HTMLDivElement>(null);
  const calendar = useRef<AvailabilityCalendar | null>(null);
  useEffect(() => {
    const element = new AvailabilityCalendar();
    calendar.current = element;
    host.current?.append(element);
    return () => {
      element.remove();
      calendar.current = null;
    };
  }, []);
  useEffect(() => {
    calendar.current?.showSample(sample(), settings);
  }, [settings]);
  return (
    <section
      className="availability-widget-preview"
      aria-label="Widget-Vorschau"
    >
      <h3>Webseitenansicht</h3>
      <p>
        So erscheint der Kalender mit den aktuellen Einstellungen. Die Vorschau
        zeigt Beispieldaten und sendet nichts. Wo Platz ist, stehen auf der
        Website bis zu drei Monate nebeneinander.
      </p>
      <div ref={host} />
    </section>
  );
}
