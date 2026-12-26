/**
 * DESIGN-81 (UX-Schritt 3): the document helpers of EventDocuments in
 * their own module: row and payment types, message wording, icons and the
 * payment preview. Pure code only, no panel state.
 */
import { Temporal } from '@js-temporal/polyfill';
import { exactMinorUnits } from './FilesPanel.js';
import { parseHundredths } from './decimal.js';

export type DocumentRow = {
  id: string;
  kind: string;
  templateId: string | null;
  eventId: string | null;
  contactId: string | null;
  number: string | null;
  state: 'draft' | 'final' | 'withdrawn';
  issuedAt: string;
  finalizedAt: string | null;
  mailSentAt?: string | null;
  netMinor: number;
  taxMinor: number;
  grossMinor: number;
  version: number;
  hasPricedLines?: boolean;
  // BKP019.0: the business axis of an offer, only present with include=offer.
  offerStatus?: OfferStatus | null;
  validUntil?: string | null;
  offerExpired?: boolean;
  predecessorDocumentId?: string | null;
  predecessorNumber?: string | null;
  // BKP019.a: how and when the customer accepted; it outlives a withdrawal.
  acceptedAt?: string | null;
  acceptanceChannel?: AcceptanceChannel | null;
  acceptanceNote?: string | null;
  acceptanceFileId?: string | null;
  acceptanceFileName?: string | null;
  acceptanceFileState?: 'available' | 'archived' | null;
  // BKP019.b: the offer a confirmation was copied from, only present with the
  // offer projection.
  sourceDocumentId?: string | null;
  sourceNumber?: string | null;
  // BKP019.c2: the direction of a correction and the state derived for a
  // finalized invoice or confirmation. Never stored on the row itself.
  correctionDirection?: 'credit' | 'debit' | null;
  correctionState?: 'none' | 'partial' | 'full' | null;
  remainingCredit?: number | null;
  // BKP019.d: how much money arrived and what is still open on a finalized
  // invoice. Both are derived on the server and never stored on the row.
  paymentState?: 'none' | 'partial' | 'paid' | null;
  openMinor?: number | null;
  // BKP019.c3.2: the role of an invoice (`final` = Schlussrechnung), the frozen
  // deduction of that finale and what arrived on the settled advances.
  invoiceRole?: 'final' | null;
  depositAppliedMinor?: number | null;
  depositPaidMinor?: number | null;
  // RG-07: the invoice dates. `dueDate` only exists once the document is final;
  // outside the invoice family all three are null.
  serviceDate?: string | null;
  paymentTermDays?: number | null;
  dueDate?: string | null;
  // RG-08: derived on the server from the due day and the open claim. `null`
  // means "no claim at all", so only `true` ever shows the badge.
  overdue?: boolean | null;
};
export type CreateKind =
  | 'offer'
  | 'order_confirmation'
  | 'deposit_invoice'
  | 'invoice'
  | 'final_invoice'
  | 'correction'
  | 'blank_invoice'
  | TemplateKind;
// VA-02: Bookitup's Mahnung, Lieferschein and Packliste start from one of
// their templates ("Dokumentenart -> Vorlage"), never blank.
export type TemplateKind = 'reminder' | 'delivery_note' | 'packing_list';
export const templateKinds = new Set<string>([
  'reminder',
  'delivery_note',
  'packing_list',
]);
export const isTemplateKind = (kind: string): kind is TemplateKind =>
  templateKinds.has(kind);
