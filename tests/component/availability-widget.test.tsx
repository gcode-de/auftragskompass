import { afterEach, expect, test, vi } from 'vitest';
// C031.1: the embeddable availability calendar widget. Everything here is
// synthetic; importing the entry registers the custom element (WK-01).
import '../../apps/availability-widget/src/index.js';

type Level = 'available' | 'one_left' | 'on_request' | 'booked';
type Day = { date: string; freeUnits: number; level: Level };
type Snapshot = {
  generatedAt: string;
  timeZone: string;
  horizonDays: number;
  days: Day[];
};

// December 2026 and January 2027, cycling through all four levels (WK-05).
const CYCLE: Level[] = ['available', 'one_left', 'on_request', 'booked'];
function snapshot(): Snapshot {
  const days: Day[] = [];
  for (const [month, count] of [
    ['2026-12', 31],
    ['2027-01', 31],
  ] as const)
    for (let day = 1; day <= count; day++) {
      const level = CYCLE[(day - 1) % 4]!;
      days.push({
        date: `${month}-${String(day).padStart(2, '0')}`,
        freeUnits: level === 'available' ? 3 : level === 'one_left' ? 1 : 0,
        level,
      });
    }
  return {
    generatedAt: '2026-12-01T09:00:00.000Z',
    timeZone: 'Europe/Berlin',
    horizonDays: 62,
    days,
  };
}

const ENDPOINT = 'https://gateway.example.invalid/public/v1/availability';

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

function stubFetch(snapshotValue: Snapshot | 'error' = snapshot()) {
  const fetcher = vi.fn<typeof fetch>(async () =>
    snapshotValue === 'error'
      ? new Response('x', { status: 500 })
      : Response.json(snapshotValue),
  );
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

async function mount(attrs: Record<string, string> = {}): Promise<HTMLElement> {
  const element = document.createElement('ak-availability-calendar');
  for (const [key, value] of Object.entries(attrs))
    element.setAttribute(key, value);
  document.body.append(element);
  await vi.waitFor(() => {
    const state = element.shadowRoot?.querySelector('[data-state]');
    if (!state || state.getAttribute('data-state') === 'loading')
      throw new Error('widget not ready');
  });
  return element;
}

/** The month in view, whether its title is text or the month choice. */
function shownMonth(root: ShadowRoot): string {
  const select = root.querySelector<HTMLSelectElement>('.ak-month-select');
  return (
    select?.selectedOptions[0]?.textContent ??
    root.querySelector('.ak-month-title')!.textContent
  );
}

test('the month view shows every day with its level and a legend', async () => {
  stubFetch();
  const element = await mount({ 'data-endpoint': ENDPOINT });
  const root = element.shadowRoot!;
  // December 2026 has 31 days; leading blanks are not day buttons.
  const days = Array.from(root.querySelectorAll<HTMLButtonElement>('.ak-day'));
  expect(days).toHaveLength(31);
  expect(shownMonth(root)).toBe('Dezember 2026');
  // Day 1 cycles to "available" and names the date and the level.
  expect(days[0]!.getAttribute('aria-label')).toContain('1. Dezember 2026');
  expect(days[0]!.getAttribute('aria-label')).toContain('Mehrere Fotoboxen');
  // The legend names all four display levels (WK-05).
  const legend = root.querySelector('.ak-legend')!;
  for (const label of [
    'Mehrere Fotoboxen verfügbar',
    'Nur noch eine Fotobox verfügbar',
    'Auf Anfrage',
    'Keine Fotobox verfügbar',
  ])
    expect(legend.textContent).toContain(label);
});

test('the month view navigates to the next month inside the horizon', async () => {
  stubFetch();
  const element = await mount({ 'data-endpoint': ENDPOINT });
  const root = element.shadowRoot!;
  root.querySelector<HTMLButtonElement>('.ak-next')!.click();
  expect(shownMonth(root)).toBe('Januar 2027');
  expect(root.querySelectorAll('.ak-day')).toHaveLength(31);
  // The first month has no earlier month to show.
  root.querySelector<HTMLButtonElement>('.ak-prev')!.click();
  expect(shownMonth(root)).toBe('Dezember 2026');
});

test('a full year can be paged from the first to the last month', async () => {
  const days = Array.from({ length: 365 }, (_, index) => ({
    date: new Date(Date.UTC(2026, 11, 24 + index)).toISOString().slice(0, 10),
    freeUnits: 3,
    level: 'available' as const,
  }));
  stubFetch({ ...snapshot(), horizonDays: 365, days });
  const root = (await mount({ 'data-endpoint': ENDPOINT })).shadowRoot!;
  let shown = root.querySelectorAll('.ak-day').length,
    pages = 1;
  const next = () => root.querySelector<HTMLButtonElement>('.ak-next')!;
  while (!next().disabled) {
    next().click();
    shown += root.querySelectorAll('.ak-day').length;
    pages++;
  }
  expect([pages, shown]).toEqual([13, 365]);
  expect(shownMonth(root)).toBe('Dezember 2027');
});

test('arrow keys move the day focus within the month', async () => {
  stubFetch();
  const element = await mount({ 'data-endpoint': ENDPOINT });
  const root = element.shadowRoot!;
  const grid = root.querySelector('.ak-months')!;
  const days = Array.from(root.querySelectorAll<HTMLButtonElement>('.ak-day'));
  // Exactly one day starts in the tab order (roving tabindex).
  expect(days.filter((day) => day.tabIndex === 0)).toHaveLength(1);
  days[0]!.focus();
  grid.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
  );
  expect(days[1]!.tabIndex).toBe(0);
  expect(days[0]!.tabIndex).toBe(-1);
  grid.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
  );
  expect(days[8]!.tabIndex).toBe(0);
});

