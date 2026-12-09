import { inquiryFormV1 } from './inquiry-form-definition.js';

// FORM-01/02: a contact form's settings - submit label, thank-you text or
// page and the styles of form, fields and button. Shared by the core, the
// public gateway and the widget; free of database code.
const color = { type: 'string', pattern: '^(#[0-9a-fA-F]{6})?$' } as const;
const size = (maximum: number) =>
  ({ type: 'integer', minimum: 0, maximum }) as const;
const strict = <P extends Record<string, unknown>>(properties: P) =>
  ({
    type: 'object',
    additionalProperties: false,
    required: Object.keys(properties),
    properties,
  }) as const;

// FORM-03: the order and texts of the form. Only the fields of the form
// definition exist; the fields the intake needs stay required.
// FORM-04: own fields (text, choice, checkbox, multiple choice) with a
// stable key; their answers travel in `submission.custom`.
// FORM-05b: a `step` element starts a new page of the form; its text is
// the step's title.
// FORM-05c: a field or own field may show only when an earlier own choice
// (`when.key`) has the answer `when.value` - an option, or "Ja" for a
// checkbox. The intake fields never depend on a condition.
type FieldName = (typeof inquiryFormV1.fields)[number]['name'];
type Width = 'full' | 'half';
export type InquiryCondition = { key: string; value: string };
export type CustomFieldType = 'text' | 'select' | 'checkbox' | 'multiselect';
export type InquiryFormItem =
  | {
      kind: 'field';
      name: FieldName;
      label: string;
      placeholder: string;
      required: boolean;
      width: Width;
      when?: InquiryCondition;
    }
  | {
      kind: 'custom';
      key: string;
      type: CustomFieldType;
      label: string;
      options: string[];
      placeholder: string;
      required: boolean;
      width: Width;
      when?: InquiryCondition;
    }
  | {
      kind: 'heading' | 'label' | 'paragraph' | 'step';
      text: string;
      width: Width;
    };
export type CustomInquiryField = Extract<InquiryFormItem, { kind: 'custom' }>;
export const customFieldKeyPattern = '^c_[a-z0-9]{8}$';
export const customFieldLimit = 10;
export const inquiryStepLimit = 10;
export const lockedInquiryFields: readonly FieldName[] = inquiryFormV1.fields
  .filter((f) => f.required)
  .map((f) => f.name);
const text = (maxLength: number) =>
  ({ type: 'string', minLength: 1, maxLength, pattern: '\\S' }) as const;
const none = (keys: string[]) => ({
  not: { anyOf: keys.map((key) => ({ required: [key] })) },
});
const when = (kinds: string[], required: string[], forbidden: string[]) => ({
  if: { properties: { kind: { enum: kinds } } },
  then: { required, ...none(forbidden) },
});
const layoutSchema = {
  type: 'array',
  maxItems: 30,
  items: {
    type: 'object',
    additionalProperties: false,
    required: ['kind', 'width'],
    properties: {
      kind: {
        enum: ['field', 'custom', 'heading', 'label', 'paragraph', 'step'],
      },
      width: { enum: ['full', 'half'] },
      name: { enum: inquiryFormV1.fields.map((f) => f.name) },
      key: { type: 'string', pattern: customFieldKeyPattern },
      type: { enum: ['text', 'select', 'checkbox', 'multiselect'] },
      options: {
        type: 'array',
        maxItems: 20,
        uniqueItems: true,
        items: text(100),
      },
      label: text(100),
      placeholder: { type: 'string', maxLength: 100 },
      required: { type: 'boolean' },
      text: text(400),
      when: {
        type: 'object',
        additionalProperties: false,
        required: ['key', 'value'],
        properties: {
          key: { type: 'string', pattern: customFieldKeyPattern },
          value: text(100),
        },
      },
    },
    allOf: [
      when(
        ['field'],
        ['name', 'label', 'placeholder', 'required'],
        ['text', 'key', 'type', 'options'],
      ),
      when(
        ['custom'],
        ['key', 'type', 'label', 'options', 'placeholder', 'required'],
        ['text', 'name'],
      ),
      when(
        ['heading', 'label', 'paragraph', 'step'],
        ['text'],
        [
          'name',
          'key',
          'type',
          'options',
          'label',
          'placeholder',
          'required',
          'when',
        ],
      ),
    ],
  },
} as const;

/**
 * FORM-05b: the pages of a form - split at each `step`; items before the
 * first step form a page of their own when there are any.
 */