export type BlankInvoiceRequest = {
  eventId: string;
  contactId: string;
  requestId: string;
};
export const documentUuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function readBlankInvoiceRequest(key: string, eventId: string) {
  const body = sessionStorage.getItem(key);
  if (body === null) return null;
  try {
    const input = JSON.parse(body) as Partial<BlankInvoiceRequest> | null;
    if (
      input?.eventId === eventId &&
      typeof input.contactId === 'string' &&
      documentUuid.test(input.contactId) &&
      typeof input.requestId === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        input.requestId,
      )
    ) {
      return {
        eventId,
        contactId: input.contactId,
        requestId: input.requestId,
      };
    }
  } catch {
    // An unreadable request must be checked against the list before discarding.
  }
  return 'invalid' as const;
}
export type OfferStatus = 'sent' | 'accepted' | 'withdrawn';
export type CorrectionDirection = 'credit' | 'debit';
export type PaymentMethod = 'bank_transfer' | 'cash' | 'card' | 'other';
export type PaymentRow = {
  id: string;
  documentId: string;
  receivedOn: string;
  amountMinor: number;
  method: PaymentMethod;
  note: string | null;
  recordedAt: string;
  cancelledAt?: string | null;
  cancelNote?: string | null;
};
export type AcceptanceChannel = 'email' | 'phone' | 'pdf' | 'other';
// MAIL-EDITOR-01: the answer of the read-only preview route - the actual
// resolved content plus the names of placeholders without a value.
export type MailPreview = {
  subject: string;
  bodyHtml: string | null;
  bodyText: string;
  missing: string[];
};
export type MailTemplateOption = { id: string; name: string };
// MAIL-TPL-01d: one standard attachment of the applied template, carried as
// a reference to a library file.
export function pickerDate(date: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  return match ? `${match[3]}.${match[2]}.${match[1]}` : '';
}
export function attachmentSize(bytes: number | undefined) {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0)
    return 'unbekannt';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024)
    return `${(bytes / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 })} KiB`;
  return `${(bytes / (1024 * 1024)).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MiB`;
}
export function pickerFile(file: {
  id: string;
  label: string;
  sizeBytes: number;
  uploadedDate: string;
}) {
  return {
    id: 'file:' + file.id,
    label: file.label,
    detail: [pickerDate(file.uploadedDate), attachmentSize(file.sizeBytes)]
      .filter(Boolean)
      .join(' · '),
  };
}
export type MailFileAttachment = {
  libraryFileId: string;
  name: string;
  mediaType: string;
  sizeBytes: number;
};
// ATTACH-01a: one named attachment list; every removal asks first - also the
// document the mail was started for.
export type MailNamedAttachment = { id: string; label: string };
export type MailUpload = {
  file: File;
  requestId: string;
  state: 'pending' | 'done' | 'failed';
  message: string;
  retry: boolean;
  attachmentId?: string;
};

// MAIL-ATTACH-02: the stroke icons of the attachment field.
export function PaperclipIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m21 11-8.6 8.6a5 5 0 0 1-7-7L14 4a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4L15.6 7" />
    </svg>
  );
}
export function FileIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
    </svg>
  );
}

export function TrashButton({
  label,
  disabled,
  onConfirm,
}: {
  label: string;
  disabled: boolean;
  onConfirm: () => void;
}) {
  return (
    <button
      type="button"
      className="mail-editor-tool"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => {
        const name = label.replace(/ entfernen$/, '');
        if (!window.confirm(`„${name}“ wirklich aus dieser Mail entfernen?`))
          return;
        onConfirm();
      }}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M10 11v6" />
        <path d="M14 11v6" />
        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
        <path d="M3 6h18" />
        <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      </svg>
    </button>
  );
}
export type TemplateRow = {
  id: string;
  kind: string;
  name: string;
  state: string;
};
export type LibraryFileRow = {
  id: string;
  displayName: string;
  state: 'available' | 'archived' | 'rejected';
};
export const stateLabels: Record<DocumentRow['state'], string> = {
  draft: 'Entwurf',
  final: 'Finalisiert',
  withdrawn: 'Zurückgezogen',
};
// The business status is a second, independent line: a finalized offer can be
// sent, accepted or withdrawn and keeps its number and its PDF unchanged.
export const offerStatusLabels: Record<OfferStatus | 'unset', string> = {
  unset: 'Noch nicht versendet',
  sent: 'Versendet',
  accepted: 'Angenommen',
  withdrawn: 'Zurückgezogen',
};
// AG-06 names the four channels a customer can say yes through.
export const acceptanceChannelLabels: Record<AcceptanceChannel, string> = {
  email: 'E-Mail',
  phone: 'Telefon',
  pdf: 'Unterschriebenes PDF',
  other: 'Sonstiges',
};
// BKP019.c2: the cancellation state of an invoice is derived on the server from
// its finalized credit notes - the invoice itself is never rewritten.
export const correctionStateLabels: Record<
  'none' | 'partial' | 'full',
  string