test('the compact mode answers a chosen date from the snapshot', async () => {
  stubFetch();
  const element = await mount({
    'data-endpoint': ENDPOINT,
    mode: 'compact',
  });
  const root = element.shadowRoot!;
  const input = root.querySelector<HTMLInputElement>('input[type="date"]')!;
  expect(input).toBeTruthy();
  // December 4, 2026 cycles to "booked".
  input.value = '2026-12-04';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  expect(root.querySelector('[role="status"]')!.textContent).toContain(
    'Keine Fotobox verfügbar',
  );
  // A day outside the snapshot says so instead of guessing.
  input.value = '2027-06-01';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  expect(root.querySelector('[role="status"]')!.textContent).toMatch(/keine/i);
});

test('the widget announces loading before the data arrives', async () => {
  stubFetch();
  const element = document.createElement('ak-availability-calendar');
  element.setAttribute('data-endpoint', ENDPOINT);
  document.body.append(element);
  expect(element.shadowRoot!.textContent).toContain('wird geladen');
  await vi.waitFor(() => {
    expect(
      element.shadowRoot!.querySelector('[data-state="ready"]'),
    ).toBeTruthy();
  });
});

test('a failed load offers a retry that recovers', async () => {
  let fail = true;
  const fetcher = vi.fn(async () =>
    fail ? new Response('x', { status: 500 }) : Response.json(snapshot()),
  );
  vi.stubGlobal('fetch', fetcher);
  const element = await mount({ 'data-endpoint': ENDPOINT });
  const root = element.shadowRoot!;
  expect(root.textContent).toContain('nicht geladen werden');
  fail = false;
  root.querySelector<HTMLButtonElement>('.ak-retry')!.click();
  await vi.waitFor(() => {
    expect(root.querySelector('[data-state="ready"]')).toBeTruthy();
  });
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(root.querySelectorAll('.ak-day')).toHaveLength(31);
});

test('the inquiry link appears only when configured', async () => {
  stubFetch();
  const without = await mount({ 'data-endpoint': ENDPOINT });
  expect(without.shadowRoot!.querySelector('.ak-inquiry')).toBeNull();
  const element = await mount({
    'data-endpoint': ENDPOINT,
    'inquiry-url': 'https://website.example.invalid/anfrage',
  });
  const link =
    element.shadowRoot!.querySelector<HTMLAnchorElement>('.ak-inquiry')!;
  expect(link.getAttribute('href')).toBe(
    'https://website.example.invalid/anfrage',
  );
  expect(link.textContent).toBe('Unverbindlich anfragen');
});