export function inquiryFormPages<T extends { kind: string }>(
  layout: readonly T[],
) {
  type Step = T & { text: string };
  const pages: { step: Step | undefined; items: T[] }[] = [];
  for (const item of layout)
    if (item.kind === 'step') pages.push({ step: item as Step, items: [] });
    else if (pages.length) pages.at(-1)!.items.push(item);
    else pages.push({ step: undefined, items: [item] });
  return pages.length ? pages : [{ step: undefined, items: [] }];
}

/** The answer a condition waits for, from an earlier own choice. */
function isCondition(
  layout: readonly InquiryFormItem[],
  item: InquiryFormItem,
  index: number,
) {
  if (!('when' in item) || !item.when) return true;
  if (item.kind === 'field' && lockedInquiryFields.includes(item.name))
    return false;
  const { key, value } = item.when;
  const source = layout
    .slice(0, index)
    .find((other) => other.kind === 'custom' && other.key === key);
  if (source?.kind !== 'custom') return false;
  return source.type === 'checkbox'
    ? value === 'Ja'
    : source.type !== 'text' && source.options.includes(value);
}

/**
 * Whether an item with a condition is shown for these own answers; a
 * hidden source hides what depends on it.
 */
export function inquiryConditionMet(
  layout: readonly InquiryFormItem[],
  item: InquiryFormItem,
  answers: Record<string, string | boolean | string[]>,
  depth = 0,
): boolean {
  if (!('when' in item) || !item.when) return true;
  const { key, value } = item.when;
  const source = layout.find(
    (other) => other.kind === 'custom' && other.key === key,
  );
  if (!source || depth > layout.length) return false;
  if (!inquiryConditionMet(layout, source, answers, depth + 1)) return false;
  const answer = answers[key];
  return Array.isArray(answer)
    ? answer.includes(value)
    : typeof answer === 'boolean'
      ? answer && value === 'Ja'
      : answer === value;
}

/**
 * Each field once; the fields the intake needs present and required; at
 * most ten own fields, choices with at least one option; at most ten steps,
 * each page with at least one field; conditions on an earlier own choice.
 */
export function isInquiryFormLayout(layout: readonly InquiryFormItem[]) {
  const fields = layout.filter((item) => item.kind === 'field');
  const custom = layout.filter((item) => item.kind === 'custom');
  return (
    new Set(fields.map((item) => item.name)).size === fields.length &&
    lockedInquiryFields.every((name) =>
      fields.some((item) => item.name === name && item.required),
    ) &&
    custom.length <= customFieldLimit &&
    new Set(custom.map((item) => item.key)).size === custom.length &&
    custom.every(
      (item) =>
        Array.isArray(item.options) &&
        (['select', 'multiselect'].includes(item.type)
          ? item.options.length > 0
          : item.options.length === 0),
    ) &&
    layout.filter((item) => item.kind === 'step').length <= inquiryStepLimit &&
    layout.every((item, index) => isCondition(layout, item, index)) &&
    inquiryFormPages(layout).every((page) =>
      page.items.some(
        (item) => item.kind === 'field' || item.kind === 'custom',
      ),
    )
  );
}

/**
 * The checks a schema cannot express. Stored settings are capped at 16 KiB
 * as jsonb text; 15000 bytes of compact JSON leave room for its spacing.
 */
export function isInquiryFormSettings(settings: InquiryFormSettings) {
  return (
    (!settings.layout || isInquiryFormLayout(settings.layout)) &&
    new TextEncoder().encode(JSON.stringify(settings)).length <= 15000
  );
}

const settingsSchema = strict({
  submitLabel: { type: 'string', minLength: 1, maxLength: 60, pattern: '\\S' },
  thankYouText: { type: 'string', maxLength: 1000 },
  thankYouUrl: {
    type: 'string',
    maxLength: 500,
    pattern: '^(|https://[^\\s<>"]+)$',
  },
  style: strict({
    fontFamily: {
      type: 'string',
      maxLength: 200,
      pattern: '^[A-Za-z0-9 ,\'"-]*$',
    },
    fontSize: { type: 'integer', minimum: 12, maximum: 24 },
    form: strict({
      background: color,
      labelColor: color,
      choiceColor: color,
      linkColor: color,
      radius: size(40),
      padding: size(64),
    }),
    field: strict({
      labelWeight: { enum: ['normal', 'bold'] },
      radius: size(40),
      border: { enum: ['none', 'thin', 'medium', 'thick'] },
      background: color,
      textColor: color,
      borderColor: color,
      focusColor: color,
      requiredColor: color,
    }),
    button: strict({
      align: { enum: ['left', 'center', 'right', 'stretch'] },
      radius: size(40),
      background: color,
      textColor: color,
      hoverColor: color,
    }),
  }),
});
/** Settings saved before FORM-03 have no layout and use the default one. */
export const inquiryFormSettingsSchema = {
  ...settingsSchema,
  properties: { ...settingsSchema.properties, layout: layoutSchema },
} as const;

