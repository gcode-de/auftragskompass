import { expect, test } from 'vitest';
import {
  defaultInquiryFormSettings,
  type InquiryFormSettings,
  type InquiryFormItem,
} from '../../packages/core/src/inquiry-form-settings.js';
import { inquiryFormChanges } from '../../packages/core/src/inquiry-form-changes.js';

// DESIGN-66 (Nr. 31): the publish preview compares the saved draft with the
// newest published revision, or with the standard form while nothing was
// published yet. The diff is pure so the dialog can render it verbatim.
const base = () => structuredClone(defaultInquiryFormSettings);
const fieldItem = (settings: InquiryFormSettings, name: string) =>
  settings.layout!.find(
    (item): item is Extract<InquiryFormItem, { kind: 'field' }> =>
      item.kind === 'field' && item.name === name,
  )!;
const ownField = (key: string, label: string) => ({
  kind: 'custom' as const,
  key,
  type: 'text' as const,
  label,
  options: [] as string[],
  placeholder: '',
  required: false,
  width: 'full' as const,
});

test('identical settings report no changes, published or not', () => {
  expect(inquiryFormChanges(base(), base())).toEqual([]);
  expect(inquiryFormChanges(base(), undefined)).toEqual([]);
});

test('a changed required flag names the field and the change', () => {
  const draft = base();
  const field = fieldItem(draft, 'eventDate');
  field.required = !field.required;
  expect(inquiryFormChanges(draft, base())).toEqual([
    {
      status: 'changed',
      kind: 'field',
      name: 'eventDate',
      label: 'Veranstaltungsdatum',
      changes: ['required'],
    },
  ]);
});

test('an added or removed condition shows up as a condition change', () => {
  const draft = base();
  const field = fieldItem(draft, 'phone');
  field.when = { key: 'c_abcdef12', value: 'Ja' };
  const rows = inquiryFormChanges(draft, base());
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    status: 'changed',
    kind: 'field',
    name: 'phone',
    changes: ['condition'],
  });
  // Removing the condition again is the same kind of change.
  delete field.when;
  expect(inquiryFormChanges(draft, base())).toEqual([]);
});

test('own fields are added and removed by their key', () => {
  const published = base();
  published.layout!.push(ownField('c_11111111', 'Fiktive Botschaft'));
  const draft = structuredClone(published);
  draft.layout!.pop();
  expect(inquiryFormChanges(draft, published)).toEqual([
    {
      status: 'removed',
      kind: 'custom',
      name: 'c_11111111',
      label: 'Fiktive Botschaft',
      changes: [],
    },
  ]);
  expect(
    inquiryFormChanges(published, {
      ...structuredClone(published),
      layout: published.layout!.slice(0, -1),
    }),
  ).toEqual([
    {
      status: 'added',
      kind: 'custom',
      name: 'c_11111111',
      label: 'Fiktive Botschaft',
      changes: [],
    },
  ]);
});

test('changed labels, placeholders and widths are named', () => {
  const published = base();
  const draft = structuredClone(published);
  const field = fieldItem(draft, 'package');
  field.label = 'Wunschpaket';
  field.placeholder = 'Fikthinweis';
  field.width = 'half';
  const rows = inquiryFormChanges(draft, published);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    status: 'changed',
    kind: 'field',
    name: 'package',
    label: 'Wunschpaket',
  });
  expect(rows[0]!.changes).toContain('label');
  expect(rows[0]!.changes).toContain('placeholder');
  expect(rows[0]!.changes).toContain('width');
});

test('text elements are added and removed as text rows', () => {
  const published = base();
  const withHeading = structuredClone(published);
  withHeading.layout!.unshift({
    kind: 'heading',
    text: 'Fiktive Überschrift',
    width: 'full',
  });
  expect(inquiryFormChanges(withHeading, published)).toEqual([
    {
      status: 'added',
      kind: 'text',
      label: 'Fiktive Überschrift',
      changes: [],
    },
  ]);
  expect(inquiryFormChanges(published, withHeading)).toEqual([
    {
      status: 'removed',
      kind: 'text',
      label: 'Fiktive Überschrift',
      changes: [],
    },
  ]);
});

test('a field added to or removed from the layout is named', () => {
  const published = base();
  const withoutPhone = structuredClone(published);
  withoutPhone.layout = published.layout!.filter(
    (item) => !(item.kind === 'field' && item.name === 'phone'),
  );
  // A draft that places the phone field again adds it to the layout.
  expect(inquiryFormChanges(published, withoutPhone)).toEqual([
    {
      status: 'added',
      kind: 'field',
      name: 'phone',
      label: 'Telefonnummer',
      changes: [],
    },
  ]);
  expect(inquiryFormChanges(withoutPhone, published)).toEqual([
    {
      status: 'removed',
      kind: 'field',
      name: 'phone',
      label: 'Telefonnummer',
      changes: [],
    },
  ]);
});

test('changed custom types and options are named', () => {
  const published = base();
  published.layout!.push({
    kind: 'custom',
    key: 'c_33333333',
    type: 'select',
    label: 'Fiktive Auswahl',
    options: ['A', 'B'],
    placeholder: '',
    required: false,
    width: 'half',
  });
  const draft = structuredClone(published);
  const custom = draft.layout!.at(-1) as Extract<
    InquiryFormItem,
    { kind: 'custom' }
  >;
  custom.type = 'checkbox';
  custom.options = [];
  const rows = inquiryFormChanges(draft, published);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    status: 'changed',
    kind: 'custom',
    name: 'c_33333333',
    label: 'Fiktive Auswahl',
  });
  expect(rows[0]!.changes).toContain('type');
  expect(rows[0]!.changes).toContain('options');
  // Only the options move, the type stays: still named.
  const sameType = structuredClone(published);
  (
    sameType.layout!.at(-1) as Extract<InquiryFormItem, { kind: 'custom' }>
  ).options = ['A', 'B', 'C'];
  expect(inquiryFormChanges(sameType, published)[0]!.changes).toEqual([
    'options',
  ]);
});

test('a text element that only changes its width stays one row', () => {
  const published = base();
  published.layout!.unshift({
    kind: 'heading',
    text: 'Fiktive Überschrift',
    width: 'full',
  });
  const draft = structuredClone(published);
  draft.layout![0] = {
    kind: 'heading',
    text: 'Fiktive Überschrift',
    width: 'half',
  };
  expect(inquiryFormChanges(draft, published)).toEqual([
    {
      status: 'changed',
      kind: 'text',
      label: 'Fiktive Überschrift',
      changes: ['width'],
    },
  ]);
});

test('a condition lost on the published side is a condition change', () => {
  const published = base();
  fieldItem(published, 'phone').when = { key: 'c_abcdef12', value: 'Ja' };
  const draft = base();
  expect(inquiryFormChanges(draft, published)).toEqual([
    {
      status: 'changed',
      kind: 'field',
      name: 'phone',
      label: 'Telefonnummer',
      changes: ['condition'],
    },
  ]);
});

test('settings without a layout use the standard layout', () => {
  const draft = base();
  delete (draft as Partial<InquiryFormSettings>).layout;
  const published = base();
  delete (published as Partial<InquiryFormSettings>).layout;
  expect(inquiryFormChanges(draft, published)).toEqual([]);
});