test('choosing a day says what it means and leads to its inquiry', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        ...snapshot(),
        widget: { inquiryUrl: 'https://website.example.invalid/?a=1#anfrage' },
      }),
    ),
  );
  const element = await mount({ 'data-endpoint': ENDPOINT });
  const root = element.shadowRoot!;
  const days = root.querySelectorAll<HTMLButtonElement>('.ak-day');
  const link = root.querySelector<HTMLAnchorElement>('.ak-inquiry')!;
  expect(link.getAttribute('href')).toBe(
    'https://website.example.invalid/?a=1#anfrage',
  );
  days[4]!.click();
  // WIDGET-02: words instead of the number, and the next step beside them.
  expect(
    Array.from(root.querySelectorAll('.ak-result p'), (p) => p.textContent),
  ).toEqual([
    'Samstag, 5. Dezember 2026',
    'Mehrere Fotoboxen verfügbar',
    'Jetzt unverbindlich anfragen und den Termin sichern.',
  ]);
  expect(link.textContent).toBe('Diesen Tag anfragen');
  // The inquiry form fills its date from this parameter (FORM-05c).
  expect(link.href).toBe(
    'https://website.example.invalid/?a=1&eventDate=2026-12-05#anfrage',
  );
  expect(days[4]!.getAttribute('aria-pressed')).toBe('true');
  expect(days[4]!.tabIndex).toBe(0);
  // A booked day still offers to ask.
  days[7]!.click();
  expect(root.querySelector('.ak-card-level')!.textContent).toBe(
    'Keine Fotobox verfügbar',
  );
  expect(root.querySelector('.ak-card-hint')!.textContent).toContain(
    'Sonderlösung',
  );
  expect(link.textContent).toBe('Sonderlösung anfragen');
  expect(root.querySelectorAll('[aria-pressed="true"]')).toHaveLength(1);
  // Paging on keeps the answer and its way to the inquiry.
  root.querySelector<HTMLButtonElement>('.ak-next')!.click();
  expect(root.querySelector('.ak-card-date')!.textContent).toBe(
    'Dienstag, 8. Dezember 2026',
  );
  expect(root.querySelector('.ak-inquiry')!.textContent).toBe(
    'Sonderlösung anfragen',
  );
});

test('WIDGET-02: a taken day points at free ones on the same weekday', async () => {
  const base = snapshot();
  stubFetch({
    ...base,
    days: base.days.map((day) =>
      ['2026-12-26', '2027-01-02'].includes(day.date)
        ? { ...day, freeUnits: 0, level: 'booked' }
        : { ...day, freeUnits: 2, level: 'available' },
    ),
  });
  const root = (await mount({ 'data-endpoint': ENDPOINT })).shadowRoot!;
  root.querySelector<HTMLButtonElement>('[data-date="2026-12-26"]')!.click();
  const near = root.querySelectorAll<HTMLButtonElement>('.ak-near');
  expect(
    Array.from(near, (button) => button.getAttribute('aria-label')),
  ).toEqual([
    'Sa., 12. Dez.: Mehrere Fotoboxen verfügbar',
    'Sa., 19. Dez.: Mehrere Fotoboxen verfügbar',
    'Sa., 9. Jan.: Mehrere Fotoboxen verfügbar',
  ]);
  // The suggestion turns to its month and answers there.
  near[2]!.click();
  expect(shownMonth(root)).toBe('Januar 2027');
  expect(root.activeElement?.getAttribute('data-date')).toBe('2027-01-09');
  expect(root.querySelector('.ak-card-date')!.textContent).toBe(
    'Samstag, 9. Januar 2027',
  );
  expect(root.querySelectorAll('.ak-near')).toHaveLength(0);
});

test('WIDGET-02: the legend only explains what the shown month contains', async () => {
  const base = snapshot();
  stubFetch({
    ...base,
    days: base.days.map((day) =>
      day.date === '2027-01-09'
        ? { ...day, freeUnits: 0, level: 'booked' }
        : { ...day, freeUnits: 2, level: 'available' },
    ),
  });
  const root = (await mount({ 'data-endpoint': ENDPOINT })).shadowRoot!;
  const legend = () =>
    Array.from(
      root.querySelectorAll('.ak-legend-item'),
      (item) => item.textContent,
    );
  expect(legend()).toEqual(['Mehrere Fotoboxen verfügbar']);
  root.querySelector<HTMLButtonElement>('.ak-next')!.click();
  expect(legend()).toEqual([
    'Mehrere Fotoboxen verfügbar',
    'Keine Fotobox verfügbar',
  ]);
});

