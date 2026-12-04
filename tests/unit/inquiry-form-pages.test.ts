import { expect, test } from 'vitest';
import {
  defaultInquiryFormLayout,
  inquiryConditionMet,
  inquiryFormPages,
  isInquiryFormLayout,
  type InquiryFormItem,
} from '../../packages/core/src/inquiry-form-settings.js';

// FORM-05b: a `step` element starts a new page of the form.
const step = (text: string): InquiryFormItem => ({
  kind: 'step',
  text,
  width: 'full',
});
const [first, last, email, date, ...rest] = defaultInquiryFormLayout;
const heading: InquiryFormItem = {
  kind: 'heading',
  text: 'Fiktive Überschrift',
  width: 'full',
};

test('a layout without steps is one page', () => {
  expect(inquiryFormPages(defaultInquiryFormLayout)).toEqual([
    { step: undefined, items: defaultInquiryFormLayout },
  ]);
  expect(inquiryFormPages([])).toEqual([{ step: undefined, items: [] }]);
});

test('steps split the layout; items before the first step form a page', () => {
  const contact = step('Kontakt');
  const event = step('Veranstaltung');
  expect(
    inquiryFormPages([heading, first!, last!, contact, email!, event, date!]),
  ).toEqual([
    { step: undefined, items: [heading, first, last] },
    { step: contact, items: [email] },
    { step: event, items: [date] },
  ]);
  // A leading step titles the first page.
  expect(inquiryFormPages([contact, first!])).toEqual([
    { step: contact, items: [first] },
  ]);
});

test('every page needs a field; at most ten steps', () => {
  const base = [first!, last!, email!, date!, ...rest];
  expect(isInquiryFormLayout([step('A'), ...base])).toBe(true);
  expect(
    isInquiryFormLayout([first!, last!, step('B'), email!, date!, ...rest]),
  ).toBe(true);
  for (const layout of [
    [...base, step('Leer am Ende')],
    [step('A'), step('B'), ...base],
    [heading, step('A'), ...base],
    [first!, last!, step('B'), heading, step('C'), email!, date!, ...rest],
  ])
    expect(isInquiryFormLayout(layout), JSON.stringify(layout)).toBe(false);
  // Eight fields and two own fields fill exactly ten steps.
  const own = (key: string): InquiryFormItem => ({
    kind: 'custom',
    key,
    type: 'text',
    label: 'Fiktiv ' + key,
    options: [],
    placeholder: '',
    required: false,
    width: 'full',
  });
  const ten = [...base, own('c_aaaaaaaa'), own('c_bbbbbbbb')].flatMap(
    (item, index) => [step('S' + index), item],
  );
  expect(isInquiryFormLayout(ten)).toBe(true);
  expect(isInquiryFormLayout([...ten, step('S10'), own('c_cccccccc')])).toBe(
    false,
  );
});

// FORM-05c: fields that show only under an earlier own choice's answer.
const choice = (
  key: string,
  type: 'select' | 'checkbox' | 'multiselect' | 'text',
  options: string[] = [],
): InquiryFormItem => ({
  kind: 'custom',
  key,
  type,
  label: 'Fiktiv ' + key,
  options,
  placeholder: '',
  required: false,
  width: 'full',
});
const base = defaultInquiryFormLayout;
const when = (item: InquiryFormItem, key: string, value: string) =>
  ({ ...item, when: { key, value } }) as InquiryFormItem;

test('a condition waits for an earlier own choice and one of its answers', () => {
  const art = choice('c_art00001', 'select', ['Hochzeit', 'Firma']);
  const extras = choice('c_extras01', 'multiselect', [
    'Gästebuch',
    'Requisiten',
  ]);
  const box = choice('c_box00001', 'checkbox');
  const note = choice('c_note0001', 'text');
  const phone = base.find(
    (item) => item.kind === 'field' && item.name === 'phone',
  )!;
  const rest = base.filter((item) => item !== phone);
  const valid = [
    ...rest,
    art,
    extras,
    box,
    note,
    when(phone, 'c_art00001', 'Firma'),
    when(choice('c_more0001', 'text'), 'c_extras01', 'Gästebuch'),
    when(choice('c_more0002', 'text'), 'c_box00001', 'Ja'),
  ];
  expect(isInquiryFormLayout(valid)).toBe(true);
  for (const layout of [
    // The source must come first.
    [...rest, when(phone, 'c_art00001', 'Firma'), art],
    // Only offered answers; a checkbox answers "Ja".
    [...rest, art, when(phone, 'c_art00001', 'Verein')],
    [...rest, box, when(phone, 'c_box00001', 'Nein')],
    // Text fields are no source; unknown keys neither.
    [...rest, note, when(phone, 'c_note0001', 'x')],
    [...rest, when(phone, 'c_gone0001', 'x')],
    // The intake fields never hide.
    [
      ...base.map((item) =>
        item.kind === 'field' && item.name === 'email'
          ? when(item, 'c_art00001', 'Firma')
          : item,
      ),
      art,
    ],
    [
      art,
      ...base.map((item) =>
        item.kind === 'field' && item.name === 'email'
          ? when(item, 'c_art00001', 'Firma')
          : item,
      ),
    ],
  ])
    expect(isInquiryFormLayout(layout), JSON.stringify(layout.at(-1))).toBe(
      false,
    );
});

test('a condition is met by the awaited answer while its source is shown', () => {
  const art = choice('c_art00001', 'select', ['Hochzeit', 'Firma']);
  const box = when(choice('c_box00001', 'checkbox'), 'c_art00001', 'Firma');
  const extras = choice('c_extras01', 'multiselect', ['Gästebuch']);
  const logo = when(choice('c_logo0001', 'text'), 'c_box00001', 'Ja');
  const book = when(choice('c_book0001', 'text'), 'c_extras01', 'Gästebuch');
  const layout = [art, box, extras, logo, book];
  const met = (
    item: InquiryFormItem,
    answers: Record<string, string | boolean | string[]>,
  ) => inquiryConditionMet(layout, item, answers);
  expect(met(art, {})).toBe(true);
  expect(met(box, { c_art00001: 'Firma' })).toBe(true);
  expect(met(box, { c_art00001: 'Hochzeit' })).toBe(false);
  expect(met(logo, { c_art00001: 'Firma', c_box00001: true })).toBe(true);
  expect(met(logo, { c_art00001: 'Firma', c_box00001: false })).toBe(false);
  // A hidden source hides what depends on it, whatever it answered before.
  expect(met(logo, { c_art00001: 'Hochzeit', c_box00001: true })).toBe(false);
  expect(met(book, { c_extras01: ['Gästebuch'] })).toBe(true);
  expect(met(book, { c_extras01: [] })).toBe(false);
  expect(met(when(choice('c_x0000001', 'text'), 'c_gone0001', 'x'), {})).toBe(
    false,
  );
  // A cycle (never valid, but stored data is untrusted) ends as hidden.
  const a = when(choice('c_cyclea01', 'select', ['x']), 'c_cycleb01', 'x');
  const b = when(choice('c_cycleb01', 'select', ['x']), 'c_cyclea01', 'x');
  expect(
    inquiryConditionMet([a, b], a, { c_cyclea01: 'x', c_cycleb01: 'x' }),
  ).toBe(false);
});