> = {
  none: 'Nicht storniert',
  partial: 'Teilweise storniert',
  full: 'Storniert',
};
// DOC-CREATE-02-Rest: the dialog names the two directions the way the operator
// speaks about them. `credit` is the existing correction direction, `debit` its
// counterpart; the request body still carries the stored values.
export const correctionDirectionLabels: Record<CorrectionDirection, string> = {
  credit: 'Gutschrift (mindert den Betrag)',
  debit: 'Lastschrift (erhöht den Betrag)',
};
export const acceptanceChannels = Object.keys(
  acceptanceChannelLabels,
) as AcceptanceChannel[];
// BKP019.d: money that arrived is a record, not a status. "Offen" is the absence
// of a payment; "bezahlt" only exists because payments were entered.
// RG-08: "Überfällig" is the third, independent fact of a claim (due day passed
// while money is still open) and is shown as its own element, never merged here.
export const paymentStateLabels: Record<'none' | 'partial' | 'paid', string> = {
  none: 'Offen',
  partial: 'Teilweise bezahlt',
  paid: 'Bezahlt',
};
// Our own documented value set: the requirement names "Zahlweg" without a list.
export const paymentMethodLabels: Record<PaymentMethod, string> = {
  bank_transfer: 'Überweisung',
  cash: 'Bar',
  card: 'Karte',
  other: 'Sonstiges',
};
export const paymentMethods = Object.keys(
  paymentMethodLabels,
) as PaymentMethod[];
// The default of the date field is the tenant's own calendar day, never the
// browser's zone: a payment entered after midnight must not land on "tomorrow".
export function tenantToday(timeZone: string): string {
  return Temporal.Now.instant()
    .toZonedDateTimeISO(timeZone)
    .toPlainDate()
    .toString();
}
// DOC-ACCEPT-FIX-01: a stored acceptance instant is a real point in time; the
// datetime-local field of the correction wants the tenant's wall clock. Both
// read the same zone, so the prefill is exactly what the record displays.
export function acceptedInputValue(value: string, timeZone: string): string {
  const instant = Temporal.Instant.fromEpochMilliseconds(Date.parse(value)),
    local = instant.toZonedDateTimeISO(timeZone),
    pad = (part: number) => String(part).padStart(2, '0');
  return (
    local.toPlainDate().toString() +
    'T' +
    pad(local.hour) +
    ':' +
    pad(local.minute)
  );
}
// One wording per rejected payment; a 409 is never silently retried.
export function paymentFailureMessage(error: string): string {
  switch (error) {
    case 'request_conflict':
      return 'Die Zahlung stimmt mit dem gespeicherten Stand nicht überein. Bitte Zahlungsstand prüfen.';
    case 'overpaid':
      return 'Der Betrag übersteigt den offenen Restbetrag. Bitte Betrag prüfen.';
    case 'invalid_date':
      return 'Das Zahlungsdatum ist ungültig oder liegt in der Zukunft.';
    case 'invalid_amount':
      return 'Bitte einen Betrag größer als 0 eingeben.';
    case 'invalid_method':
      return 'Bitte einen gültigen Zahlweg wählen.';
    case 'invalid_note':
      return 'Die Notiz ist zu lang oder enthält unzulässige Zeichen.';
    case 'invalid_state':
    case 'invalid_kind':
      return 'Nur eine finalisierte Rechnung oder Anzahlungsrechnung nimmt Zahlungen an. Bitte Liste aktualisieren.';
    case 'not_found':
      return 'Die Rechnung wurde nicht gefunden. Bitte Liste aktualisieren.';
    default:
      return 'Zahlung konnte nicht erfasst werden. Bitte Angaben prüfen.';
  }
}
// One wording per rejected status change, shared by send/withdraw and accept.
export function statusChangeMessage(error: string): string {
  switch (error) {
    case 'conflict':
      return 'Der Stand wurde geändert. Bitte Liste aktualisieren, dann erneut wählen.';
    case 'invalid_transition':
      return 'Dieser Statuswechsel ist nicht zulässig.';
    case 'invalid_kind':
      return 'Nur ein finalisiertes Angebot hat einen Angebotsstatus.';
    case 'acceptance_conflict':
      return 'Für dieses Angebot ist bereits eine andere Annahme gespeichert. Bitte Liste aktualisieren.';
    case 'invalid_channel':
      return 'Bitte einen gültigen Annahmekanal wählen.';
    case 'invalid_time':
      return 'Der Annahmezeitpunkt ist ungültig oder liegt in der Zukunft.';
    case 'invalid_note':
      return 'Die Notiz ist zu lang oder enthält unzulässige Zeichen.';
    case 'invalid_attachment':
      return 'Der Anhang ist nicht mehr verfügbar. Bitte eine andere Datei wählen.';
    case 'not_found':
      return 'Die Datei wurde nicht gefunden. Bitte Liste aktualisieren.';
    default:
      return 'Statuswechsel nicht möglich.';
  }
}
// DOC-CREATE-02-Rest: one wording per creation kind for the two moments this
// screen has to speak instead of acting - the unclear answer that blocks every
// further creation, and the list read that lifts the block. Both wordings were
// inline switches for three kinds; the two new paths join the same contract.
export function uncertainCreateMessage(kind: CreateKind) {
  switch (kind) {
    case 'offer':
      return 'Der Angebotsstatus ist unklar. Bitte Angebote aktualisieren und vorhandene Einträge prüfen, bevor Sie erneut anlegen.';
    case 'order_confirmation':
      return 'Der Status der Auftragsbestätigung ist unklar. Bitte Dateien aktualisieren und vorhandene Einträge prüfen, bevor Sie erneut anlegen.';
    case 'invoice':
      return 'Der Status der Rechnung ist unklar. Bitte Dateien aktualisieren und vorhandene Rechnungen prüfen, bevor Sie erneut anlegen.';
    case 'final_invoice':
      return 'Der Status der Schlussrechnung ist unklar. Bitte Dateien aktualisieren und vorhandene Rechnungen prüfen, bevor Sie erneut anlegen.';
    case 'correction':
      return 'Der Status der Rechnungskorrektur ist unklar. Bitte Dateien aktualisieren und vorhandene Korrekturen prüfen, bevor Sie erneut anlegen.';
    case 'reminder':
    case 'delivery_note':
    case 'packing_list':
      return `Der Status der ${kindSingular[kind]} ist unklar. Bitte Dateien aktualisieren und vorhandene Einträge prüfen, bevor Sie erneut anlegen.`;
    default:
      return 'Der Status der Anzahlungsrechnung ist unklar. Bitte Dateien aktualisieren und vorhandene Anzahlungen prüfen, bevor Sie erneut anlegen.';
  }
}
export function reconciledCreateMessage(kind: CreateKind) {
  switch (kind) {
    case 'offer':
      return 'Liste aktualisiert. Bitte prüfen Sie vorhandene Angebote, bevor Sie erneut anlegen.';
    case 'order_confirmation':
      return 'Liste aktualisiert. Bitte prüfen Sie vorhandene Auftragsbestätigungen, bevor Sie erneut anlegen.';
    case 'invoice':
    case 'final_invoice':
      return 'Liste aktualisiert. Bitte prüfen Sie vorhandene Rechnungen, bevor Sie erneut anlegen.';
    case 'correction':
      return 'Liste aktualisiert. Bitte prüfen Sie vorhandene Korrekturen, bevor Sie erneut anlegen.';
    case 'reminder':
    case 'delivery_note':
    case 'packing_list':
      return `Liste aktualisiert. Bitte prüfen Sie vorhandene ${kindLabels[kind]}, bevor Sie erneut anlegen.`;
    default:
      return 'Liste aktualisiert. Bitte vorhandene Anzahlungen prüfen; der unklare Versuch lässt sich nicht sicher einer einzelnen Anzahlung zuordnen.';
  }
}
// BKP013.1: the event file owns one card per document kind that actually
// exists. The offer card is always shown because it also carries the existing
// creation surface; any other kind appears only with real stored rows, so no
// empty contract or questionnaire card is invented.
export const kindOrder = [
  'offer',
  'order_confirmation',
  'deposit_invoice',
  'invoice',
  'correction',
  'reminder',
  'delivery_note',
  'packing_list',
] as const;
export const kindLabels: Record<string, string> = {
  offer: 'Angebote',
  order_confirmation: 'Auftragsbestätigungen',
  deposit_invoice: 'Anzahlungsrechnungen',
  invoice: 'Rechnungen',
  correction: 'Rechnungskorrekturen',
  reminder: 'Mahnungen',
  delivery_note: 'Lieferscheine',
  packing_list: 'Packlisten',
};
export const otherKindLabel = 'Weitere Dateien';
export const knownKinds = new Set<string>(kindOrder);
// BKP019.b: every action label names the kind of its own row, so a confirmation
// is never read out as an offer. Offer wordings stay unchanged.
export const kindSingular: Record<string, string> = {
  offer: 'Angebot',
  order_confirmation: 'Auftragsbestätigung',
  deposit_invoice: 'Anzahlungsrechnung',
  invoice: 'Rechnung',
  correction: 'Rechnungskorrektur',
  reminder: 'Mahnung',
  delivery_note: 'Lieferschein',
  packing_list: 'Packliste',
};
export function kindName(entry: {
  kind: string;
  invoiceRole?: 'final' | null;
}) {
  // BKP019.c3.2: a final invoice names its role in every label it owns, so no
  // action of it is read out as a standard invoice.
  if (entry.kind === 'invoice' && entry.invoiceRole === 'final')
    return 'Schlussrechnung';
  return kindSingular[entry.kind] ?? 'Dokument';
}
// A customer reads the subject first, so it names what the document is for:
// "Angebot für Sommerfest am 12.07.2031 – AN-2031-0001". Missing parts fall
// away; the operator can still rewrite it in the form.
export function documentMailSubject(
  entry: { kind: string; invoiceRole?: 'final' | null; number: string | null },
  eventName: string | null | undefined,
  eventDate: string | null | undefined,
) {
  const name = eventName?.trim(),
    date =
      eventDate && /^\d{4}-\d{2}-\d{2}$/.test(eventDate)
        ? eventDate.split('-').reverse().join('.')
        : '',
    number = entry.number ? ' – ' + entry.number : '';
  if (!name) return (kindName(entry) + ' ' + (entry.number ?? '')).trim();
  return (
    kindName(entry) + ' für ' + name + (date ? ' am ' + date : '') + number
  );
}
// BKP019.b2: a confirmation draft owns its texts and positions exactly like an
// offer draft, so both open the one editor.
// BKP019.c1: an invoice draft copied from a confirmation is correctable the same
// way - a finalized document is never edited, its draft is.
// BKP019.c2b: a correction draft is the same right: its copied position text is
// correctable until finalization fixes it.
// BKP019.c3.1: a deposit draft is editable too - reducing the copied positions
// to the agreed advance is exactly the operator decision this draft is for.
export const editableDraftKinds = new Set<string>([
  'offer',
  'order_confirmation',
  'deposit_invoice',
  'invoice',
  'correction',
  'reminder',
  'delivery_note',
  'packing_list',
]);

