import { expect, test } from 'vitest';
import {
  closingOf,
  greetingLine,
  greetingWord,
  lastNameOf,
  salutationDefaults,
  type SalutationContact,
} from '../../packages/core/src/salutation.js';
import { mailPlaceholderValues } from '../../packages/core/src/mail-content.js';

const settings = {
  ...salutationDefaults,
  greetingFormal: 'Guten Tag',
  greetingInformal: 'Hallo',
  closingFormal: 'Mit freundlichen Grüßen\nIhr Kai Fiktiv',
  closingInformal: 'Viele Grüße\nDein Kai',
};
const alex: SalutationContact = {
  salutation: '',
  addressForm: 'formal',
  greeting: '',
  firstName: 'Alex',
  personalName: 'Alex Beispiel',
};

test('a slash form picks the word for Frau or Herr and stays visible without', () => {
  expect(greetingWord('Liebe/r', 'ms')).toBe('Liebe');
  expect(greetingWord('Liebe/r', 'mr')).toBe('Lieber');
  expect(greetingWord('Sehr geehrte/r', 'mr')).toBe('Sehr geehrter');
  expect(greetingWord('Liebe/Lieber', 'mr')).toBe('Lieber');
  expect(greetingWord('Liebe/Lieber', 'ms')).toBe('Liebe');
  expect(greetingWord('Liebe/r', '')).toBe('Liebe/r');
  expect(greetingWord('Hallo', 'mr')).toBe('Hallo');
});

test('the surname needs a matching stored first name', () => {
  expect(lastNameOf('Alex', 'Alex  von Beispiel')).toBe('von Beispiel');
  expect(lastNameOf('', 'Alex Beispiel')).toBe('');
  expect(lastNameOf('Kim', 'Alex Beispiel')).toBe('');
});

test('Sie with Frau or Herr greets by surname', () => {
  expect(greetingLine({ ...alex, salutation: 'ms' }, settings)).toBe(
    'Guten Tag Frau Beispiel',
  );
  expect(
    greetingLine(
      { ...alex, salutation: 'mr' },
      { ...settings, greetingFormal: 'Sehr geehrte/r' },
    ),
  ).toBe('Sehr geehrter Herr Beispiel');
  // Without a matching first name the full name follows Frau/Herr.
  expect(
    greetingLine({ ...alex, salutation: 'mr', firstName: '' }, settings),
  ).toBe('Guten Tag Herr Alex Beispiel');
});

test('Sie without Frau or Herr greets by the full name', () => {
  expect(greetingLine(alex, settings)).toBe('Guten Tag Alex Beispiel');
});

test('Du greets by first name, else by the full name', () => {
  const du = { ...alex, addressForm: 'informal' as const };
  expect(greetingLine(du, settings)).toBe('Hallo Alex');
  expect(greetingLine({ ...du, firstName: '' }, settings)).toBe(
    'Hallo Alex Beispiel',
  );
  expect(
    greetingLine(
      { ...du, salutation: 'ms' },
      { ...settings, greetingInformal: 'Liebe/r' },
    ),
  ).toBe('Liebe Alex');
});

test('an own greeting line wins and a nameless contact gets the word alone', () => {
  expect(greetingLine({ ...alex, greeting: '  Moin Alex ' }, settings)).toBe(
    'Moin Alex',
  );
  expect(
    greetingLine(
      { ...alex, firstName: '', personalName: '', salutation: 'ms' },
      settings,
    ),
  ).toBe('Guten Tag');
});

test('the closing follows the address form', () => {
  expect(closingOf('formal', settings)).toBe(
    'Mit freundlichen Grüßen\nIhr Kai Fiktiv',
  );
  expect(closingOf('informal', settings)).toBe('Viele Grüße\nDein Kai');
});

test('the mail values carry greeting, closing and Frau/Herr', () => {
  const values = mailPlaceholderValues({
    origin: '',
    document: null,
    contact: {
      name: 'Alex Beispiel',
      firstName: 'Alex',
      personalName: 'Alex Beispiel',
      salutation: 'ms',
      addressForm: 'informal',
      greeting: '',
    },
    timezone: 'Europe/Berlin',
    salutation: settings,
  });
  expect(values).toMatchObject({
    greeting: 'Hallo Alex',
    closing: 'Viele Grüße\nDein Kai',
    contactSalutation: 'Frau',
  });
  // Older sources without the fields: Sie, no Frau/Herr, no settings.
  const plain = mailPlaceholderValues({
    origin: '',
    document: null,
    contact: { name: 'X', firstName: '', personalName: 'X' },
    timezone: 'UTC',
  });
  expect(plain.greeting).toBeUndefined();
  expect(plain.closing).toBeUndefined();
  expect(plain.contactSalutation).toBeUndefined();
  const herr = mailPlaceholderValues({
    origin: '',
    document: null,
    contact: {
      name: 'X Y',
      firstName: 'X',
      personalName: 'X Y',
      salutation: 'mr',
    },
    timezone: 'UTC',
    salutation: settings,
  });
  expect(herr).toMatchObject({
    greeting: 'Guten Tag Herr Y',
    closing: 'Mit freundlichen Grüßen\nIhr Kai Fiktiv',
    contactSalutation: 'Herr',
  });
});