test('WIDGET-02: wide pages show up to three months, whole and side by side', async () => {
  let width = 1100;
  let resized = () => {};
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(
    () => width,
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  try {
    const days = Array.from({ length: 126 }, (_, index) => ({
      date: new Date(Date.UTC(2026, 11, 29 + index)).toISOString().slice(0, 10),
      freeUnits: 2,
      level: 'available' as const,
    }));
    stubFetch({ ...snapshot(), days });
    const root = (await mount({ 'data-endpoint': ENDPOINT })).shadowRoot!;
    const titles = () =>
      Array.from(root.querySelectorAll('.ak-month-block'), (block) =>
        block.getAttribute('aria-label'),
      );
    expect(titles()).toEqual(['Dezember 2026', 'Januar 2027', 'Februar 2027']);
    // Three days left still make a whole month; the past cannot be chosen.
    const december = root.querySelector('.ak-month-block')!;
    expect(december.querySelectorAll('.ak-off')).toHaveLength(28);
    expect(december.querySelectorAll('button.ak-day')).toHaveLength(3);
    // The last page stays full and names the way for later dates.
    expect(root.querySelector('.ak-later')).toBeNull();
    root.querySelector<HTMLButtonElement>('.ak-next')!.click();
    expect(titles()).toEqual(['März 2027', 'April 2027', 'Mai 2027']);
    expect(root.querySelector('.ak-later')!.textContent).toContain('später');
    width = 360;
    resized();
    expect(titles()).toEqual(['März 2027']);
  } finally {
    vi.restoreAllMocks();
  }
});

test('WIDGET-02: a phone skips a month that is almost over and jumps to any other', async () => {
  const days = Array.from({ length: 200 }, (_, index) => ({
    date: new Date(Date.UTC(2026, 11, 29 + index)).toISOString().slice(0, 10),
    freeUnits: 2,
    level: 'available' as const,
  }));
  stubFetch({ ...snapshot(), days });
  const root = (await mount({ 'data-endpoint': ENDPOINT })).shadowRoot!;
  expect(shownMonth(root)).toBe('Januar 2027');
  const select = root.querySelector<HTMLSelectElement>('.ak-month-select')!;
  select.focus();
  select.value = '6';
  select.dispatchEvent(new Event('change'));
  expect(shownMonth(root)).toBe('Juni 2027');
  expect(root.activeElement?.className).toBe('ak-month-select');
  // December is still one step back; its end hands the focus on.
  for (let step = 0; step < 6; step++) {
    const previous = root.querySelector<HTMLButtonElement>('.ak-prev')!;
    previous.focus();
    previous.click();
  }
  expect(shownMonth(root)).toBe('Dezember 2026');
  expect(root.activeElement?.className).toContain('ak-next');
});

test('WIDGET-02: a day explains itself on hover and goes quiet on Escape', async () => {
  stubFetch();
  const root = (await mount({ 'data-endpoint': ENDPOINT })).shadowRoot!;
  const tip = root.querySelector<HTMLElement>('.ak-tip')!;
  const day = root.querySelectorAll<HTMLButtonElement>('.ak-day')[1]!;
  const over = (pointerType: string) => {
    const event = new Event('pointerover', { bubbles: true });
    Object.assign(event, { pointerType });
    day.dispatchEvent(event);
  };
  expect(tip.hidden).toBe(true);
  // A finger gets the answer below instead of a bubble under itself.
  over('touch');
  expect(tip.hidden).toBe(true);
  over('mouse');
  expect(tip.hidden).toBe(false);
  expect(tip.textContent).toContain('2. Dez');
  expect(tip.textContent).toContain('Nur noch eine Fotobox verfügbar');
  day.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
  );
  expect(tip.hidden).toBe(true);
  over('mouse');
  day.click();
  expect(tip.hidden).toBe(true);
});

test('WIDGET-02: configuring hands the day to the form first', async () => {
  const steps: Array<Record<string, unknown>> = [];
  vi.stubGlobal('dataLayer', steps);
  const configurator = document.createElement('section');
  configurator.id = 'konfigurator';
  configurator.scrollIntoView = vi.fn();
  const form = document.createElement('div');
  form.dataset.akInquiryForm = 'fictional-form';
  const received: unknown[] = [];
  form.addEventListener('ak-inquiry-date', (event) =>
    received.push((event as CustomEvent).detail),
  );
  document.body.append(configurator, form);
  stubFetch();
  const root = (await mount({ 'data-endpoint': ENDPOINT })).shadowRoot!;
  root.querySelector<HTMLButtonElement>('.ak-day')!.click();
  root.querySelector<HTMLAnchorElement>('.ak-configure')!.click();
  expect(configurator.scrollIntoView).toHaveBeenCalledTimes(1);
  expect(received).toEqual([{ date: '2026-12-01' }]);
  // The website can measure the steps; the day itself stays out of it.
  expect(steps.map((step) => [step.event, step.verfuegbarkeit])).toEqual([
    ['verfuegbarkeit_tag_gewaehlt', 'available'],
    ['verfuegbarkeit_konfigurator', 'available'],
  ]);
  expect(JSON.stringify(steps)).not.toContain('2026-12');
});

test('WIDGET-02: the configurator button needs somewhere to go', async () => {
  stubFetch();
  const none = await mount({ 'data-endpoint': ENDPOINT });
  expect(none.shadowRoot!.querySelector('.ak-configure')).toBeNull();
  for (const [configuratorUrl, href] of [
    ['https://website.example.invalid/#konfigurator', true],
    ['javascript:alert(1)', false],
    ['', false],
  ] as const) {
    const element = await mount({
      'data-endpoint': ENDPOINT,
      'data-settings': JSON.stringify({ configuratorUrl }),
    });
    expect(
      element
        .shadowRoot!.querySelector('.ak-configure')
        ?.getAttribute('href') ?? '',
    ).toBe(href ? configuratorUrl : '');
  }
});

