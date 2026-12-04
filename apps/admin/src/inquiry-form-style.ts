import type { CSSProperties } from 'react';

// FORM-01: the website form's settings as the admin edits them.
export type Style = {
  fontFamily: string;
  fontSize: number;
  form: {
    background: string;
    labelColor: string;
    choiceColor: string;
    linkColor: string;
    radius: number;
    padding: number;
  };
  field: {
    labelWeight: 'normal' | 'bold';
    radius: number;
    border: 'none' | 'thin' | 'medium' | 'thick';
    background: string;
    textColor: string;
    borderColor: string;
    focusColor: string;
    requiredColor: string;
  };
  button: {
    align: 'left' | 'center' | 'right' | 'stretch';
    radius: number;
    background: string;
    textColor: string;
    hoverColor: string;
  };
};
/** FORM-05c: show only when an earlier own choice has this answer. */
export type Condition = { key: string; value: string };
/** FORM-03: the form's order, texts and widths. */
export type LayoutItem =
  | {
      kind: 'field';
      name: string;
      label: string;
      placeholder: string;
      required: boolean;
      width: 'full' | 'half';
      when?: Condition;
    }
  | {
      kind: 'custom';
      key: string;
      type: 'text' | 'select' | 'checkbox' | 'multiselect';
      label: string;
      options: string[];
      placeholder: string;
      required: boolean;
      width: 'full' | 'half';
      when?: Condition;
    }
  | {
      kind: 'heading' | 'label' | 'paragraph' | 'step';
      text: string;
      width: 'full' | 'half';
    };
export type FormSettings = {
  submitLabel: string;
  thankYouText: string;
  thankYouUrl: string;
  style: Style;
  layout: LayoutItem[];
};
const borders = { none: '0', thin: '1px', medium: '2px', thick: '3px' };

/** The website form's look as custom properties of its preview. */
export function formStyle(style: Style): CSSProperties {
  const { form, field, button } = style;
  return {
    '--site-surface': form.background || 'transparent',
    '--site-label': form.labelColor || 'inherit',
    '--site-choice': form.choiceColor || 'auto',
    '--site-link': form.linkColor || 'inherit',
    '--site-form-radius': form.radius + 'px',
    '--site-form-padding': form.padding + 'px',
    '--site-label-weight': field.labelWeight === 'bold' ? '700' : '400',
    '--site-field': field.background || 'transparent',
    '--site-field-ink': field.textColor || 'inherit',
    '--site-border': field.borderColor || 'transparent',
    '--site-border-width': borders[field.border],
    '--site-field-radius': field.radius + 'px',
    '--site-focus': field.focusColor || 'currentColor',
    '--site-required': field.requiredColor || 'inherit',
    '--site-action': button.background || 'transparent',
    '--site-action-ink': button.textColor || 'inherit',
    '--site-action-hover': button.hoverColor || button.background,
    '--site-button-radius': button.radius + 'px',
    '--site-button-margin': {
      left: '0 auto',
      center: 'auto',
      right: 'auto 0',
      stretch: '0',
    }[button.align],
    '--site-button-width': button.align === 'stretch' ? '100%' : 'auto',
    fontFamily: style.fontFamily || undefined,
    fontSize: style.fontSize + 'px',
  } as CSSProperties;
}
