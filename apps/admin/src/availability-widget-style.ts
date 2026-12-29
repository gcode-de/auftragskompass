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
  theme: 'light' | 'dark' | 'auto';
  design: 'tiles' | 'solid' | 'dots';
  arrows: {
    shape: 'chevron' | 'arrow' | 'triangle';
    frame: 'none' | 'box' | 'circle';
  };
  levels: Record<WidgetLevel, { label: string; color: string }>;
  legend: { visible: boolean; placement: 'above' | 'below' };
  style: {
    background: string;
    ink: string;
    surface: string;
    border: string;
    accent: string;
    accentTo: string;
    secondary: string;
    buttonRadius: number;
    frame: boolean;
    fontFamily: string;
    fontSize: number;
    radius: number;
    padding: number;
  };
  inquiryUrl: string;
  configuratorUrl: string;
  allowedDomains: string[];
};