test('WIDGET-02: the calendar is light unless told otherwise', async () => {
  stubFetch();
  const theme = async (attributes: Record<string, string>) =>
    (
      await mount({ 'data-endpoint': ENDPOINT, ...attributes })
    ).shadowRoot!.querySelector<HTMLElement>('.ak-widget')!.dataset.theme;
  expect(await theme({})).toBe('light');
  expect(await theme({ 'data-settings': '{"theme":"auto"}' })).toBe('auto');
  expect(await theme({ 'data-settings': '{"theme":"neon"}' })).toBe('light');
  expect(await theme({ theme: 'dark' })).toBe('dark');
});

test('WIDGET-02: the button text stays readable on any button colour', async () => {
  stubFetch();
  const ink = async (accent: string) =>
    (
      await mount({
        'data-endpoint': ENDPOINT,
        'data-settings': JSON.stringify({ style: { accent } }),
      })
    )
      .shadowRoot!.querySelector<HTMLElement>('.ak-widget')!
      .style.getPropertyValue('--ak-on-accent');
  expect(await ink('#dc1200')).toBe('#ffffff');
  expect(await ink('#ffe066')).toBe('#111318');
  expect(await ink('')).toBe('');
});

// AVAIL-08: one embed code for every page that also has an inquiry form.
test('a form on the same page takes the chosen day, also when it comes later', async () => {
  stubFetch();
  const element = await mount({ 'data-endpoint': ENDPOINT });
  const root = element.shadowRoot!;
  expect(root.querySelector('.ak-inquiry')).toBeNull();
  const above = document.createElement('div'),
    below = document.createElement('div');
  above.dataset.akInquiryForm = below.dataset.akInquiryForm = 'fictional-form';
  below.tabIndex = -1;
  below.scrollIntoView = vi.fn();
  const received: unknown[] = [];
  below.addEventListener('ak-inquiry-date', (event) =>
    received.push((event as CustomEvent).detail),
  );
  element.before(above);
  element.after(below);
  document.dispatchEvent(new CustomEvent('ak-inquiry-form'));
  const link = () => root.querySelector<HTMLAnchorElement>('.ak-inquiry')!;
  // Without a day it only leads there.
  link().click();
  expect(below.scrollIntoView).toHaveBeenCalledTimes(1);
  expect(received).toEqual([]);
  const day = root.querySelector<HTMLButtonElement>('.ak-day')!;
  day.click();
  link().click();
  expect(received).toEqual([{ date: day.dataset.date }]);
  expect(document.activeElement).toBe(below);
  above.remove();
  below.remove();
});

test('an unsafe inquiry address from the gateway shows no link', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        ...snapshot(),
        widget: { inquiryUrl: 'javascript:alert(1)' },
      }),
    ),
  );
  const element = await mount({ 'data-endpoint': ENDPOINT });
  const root = element.shadowRoot!;
  root.querySelector<HTMLButtonElement>('.ak-day')!.click();
  expect(root.querySelector('.ak-result')!.textContent).toContain(
    'Mehrere Fotoboxen',
  );
  expect(root.querySelector('.ak-inquiry')).toBeNull();
});

test('new data keeps the chosen day and the keyboard focus', async () => {
  vi.useFakeTimers();
  try {
    let next = snapshot();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(next)),
    );
    const element = document.createElement('ak-availability-calendar');
    element.setAttribute('data-endpoint', ENDPOINT);
    document.body.append(element);
    await vi.advanceTimersByTimeAsync(0);
    const root = element.shadowRoot!;
    const day = () =>
      root.querySelector<HTMLButtonElement>('[data-date="2026-12-05"]')!;
    day().focus();
    day().click();
    next = {
      ...next,
      generatedAt: '2026-12-01T10:00:00.000Z',
      days: next.days.map((item) =>
        item.date === '2026-12-05'
          ? { ...item, freeUnits: 0, level: 'booked' }
          : item,
      ),
    };
    await vi.advanceTimersByTimeAsync(30_000);
    expect(root.querySelector('.ak-result')!.textContent).toContain(
      'Keine Fotobox verfügbar',
    );
    expect(root.activeElement).toBe(day());
  } finally {
    vi.useRealTimers();
  }
});

test('switching the mode re-renders the widget', async () => {
  stubFetch();
  const element = await mount({ 'data-endpoint': ENDPOINT });
  expect(element.shadowRoot!.querySelector('.ak-month')).toBeTruthy();
  element.setAttribute('mode', 'compact');
  expect(element.shadowRoot!.querySelector('input[type="date"]')).toBeTruthy();
});

