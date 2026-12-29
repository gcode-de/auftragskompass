// C031.1: the embeddable availability calendar element (Lastenheft 6.21,
// WK-01 to WK-14). A framework-free custom element in a shadow root: it fetches
// the anonymized availability snapshot from the public gateway route and shows
// a month calendar or a compact date check with the four display levels
// (WK-05). It never publishes personal data (WK-06) and links to the existing
// inquiry without creating a new inquiry path.
import {
  alternatives,
  dayOfWeekMondayFirst,
  daysInMonth,
  formatDayDate,
  formatLongDate,
  formatMonth,
  formatShortDate,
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
import { reportStep } from './data-layer.js';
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

// WIDGET-02: as many months side by side as fit, up to three.
const MONTH_MIN_WIDTH = 252;
const MONTH_GAP = 28;
const MAX_COLUMNS = 3;
/** A single column skips a month with fewer days left than this. */
const ALMOST_OVER_DAYS = 7;

/** What a level means for the visitor and what to do next. The wording works
 * on pages that say „Sie“ and on pages that say „du“. */
const ADVICE: Record<AvailabilityLevel, { hint: string; action: string }> = {
  available: {
    hint: 'Jetzt unverbindlich anfragen und den Termin sichern.',
    action: 'Diesen Tag anfragen',
  },
  one_left: {
    hint: 'Am besten gleich anfragen, bevor der Termin vergeben ist.',
    action: 'Letzte Fotobox anfragen',
  },
  on_request: {
    hint: 'Gerne anfragen, wir prüfen den Termin persönlich.',
    action: 'Diesen Tag anfragen',
  },
  booked: {
    hint: 'Gerne trotzdem anfragen: Vielleicht finden wir eine Sonderlösung.',
    action: 'Sonderlösung anfragen',
  },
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
  /** The first month shown; null until the visitor pages. */
  #monthIndex: number | null = null;
  #columns = 1;
  #resize: ResizeObserver | null = null;
  #tip: HTMLDivElement | null = null;
  /** WIDGET-02: the settings page shows the real calendar with sample data. */
  #sample = false;
  /** AVAIL-06: the chosen day in either presentation. */
  #chosen = '';
  #detail: HTMLDivElement | null = null;
  #card: HTMLDivElement | null = null;
  #nearby: HTMLDivElement | null = null;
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
    this.#columns = this.#fittingColumns();
    if (typeof ResizeObserver !== 'undefined') {
      this.#resize = new ResizeObserver(() => {
        const columns = this.#fittingColumns();
        if (columns === this.#columns) return;
        this.#columns = columns;
        this.#render();
      });
      this.#resize.observe(this);
    }
    if (this.#sample) this.#render();
    else void this.#load();
  }

  /** Shows fixed sample days in the given look; nothing is loaded or sent. */
  showSample(snapshot: AvailabilitySnapshot, settings: unknown): void {
    this.#sample = true;
    this.#snapshot = snapshot;
    this.#served = this.#settings = parseWidgetSettings(settings);
    this.#status = 'ready';
    this.#columns = this.#fittingColumns();
    this.#render();
  }

  #fittingColumns(): number {
    const width = this.clientWidth - 2 * this.#settings.style.padding - 2;
    return Math.min(
      MAX_COLUMNS,
      Math.max(
        1,
        Math.floor((width + MONTH_GAP) / (MONTH_MIN_WIDTH + MONTH_GAP)),
      ),
    );
  }

  disconnectedCallback(): void {
    // C036.1: a removed widget must not keep polling in the background.
    this.#clearTimer();
    this.#resize?.disconnect();
    this.#resize = null;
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
    // The theme is pure CSS; the others need a re-render.
    else if (name === 'theme') this.#applyStyle();
    else this.#render();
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
    if (this.#sample) return;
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
    // A constructed sheet also works on pages whose policy forbids inline
    // styles; older browsers get the style element.
    let style: HTMLStyleElement | null = null;
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(WIDGET_STYLES);
      root.adoptedStyleSheets = [sheet];
    } catch {
      style = document.createElement('style');
      style.textContent = WIDGET_STYLES;
    }
    const widget = document.createElement('div');
    widget.className = 'ak-widget';
    widget.setAttribute('data-state', this.#status);
    if (style) root.append(style);
    root.append(widget);
    this.#widget = widget;
    const tip = document.createElement('div');
    tip.className = 'ak-tip';
    // The day's own name says the same to a screen reader.
    tip.setAttribute('aria-hidden', 'true');
    tip.hidden = true;
    this.#tip = tip;
    const day = (event: Event) =>
      (event.target as Element).closest<HTMLButtonElement>('.ak-day');
    widget.addEventListener('pointerover', (event) => {
      if (event.pointerType !== 'touch') this.#showTip(day(event));
    });
    widget.addEventListener('pointerleave', () => this.#showTip(null));
    widget.addEventListener('focusin', (event) => {
      const button = day(event);
      if (button?.matches(':focus-visible')) this.#showTip(button);
    });
    widget.addEventListener('focusout', () => this.#showTip(null));
    widget.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') this.#showTip(null);
    });
  }

  /** WIDGET-02: a day says what it is before anyone clicks it. */
  #showTip(button: HTMLButtonElement | null): void {
    const tip = this.#tip;
    const widget = this.#widget;
    if (!tip || !widget) return;
    const day = this.#snapshot?.days.find(
      (item) => item.date === button?.dataset.date,
    );
    tip.hidden = !button || !day;
    if (!button || !day) return;
    const date = document.createElement('strong');
    date.textContent = formatShortDate(day.date);
    const level = document.createElement('span');
    level.textContent = this.#levelLabel(day.level);
    tip.dataset.level = day.level;
    tip.replaceChildren(date, level);
    const box = widget.getBoundingClientRect();
    const cell = button.getBoundingClientRect();
    const half = tip.offsetWidth / 2;
    const middle = cell.left - box.left + cell.width / 2;
    tip.style.left =
      Math.max(half + 4, Math.min(box.width - half - 4, middle)) + 'px';
    tip.style.top = cell.top - box.top + 'px';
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
            : active.classList.contains('ak-month-select')
              ? '.ak-month-select'
              : null
        : null;
    widget.replaceChildren();
    this.#showTip(null);
    this.#detail = null;
    this.#card = null;
    this.#nearby = null;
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
      const actions = this.#actions();
      if (actions) widget.append(actions);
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
    widget.append(this.#cardElement());
    if (this.#tip) widget.append(this.#tip);
    if (this.#chosen) this.#choose(this.#chosen);
    // New data redraws the grid; a keyboard user stays where they were. At
    // either end of the calendar the other arrow takes over.
    if (focused) {
      const target = this.shadowRoot?.querySelector<HTMLElement>(focused);
      (target?.matches(':disabled')
        ? this.shadowRoot?.querySelector<HTMLElement>('.ak-nav:enabled')
        : target
      )?.focus();
    }
  }

  /** C032.1: write the configured custom properties onto the widget. */
  #applyStyle(): void {
    const widget = this.#widget;
    if (!widget) return;
    // A colour the operator cleared must fall back to the theme.
    widget.removeAttribute('style');
    const forced = this.getAttribute('theme');
    widget.dataset.theme =
      forced === 'dark' || forced === 'light' ? forced : this.#settings.theme;
    widget.toggleAttribute('data-wide', this.#columns > 1);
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

  /** The way on: the inquiry first, configuring the photo box beside it. */
  #actions(): HTMLDivElement | null {
    const row = document.createElement('div');
    row.className = 'ak-actions';
    const url = this.#inquiryAddress();
    if (url || this.#inquiryForm() || this.#sample) {
      const link = document.createElement('a');
      link.className = 'ak-inquiry';
      link.textContent = 'Unverbindlich anfragen';
      link.href = url || '#';
      link.addEventListener('click', (event) => this.#jump(event));
      this.#inquiry = link;
      row.append(link);
    }
    const configurator = this.#settings.configuratorUrl;
    if (configurator && (this.#sample || this.#configuratorHere() !== null)) {
      const link = document.createElement('a');
      link.className = 'ak-configure';
      link.textContent = 'Fotobox konfigurieren';
      link.href = configurator;
      link.addEventListener('click', (event) => this.#configure(event));
      row.append(link);
    }
    return row.childElementCount ? row : null;
  }

  /** The configurator on this page, `false` when it lives on another one and
   * null when a plain anchor leads nowhere here. */
  #configuratorHere(): HTMLElement | false | null {
    const address = this.#settings.configuratorUrl;
    const at = address.indexOf('#');
    const target =
      at < 0 ? null : document.getElementById(address.slice(at + 1));
    return target ?? (at === 0 ? null : false);
  }

  /** The chosen day waits in the form while the visitor configures. */
  #configure(event: MouseEvent): void {
    if (this.#sample) return event.preventDefault();
    reportStep('verfuegbarkeit_konfigurator', this.#chosenDay()?.level ?? '');
    const target = this.#configuratorHere();
    this.#handOver();
    if (!target || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    this.#scrollTo(target);
  }

  #chosenDay(): AvailabilityDay | undefined {
    return this.#snapshot?.days.find((day) => day.date === this.#chosen);
  }

  /** Fills the date of the form on this page. */
  #handOver(): HTMLElement | null {
    const form = this.#inquiryForm();
    if (form && this.#chosenDay())
      form.dispatchEvent(
        new CustomEvent('ak-inquiry-date', { detail: { date: this.#chosen } }),
      );
    return form;
  }

  #scrollTo(target: HTMLElement, block: ScrollLogicalPosition = 'start'): void {
    const calm = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    target.scrollIntoView?.({ behavior: calm ? 'auto' : 'smooth', block });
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
    if (this.#sample) return event.preventDefault();
    reportStep('verfuegbarkeit_anfrage', this.#chosenDay()?.level ?? '');
    const form = this.#inquiryForm();
    if (!form || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    this.#handOver();
    this.#scrollTo(form);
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
    this.#describe(day);
    if (this.#inquiry) {
      this.#inquiry.href = this.#inquiryAddress(day?.date) || '#';
      this.#inquiry.textContent = day
        ? ADVICE[day.level].action
        : 'Unverbindlich anfragen';
    }
  }

  /** A visitor picked a day: say it, count it and bring the answer in view. */
  #pick(date: string): void {
    this.#showTip(null);
    this.#choose(date);
    const day = this.#chosenDay();
    if (day && !this.#sample)
      reportStep('verfuegbarkeit_tag_gewaehlt', day.level);
    if (this.#card && !this.#sample) this.#scrollTo(this.#card, 'nearest');
  }

  #describe(day: AvailabilityDay | undefined): void {
    const detail = this.#detail;
    if (!detail || !this.#card) return;
    this.#card.toggleAttribute('data-chosen', Boolean(day));
    if (day) this.#card.dataset.level = day.level;
    else this.#card.removeAttribute('data-level');
    const line = (className: string, text: string) => {
      const element = document.createElement('p');
      element.className = className;
      element.textContent = text;
      return element;
    };
    detail.replaceChildren(
      ...(day
        ? [
            line('ak-card-date', formatLongDate(day.date)),
            line('ak-card-level', this.#levelLabel(day.level)),
            line('ak-card-hint', ADVICE[day.level].hint),
          ]
        : [
            line(
              'ak-card-hint',
              this.#chosen
                ? 'Für diesen Tag liegt noch keine Angabe vor. Gerne trotzdem anfragen.'
                : 'Wunschtermin auswählen und direkt unverbindlich anfragen.',
            ),
          ]),
    );
    const free =
      day && day.freeUnits === 0
        ? alternatives(this.#snapshot?.days ?? [], day.date)
        : [];
    this.#nearby?.replaceChildren();
    if (!this.#nearby || !free.length) return;
    const label = document.createElement('span');
    label.textContent = 'Noch frei:';
    this.#nearby.append(
      label,
      ...free.map((item) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'ak-near';
        button.textContent = formatShortDate(item.date);
        button.setAttribute(
          'aria-label',
          `${button.textContent}: ${this.#levelLabel(item.level)}`,
        );
        button.addEventListener('click', () => {
          this.#show(item.date);
          this.#pick(item.date);
          this.shadowRoot
            ?.querySelector<HTMLElement>(`.ak-day[data-date="${item.date}"]`)
            ?.focus({ preventScroll: true });
        });
        return button;
      }),
    );
  }

  /** Pages to the month of a day unless it already shows. */
  #show(date: string): void {
    const shown = this.#widget?.querySelector(`[data-date="${date}"]`);
    if (shown || this.#mode() === 'compact') return;
    const index = this.#monthKeys().indexOf(date.slice(0, 7));
    if (index < 0) return;
    this.#monthIndex = index;
    this.#render();
  }

  #sentence(day: AvailabilityDay): string {
    return `${formatDayDate(day.date)}: ${this.#levelLabel(day.level)}`;
  }

  /** The answer to the chosen day and the way to the inquiry, as one block. */
  #cardElement(): HTMLDivElement {
    const card = document.createElement('div');
    card.className = 'ak-card';
    const detail = document.createElement('div');
    detail.className = 'ak-result';
    detail.setAttribute('role', 'status');
    const nearby = document.createElement('div');
    nearby.className = 'ak-nearby';
    this.#card = card;
    this.#detail = detail;
    this.#nearby = nearby;
    const text = document.createElement('div');
    text.append(detail, nearby);
    card.append(text);
    const actions = this.#actions();
    if (actions) card.append(actions);
    this.#describe(undefined);
    return card;
  }

  #monthKeys(): string[] {
    return [
      ...new Set(
        (this.#snapshot?.days ?? []).map((day) => day.date.slice(0, 7)),
      ),
    ];
  }

  #renderMonth(): HTMLElement {
    const container = document.createElement('div');
    container.className = 'ak-month';
    const monthKeys = this.#monthKeys();
    const columns = Math.min(this.#columns, Math.max(1, monthKeys.length));
    const last = monthKeys.length - columns;
    // On one column a month that is almost over would hide the free days.
    const opening =
      columns === 1 &&
      last > 0 &&
      (this.#snapshot?.days ?? []).filter((day) =>
        day.date.startsWith(monthKeys[0]!),
      ).length < ALMOST_OVER_DAYS
        ? 1
        : 0;
    const index = Math.max(0, Math.min(this.#monthIndex ?? opening, last));
    const visible = monthKeys.slice(index, index + columns);
    const page = (to: number) => () => {
      this.#monthIndex = Math.max(0, Math.min(last, to));
      this.#render();
    };

    const months = document.createElement('div');
    months.className = 'ak-months';
    months.dataset.columns = String(columns);
    visible.forEach((key, position) => {
      const head = document.createElement('div');
      head.className = 'ak-month-head';
      const previous = this.#navButton(
        'ak-prev',
        columns > 1 ? 'Frühere Monate' : 'Voriger Monat',
        index > 0,
      );
      previous.addEventListener('click', page(index - columns));
      const next = this.#navButton(
        'ak-next',
        columns > 1 ? 'Spätere Monate' : 'Nächster Monat',
        index < last,
      );
      next.addEventListener('click', page(index + columns));
      const spacer = () => {
        const space = document.createElement('span');
        space.className = 'ak-nav-space';
        return space;
      };
      head.append(
        position === 0 ? previous : spacer(),
        this.#monthTitle(key, columns === 1 ? monthKeys : []),
        position === visible.length - 1 ? next : spacer(),
      );
      months.append(this.#monthBlock(key, head));
    });
    const first = months.querySelector<HTMLButtonElement>('.ak-day');
    if (first) first.tabIndex = 0;
    months.addEventListener('click', (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>(
        '.ak-day',
      );
      if (!button) return;
      months
        .querySelectorAll<HTMLButtonElement>('.ak-day')
        .forEach((day) => (day.tabIndex = day === button ? 0 : -1));
      this.#pick(button.dataset.date ?? '');
    });
    months.addEventListener('keydown', (event) =>
      this.#onGridKeydown(event, months),
    );
    // C032.1: the legend can be hidden or sit above the grid.
    const legend = this.#settings.legend.visible ? this.#legend(visible) : null;
    if (legend && this.#settings.legend.placement === 'above')
      container.append(legend);
    container.append(months);
    if (legend && this.#settings.legend.placement === 'below')
      container.append(legend);
    // The horizon ends here, the bookings do not.
    if (index === last && last > 0) {
      const later = document.createElement('p');
      later.className = 'ak-later';
      later.textContent =
        'Termin noch später? Gerne schon jetzt unverbindlich anfragen.';
      container.append(later);
    }
    return container;
  }

  /** The month's name; on one column it also jumps to any other month. */
  #monthTitle(monthKey: string, choices: string[]): HTMLElement {
    const title = document.createElement('div');
    title.className = 'ak-month-title';
    if (choices.length < 2) {
      title.textContent = formatMonth(monthKey);
      return title;
    }
    const select = document.createElement('select');
    select.className = 'ak-month-select';
    select.setAttribute('aria-label', 'Monat wählen');
    choices.forEach((key, index) => {
      const option = document.createElement('option');
      option.value = String(index);
      option.textContent = formatMonth(key);
      option.selected = key === monthKey;
      select.append(option);
    });
    select.addEventListener('change', () => {
      this.#monthIndex = Number(select.value);
      this.#render();
    });
    title.append(select);
    return title;
  }

  /** One whole month: days without a statement stay visible but quiet, so a
   * month that is almost over still looks like a month. */
  #monthBlock(monthKey: string, head: HTMLElement): HTMLElement {
    const block = document.createElement('div');
    block.className = 'ak-month-block';
    block.setAttribute('role', 'group');
    block.setAttribute('aria-label', formatMonth(monthKey));
    const weekdays = document.createElement('div');
    weekdays.className = 'ak-weekdays';
    weekdays.setAttribute('aria-hidden', 'true');
    for (const label of WEEKDAYS) {
      const cell = document.createElement('span');
      cell.className = 'ak-weekday';
      cell.textContent = label;
      weekdays.append(cell);
    }
    const grid = document.createElement('div');
    grid.className = 'ak-grid';
    const leading = dayOfWeekMondayFirst(`${monthKey}-01`);
    for (let blank = 0; blank < leading; blank++) {
      const cell = document.createElement('span');
      cell.className = 'ak-blank';
      grid.append(cell);
    }
    const known = new Map(
      (this.#snapshot?.days ?? []).map((day) => [day.date, day]),
    );
    for (let number = 1; number <= daysInMonth(monthKey); number++) {
      const day = known.get(`${monthKey}-${String(number).padStart(2, '0')}`);
      if (day) {
        grid.append(this.#dayButton(day));
        continue;
      }
      const cell = document.createElement('span');
      cell.className = 'ak-off';
      cell.setAttribute('aria-hidden', 'true');
      cell.textContent = String(number);
      grid.append(cell);
    }
    block.append(head, weekdays, grid);
    return block;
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

  #dayButton(day: AvailabilityDay): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ak-day';
    button.dataset.level = day.level;
    button.dataset.date = day.date;
    button.tabIndex = -1;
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

  /** Only what the visible months contain: an unused level explains nothing. */
  #legend(visible: readonly string[]): HTMLElement {
    const present = new Set(
      (this.#snapshot?.days ?? [])
        .filter((day) => visible.includes(day.date.slice(0, 7)))
        .map((day) => day.level),
    );
    const list = document.createElement('ul');
    list.className = 'ak-legend';
    for (const level of LEVELS) {
      if (!present.has(level)) continue;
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
    input.addEventListener('input', () => this.#pick(input.value));
    container.append(label, input);
    return container;
  }
}