// One off-shape row must never take the whole event file down with it.
export async function validDocuments(
  reply: Response,
  expectedEventId?: string,
): Promise<DocumentRow[]> {
  const rows = (await reply.json()) as DocumentRow[];
  if (!Array.isArray(rows)) {
    if (expectedEventId) throw new Error('invalid-document-list');
    return [];
  }
  const valid = rows.filter(
    (entry) =>
      entry &&
      stateLabels[entry.state] !== undefined &&
      Number.isFinite(Date.parse(entry.finalizedAt ?? entry.issuedAt)) &&
      Number.isFinite(entry.grossMinor) &&
      (!expectedEventId ||
        (entry.eventId === expectedEventId &&
          typeof entry.id === 'string' &&
          documentUuid.test(entry.id) &&
          knownKinds.has(entry.kind) &&
          typeof entry.issuedAt === 'string' &&
          (entry.finalizedAt === null ||
            typeof entry.finalizedAt === 'string'))),
  );
  if (expectedEventId && valid.length !== rows.length)
    throw new Error('invalid-document-list');
  return valid;
}

// MAIL-STATUS-01: the dialog only knows that the order exists - the outcome
// is decided later by the worker and shown in the event's mail list.
export const queuedMessage =
  'Mail in der Warteschlange. Den Versandstatus zeigt der Bereich „E-Mails“.';
