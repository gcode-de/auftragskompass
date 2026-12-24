// C031.1: the embeddable availability calendar element (Lastenheft 6.21,
// WK-01 to WK-14). A framework-free custom element in a shadow root: it fetches
// the anonymized availability snapshot from the public gateway route and shows
// a month calendar or a compact date check with the four display levels
// (WK-05). It never publishes personal data (WK-06) and links to the existing
// inquiry without creating a new inquiry path.
import {
  dayOfWeekMondayFirst,
  formatDayDate,
  formatMonth,
  LEVELS,
  parseSnapshot,
  type AvailabilityDay,
  type AvailabilityLevel,
  type AvailabilitySnapshot,
} from './snapshot.js';
import {
  DEFAULT_WIDGET_SETTINGS,
  parseWidgetSettings,
  styleProperties,
  type WidgetSettings,
} from './settings.js';
import { WIDGET_STYLES } from './styles.js';

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as const;
const ARROW_DELTAS: Record<string, number> = {
  ArrowRight: 1,
  ArrowLeft: -1,
  ArrowDown: 7,
  ArrowUp: -7,
};

// C036.1: NF-19 keeps the public availability fresh within a minute; the
// 30 s pull reaches that even with the core's 30 s sync cycle. Refreshes
// missing the 60 s window mark the shown stand as possibly stale (the
// gateway decision: Aktualisierung binnen 60 Sekunden, sonst veraltet).
const REFRESH_INTERVAL_MS = 30_000;
const STALE_AFTER_MS = 60_000;
// AVAIL-03: the core confirms an unchanged stand every two minutes. After ten
// silent minutes the stand is marked even though the gateway still answers.
const CORE_SILENT_AFTER_MS = 600_000;

const SVG = 'http://www.w3.org/2000/svg';
/** "Next" is the same outline, mirrored in the styles. */
const ARROW_PATHS: Record<WidgetSettings['arrows']['shape'], string> = {
  chevron: 'M15 5l-7 7 7 7',
  arrow: 'M20 12H5M11 5l-7 7 7 7',
  triangle: 'M16 5v14L6 12z',
};

type Status = 'idle' | 'loading' | 'ready' | 'error';

let instances = 0;

export class AvailabilityCalendar extends HTMLElement {
  static observedAttributes = [
    'data-endpoint',
    'data-embed-key',
    'data-settings',
    'mode',
    'inquiry-url',
    'theme',
  ];

  #snapshot: AvailabilitySnapshot | null = null;
  #status: Status = 'idle';
  #monthIndex = 0;
  /** AVAIL-06: the chosen day in either presentation. */
  #chosen = '';
  #detail: HTMLParagraphElement | null = null;
  #inquiry: HTMLAnchorElement | null = null;
  #widget: HTMLDivElement | null = null;
  #dateId = `ak-date-${(instances += 1)}`;
  #settings: WidgetSettings = DEFAULT_WIDGET_SETTINGS;
  #served: WidgetSettings = DEFAULT_WIDGET_SETTINGS;
  // C036.1: refresh timer, the last successful pull and the generation time
  // of the shown stand (the version the widget never rolls back below).
  #timer: ReturnType<typeof setTimeout> | null = null;
  #lastSuccessAt: number | null = null;
  #lastGeneratedMs: number | null = null;
  // AVAIL-03: when the core last confirmed the stand, in this page's clock.
  #confirmedAt = 0;
  // The stale mark as the DOM last showed it; the refresh skip logic
  // compares against this, not against the load start.
  #renderedStale: boolean | null = null;

  connectedCallback(): void {
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this.#settings = this.#readSettings();
    this.#renderShell();
    document.addEventListener('ak-inquiry-form', this.#formReady);
    void this.#load();
  }

  disconnectedCallback(): void {
    // C036.1: a removed widget must not keep polling in the background.
    this.#clearTimer();
    document.removeEventListener('ak-inquiry-form', this.#formReady);
  }

  attributeChangedCallback(name: string): void {
    if (!this.isConnected || !this.shadowRoot) return;
    if (name === 'data-endpoint' || name === 'data-embed-key')
      void this.#load();
    else if (name === 'data-settings') {
      this.#settings = this.#readSettings();
      this.#render();
    }
    // The theme is pure CSS (:host([theme=...])); the others need a re-render.
    else if (name !== 'theme') this.#render();
  }

  /** AVAIL-02: the operator's settings as the gateway served them. A
   * data-settings attribute on a single embed still wins (C032.1). */
  #readSettings(): WidgetSettings {
    const raw = this.getAttribute('data-settings');
    if (!raw) return this.#served;
    try {
      return parseWidgetSettings(JSON.parse(raw));
    } catch {
      return DEFAULT_WIDGET_SETTINGS;
    }
  }

  /** The presentation variant: the mode attribute wins over the settings. */
  #mode(): 'month' | 'compact' {
    const attribute = this.getAttribute('mode');
    if (attribute !== null)
      return attribute === 'compact' ? 'compact' : 'month';
    return this.#settings.mode;
  }

