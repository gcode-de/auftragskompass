import { expect, test } from 'vitest';
import {
  defaultInquiryFormLayout,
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