// QW5: a planned mail waits on purpose until its time.
export const plannedMessage =
  'Mail geplant. Bis zum Sendezeitpunkt lässt sie sich im Bereich „E-Mails“ wieder aufheben.';

// The event file is where an offer is born: it owns the contact and the date
// that the template placeholders need.
export function PaymentPreview({
  entry,
  amount,
  date,
  method,
  payments,
}: {
  entry: DocumentRow;
  amount: string;
  date: string;
  method: PaymentMethod;
  payments: PaymentRow[];
}) {
  let entered: number | null = null;
  try {
    const parsed = parseHundredths(amount);
    if (parsed > 0) entered = parsed;
  } catch {
    // Incomplete input has no calculable remainder yet.
  }
  const open = entry.openMinor ?? null;
  const remainder = open !== null && entered !== null ? open - entered : null;
  const money = (value: number | null) =>
    value === null
      ? '—'
      : (value < 0 ? '−' : '') +
        (exactMinorUnits(Math.abs(value)) ?? '—') +
        ' €';
  const duplicate =
    entered !== null &&
    payments.some(
      (payment) =>
        !payment.cancelledAt &&
        payment.amountMinor === entered &&
        payment.method === method &&
        payment.receivedOn === date,
    );
  return (
    <section
      className="document-payment-preview"
      aria-label="Zahlungsübersicht"
    >
      <p>
        <strong>{entry.number ?? 'Rechnung'}</strong> · Offen {money(open)} ·
        Eingabe {money(entered)} · Rest {money(remainder)}
      </p>
      {duplicate && (
        <p role="status">
          Mögliche doppelte Zahlung: Datum, Betrag und Zahlweg stimmen überein.
          Bitte prüfen.
        </p>
      )}
      {remainder !== null && remainder < 0 && (
        <p role="status">
          Der Betrag übersteigt den offenen Betrag. Bitte prüfen.
        </p>
      )}
    </section>
  );
}
