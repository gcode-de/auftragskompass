import { dateText, exactMinorUnits, type FileRow } from './FilesPanel.js';

// PAY-REMIND-01: the wording of a friendly first reminder. The greeting and the
// closing come from the salutation settings; everything else is plain text the
// operator reads and may change before it leaves.
export const reminderDays = 7;

export function reminderSubject(row: FileRow) {
  return 'Zahlungserinnerung: Rechnung ' + (row.number ?? '');
}
export function reminderText(row: FileRow, informal: boolean, until: string) {
  const amount = exactMinorUnits(row.openMinor ?? 0) + ' €',
    what = row.paymentState === 'partial' ? 'noch ein Rest von' : 'noch',
    due = row.dueDate ? ` Fällig war sie am ${dateText(row.dueDate)}.` : '';
  return [
    '{{greeting}},',
    `vielleicht ist es im Alltag untergegangen: Für ${informal ? 'deine' : 'Ihre'} Rechnung ${row.number ?? ''} vom ${dateText(row.issuedDate)} sind ${what} ${amount} offen.${due}`,
    `${informal ? 'Bitte überweise' : 'Bitte überweisen Sie'} den Betrag bis zum ${dateText(until)}. Die Rechnung hängt noch einmal als PDF an.`,
    `Falls sich ${informal ? 'deine' : 'Ihre'} Zahlung mit dieser Mail überschnitten hat, ist alles erledigt.`,
    '{{closing}}',
  ].join('\n\n');
}
/** Without a stored contact the greeting and the closing stay neutral. */
export function reminderFallback(text: string, informal: boolean) {
  return text
    .replaceAll('{{greeting}}', informal ? 'Hallo' : 'Guten Tag')
    .replaceAll(
      '{{closing}}',
      informal ? 'Viele Grüße' : 'Mit freundlichen Grüßen',
    )
    .replace(/^([^\n]*),,/, '$1,');
}
/** The closing is dropped when the signature already says the same words. */
export function withoutDoubleClosing(text: string, signatureHtml: string) {
  const lines = text.trimEnd().split('\n'),
    last = lines.at(-1)!.trim().replace(/,$/, '');
  return last && signatureHtml.includes(last)
    ? lines.slice(0, -1).join('\n').trimEnd()
    : text;
}
export function plainMailHtml(text: string) {
  const escaped = text
    .trim()
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
  return escaped
    .split(/\n{2,}/)
    .map((block) => '<p>' + block.replaceAll('\n', '<br>') + '</p>')
    .join('');
}
