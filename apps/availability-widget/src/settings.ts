// C032.1: the widget's configurable branding and labels (Lastenheft 6.21,
// WK-02, WK-05, WK-13). The settings arrive from the availability endpoint
// (AVAIL-02) or, for a single embed, as the data-settings attribute; the
// bundle itself never needs a rebuild for a change. Every field is validated
// and falls back to the built-in default, so a malformed blob cannot distort
// the calendar. Empty colours keep the widget's theme colours.
import { LEVEL_LABELS, LEVELS, type AvailabilityLevel } from './snapshot.js';

export type WidgetSettings = {
  /** Presentation variant (WK-13): month calendar or compact date check. */
  mode: 'month' | 'compact';
  /** WIDGET-02: most websites have no dark mode, so light is the default;
   *  `auto` follows the visitor's device. */
  theme: 'light' | 'dark' | 'auto';
  /** How the days show their level: framed tiles, full areas or a dot. */
  design: 'tiles' | 'solid' | 'dots';
  /** DESIGN-104: both arrows always show; only their look is a choice. */
  arrows: {
    shape: 'chevron' | 'arrow' | 'triangle';
    frame: 'none' | 'box' | 'circle';
  };
  /** Label and colour of each display level (WK-05). */
  levels: Record<AvailabilityLevel, { label: string; color: string }>;
  /** Legend design: whether it shows and where it sits. */
  legend: { visible: boolean; placement: 'above' | 'below' };
  /** Base look (WK-02): colours, font, spacing and rounding. */
  style: {
    background: string;
    ink: string;
    surface: string;
    border: string;
    /** Buttons that lead to the inquiry; empty = the built-in blue. */
    accent: string;
    /** Second colour of the inquiry button: a slanted gradient. */
    accentTo: string;
    /** The configurator button; empty = the calendar's background. */
    secondary: string;
    buttonRadius: number;
    /** The line around the whole calendar. */
    frame: boolean;
    fontFamily: string;
    fontSize: number;
    radius: number;
    padding: number;
  };
  /** AVAIL-06: where the inquiry form lives when the calendar's own page has
   *  none; empty shows no link there. */
  inquiryUrl: string;
  /** WIDGET-02: where the photo box can be configured: an anchor on the page
   *  (#konfigurator) or an https address; empty shows no such button. */
  configuratorUrl: string;
};

/** The built-in look: the month calendar with the default labels (WK-05). */
export const DEFAULT_WIDGET_SETTINGS: WidgetSettings = {
  mode: 'month',
  theme: 'light',
  design: 'tiles',
  arrows: { shape: 'chevron', frame: 'none' },
  levels: {
    available: { label: LEVEL_LABELS.available, color: '' },
    one_left: { label: LEVEL_LABELS.one_left, color: '' },
    on_request: { label: LEVEL_LABELS.on_request, color: '' },
    booked: { label: LEVEL_LABELS.booked, color: '' },
  },
  legend: { visible: true, placement: 'below' },
  style: {
    background: '',
    ink: '',
    surface: '',
    border: '',
    accent: '',
    accentTo: '',
    secondary: '',
    buttonRadius: 10,
    frame: true,
    fontFamily: '',
    fontSize: 15,
    radius: 10,
    padding: 14,
  },
  inquiryUrl: '',
  configuratorUrl: '#konfigurator',
};

const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const FONT_PATTERN = /^[A-Za-z0-9 ,'"-]*$/;

function pick<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}
function label(value: unknown, fallback: string): string {
  // Plain text only - no HTML tags, no newlines (WK-02 rejection).
  return typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 60 &&
    !/[<>\n\r]/.test(value)
    ? value
    : fallback;
}
function color(value: unknown): string {
  return typeof value === 'string' && COLOR_PATTERN.test(value) ? value : '';
}
function font(value: unknown): string {
  return typeof value === 'string' &&
    value.length <= 200 &&
    FONT_PATTERN.test(value)
    ? value
    : '';
}
function pixels(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
    ? value
    : fallback;
}
function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}
function object(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};
}

