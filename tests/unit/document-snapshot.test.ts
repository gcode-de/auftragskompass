import { describe, expect, test } from 'vitest';
import {
  assertTransition,
  buildDocumentSnapshot,
  DocumentSnapshotError,
  type SnapshotInput,
  validityDate,
} from '../../packages/core/src/document-snapshot.js';

const layout = {
  senderName: 'Fictional Studio',
  senderStreet: 'Synthetic Street 1',
  senderPostalCode: '12345',
  senderCity: 'Fictional Town',
  primaryColor: '#2f6f4f',
  textColor: '#1b1b1b',
  fontFamily: 'sans' as const,
  showPageNumbers: true,
  showPositionNumbers: true,
};
const input = (): SnapshotInput => ({
  layout,
  kind: 'offer',
  template: {
    subject: 'Angebot für {{contact}}',
    introText: 'Hallo {{contact}}',
    outroText: 'Termin am {{date}}',
  },
  documentNumber: 'AN-2030-0001',
  issuedAt: new Date('2030-10-26T10:00:00Z'),
  timeZone: 'Europe/Berlin',
  recipientName: 'Fictional Customer',
  recipientAddress: 'Example Street 2',
  lines: [
    {
      description: 'Fictional box',
      unit: 'Stück',
      quantity: 1,
      unitPriceMinor: 19900,
      taxBasisPoints: 1900,
      discountBasisPoints: 0,
      priceBasis: 'gross' as const,
    },
  ],
  values: { contact: 'Fictional Customer', date: '27.10.2030' },
});

describe('assertTransition', () => {
  test('allows a draft to become final or withdrawn and freezes the rest', () => {
    expect(() => assertTransition('draft', 'final')).not.toThrow();
    expect(() => assertTransition('draft', 'withdrawn')).not.toThrow();
    for (const [from, to] of [
      ['final', 'draft'],
      ['final', 'withdrawn'],
      ['withdrawn', 'draft'],
    ] as const)
      expect(() => assertTransition(from, to)).toThrow(DocumentSnapshotError);
  });
  test('rejects every self-transition, including a repeated finalize', () => {
    for (const state of ['draft', 'final', 'withdrawn'] as const)
      expect(() => assertTransition(state, state)).toThrow(
        DocumentSnapshotError,
      );
  });
});

test('offer validity adds tenant-local calendar days across the Berlin DST change', () => {
  expect(
    validityDate(
      new Date('2030-03-30T23:30:00Z'),
      14,
      'Europe/Berlin',
    ).toString(),
  ).toBe('2030-04-14');
});