export type InquiryFormSettings = {
  submitLabel: string;
  thankYouText: string;
  thankYouUrl: string;
  style: {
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
  layout?: InquiryFormItem[];
};

/** The published widget's order, labels and widths before FORM-03. The
 *  later optional Anrede (SAL-03) joins only a layout that places it. */
export const defaultInquiryFormLayout: InquiryFormItem[] = inquiryFormV1.fields
  .filter((field) => field.name !== 'salutation')
  .map((field) => ({
    kind: 'field',
    name: field.name,
    label: field.name === 'comment' ? 'Details zur Veranstaltung' : field.label,
    placeholder: '',
    required: field.required,
    width: ['package', 'comment'].includes(field.name) ? 'full' : 'half',
  }));
export const inquiryFormLayout = (settings: InquiryFormSettings) =>
  settings.layout ?? defaultInquiryFormLayout;

/** The published widget's look and texts, so nothing changes on adoption. */
export const defaultInquiryFormSettings: InquiryFormSettings = {
  submitLabel: inquiryFormV1.submitLabel,
  thankYouText:
    'Vielen Dank. Ihre Anfrage ist eingegangen. Wir melden uns innerhalb von 24 Stunden!',
  thankYouUrl: '',
  style: {
    fontFamily: '',
    fontSize: 16,
    form: {
      background: '#ffffff',
      labelColor: '#202d29',
      choiceColor: '#176b52',
      linkColor: '#176b52',
      radius: 0,
      padding: 24,
    },
    field: {
      labelWeight: 'normal',
      radius: 6,
      border: 'thin',
      background: '#fafcfd',
      textColor: '#202d29',
      borderColor: '#9facbb',
      focusColor: '#137a69',
      requiredColor: '#a62c22',
    },
    button: {
      align: 'left',
      radius: 6,
      background: '#176b52',
      textColor: '#ffffff',
      hoverColor: '#0b5144',
    },
  },
  layout: defaultInquiryFormLayout,
};

const borderWidths = { none: '0', thin: '1px', medium: '2px', thick: '3px' };
/**
 * FORM-02: the widget's custom properties for published settings. Every
 * value is schema-checked by the gateway; the widget sets them only as
 * custom property values, never as markup.
 */
export function inquiryFormStyle(
  style: InquiryFormSettings['style'],
): Record<string, string> {
  const { form, field, button } = style;
  const vars: Record<string, string> = {
    '--ak-surface': form.background || 'transparent',
    '--ak-ink': form.labelColor || 'inherit',
    '--ak-muted': form.labelColor || 'inherit',
    '--ak-accent': form.choiceColor || 'auto',
    '--ak-link': form.linkColor || 'inherit',
    '--ak-form-radius': form.radius + 'px',
    '--ak-form-padding': form.padding + 'px',
    '--ak-label-weight': field.labelWeight === 'bold' ? '700' : '400',
    '--ak-field': field.background || 'transparent',
    '--ak-field-ink': field.textColor || 'inherit',
    '--ak-border': field.borderColor || 'transparent',
    '--ak-border-width': borderWidths[field.border],
    '--ak-field-radius': field.radius + 'px',
    '--ak-focus': field.focusColor || 'currentColor',
    '--ak-required': field.requiredColor || 'inherit',
    '--ak-action': button.background || 'transparent',
    '--ak-action-ink': button.textColor || 'inherit',
    '--ak-action-hover':
      button.hoverColor || button.background || 'transparent',
    '--ak-button-radius': button.radius + 'px',
    '--ak-button-margin': {
      left: '0 auto 0 0',
      center: '0 auto',
      right: '0 0 0 auto',
      stretch: '0',
    }[button.align],
    '--ak-button-width': button.align === 'stretch' ? '100%' : 'auto',
    'font-size': style.fontSize + 'px',
  };
  if (style.fontFamily) vars['font-family'] = style.fontFamily;
  return vars;
}
