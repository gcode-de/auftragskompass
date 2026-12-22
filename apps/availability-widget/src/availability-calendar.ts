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
  LEVEL_LABELS,
  LEVELS,
  parseSnapshot,
  type AvailabilityDay,
  type AvailabilitySnapshot,
} from './snapshot.js';
import { WIDGET_STYLES } from './styles.js';

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as const;
const ARROW_DELTAS: Record<string, number> = {
  ArrowRight: 1,
  ArrowLeft: -1,
  ArrowDown: 7,
  ArrowUp: -7,
};

type Status = 'idle' | 'loading' | 'ready' | 'error';

let instances = 0;

export class AvailabilityCalendar extends HTMLElement {
  static observedAttributes = ['data-endpoint', 'mode', 'inquiry-url', 'theme'];

  #snapshot: AvailabilitySnapshot | null = null;
  #status: Status = 'idle';
  #monthIndex = 0;
  #compactDate = '';
  #widget: HTMLDivElement | null = null;
  #dateId = `ak-date-${(instances += 1)}`;

  connectedCallback(): void {
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this.#renderShell();
    void this.#load();
  }

  attributeChangedCallback(name: string): void {
    if (!this.isConnected || !this.shadowRoot) return;
    if (name === 'data-endpoint') void this.#load();
    // The theme is pure CSS (:host([theme=...])); the others need a re-render.
    else if (name !== 'theme') this.#render();
  }

  async #load(): Promise<void> {
    const endpoint = this.getAttribute('data-endpoint') ?? '';
    if (!endpoint) {
      this.#status = 'idle';
      this.#render();
      return;
    }
    this.#status = 'loading';
    this.#render();
    try {
      const response = await fetch(endpoint, {
        headers: { accept: 'application/json' },
      });
      if (!response.ok) throw new Error('load');
      const snapshot = parseSnapshot(await response.json());
      if (!snapshot) throw new Error('shape');
      this.#snapshot = snapshot;
      this.#monthIndex = 0;
      this.#status = 'ready';
    } catch {
      this.#status = 'error';
    }
    this.#render();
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
    widget.setAttribute('data-state', this.#status);
    widget.setAttribute(
      'aria-busy',
      this.#status === 'loading' ? 'true' : 'false',
    );
    widget.replaceChildren();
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
      return;
    }
    if (this.#status === 'idle' || !this.#snapshot) {
      widget.append(this.#statusLine('Keine Verfügbarkeitsdaten vorhanden.'));
      return;
    }
    widget.append(
      this.getAttribute('mode') === 'compact'
        ? this.#renderCompact()
        : this.#renderMonth(),
    );
    const inquiry = this.#inquiryLink();
    if (inquiry) widget.append(inquiry);
  }

  #statusLine(text: string, error = false): HTMLParagraphElement {
    const line = document.createElement('p');
    line.className = error ? 'ak-status ak-error' : 'ak-status';
    line.setAttribute('role', 'status');
    line.textContent = text;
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

  #inquiryLink(): HTMLAnchorElement | null {
    const url = this.getAttribute('inquiry-url');
    if (!url) return null;
    const link = document.createElement('a');
    link.className = 'ak-inquiry';
    link.textContent = 'Anfrage stellen';
    link.href = url;
    return link;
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
    const previous = this.#navButton(
      'ak-prev',
      'Voriger Monat',
      '‹',
      index > 0,
    );
    previous.addEventListener('click', () => {
      this.#monthIndex = Math.max(0, this.#monthIndex - 1);
      this.#render();
    });
    const title = document.createElement('div');
    title.className = 'ak-month-title';
    title.textContent = formatMonth(monthKey);
    const next = this.#navButton(
      'ak-next',
      'Nächster Monat',
      '›',
      index < monthKeys.length - 1,
    );
    next.addEventListener('click', () => {
      this.#monthIndex = Math.min(monthKeys.length - 1, this.#monthIndex + 1);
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
    grid.addEventListener('keydown', (event) =>
      this.#onGridKeydown(event, grid),
    );
    container.append(grid);
    container.append(this.#legend());
    return container;
  }

  #navButton(
    className: string,
    label: string,
    glyph: string,
    enabled: boolean,
  ): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `ak-nav ${className}`;
    button.setAttribute('aria-label', label);
    button.textContent = glyph;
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
    const free = day.freeUnits > 0 ? `, ${day.freeUnits} Fotoboxen frei` : '';
    button.setAttribute(
      'aria-label',
      `${formatDayDate(day.date)}: ${LEVEL_LABELS[day.level]}${free}`,
    );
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
      label.textContent = LEVEL_LABELS[level];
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
    if (this.#compactDate) input.value = this.#compactDate;
    const result = document.createElement('p');
    result.className = 'ak-result';
    result.setAttribute('role', 'status');
    result.textContent = 'Wähle ein Datum, um die Verfügbarkeit zu prüfen.';
    input.addEventListener('input', () => {
      this.#compactDate = input.value;
      this.#updateCompactResult(result, input.value);
    });
    container.append(label, input, result);
    return container;
  }

  #updateCompactResult(result: HTMLElement, value: string): void {
    const day = this.#snapshot?.days.find(
      (candidate) => candidate.date === value,
    );
    result.replaceChildren();
    if (!day) {
      result.removeAttribute('data-level');
      result.textContent = 'Für diesen Tag liegt keine Angabe vor.';
      return;
    }
    result.dataset.level = day.level;
    const free = day.freeUnits > 0 ? ` – ${day.freeUnits} Fotoboxen frei` : '';
    result.textContent = `${LEVEL_LABELS[day.level]}${free}`;
  }
}