/** Validates the settings blob field by field; anything odd falls back. */
export function parseWidgetSettings(value: unknown): WidgetSettings {
  const source = object(value);
  const levels = object(source.levels);
  const arrows = object(source.arrows);
  const legend = object(source.legend);
  const style = object(source.style);
  const level = (name: AvailabilityLevel) => {
    const entry = object(levels[name]);
    return {
      label: label(entry.label, LEVEL_LABELS[name]),
      color: color(entry.color),
    };
  };
  return {
    mode: pick(source.mode, ['month', 'compact'] as const, 'month'),
    theme: pick(source.theme, ['light', 'dark', 'auto'] as const, 'light'),
    design: pick(source.design, ['tiles', 'solid', 'dots'] as const, 'tiles'),
    arrows: {
      shape: pick(
        arrows.shape,
        ['chevron', 'arrow', 'triangle'] as const,
        'chevron',
      ),
      frame: pick(arrows.frame, ['none', 'box', 'circle'] as const, 'none'),
    },
    levels: {
      available: level('available'),
      one_left: level('one_left'),
      on_request: level('on_request'),
      booked: level('booked'),
    },
    legend: {
      visible: flag(legend.visible, true),
      placement: pick(legend.placement, ['above', 'below'] as const, 'below'),
    },
    style: {
      background: color(style.background),
      ink: color(style.ink),
      surface: color(style.surface),
      border: color(style.border),
      accent: color(style.accent),
      accentTo: color(style.accentTo),
      secondary: color(style.secondary),
      buttonRadius: pixels(style.buttonRadius, 0, 40, 10),
      frame: flag(style.frame, true),
      fontFamily: font(style.fontFamily),
      fontSize: pixels(style.fontSize, 12, 24, 15),
      radius: pixels(style.radius, 0, 40, 10),
      padding: pixels(style.padding, 0, 64, 14),
    },
    inquiryUrl:
      typeof source.inquiryUrl === 'string' &&
      /^https:\/\/[^\s<>"']+$/.test(source.inquiryUrl)
        ? source.inquiryUrl
        : '',
    configuratorUrl:
      typeof source.configuratorUrl !== 'string'
        ? DEFAULT_WIDGET_SETTINGS.configuratorUrl
        : /^(#[A-Za-z][\w-]*|https:\/\/[^\s<>"']+)$/.test(
              source.configuratorUrl,
            )
          ? source.configuratorUrl
          : '',
  };
}

/** Relative luminance of a hex colour (WCAG 2). */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const part = parseInt(hex.slice(at, at + 2), 16) / 255;
    return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Light or dark text, whichever reads better on every given colour. */
export function readableOn(...colors: string[]): '#ffffff' | '#111318' {
  const levels = colors.map(luminance);
  const onWhite = Math.min(...levels.map((level) => 1.05 / (level + 0.05)));
  const onDark = Math.min(...levels.map((level) => (level + 0.05) / 0.0565));
  return onWhite >= onDark ? '#ffffff' : '#111318';
}

/** The custom properties a settings blob contributes to the widget. */
export function styleProperties(
  settings: WidgetSettings,
): Record<string, string> {
  const vars: Record<string, string> = {
    '--ak-radius': settings.style.radius + 'px',
    '--ak-padding': settings.style.padding + 'px',
    '--ak-button-radius': settings.style.buttonRadius + 'px',
    '--ak-font-size': settings.style.fontSize + 'px',
  };
  // Empty values keep the theme tokens from the stylesheet.
  if (settings.style.background) vars['--ak-bg'] = settings.style.background;
  if (settings.style.ink) vars['--ak-ink'] = settings.style.ink;
  if (settings.style.surface) vars['--ak-surface'] = settings.style.surface;
  if (settings.style.border) vars['--ak-border'] = settings.style.border;
  if (settings.style.accent) {
    vars['--ak-accent'] = settings.style.accent;
    const to = settings.style.accentTo;
    vars['--ak-on-accent'] = readableOn(
      settings.style.accent,
      to || settings.style.accent,
    );
    if (to)
      vars['--ak-accent-fill'] =
        `linear-gradient(200deg, ${settings.style.accent}, ${to})`;
  }
  if (settings.style.secondary) {
    vars['--ak-secondary'] = settings.style.secondary;
    vars['--ak-on-secondary'] = readableOn(settings.style.secondary);
  }
  if (settings.style.fontFamily)
    vars['--ak-font-family'] = settings.style.fontFamily;
  for (const level of LEVELS) {
    const value = settings.levels[level].color;
    if (value) vars['--ak-' + level.replace('_', '-')] = value;
  }
  return vars;
}