describe('buildDocumentSnapshot', () => {
  test('is deterministic and carries the exact totals', () => {
    const first = buildDocumentSnapshot(input()),
      second = buildDocumentSnapshot(input());
    expect(first.hash).toBe(second.hash);
    expect(first.html).toBe(second.html);
    expect(first.hash).toMatch(/^[a-f0-9]{64}$/);
    expect(first.byteLength).toBe(Buffer.byteLength(first.html, 'utf8'));
    expect(first).toMatchObject({
      netMinor: 16723,
      taxMinor: 3177,
      grossMinor: 19900,
    });
  });
  test('prints escaped information between service rows without numbering or tax', () => {
    const base = input(),
      item = base.lines[0]!,
      note = { kind: 'info', description: '<Hinweis>\n& Zusatz' } as const,
      mixed = buildDocumentSnapshot({ ...base, lines: [item, note, item] }),
      noteOnly = buildDocumentSnapshot({ ...base, lines: [note] });
    expect(mixed.html).toMatch(
      /<td>1<\/td>.*Fictional box[\s\S]*&lt;Hinweis&gt;<br>&amp; Zusatz[\s\S]*<td>2<\/td>.*Fictional box/,
    );
    expect(mixed.html).not.toContain('Umsatzsteuer 0 %');
    expect(mixed.html.match(/Umsatzsteuer 19 %/g)).toHaveLength(1);
    expect(mixed).toMatchObject({
      netMinor: 33446,
      taxMinor: 6354,
      grossMinor: 39800,
    });
    expect(noteOnly.html).toContain('&lt;Hinweis&gt;<br>&amp; Zusatz');
    expect(noteOnly.html).not.toContain('Umsatzsteuer');
    expect(noteOnly.grossMinor).toBe(0);
    expect(
      buildDocumentSnapshot({
        ...base,
        layout: { ...base.layout, showPositionNumbers: false },
        lines: [note],
      }).html,
    ).toContain('<td colspan="4">&lt;Hinweis&gt;');
  });
  test('changes the hash when a single character of content changes', () => {
    const base = buildDocumentSnapshot(input()),
      changed = buildDocumentSnapshot({
        ...input(),
        template: { ...input().template, introText: 'Hallo {{contact}}!' },
      });
    expect(changed.hash).not.toBe(base.hash);
  });
  test('refuses a document without recipient, number or lines', () => {
    expect(() =>
      buildDocumentSnapshot({ ...input(), recipientName: '  ' }),
    ).toThrow(DocumentSnapshotError);
    expect(() =>
      buildDocumentSnapshot({ ...input(), documentNumber: '' }),
    ).toThrow(DocumentSnapshotError);
    expect(() => buildDocumentSnapshot({ ...input(), lines: [] })).toThrow(
      DocumentSnapshotError,
    );
  });
  test('surfaces a template or placeholder problem as a snapshot error', () => {
    expect(() =>
      buildDocumentSnapshot({
        ...input(),
        template: { ...input().template, subject: 'Angebot {{kontakt}}' },
      }),
    ).toThrow(DocumentSnapshotError);
    expect(() =>
      buildDocumentSnapshot({
        ...input(),
        values: { contact: 'Fictional' },
      }),
    ).toThrow(DocumentSnapshotError);
  });
  // DOC-PRODUCT-01.5: the snapshot computes the one payable amount the paper
  // prints, from the same gross the totals block shows.
  test('prints a total discount and answers the payable amount beside the sums', () => {
    const plain = buildDocumentSnapshot(input()),
      discounted = buildDocumentSnapshot({
        ...input(),
        totalDiscount: { kind: 'percent', value: 1000, note: 'Treuerabatt' },
      });
    expect(plain).toMatchObject({
      netMinor: 16723,
      taxMinor: 3177,
      grossMinor: 19900,
    });
    expect(plain.html).not.toContain('Gesamtrabatt');
    expect(plain.payableMinor).toBeUndefined();
    expect(discounted).toMatchObject({
      // The stored position sums do not move; only the payable amount does.
      netMinor: 16723,
      taxMinor: 3177,
      grossMinor: 19900,
      payableMinor: 17910,
    });
    expect(discounted.html).toContain('Gesamtrabatt (Treuerabatt)');
    expect(discounted.html).toContain(
      '<tr><td>Zu zahlender Betrag</td><td>179,10 €</td></tr>',
    );
    // QW7: 179,10 € at 19 % is 150,50 € net and 28,60 € tax after the discount.
    expect(discounted.html).toContain(
      '<tr><td>Netto nach Rabatt</td><td>150,50 €</td></tr>',
    );
    expect(discounted.html).toContain(
      '<tr><td>Umsatzsteuer 19 % nach Rabatt</td><td>28,60 €</td></tr>',
    );
    expect(discounted.hash).not.toBe(plain.hash);
  });
  test('refuses a total discount above the gross instead of printing a zero', () => {
    expect(() =>
      buildDocumentSnapshot({
        ...input(),
        totalDiscount: { kind: 'amount', value: 19901 },
      }),
    ).toThrow(DocumentSnapshotError);
  });
});

test('passes an unexpected failure through instead of hiding it', () => {
  expect(() =>
    buildDocumentSnapshot({ ...input(), layout: undefined as never }),
  ).toThrow(TypeError);
});
