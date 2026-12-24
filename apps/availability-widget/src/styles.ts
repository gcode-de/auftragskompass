// C031.1: the widget styles. They live inside the shadow root, so the host
// page's CSS cannot reach the calendar and the calendar cannot reach the page
// (theme and browser isolation). Every element sets its own font, colour and
// background so inherited host styles never distort it. Light and dark tokens
// follow the used colour-scheme; the theme attribute forces one (C032.1 will
// make the level colours configurable).
export const WIDGET_STYLES = `
:host {
  display: block;
  color-scheme: light dark;
  --ak-bg: light-dark(#ffffff, #1d2027);
  --ak-ink: light-dark(#191e28, #f1f3f8);
  --ak-muted: light-dark(#565f6f, #adb6c6);
  --ak-border: light-dark(#dce1e8, #393f4b);
  --ak-surface: light-dark(#eef1f5, #2a303b);
  --ak-available: light-dark(#166534, #4ade80);
  --ak-one-left: light-dark(#b45309, #fbbf24);
  --ak-on-request: light-dark(#1d5191, #6ea8ec);
  --ak-booked: light-dark(#b3261e, #f87171);
}
:host([theme='dark']) { color-scheme: dark; }
:host([theme='light']) { color-scheme: light; }
.ak-widget {
  /* C032.1: the configured style lands as inline custom properties on the
     widget; the level backgrounds derive from the level colours so one
     configured colour per level stays harmonious in both themes. */
  --ak-available-bg: color-mix(in srgb, var(--ak-available) 13%, var(--ak-bg));
  --ak-one-left-bg: color-mix(in srgb, var(--ak-one-left) 13%, var(--ak-bg));
  --ak-on-request-bg: color-mix(
    in srgb,
    var(--ak-on-request) 13%,
    var(--ak-bg)
  );
  --ak-booked-bg: color-mix(in srgb, var(--ak-booked) 13%, var(--ak-bg));
  font-family: var(--ak-font-family, system-ui, -apple-system, 'Segoe UI', sans-serif);
  font-size: var(--ak-font-size, 0.9375rem);
  line-height: 1.5;
  color: var(--ak-ink);
  background: var(--ak-bg);
  border: 1px solid var(--ak-border);
  border-radius: var(--ak-radius, 10px);
  padding: var(--ak-padding, 0.875rem);
}
.ak-status { margin: 0; color: var(--ak-muted); font-size: 0.875rem; }
.ak-error { color: var(--ak-booked); font-weight: 600; }
/* C036.1: the stale mark sits above the stand - present, but calm; the
   inquiry link below stays the alternative. */
.ak-stale {
  margin: 0 0 0.6rem;
  color: var(--ak-ink);
  font-size: 0.875rem;
  font-weight: 600;
}
.ak-retry {
  margin-top: 0.6rem;
  min-height: 40px;
  padding: 0.4rem 0.9rem;
  border: 1px solid var(--ak-border);
  border-radius: var(--ak-radius, 8px);
  background: var(--ak-surface);
  color: var(--ak-ink);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
}
.ak-month-head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
}
.ak-month-title {
  flex: 1;
  margin: 0;
  text-align: center;
  font-size: 1rem;
  font-weight: 700;
}
.ak-nav {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  flex: 0 0 auto;
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--ak-radius, 8px);
  background: transparent;
  color: var(--ak-ink);
  cursor: pointer;
}
.ak-nav svg {
  width: 1.375rem;
  height: 1.375rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.ak-nav svg[data-shape='triangle'] { fill: currentColor; }
.ak-next svg { transform: scaleX(-1); }
.ak-widget:not([data-arrows='none']) .ak-nav {
  border-color: var(--ak-border);
  background: var(--ak-surface);
}
.ak-widget[data-arrows='circle'] .ak-nav { border-radius: 50%; }
.ak-nav:hover:not(:disabled) { background: var(--ak-surface); }
.ak-nav:focus-visible { outline: 2px solid var(--ak-on-request); outline-offset: 1px; }
.ak-nav:disabled { opacity: 0.4; cursor: default; }
.ak-weekdays {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 2px;
  margin-bottom: 2px;
}
.ak-weekday {
  text-align: center;
  padding: 0.2rem 0;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--ak-muted);
}
.ak-grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 2px;
}
.ak-blank { min-height: 44px; }
.ak-day {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0.25rem;
  border: 1px solid var(--ak-border);
  border-radius: var(--ak-radius, 8px);
  background: var(--ak-surface);
  color: var(--ak-ink);
  font: inherit;
  cursor: pointer;
}
.ak-day:hover { border-width: 2px; }
.ak-day[aria-pressed='true'] {
  border: 2px solid var(--ak-ink);
  font-weight: 700;
}
.ak-month .ak-result { margin-top: 0.75rem; }
.ak-day[data-level='available'] { background: var(--ak-available-bg); border-color: var(--ak-available); }
.ak-day[data-level='one_left'] { background: var(--ak-one-left-bg); border-color: var(--ak-one-left); }
.ak-day[data-level='on_request'] { background: var(--ak-on-request-bg); border-color: var(--ak-on-request); }
.ak-day[data-level='booked'] { background: var(--ak-booked-bg); border-color: var(--ak-booked); }
/* DESIGN-104: full areas - the level fills the day, without a frame. */
.ak-widget[data-design='solid'] .ak-day { border-color: transparent; }
.ak-widget[data-design='solid'] .ak-day[data-level='available'] {
  background: color-mix(in srgb, var(--ak-available) 36%, var(--ak-bg));
}
.ak-widget[data-design='solid'] .ak-day[data-level='one_left'] {
  background: color-mix(in srgb, var(--ak-one-left) 36%, var(--ak-bg));
}
.ak-widget[data-design='solid'] .ak-day[data-level='on_request'] {
  background: color-mix(in srgb, var(--ak-on-request) 36%, var(--ak-bg));
}
.ak-widget[data-design='solid'] .ak-day[data-level='booked'] {
  background: color-mix(in srgb, var(--ak-booked) 36%, var(--ak-bg));
}
/* DESIGN-104: plain numbers with one dot in the level colour. */
.ak-widget[data-design='dots'] .ak-day {
  flex-direction: column;
  gap: 0.2rem;
  border-color: transparent;
  background: transparent;
}
.ak-widget[data-design='dots'] .ak-day::after {
  content: '';
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: var(--ak-border);
}
.ak-widget[data-design='dots'] .ak-day[data-level='available']::after { background: var(--ak-available); }
.ak-widget[data-design='dots'] .ak-day[data-level='one_left']::after { background: var(--ak-one-left); }
.ak-widget[data-design='dots'] .ak-day[data-level='on_request']::after { background: var(--ak-on-request); }
.ak-widget[data-design='dots'] .ak-day[data-level='booked']::after { background: var(--ak-booked); }
.ak-widget[data-design] .ak-day:hover { border-color: var(--ak-muted); }
.ak-widget[data-design] .ak-day[aria-pressed='true'] { border-color: var(--ak-ink); }
.ak-day:focus-visible { outline: 2px solid var(--ak-on-request); outline-offset: 1px; }
.ak-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 1rem;
  margin: 0.75rem 0 0;
  padding: 0;
  list-style: none;
}
.ak-legend-item {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.8125rem;
  color: var(--ak-muted);
}
.ak-swatch {
  width: 0.875rem;
  height: 0.875rem;
  flex: 0 0 auto;
  border-radius: 4px;
}
.ak-swatch[data-level='available'] { background: var(--ak-available); }
.ak-swatch[data-level='one_left'] { background: var(--ak-one-left); }
.ak-swatch[data-level='on_request'] { background: var(--ak-on-request); }
.ak-swatch[data-level='booked'] { background: var(--ak-booked); }
.ak-compact { display: grid; gap: 0.5rem; }
.ak-compact-label { font-size: 0.8125rem; font-weight: 600; color: var(--ak-muted); }
.ak-date {
  min-height: 44px;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--ak-border);
  border-radius: var(--ak-radius, 8px);
  background: var(--ak-surface);
  color: var(--ak-ink);
  font: inherit;
  font-size: 0.9375rem;
}
.ak-result {
  margin: 0;
  padding: 0.6rem 0.75rem;
  border-radius: 8px;
  background: var(--ak-surface);
  font-size: 0.9375rem;
  font-weight: 600;
}
.ak-result[data-level='available'] { background: var(--ak-available-bg); color: var(--ak-available); }
.ak-result[data-level='one_left'] { background: var(--ak-one-left-bg); color: var(--ak-one-left); }
.ak-result[data-level='on_request'] { background: var(--ak-on-request-bg); color: var(--ak-on-request); }
.ak-result[data-level='booked'] { background: var(--ak-booked-bg); color: var(--ak-booked); }
.ak-inquiry {
  display: inline-block;
  margin-top: 0.75rem;
  color: var(--ak-on-request);
  font-size: 0.875rem;
  font-weight: 600;
}
@media (max-width: 360px) {
  .ak-widget { padding: var(--ak-padding, 0.6rem); }
  .ak-day { min-height: 40px; }
  .ak-legend-item { font-size: 0.75rem; }
}
`;