test('changing the endpoint reloads the snapshot', async () => {
  const fetcher = stubFetch();
  const element = await mount({ 'data-endpoint': ENDPOINT });
  expect(fetcher).toHaveBeenCalledTimes(1);
  element.setAttribute('data-endpoint', ENDPOINT + '?v=2');
  await vi.waitFor(() => {
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

test('the theme attribute is handled by CSS without a re-render', async () => {
  stubFetch();
  const element = await mount({ 'data-endpoint': ENDPOINT });
  const title = element.shadowRoot!.querySelector('.ak-month-title')!;
  element.setAttribute('theme', 'dark');
  expect(element.getAttribute('theme')).toBe('dark');
  expect(element.shadowRoot!.querySelector('.ak-month-title')).toBe(title);
});

test('the widget without an endpoint explains that no data is available', () => {
  stubFetch();
  const element = document.createElement('ak-availability-calendar');
  document.body.append(element);
  expect(element.shadowRoot!.textContent).toContain(
    'Keine Verfügbarkeitsdaten',
  );
});

// C032.1: the configurable branding and labels via the data-settings
// attribute. Everything stays synthetic.
const SETTINGS = {
  mode: 'month',
  design: 'tiles',
  arrows: { shape: 'chevron', frame: 'none' },
  levels: {
    available: { label: 'Frei', color: '#166534' },
    one_left: { label: 'Kaum noch frei', color: '#b45309' },
    on_request: { label: 'Auf Anfragen', color: '#1d5191' },
    booked: { label: 'Voll', color: '#b3261e' },
  },
  legend: { visible: true, placement: 'below' },
  style: {
    background: '#ffffff',
    ink: '#191e28',
    surface: '#eef1f5',
    border: '#dce1e8',
    fontFamily: '',
    fontSize: 15,
    radius: 10,
    padding: 14,
  },
};

test('the data-settings attribute applies the level labels and colours', async () => {
  stubFetch();
  const element = await mount({
    'data-endpoint': ENDPOINT,
    'data-settings': JSON.stringify(SETTINGS),
  });
  const root = element.shadowRoot!;
  // The custom labels replace the built-in ones in the legend (WK-05).
  const legend = root.querySelector('.ak-legend')!;
  expect(legend.textContent).toContain('Frei');
  expect(legend.textContent).toContain('Voll');
  expect(legend.textContent).not.toContain('Mehrere Fotoboxen');
  // The day's accessible name uses the configured label too.
  expect(root.querySelector('.ak-day')!.getAttribute('aria-label')).toContain(
    'Frei',
  );
  // The configured colours become custom properties on the widget.
  const widget = root.querySelector<HTMLElement>('.ak-widget')!;
  expect(widget.style.getPropertyValue('--ak-available')).toBe('#166534');
  expect(widget.style.getPropertyValue('--ak-booked')).toBe('#b3261e');
});

test('the settings served by the gateway apply without any attribute', async () => {
  vi.useFakeTimers();
  try {
    let widget: unknown = SETTINGS;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ ...snapshot(), widget })),
    );
    const element = document.createElement('ak-availability-calendar');
    element.setAttribute('data-endpoint', ENDPOINT);
    document.body.append(element);
    await vi.advanceTimersByTimeAsync(0);
    const root = element.shadowRoot!;
    expect(root.querySelector('.ak-legend')!.textContent).toContain('Voll');
    expect(
      root
        .querySelector<HTMLElement>('.ak-widget')!
        .style.getPropertyValue('--ak-booked'),
    ).toBe('#b3261e');
    // A change in the app shows with the next pull, on an open page too.
    widget = { ...SETTINGS, mode: 'compact', levels: {} };
    await vi.advanceTimersByTimeAsync(30_000);
    expect(root.querySelector('input[type="date"]')).toBeTruthy();
    expect(
      root
        .querySelector<HTMLElement>('.ak-widget')!
        .style.getPropertyValue('--ak-booked'),
    ).toBe('');
    // A single embed can still override them.
    element.setAttribute('data-settings', JSON.stringify(SETTINGS));
    expect(root.querySelector('.ak-month')).toBeTruthy();
  } finally {
    vi.useRealTimers();
  }
});

test('the data-settings attribute chooses the presentation variant', async () => {
  stubFetch();
  const compact = await mount({
    'data-endpoint': ENDPOINT,
    'data-settings': JSON.stringify({ ...SETTINGS, mode: 'compact' }),
  });
  expect(compact.shadowRoot!.querySelector('input[type="date"]')).toBeTruthy();
  // An explicit mode attribute still wins over the settings.
  const both = await mount({
    'data-endpoint': ENDPOINT,
    mode: 'month',
    'data-settings': JSON.stringify({ ...SETTINGS, mode: 'compact' }),
  });
  expect(both.shadowRoot!.querySelector('.ak-month')).toBeTruthy();
});

