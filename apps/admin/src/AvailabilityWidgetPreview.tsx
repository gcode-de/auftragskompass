import { useId } from 'react';
import {
  WIDGET_LEVELS,
  widgetStyle,
  type WidgetLevel,
  type WidgetSettings,
} from './availability-widget-style.js';

// C032.1: the live preview (FORM-01 pattern) - the availability calendar in
// the look of the draft settings. It shows a fixed, synthetic sample month
// (Dezember 2026, cycling through the four display levels) and never fetches
// or sends anything.
const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as const;
const CYCLE: WidgetLevel[] = ['available', 'one_left', 'on_request', 'booked'];

function sampleMonth() {
  const days = Array.from({ length: 31 }, (_, index) => {
    const day = index + 1;
    return {
      date: `2026-12-${String(day).padStart(2, '0')}`,
      level: CYCLE[index % 4],
    };
  });
  // Monday-first leading blanks of the sample month, like the widget.
  const leading = (new Date('2026-12-01T00:00:00Z').getUTCDay() + 6) % 7;
  return { title: 'Dezember 2026', leading, days };
}

// The same three outlines the widget draws; "next" is mirrored in the CSS.
const ARROW_PATHS: Record<WidgetSettings['arrows']['shape'], string> = {
  chevron: 'M15 5l-7 7 7 7',
  arrow: 'M20 12H5M11 5l-7 7 7 7',
  triangle: 'M16 5v14L6 12z',
};
function Arrow({
  className,
  shape,
}: {
  className: string;
  shape: WidgetSettings['arrows']['shape'];
}) {
  return (
    <span className={'akw-nav ' + className} aria-hidden="true">
      <svg viewBox="0 0 24 24" data-shape={shape}>
        <path d={ARROW_PATHS[shape]} />
      </svg>
    </span>
  );
}

export function AvailabilityWidgetPreview({
  settings,
}: {
  settings: WidgetSettings;
}) {
  const id = useId();
  const month = sampleMonth();
  const legend = settings.legend.visible ? (
    <ul className="akw-legend">
      {WIDGET_LEVELS.map((level) => (
        <li key={level} className="akw-legend-item">
          <span className="akw-swatch" data-level={level} aria-hidden="true" />
          <span>{settings.levels[level].label}</span>
        </li>
      ))}
    </ul>
  ) : null;
  return (
    <section
      className="availability-widget-preview"
      aria-label="Widget-Vorschau"
    >
      <h3>Webseitenansicht</h3>
      <p>
        So erscheint der Kalender mit den aktuellen Einstellungen. Die Vorschau
        zeigt Beispieldaten und sendet nichts.
      </p>
      <div
        className="akw-widget"
        data-design={settings.design}
        data-arrows={settings.arrows.frame}
        style={widgetStyle(settings)}
      >
        {settings.mode === 'compact' ? (
          <div className="akw-compact">
            <label className="akw-compact-label" htmlFor={id + '-date'}>
              Datum wählen
            </label>
            <input
              id={id + '-date'}
              className="akw-date"
              type="date"
              readOnly
              value=""
            />
            <p className="akw-result" role="status">
              Wähle ein Datum, um die Verfügbarkeit zu prüfen.
            </p>
          </div>
        ) : (
          <div className="akw-month">
            <div className="akw-month-head">
              <Arrow className="akw-prev" shape={settings.arrows.shape} />
              <div className="akw-month-title">{month.title}</div>
              <Arrow className="akw-next" shape={settings.arrows.shape} />
            </div>
            <div className="akw-weekdays">
              {WEEKDAYS.map((day) => (
                <span key={day} className="akw-weekday">
                  {day}
                </span>
              ))}
            </div>
            {settings.legend.visible &&
              settings.legend.placement === 'above' &&
              legend}
            <div className="akw-grid">
              {Array.from({ length: month.leading }, (_, index) => (
                <span key={'blank-' + index} className="akw-blank" />
              ))}
              {month.days.map((day) => (
                <span key={day.date} className="akw-day" data-level={day.level}>
                  {Number(day.date.slice(8))}
                </span>
              ))}
            </div>
            {settings.legend.visible &&
              settings.legend.placement === 'below' &&
              legend}
          </div>
        )}
      </div>
    </section>
  );
}
