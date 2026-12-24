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
    fontFamily: string;
    fontSize: number;
    radius: number;
    padding: number;
  };
  /** AVAIL-06: where the inquiry form lives when the calendar's own page has
   *  none; empty shows no link there. */
  inquiryUrl: string;
};

/** The built-in look: the month calendar with the default labels (WK-05). */
export const DEFAULT_WIDGET_SETTINGS: WidgetSettings = {
  mode: 'month',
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
    fontFamily: '',
    fontSize: 15,
    radius: 10,
    padding: 14,
  },
  inquiryUrl: '',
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
  };
}

/** The custom properties a settings blob contributes to the widget. */
export function styleProperties(
  settings: WidgetSettings,
): Record<string, string> {
  const vars: Record<string, string> = {
    '--ak-radius': settings.style.radius + 'px',
    '--ak-padding': settings.style.padding + 'px',
    '--ak-font-size': settings.style.fontSize + 'px',
  };
  // Empty values keep the theme tokens from the stylesheet.
  if (settings.style.background) vars['--ak-bg'] = settings.style.background;
  if (settings.style.ink) vars['--ak-ink'] = settings.style.ink;
  if (settings.style.surface) vars['--ak-surface'] = settings.style.surface;
  if (settings.style.border) vars['--ak-border'] = settings.style.border;
  if (settings.style.fontFamily)
    vars['--ak-font-family'] = settings.style.fontFamily;
  for (const level of LEVELS) {
    const value = settings.levels[level].color;
    if (value) vars['--ak-' + level.replace('_', '-')] = value;
  }
  return vars;
}
