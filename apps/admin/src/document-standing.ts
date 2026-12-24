// DESIGN-102: the one state that tells the operator whether a document still
// needs something. Shared by the document index and the event's documents, so
// one document never stands differently in two places.
export type DocumentStanding = { label: string; tone: 'open' | 'ok' | 'late' };

export function documentStanding(row: {
  kind: string;
  state: string;
  offerStatus?: string | null;
  offerExpired?: boolean;
  paymentState?: string | null;
  openMinor?: number | null;
  overdue?: boolean | null;
}): DocumentStanding | null {
  if (row.state === 'draft') return { label: 'Entwurf', tone: 'open' };
  if (row.state === 'withdrawn')
    return { label: 'Zurückgezogen', tone: 'open' };
  if (row.kind === 'offer') {
    if (row.offerStatus === 'accepted')
      return { label: 'Angenommen', tone: 'ok' };
    if (row.offerStatus === 'withdrawn')
      return { label: 'Zurückgezogen', tone: 'open' };
    return row.offerExpired
      ? { label: 'Abgelaufen', tone: 'late' }
      : { label: 'Offen', tone: 'open' };
  }
  if (row.paymentState) {
    if (row.paymentState === 'paid') return { label: 'Bezahlt', tone: 'ok' };
    if (row.overdue) return { label: 'Überfällig', tone: 'late' };
    // Credited or covered by advances in full: nothing arrived, nothing is due.
    if (row.openMinor === 0) return { label: 'Ausgeglichen', tone: 'ok' };
    return { label: 'Offen', tone: 'open' };
  }
  // A final confirmation or correction asks for nothing.
  return null;
}
