declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

export type CalendarEvent =
  | 'verfuegbarkeit_tag_gewaehlt'
  | 'verfuegbarkeit_anfrage'
  | 'verfuegbarkeit_konfigurator';

/** WIDGET-02: lets the website measure which step visitors take, like the
 *  inquiry form does. Neither the chosen day nor anything personal is sent. */
export function reportStep(event: CalendarEvent, level: string): void {
  try {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({
      event,
      verfuegbarkeit: level,
      pagePath: window.location.pathname,
    });
  } catch {
    // The host page's dataLayer is not ours; a failure stays silent.
  }
}
