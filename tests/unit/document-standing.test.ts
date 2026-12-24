import { expect, test } from 'vitest';
import { documentStanding } from '../../apps/admin/src/document-standing.js';

// DESIGN-102: the one state a document shows first.
test.each([
  [{ kind: 'invoice', state: 'draft' }, 'Entwurf'],
  [{ kind: 'offer', state: 'withdrawn' }, 'Zurückgezogen'],
  [{ kind: 'offer', state: 'final' }, 'Offen'],
  [{ kind: 'offer', state: 'final', offerStatus: 'sent' }, 'Offen'],
  [{ kind: 'offer', state: 'final', offerExpired: true }, 'Abgelaufen'],
  [
    {
      kind: 'offer',
      state: 'final',
      offerStatus: 'accepted',
      offerExpired: true,
    },
    'Angenommen',
  ],
  [
    { kind: 'offer', state: 'final', offerStatus: 'withdrawn' },
    'Zurückgezogen',
  ],
  [
    { kind: 'invoice', state: 'final', paymentState: 'none', openMinor: 5 },
    'Offen',
  ],
  [
    {
      kind: 'invoice',
      state: 'final',
      paymentState: 'partial',
      openMinor: 5,
      overdue: true,
    },
    'Überfällig',
  ],
  [
    { kind: 'invoice', state: 'final', paymentState: 'paid', openMinor: 0 },
    'Bezahlt',
  ],
  // Credited in full: no money arrived, but nothing is due either.
  [
    { kind: 'invoice', state: 'final', paymentState: 'none', openMinor: 0 },
    'Ausgeglichen',
  ],
  [{ kind: 'order_confirmation', state: 'final' }, undefined],
])('%j stands as %s', (row, label) => {
  expect(documentStanding(row)?.label).toBe(label);
});