  /** The configured label of a display level (WK-05). */
  #levelLabel(level: AvailabilityLevel): string {
    return this.#settings.levels[level].label;
  }

  /** AVAIL-05: the gateway only answers a request with the valid key. */
  #address(endpoint: string): string {
    const key = this.getAttribute('data-embed-key');
    if (!key) return endpoint;
    const url = new URL(endpoint, document.baseURI);
    url.searchParams.set('key', key);
    return url.href;
  }

  async #load(): Promise<void> {
    const endpoint = this.getAttribute('data-endpoint') ?? '';
    if (!endpoint) {
      this.#clearTimer();
      this.#status = 'idle';
      this.#render();
      return;
    }
    // C036.1: a background refresh keeps the shown stand on screen; only the
    // first load swaps the widget into its loading state.
    const first = this.#snapshot === null;
    const statusBefore = this.#status;
    if (first) {
      this.#status = 'loading';
      this.#render();
    }
    let adopted = false;
    try {
      const response = await fetch(this.#address(endpoint), {
        headers: { accept: 'application/json' },
      });
      if (!response.ok) throw new Error('load');
      const body: unknown = await response.json();
      const snapshot = parseSnapshot(body);
      if (!snapshot) throw new Error('shape');
      adopted = this.#adopt(
        snapshot,
        parseWidgetSettings((body as { widget?: unknown }).widget),
      );
      this.#lastSuccessAt = Date.now();
      this.#confirmedAt = this.#lastSuccessAt - snapshot.ageSeconds * 1000;
      this.#status = 'ready';
    } catch {
      // C036.1/WK-16: a failed refresh keeps the last stand; only the first
      // load may swap into the error state.
      if (first) this.#status = 'error';
    }
    // Re-render only when something really changed or the stale mark differs
    // from what the DOM shows, so a healthy pull never steals focus and a
    // dark gateway never wipes the stand.
    if (
      first ||
      adopted ||
      this.#status !== statusBefore ||
      this.#isStale() !== this.#renderedStale
    )
      this.#render();
    this.#scheduleRefresh();
  }

  /** C036.1: snapshot versions never roll back - a late, older answer is
   * refused while the shown stand stays (gateway decision on version
   * order). An unparseable generation time cannot be compared, so it is
   * adopted without setting the floor. */
  #adopt(snapshot: AvailabilitySnapshot, served: WidgetSettings): boolean {
    const generated = Date.parse(snapshot.generatedAt);
    if (
      this.#lastGeneratedMs !== null &&
      !Number.isNaN(generated) &&
      generated < this.#lastGeneratedMs
    )
      return false;
    // A confirmation of the same stand must not redraw the calendar: that
    // would take the focus away from a visitor using the keyboard.
    const changed =
      JSON.stringify([this.#snapshot?.days, this.#served]) !==
      JSON.stringify([snapshot.days, served]);
    this.#snapshot = snapshot;
    this.#served = served;
    this.#settings = this.#readSettings();
    if (!Number.isNaN(generated)) this.#lastGeneratedMs = generated;
    return changed;
  }

  /** C036.1: the shown stand is possibly stale once refreshes miss the 60 s
   * window (WK-16); the widget then marks it instead of promising it. */
  #isStale(): boolean {
    return (
      this.#snapshot !== null &&
      this.#lastSuccessAt !== null &&
      (Date.now() - this.#lastSuccessAt >= STALE_AFTER_MS ||
        Date.now() - this.#confirmedAt >= CORE_SILENT_AFTER_MS)
    );
  }

  #scheduleRefresh(): void {
    this.#clearTimer();
    this.#timer = setTimeout(() => {
      this.#timer = null;
      void this.#load();
    }, REFRESH_INTERVAL_MS);
  }

  #clearTimer(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
  }

  #renderShell(): void {
    const root = this.shadowRoot;
    if (!root) return;
    root.replaceChildren();
    const style = document.createElement('style');
    style.textContent = WIDGET_STYLES;
    const widget = document.createElement('div');
    widget.className = 'ak-widget';
    widget.setAttribute('data-state', this.#status);
    root.append(style, widget);
    this.#widget = widget;
  }

  #render(): void {
    const widget = this.#widget;
    if (!widget) return;
    // C032.1: the configured branding becomes custom properties on the widget.
    this.#applyStyle();
    const stale = this.#isStale();
    this.#renderedStale = stale;
    widget.setAttribute('data-state', this.#status);
    // C036.1: the programmatic stale mark beside the visible state line.
    widget.setAttribute('data-stale', String(stale));
    widget.setAttribute(
      'aria-busy',
      this.#status === 'loading' ? 'true' : 'false',
    );
    const active = this.shadowRoot?.activeElement;
    const focused =
      active instanceof HTMLElement
        ? active.dataset.date
          ? `.ak-day[data-date="${active.dataset.date}"]`
          : active.classList.contains('ak-nav')
            ? '.' + active.classList[1]
            : null
        : null;
    widget.replaceChildren();
    this.#detail = null;
    this.#inquiry = null;
    if (this.#status === 'loading') {
      widget.append(this.#statusLine('Verfügbarkeit wird geladen …'));
      return;
    }
    if (this.#status === 'error') {
      widget.append(
        this.#statusLine(
          'Die Verfügbarkeit konnte nicht geladen werden.',
          true,
        ),
        this.#retryButton(),
      );
      // C036.1/WK-16: the inquiry is the understandable alternative while
      // the gateway is unreachable - no firm promise without a current stand.
      this.#appendInquiryLink(widget);
      return;
    }
    if (this.#status === 'idle' || !this.#snapshot) {
      widget.append(this.#statusLine('Keine Verfügbarkeitsdaten vorhanden.'));
      return;
    }
    // C036.1: the stand is marked as possibly stale before it can be read
    // as a promise (WK-16).
    if (stale) widget.append(this.#staleLine());
    widget.append(
      this.#mode() === 'compact' ? this.#renderCompact() : this.#renderMonth(),
    );
    this.#appendInquiryLink(widget);
    if (this.#chosen) this.#choose(this.#chosen);
    // New data redraws the grid; a keyboard user stays where they were.
    if (focused) this.shadowRoot?.querySelector<HTMLElement>(focused)?.focus();
  }

  /** C032.1: write the configured custom properties onto the widget. */
  #applyStyle(): void {
    const widget = this.#widget;
    if (!widget) return;
    // A colour the operator cleared must fall back to the theme.
    widget.removeAttribute('style');
    widget.dataset.design = this.#settings.design;
    widget.dataset.arrows = this.#settings.arrows.frame;
    for (const [name, value] of Object.entries(styleProperties(this.#settings)))
      widget.style.setProperty(name, value);
  }

  #statusLine(text: string, error = false): HTMLParagraphElement {
    const line = document.createElement('p');
    line.className = error ? 'ak-status ak-error' : 'ak-status';
    line.setAttribute('role', 'status');
    line.textContent = text;
    return line;
  }

  /** C036.1: the calm, visible stale mark above the shown stand. */
  #staleLine(): HTMLParagraphElement {
    const line = document.createElement('p');
    line.className = 'ak-stale';
    line.setAttribute('role', 'status');
    line.textContent = 'Der angezeigte Stand ist möglicherweise veraltet.';
    return line;
  }

  #retryButton(): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ak-retry';
    button.textContent = 'Erneut laden';
    button.addEventListener('click', () => void this.#load());
    return button;
  }

  #appendInquiryLink(widget: HTMLElement): void {
    const url = this.#inquiryAddress();
    if (!url && !this.#inquiryForm()) return;
    const link = document.createElement('a');
    link.className = 'ak-inquiry';
    link.textContent = 'Anfrage stellen';
    link.href = url || '#';
    link.addEventListener('click', (event) => this.#jump(event));
    this.#inquiry = link;
    widget.append(link);
  }

  /** AVAIL-08: the inquiry form on this very page. Every form the app mounts
   * marks its host, so one embed code works on any page that has both; the
   * form below the calendar wins over one above it. */
  #inquiryForm(): HTMLElement | null {
    if (this.hasAttribute('inquiry-url')) return null;
    const forms = Array.from(
      document.querySelectorAll<HTMLElement>('[data-ak-inquiry-form]'),
    );
    return (
      forms.find(
        (form) =>
          this.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING,
      ) ??
      forms[0] ??
      null
    );
  }

  // The form may mount after the calendar; its link must not come too late.
  #formReady = (): void => {
    if (!this.#inquiry) this.#render();
  };

  /** Hands the chosen day to the form on this page and goes there. */
  #jump(event: MouseEvent): void {
    const form = this.#inquiryForm();
    if (!form || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const day = this.#snapshot?.days.some((item) => item.date === this.#chosen);
    if (day)
      form.dispatchEvent(
        new CustomEvent('ak-inquiry-date', { detail: { date: this.#chosen } }),
      );
    const calm = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    form.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
    form.focus({ preventScroll: true });
  }

  /** The inquiry page; the form there reads the day from `eventDate`. */
  #inquiryAddress(date?: string): string {
    const address =
      this.getAttribute('inquiry-url') || this.#settings.inquiryUrl;
    if (!address || !date) return address;
    try {
      const url = new URL(address, document.baseURI);
      url.searchParams.set('eventDate', date);
      return url.href;
    } catch {
      return address;
    }
  }

  /** AVAIL-06: says in words what the chosen day means and points the inquiry
   * link at it. Only the affected nodes change, so the focus stays put. */
  #choose(date: string): void {
    this.#chosen = date;
    const day = this.#snapshot?.days.find((item) => item.date === date);
    this.#widget
      ?.querySelectorAll<HTMLButtonElement>('.ak-day')
      .forEach((button) =>
        button.setAttribute(
          'aria-pressed',
          String(button.dataset.date === date),
        ),
      );
    const detail = this.#detail;
    if (detail) {
      if (day) {
        detail.dataset.level = day.level;
        detail.textContent = this.#sentence(day);
      } else {
        detail.removeAttribute('data-level');
        detail.textContent = date
          ? 'Für diesen Tag liegt keine Angabe vor.'
          : 'Wähle ein Datum, um die Verfügbarkeit zu prüfen.';
      }
    }
    if (this.#inquiry) {
      this.#inquiry.href = this.#inquiryAddress(day?.date) || '#';
      this.#inquiry.textContent = !day
        ? 'Anfrage stellen'
        : day.freeUnits > 0
          ? 'Für diesen Tag anfragen'
          : 'Trotzdem für diesen Tag anfragen';
    }
  }

  #sentence(day: AvailabilityDay): string {
    const free = day.freeUnits > 1 ? `, ${day.freeUnits} Fotoboxen frei` : '';
    return `${formatDayDate(day.date)}: ${this.#levelLabel(day.level)}${free}`;
  }

  #detailLine(): HTMLParagraphElement {
    const line = document.createElement('p');
    line.className = 'ak-result';
    line.setAttribute('role', 'status');
    line.textContent = 'Wähle ein Datum, um die Verfügbarkeit zu prüfen.';
    this.#detail = line;
    return line;
  }

  #renderMonth(): HTMLElement {
    const snapshot = this.#snapshot;
    const container = document.createElement('div');
    container.className = 'ak-month';
    if (!snapshot) return container;
    const monthKeys = [
      ...new Set(snapshot.days.map((day) => day.date.slice(0, 7))),
    ];
    const index = Math.min(this.#monthIndex, monthKeys.length - 1);
    const monthKey = monthKeys[index] ?? '';
    const days = snapshot.days.filter(
      (day) => day.date.slice(0, 7) === monthKey,
    );

    const head = document.createElement('div');
    head.className = 'ak-month-head';
    const previous = this.#navButton('ak-prev', 'Voriger Monat', index > 0);
    previous.addEventListener('click', () => {
      this.#monthIndex = Math.max(0, this.#monthIndex - 1);
      this.#chosen = '';
      this.#render();
    });
    const title = document.createElement('div');
    title.className = 'ak-month-title';
    title.textContent = formatMonth(monthKey);
    const next = this.#navButton(
      'ak-next',
      'Nächster Monat',
      index < monthKeys.length - 1,
    );
    next.addEventListener('click', () => {
      this.#monthIndex = Math.min(monthKeys.length - 1, this.#monthIndex + 1);
      this.#chosen = '';
      this.#render();
    });
    head.append(previous, title, next);
    container.append(head);

    const weekdays = document.createElement('div');
    weekdays.className = 'ak-weekdays';
    for (const label of WEEKDAYS) {
      const cell = document.createElement('span');
      cell.className = 'ak-weekday';
      cell.textContent = label;
      weekdays.append(cell);
    }
    container.append(weekdays);

    const grid = document.createElement('div');
    grid.className = 'ak-grid';
    const leading = dayOfWeekMondayFirst(`${monthKey}-01`);
    for (let blank = 0; blank < leading; blank++) {
      const cell = document.createElement('span');
      cell.className = 'ak-blank';
      grid.append(cell);
    }
    days.forEach((day, position) => {
      grid.append(this.#dayButton(day, position === 0));
    });
    grid.addEventListener('click', (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>(
        '.ak-day',
      );
      if (!button) return;
      grid
        .querySelectorAll<HTMLButtonElement>('.ak-day')
        .forEach((day) => (day.tabIndex = day === button ? 0 : -1));
      this.#choose(button.dataset.date ?? '');
    });
    grid.addEventListener('keydown', (event) =>
      this.#onGridKeydown(event, grid),
    );
    // C032.1: the legend can be hidden or sit above the grid.
    const legend = this.#settings.legend.visible ? this.#legend() : null;
    if (legend && this.#settings.legend.placement === 'above')
      container.append(legend);
    container.append(grid, this.#detailLine());
    if (legend && this.#settings.legend.placement === 'below')
      container.append(legend);
    return container;
  }

  #navButton(
    className: string,
    label: string,
    enabled: boolean,
  ): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `ak-nav ${className}`;
    button.setAttribute('aria-label', label);
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.dataset.shape = this.#settings.arrows.shape;
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', ARROW_PATHS[this.#settings.arrows.shape]);
    svg.append(path);
    button.append(svg);
    button.disabled = !enabled;
    return button;
  }

  #dayButton(day: AvailabilityDay, roving: boolean): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ak-day';
    button.dataset.level = day.level;
    button.dataset.date = day.date;
    button.tabIndex = roving ? 0 : -1;
    button.textContent = String(Number(day.date.slice(8)));
    button.setAttribute('aria-label', this.#sentence(day));
    button.setAttribute('aria-pressed', 'false');
    return button;
  }

  #onGridKeydown(event: KeyboardEvent, grid: HTMLElement): void {
    const delta = ARROW_DELTAS[event.key];
    if (delta === undefined) return;
    event.preventDefault();
    const days = Array.from(
      grid.querySelectorAll<HTMLButtonElement>('.ak-day'),
    );
    if (days.length === 0) return;
    const current = Math.max(
      0,
      days.findIndex((day) => day.tabIndex === 0),
    );
    const target = Math.min(days.length - 1, Math.max(0, current + delta));
    if (target === current) return;
    days[current]!.tabIndex = -1;
    days[target]!.tabIndex = 0;
    days[target]!.focus();
  }

  #legend(): HTMLElement {
    const list = document.createElement('ul');
    list.className = 'ak-legend';
    for (const level of LEVELS) {
      const item = document.createElement('li');
      item.className = 'ak-legend-item';
      const swatch = document.createElement('span');
      swatch.className = 'ak-swatch';
      swatch.dataset.level = level;
      const label = document.createElement('span');
      label.textContent = this.#levelLabel(level);
      item.append(swatch, label);
      list.append(item);
    }
    return list;
  }

  #renderCompact(): HTMLElement {
    const snapshot = this.#snapshot;
    const container = document.createElement('div');
    container.className = 'ak-compact';
    if (!snapshot) return container;
    const label = document.createElement('label');
    label.className = 'ak-compact-label';
    label.textContent = 'Datum wählen';
    label.htmlFor = this.#dateId;
    const input = document.createElement('input');
    input.type = 'date';
    input.className = 'ak-date';
    input.id = this.#dateId;
    const dates = snapshot.days.map((day) => day.date).sort();
    input.min = dates[0] ?? '';
    input.max = dates[dates.length - 1] ?? '';
    if (this.#chosen) input.value = this.#chosen;
    input.addEventListener('input', () => this.#choose(input.value));
    container.append(label, input, this.#detailLine());
    return container;
  }
}
