import { expect, test } from 'vitest';
import {
  addressFormOfMail,
  addressFormOfMails,
} from '../../packages/core/src/address-form.js';

// SAL-04: synthetic mail texts only.
const alex = { firstName: 'Alex', lastName: 'Beispiel' };

test('the greeting line decides when it is clear', () => {
  expect(
    addressFormOfMail('Hallo Herr Beispiel,\n\ndu bist dran.', alex),
  ).toEqual({ form: 'formal', basis: 'greeting' });
  expect(addressFormOfMail('\n  Liebe Frau Beispiel,\nText', alex)).toEqual({
    form: 'formal',
    basis: 'greeting',
  });
  expect(addressFormOfMail('Hallo Alex,\nwie besprochen …', alex)).toEqual({
    form: 'informal',
    basis: 'greeting',
  });
  expect(addressFormOfMail('Moin alex!', alex)).toMatchObject({
    form: 'informal',
  });
});

test('a full name or a foreign first name is no greeting verdict', () => {
  // "Hallo Alex Beispiel" may be either; the pronouns then decide.
  expect(addressFormOfMail('Hallo Alex Beispiel,\nDanke.', alex)).toBeNull();
  expect(
    addressFormOfMail(
      'Hallo Alex Beispiel,\nanbei dein Angebot, ich schicke dir den Link.',
      alex,
    ),
  ).toEqual({ form: 'informal', basis: 'pronouns' });
  expect(addressFormOfMail('Hallo Alexandra,\nDanke.', alex)).toBeNull();
  expect(
    addressFormOfMail('Hallo,\nDanke.', { firstName: '', lastName: '' }),
  ).toBeNull();
});

test('pronouns decide only when one side is clearly ahead', () => {
  expect(
    addressFormOfMail(
      'Guten Tag,\nanbei erhalten Sie das Angebot, das wir Ihnen versprochen haben.',
      alex,
    ),
  ).toEqual({ form: 'formal', basis: 'pronouns' });
  // One pronoun is not enough, and mixed texts stay open.
  expect(addressFormOfMail('Guten Tag,\nanbei für dich.', alex)).toBeNull();
  expect(
    addressFormOfMail(
      'Guten Tag,\nanbei für dich und dir, wie Sie wissen, und Ihnen.',
      alex,
    ),
  ).toBeNull();
  // A capital at a sentence start or in the closing line is no pronoun.
  expect(
    addressFormOfMail(
      'Guten Tag,\nSie finden es unten. Ihre Daten sind sicher.\nViele Grüße\nIhr Kai',
      alex,
    ),
  ).toBeNull();
});

test('quoted customer text and the quoted history never count', () => {
  const text = [
    'Guten Tag,',
    'danke, wir melden uns.',
    '> Hallo Alex, kannst du mir dein Angebot schicken? Danke dir!',
    'Am 01.01.2030 schrieb Alex Beispiel:',
    'Hallo, ich habe dich und dein Team gesehen, dir alles Gute!',
  ].join('\n');
  expect(addressFormOfMail(text, alex)).toBeNull();
});

test('the verdict over several mails follows the majority, a tie the newest', () => {
  const du = { form: 'informal' as const, basis: 'greeting' as const },
    sie = { form: 'formal' as const, basis: 'greeting' as const };
  expect(addressFormOfMails([])).toBeNull();
  expect(addressFormOfMails([null, null])).toBeNull();
  expect(addressFormOfMails([sie, du, du, null])).toEqual({
    form: 'informal',
    mails: 2,
  });
  expect(addressFormOfMails([sie, du])).toEqual({ form: 'formal', mails: 1 });
  expect(addressFormOfMails([sie, sie, du])).toEqual({
    form: 'formal',
    mails: 2,
  });
});
