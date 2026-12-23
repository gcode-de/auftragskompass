import type { CSSProperties } from 'react';

// C032.1: the availability widget's settings as the admin edits them. The
// widget bundle keeps its own minimal copy; this is the admin's view of the
// same document (Lastenheft 6.21, WK-02, WK-05, WK-13).
export const WIDGET_LEVELS = [
  'available',
  'one_left',
  'on_request',
  'booked',
] as const;
export type WidgetLevel = (typeof WIDGET_LEVELS)[number];

export type WidgetSettings = {
  mode: 'month' | 'compact';
  size: 'small' | 'medium' | 'large';
  navigation: 'none' | 'prev' | 'next' | 'both';
  levels: Record<WidgetLevel, { label: string; color: string }>;
  legend: { visible: boolean; placement: 'above' | 'below' };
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
  inquiryUrl: string;
  allowedDomains: string[];
};

const DAY_SIZES: Record<WidgetSettings['size'], string> = {
  small: '36px',
  medium: '44px',
  large: '56px',
};

/** The built-in look, so the form starts from the widget's defaults. */
export const defaultWidgetSettings: WidgetSettings = {
  mode: 'month',
  size: 'medium',
  navigation: 'both',
  levels: {
    available: { label: 'Verfügbar', color: '' },
    one_left: { label: 'Nur noch eine Fotobox verfügbar', color: '' },
    on_request: { label: 'Auf Anfrage', color: '' },
    booked: { label: 'Ausgebucht', color: '' },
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
  allowedDomains: [],
};

/** The widget's look as custom properties of its preview (FORM-01 pattern). */
export function widgetStyle(settings: WidgetSettings): CSSProperties {
  const { style, levels } = settings;
  const vars: Record<string, string> = {
    '--akw-radius': style.radius + 'px',
    '--akw-padding': style.padding + 'px',
    '--akw-font-size': style.fontSize + 'px',
    '--akw-day-size': DAY_SIZES[settings.size],
  };
  // Empty values keep the preview's theme colours, like the widget.
  if (style.background) vars['--akw-bg'] = style.background;
  if (style.ink) vars['--akw-ink'] = style.ink;
  if (style.surface) vars['--akw-surface'] = style.surface;
  if (style.border) vars['--akw-border'] = style.border;
  if (style.fontFamily) vars['--akw-font-family'] = style.fontFamily;
  for (const level of WIDGET_LEVELS) {
    const color = levels[level].color;
    if (color) vars['--akw-' + level.replace('_', '-')] = color;
  }
  return vars as CSSProperties;
}
