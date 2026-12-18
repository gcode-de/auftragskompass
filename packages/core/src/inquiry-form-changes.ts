import {
  defaultInquiryFormSettings,
  inquiryFormLayout,
  type InquiryFormSettings,
  type InquiryFormItem,
} from './inquiry-form-settings.js';

// DESIGN-66 (Nr. 31): the publish preview shows what the saved draft changes
// against the newest published revision - or against the standard form while
// nothing was published yet. The comparison is pure and read-only; publishing
// itself stays a separate, explicit act.
export type InquiryChange =
  | 'required'
  | 'condition'
  | 'label'
  | 'placeholder'
  | 'options'
  | 'width'
  | 'type'
  | 'text';

export type InquiryChangeRow = {
  status: 'added' | 'removed' | 'changed';
  kind: 'field' | 'custom' | 'text';
  /** The field name or the own-field key; text elements have none. */
  name?: string;
  label: string;
  changes: InquiryChange[];
};

/** Identity of a layout item: fields by name, own fields by key, texts by
 *  kind and wording, because they carry no stable key. */
function identity(item: InquiryFormItem) {
  if (item.kind === 'field') return 'field:' + item.name;
  if (item.kind === 'custom') return 'custom:' + item.key;
  return 'text:' + item.kind + ':' + item.text;
}

function condition(a: InquiryFormItem, b: InquiryFormItem) {
  const whenA = 'when' in a ? a.when : undefined;
  const whenB = 'when' in b ? b.when : undefined;
  return JSON.stringify(whenA ?? null) !== JSON.stringify(whenB ?? null);
}

function changesBetween(
  draft: InquiryFormItem,
  published: InquiryFormItem,
): InquiryChange[] {
  const changes: InquiryChange[] = [];
  if (
    'label' in draft &&
    'label' in published &&
    draft.label !== published.label
  )
    changes.push('label');
  if (
    'placeholder' in draft &&
    'placeholder' in published &&
    draft.placeholder !== published.placeholder
  )
    changes.push('placeholder');
  if (
    'required' in draft &&
    'required' in published &&
    draft.required !== published.required
  )
    changes.push('required');
  if (draft.width !== published.width) changes.push('width');
  if ('type' in draft && 'type' in published && draft.type !== published.type)
    changes.push('type');
  if (
    'options' in draft &&
    'options' in published &&
    JSON.stringify(draft.options) !== JSON.stringify(published.options)
  )
    changes.push('options');
  if ('text' in draft && 'text' in published && draft.text !== published.text)
    changes.push('text');
  if (condition(draft, published)) changes.push('condition');
  return changes;
}

export function inquiryFormChanges(
  draft: InquiryFormSettings,
  published: InquiryFormSettings | undefined,
): InquiryChangeRow[] {
  const draftItems = inquiryFormLayout(draft);
  const publishedItems = inquiryFormLayout(
    published ?? defaultInquiryFormSettings,
  );
  const taken = new Set<number>();
  const rows: InquiryChangeRow[] = [];
  for (const item of draftItems) {
    const id = identity(item);
    const index = publishedItems.findIndex(
      (other, i) => !taken.has(i) && identity(other) === id,
    );
    if (index < 0) {
      rows.push({
        status: 'added',
        kind:
          item.kind === 'field'
            ? 'field'
            : item.kind === 'custom'
              ? 'custom'
              : 'text',
        ...(item.kind === 'field' || item.kind === 'custom'
          ? { name: item.kind === 'field' ? item.name : item.key }
          : {}),
        label:
          item.kind === 'field' || item.kind === 'custom'
            ? item.label
            : item.text,
        changes: [],
      });
      continue;
    }
    taken.add(index);
    const other = publishedItems[index]!;
    const changes = changesBetween(item, other);
    if (changes.length)
      rows.push({
        status: 'changed',
        kind:
          item.kind === 'field'
            ? 'field'
            : item.kind === 'custom'
              ? 'custom'
              : 'text',
        ...(item.kind === 'field' || item.kind === 'custom'
          ? { name: item.kind === 'field' ? item.name : item.key }
          : {}),
        label:
          item.kind === 'field' || item.kind === 'custom'
            ? item.label
            : item.text,
        changes,
      });
  }
  publishedItems.forEach((item, index) => {
    if (taken.has(index)) return;
    rows.push({
      status: 'removed',
      kind:
        item.kind === 'field'
          ? 'field'
          : item.kind === 'custom'
            ? 'custom'
            : 'text',
      ...(item.kind === 'field' || item.kind === 'custom'
        ? { name: item.kind === 'field' ? item.name : item.key }
        : {}),
      label:
        item.kind === 'field' || item.kind === 'custom'
          ? item.label
          : item.text,
      changes: [],
    });
  });
  return rows;
}