test('the data-settings attribute configures arrows, days and the legend', async () => {
  stubFetch();
  const styled = await mount({
    'data-endpoint': ENDPOINT,
    'data-settings': JSON.stringify({
      ...SETTINGS,
      design: 'solid',
      arrows: { shape: 'arrow', frame: 'box' },
      // A document from before DESIGN-104 may still carry these.
      navigation: 'none',
      size: 'large',
    }),
  });
  const root = styled.shadowRoot!;
  expect(root.querySelector('.ak-prev svg')!.getAttribute('data-shape')).toBe(
    'arrow',
  );
  expect(root.querySelector('.ak-next')).toBeTruthy();
  expect(root.querySelector<HTMLElement>('.ak-widget')!.dataset).toMatchObject({
    design: 'solid',
    arrows: 'box',
  });
  // The legend can be hidden or moved above the grid.
  const hidden = await mount({
    'data-endpoint': ENDPOINT,
    'data-settings': JSON.stringify({
      ...SETTINGS,
      legend: { visible: false, placement: 'below' },
    }),
  });
  expect(hidden.shadowRoot!.querySelector('.ak-legend')).toBeNull();
  const above = await mount({
    'data-endpoint': ENDPOINT,
    'data-settings': JSON.stringify({
      ...SETTINGS,
      legend: { visible: true, placement: 'above' },
    }),
  });
  const month = above.shadowRoot!.querySelector('.ak-month')!;
  const order = Array.from(month.children).map((child) => child.className);
  expect(order.indexOf('ak-legend')).toBeLessThan(order.indexOf('ak-months'));
});

test('the data-settings attribute applies the base style', async () => {
  stubFetch();
  const element = await mount({
    'data-endpoint': ENDPOINT,
    'data-settings': JSON.stringify({
      ...SETTINGS,
      style: {
        ...SETTINGS.style,
        radius: 20,
        padding: 24,
        fontSize: 17,
        background: '#f0f0f0',
      },
    }),
  });
  const widget = element.shadowRoot!.querySelector<HTMLElement>('.ak-widget')!;
  expect(widget.style.getPropertyValue('--ak-radius')).toBe('20px');
  expect(widget.style.getPropertyValue('--ak-padding')).toBe('24px');
  expect(widget.style.getPropertyValue('--ak-font-size')).toBe('17px');
  expect(widget.style.getPropertyValue('--ak-bg')).toBe('#f0f0f0');
});

test('invalid data-settings fall back to the built-in defaults', async () => {
  stubFetch();
  const element = await mount({
    'data-endpoint': ENDPOINT,
    'data-settings': '{"levels":{"available":{"label":123}}}',
  });
  const root = element.shadowRoot!;
  // The built-in labels and the month view survive a malformed settings blob.
  expect(root.querySelector('.ak-legend')!.textContent).toContain(
    'Mehrere Fotoboxen',
  );
  expect(root.querySelector('.ak-month')).toBeTruthy();
  // An empty colour keeps the theme, so no colour property is set.
  expect(
    root
      .querySelector<HTMLElement>('.ak-widget')!
      .style.getPropertyValue('--ak-available'),
  ).toBe('');
});

test('the embed key travels with every request beside other parameters', async () => {
  const fetcher = stubFetch();
  await mount({
    'data-endpoint': ENDPOINT + '?v=2',
    'data-embed-key': 'akw_0123456789abcdef',
  });
  expect(fetcher).toHaveBeenCalledWith(
    ENDPOINT + '?v=2&key=akw_0123456789abcdef',
    expect.anything(),
  );
});

// C036.1: safe degradation while availability is stale (WK-16, NF-19). The
// widget pulls on a timer inside the 60 second window, marks the shown stand
// as possibly stale once refreshes miss it, and never rolls the version back.

test('refreshes the snapshot on a timer inside the 60 second window', async () => {
  vi.useFakeTimers();
  try {
    const fetcher = stubFetch();
    const element = document.createElement('ak-availability-calendar');
    element.setAttribute('data-endpoint', ENDPOINT);
    document.body.append(element);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).toHaveBeenCalledTimes(1);
    // NF-19: the periodic pull keeps the public stand inside the minute.
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetcher).toHaveBeenCalledTimes(3);
  } finally {
    vi.useRealTimers();
  }
});

