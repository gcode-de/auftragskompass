import { expect, test } from 'vitest';
import {
  inquiryReview,
  inquiryFollowUp,
} from '../../apps/admin/src/inquiry-review.js';

test('review compares original values without guessing identities or asking for supplied values', () => {
  const result = inquiryReview(
    {
      eventDate: '2030-10-27',
      location: 'Fictional hall',
      package: 'Print',
      firstName: 'Fictional',
      lastName: 'Example',
      email: 'fictional@example.invalid',
      phone: '',
    },
    { date: '2030-10-28', venue: '', package: '', contact: null },
  );
  expect(result.map((row) => [row.key, row.state])).toEqual([
    ['date', 'different'],
    ['venue', 'different'],
    ['package', 'different'],
    ['contact', 'different'],
  ]);
  expect(result.filter((row) => row.state === 'missing')).toEqual([]);
});

test('known event values and optional extra contact details do not trigger questions', () => {
  const values = {
    eventDate: '2030-10-27',
    location: '',
    package: '',
    firstName: 'Fictional',
    lastName: 'Example',
    email: 'fictional@example.invalid',
    phone: '',
  };
  const rows = inquiryReview(values, {
    date: values.eventDate,
    venue: 'Fictional hall',
    package: '',
    contact: { name: 'Fictional Example', email: values.email, phone: '123' },
  });
  expect(rows.map((row) => row.state)).toEqual([
    'same',
    'same',
    'missing',
    'same',
  ]);
  expect(inquiryFollowUp(rows)).toContain('gewünschtes Fotobox-Paket');
  expect(inquiryFollowUp(rows)).not.toContain('Veranstaltungsort');
  expect(inquiryFollowUp(rows.map((row) => ({ ...row, state: 'same' })))).toBe(
    '',
  );
  expect(
    inquiryReview(values, {
      date: '',
      venue: '',
      package: '',
      contact: {
        name: 'Fictional Example',
        email: 'other@example.invalid',
        phone: '',
      },
    })[3]?.state,
  ).toBe('different');
});