test('marks the shown stand as possibly stale once refreshes miss it', async () => {
  vi.useFakeTimers();
  try {
    const fetcher = stubFetch();
    const element = document.createElement('ak-availability-calendar');
    element.setAttribute('data-endpoint', ENDPOINT);
    element.setAttribute(
      'inquiry-url',
      'https://website.example.invalid/anfrage',
    );
    document.body.append(element);
    await vi.advanceTimersByTimeAsync(0);
    const root = element.shadowRoot!;
    expect(root.querySelector('.ak-stale')).toBeNull();
    // The gateway goes dark; the widget keeps the last stand on screen.
    fetcher.mockImplementation(async () => new Response('x', { status: 500 }));
    await vi.advanceTimersByTimeAsync(30_000);
    // Inside the 60 second window the stand stays unmarked.
    expect(root.querySelector('.ak-stale')).toBeNull();
    expect(root.querySelectorAll('.ak-day')).toHaveLength(31);
    await vi.advanceTimersByTimeAsync(30_000);
    // WK-16: the stand is marked as possibly stale and the inquiry stays as
    // the understandable alternative - no firm promise from a dark gateway.
    expect(root.querySelector('.ak-stale')!.textContent).toContain(
      'möglicherweise veraltet',
    );
    expect(root.querySelector('[data-state]')!.getAttribute('data-stale')).toBe(
      'true',
    );
    expect(root.querySelector('.ak-inquiry')).not.toBeNull();
    expect(root.querySelectorAll('.ak-day')).toHaveLength(31);
  } finally {
    vi.useRealTimers();
  }
});

test('marks the stand when the gateway answers but the core is silent', async () => {
  vi.useFakeTimers();
  try {
    let ageSeconds = 90;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ ...snapshot(), ageSeconds })),
    );
    const element = document.createElement('ak-availability-calendar');
    element.setAttribute('data-endpoint', ENDPOINT);
    document.body.append(element);
    await vi.advanceTimersByTimeAsync(0);
    const root = element.shadowRoot!;
    expect(root.querySelector('.ak-stale')).toBeNull();
    ageSeconds = 20 * 3600;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(root.querySelector('.ak-stale')).not.toBeNull();
    expect(root.querySelectorAll('.ak-day')).toHaveLength(31);
    // Once the core is back, the mark goes without a reload.
    ageSeconds = 5;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(root.querySelector('.ak-stale')).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

test('a confirmation of the same days keeps the keyboard focus', async () => {
  vi.useFakeTimers();
  try {
    let minute = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          ...snapshot(),
          generatedAt: `2026-12-01T09:0${minute++}:00.000Z`,
        }),
      ),
    );
    const element = document.createElement('ak-availability-calendar');
    element.setAttribute('data-endpoint', ENDPOINT);
    document.body.append(element);
    await vi.advanceTimersByTimeAsync(0);
    const root = element.shadowRoot!;
    const day = root.querySelector<HTMLButtonElement>('.ak-day')!;
    day.focus();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(root.activeElement).toBe(day);
  } finally {
    vi.useRealTimers();
  }
});

test('refuses a late snapshot that rolls the version back and adopts a newer one', async () => {
  vi.useFakeTimers();
  try {
    const current = snapshot(); // December 2026, generated 2026-12-01
    // The late answer is older in generation time and shows November only.
    const late: Snapshot = {
      ...current,
      generatedAt: '2026-11-01T09:00:00.000Z',
      days: Array.from({ length: 30 }, (_, index) => ({
        date: `2026-11-${String(index + 1).padStart(2, '0')}`,
        freeUnits: 0,
        level: 'booked' as Level,
      })),
    };
    // The fresh answer keeps December but books the first day.
    const fresh: Snapshot = {
      ...current,
      generatedAt: '2026-12-02T09:00:00.000Z',
      days: current.days.map((day, index) =>
        index === 0 ? { ...day, level: 'booked' as Level, freeUnits: 0 } : day,
      ),
    };
    let call = 0;
    const responses = [current, late, fresh];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(responses[call++] ?? fresh)),
    );
    const element = document.createElement('ak-availability-calendar');
    element.setAttribute('data-endpoint', ENDPOINT);
    document.body.append(element);
    await vi.advanceTimersByTimeAsync(0);
    const root = element.shadowRoot!;
    expect(shownMonth(root)).toBe('Dezember 2026');
    // A late answer with an older generation time is refused (C036.1).
    element.setAttribute('data-endpoint', `${ENDPOINT}?late=1`);
    await vi.advanceTimersByTimeAsync(0);
    expect(shownMonth(root)).toBe('Dezember 2026');
    expect(root.querySelectorAll('.ak-day')).toHaveLength(31);
    // An answer with a newer generation time is adopted.
    element.setAttribute('data-endpoint', `${ENDPOINT}?fresh=1`);
    await vi.advanceTimersByTimeAsync(0);
    expect(
      root
        .querySelector<HTMLButtonElement>('.ak-day')!
        .getAttribute('aria-label'),
    ).toContain('Keine Fotobox verfügbar');
    expect(shownMonth(root)).toBe('Dezember 2026');
  } finally {
    vi.useRealTimers();
  }
});
