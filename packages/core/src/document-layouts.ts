import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { database } from './database.js';
import {
  documentLayouts,
  documentLines,
  documentTemplatePositions,
  documents,
  products,
  tenants,
} from './schema.js';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { appendAudit } from './audit.js';
import {
  DocumentPdfError,
  documentFooterGrid,
  renderDocumentPdf,
  type PdfRenderer,
} from './document-pdf.js';
import { StorageError, type StorageAdapter } from './storage.js';
import {
  DocumentTotalsError,
  documentTotals,
  formatDocumentDate,
  formatMinorUnits,
  type TotalsLine,
} from './document-totals.js';
import { validityDate } from './document-snapshot.js';
import {
  assertTemplateText,
  documentTemplateFields,
  DocumentTemplateError,
  quantityOnlyKinds,
  renderTemplate,
  type DocumentKind,
  type DocumentTemplateInput,
  type TemplatePlaceholder,
} from './document-templates.js';

export class DocumentLayoutError extends Error {
  constructor(
    readonly reason:
      | 'not_found'
      | 'conflict'
      | 'invalid_tax_number'
      | 'invalid_small_business_note'
      | 'invalid_vat_rate'
      | 'invalid_bank_account'
      | 'invalid_logo'
      | 'logo_too_large'
      | 'missing_reference'
      | 'invalid_template'
      | 'preview_failed',
  ) {
    super('Document layout rejected');
  }
}

export const logoLimit = 512 * 1024;

/**
 * DOC-RG04-01: the tax number or VAT ID an invoice must name (§ 14 Abs. 4 Nr. 2
 * UStG asks for one of the two). A USt-IdNr has 11 characters, a German
 * Steuernummer 13; 100 leaves room for a label a business prefixes.
 */
export const taxNumberMaxLength = 100;

/** KU-01: the statement under the sums is a sentence or two, not a page. */
export const smallBusinessNoteMaxLength = 500;

// The declared media type only counts when the bytes agree with it; otherwise
// a renamed text file would end up inside a customer-facing PDF.
export function assertLogo(
  bytes: Buffer,
  declared: string,
): 'image/png' | 'image/jpeg' {
  if (!Buffer.isBuffer(bytes) || !bytes.byteLength)
    throw new DocumentLayoutError('invalid_logo');
  if (bytes.byteLength > logoLimit)
    throw new DocumentLayoutError('logo_too_large');
  const png = bytes
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
    sniffed = png ? 'image/png' : jpeg ? 'image/jpeg' : null;
  if (!sniffed || sniffed !== declared)
    throw new DocumentLayoutError('invalid_logo');
  return sniffed;
}

export type DocumentLayoutInput = {
  senderName: string;
  senderStreet: string;
  senderPostalCode: string;
  senderCity: string;
  primaryColor: string;
  textColor: string;
  fontFamily: 'system' | 'sans' | 'serif';
  showPageNumbers: boolean;
  showPositionNumbers: boolean;
  footerLeft?: string;
  footerCenter?: string;
  footerRight?: string;
  bankAccount?: string;
  /**
   * DOC-RG04-01: the tax number or VAT ID this business prints - one field,
   * because the law asks for one of the two. `undefined` keeps the stored value,
   * `null` and blank text clear it. Absent means no line and no byte of change.
   */
  taxNumber?: string | null;
  /**
   * KU-01: the small business rule of § 19 UStG. `undefined` keeps the stored
   * switch; a document is only printed tax-free when every position is at 0 %.
   */
  smallBusiness?: boolean;
  /** KU-01: the statement printed under the sums while the rule is on. */
  smallBusinessNote?: string;
  /**
   * BKP019.c2: the printed reference of a correction - a print option, never a
   * stored layout field. `documents.ts` builds it per render and the snapshot
   * forwards the layout object unchanged, so a document without a reference
   * keeps byte-identical HTML. `save` strips it, and no route accepts it.
   */
  correctionReference?: DocumentCorrectionReference;
  /**
   * BKP019.c3.2: the settlement block of a final invoice - the same kind of print
   * option as the correction reference. Only a final invoice with a source
   * carries it, so every other document keeps byte-identical HTML.
   */
  depositReference?: DocumentDepositReference;
  /**
   * RG-07: the two date lines of an invoice. A print option like the two above:
   * it is only set where a value exists, and `save` strips it, so no route can
   * store it and no document without a value changes a byte.
   */
  invoiceDates?: DocumentInvoiceDates;
  /**
   * DOC-PRODUCT-01.5: the comment-level discount of this document - a print
   * option like the three above, built by `document-snapshot` from the stored
   * kind/value/note. A document without one keeps byte-identical HTML.
   */
  totalDiscount?: DocumentTotalDiscount;
};

/**
 * RG-07: what an invoice prints about its service day and its payment term. The
 * days are an input, the due day is the frozen consequence; both arrive already
 * formatted the way the PDF prints dates, so this block formats nothing.
 */
export type DocumentInvoiceDates = {
  /** Service day, `dd.mm.yyyy`; absent when none was entered. */
  serviceDate?: string;
  /** Agreed term in days, printed together with the due day. */
  paymentTermDays?: number;
  /** Due day, `dd.mm.yyyy`; absent while no term was agreed. */
  dueDate?: string;
  /**
   * RG-07b: the account the invoice prints, word for word and possibly
   * multi-line. Absent when none was entered, so every document without one
   * keeps byte-identical HTML.
   */
  bankAccount?: string;
};

/**
 * DOC-PRODUCT-01.5: what the paper says about a comment-level discount. The
 * deduction and the payable amount are resolved once by `document-snapshot`, so
 * the print cannot disagree with the claim of the stored document.
 */
export type DocumentTotalDiscount = {
  kind: 'percent' | 'amount' | 'net_amount';
  /** Basis points for `percent`, minor units for both amounts - as entered. */
  value: number;
  /** Free text an operator typed; escaped and line-broken at render time. */
  note?: string;
  /** The resolved deduction in minor units. */
  discountMinor: number;
  /** `gross - discountMinor`: the amount the document asks for. */
  payableMinor: number;
  /**
   * QW7: net and tax of every rate after its share of the discount; absent on
   * a layout rendered before QW7, which then prints no breakdown.
   */
  taxGroups?: readonly {
    taxBasisPoints: number;
    netMinor: number;
    taxMinor: number;
  }[];
};

/**
 * BKP019.c3.2: what a final invoice prints about the advances it settles. All
 * three amounts are gross magnitudes in minor units; the deduction is the frozen
 * sum of the finalized advances, and "davon geleistet" is a display value that is
 * read at render time and never deducted a second time.
 */
export type DocumentDepositReference = {
  /** Number of the confirmation the settled advances belong to. */
  number: string;
  /** Its issue date, already formatted the way the PDF prints dates. */
  date: string;
  /** Frozen deduction: the gross of the finalized advances of that order. */
  appliedMinor: number;
  /** Payments recorded on exactly those advances - display only. */
  paidMinor: number;
  /** This invoice's printed gross minus the deduction. */
  payableMinor: number;
};

/**
 * What a correction prints about the document it corrects. Every amount is a
 * magnitude in minor units, exactly like the stored ones; the direction is what
 * turns them into a credit or a follow-up charge. DOC-PRODUCT-01.5: the amounts
 * are already the discounted payable sums - the same numbers the claim uses.
 */
export type DocumentCorrectionReference = {
  /** Number of the corrected document, e.g. `RE-2030-0001`. */
  number: string;
  /** Its issue date, already formatted the way the PDF prints dates. */
  date: string;
  direction: 'credit' | 'debit';
  /** What the corrected document asks for, discount included. */
  sourcePayableMinor: number;
  /** This correction's own payable amount. */
  correctionPayableMinor: number;
  /** What stays open after this correction. */
  correctedPayableMinor: number;
};

const fontStacks: Record<DocumentLayoutInput['fontFamily'], string> = {
  system: '"Open Sans", system-ui, "Segoe UI", sans-serif',
  sans: '"Open Sans", "Helvetica Neue", Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
};

const fictionalPreviewLayout: DocumentLayoutInput = {
  senderName: 'Fiktive Inhaltsvorschau',
  senderStreet: 'Example Street 1',
  senderPostalCode: '12345',
  senderCity: 'Example Town',
  primaryColor: '#444444',
  textColor: '#1b1b1b',
  fontFamily: 'system',
  showPageNumbers: false,
  showPositionNumbers: true,
};

// Every interpolated value goes through this before it reaches markup.
export function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character]!,
  );
}

function lines(html: string): string {
  return escapeHtml(html).replace(/\r?\n/g, '<br>');
}

// One printed sentence, not a block: repeated whitespace from the event row
// becomes a single space so a name or a place can never reflow the heading.
function oneLine(value: string | undefined): string | undefined {
  const text = value?.replace(/\s+/g, ' ').trim();
  return text || undefined;
}

/**
 * DOC-RG04-01: the tax number or VAT ID a business prints is free text an
 * operator typed - no checksum, no country check, no format judgement, exactly
 * like the printed account of RG-07b. Trimmed and bounded, with real line breaks
 * as the only control characters; a blank text clears the field like `null`.
 */
export function taxNumberOf(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string')
    throw new DocumentLayoutError('invalid_tax_number');
  // Every line-ending style becomes the one the printer understands, so a
  // pasted Windows block is not refused for its dialect.
  const trimmed = value.replace(/\r\n?/g, '\n').trim();
  if (!trimmed) return null;
  if (
    trimmed.length > taxNumberMaxLength ||
    [...trimmed].some((character) => {
      const code = character.codePointAt(0)!;
      return code !== 0x0a && (code < 0x20 || (code >= 0x7f && code <= 0x9f));
    })
  )
    throw new DocumentLayoutError('invalid_tax_number');
  return trimmed;
}

/**
 * KU-01: the § 19 statement is free text like the tax number: trimmed, bounded,
 * line breaks as the only control characters - and never blank, because the
 * rule without its statement would print a document without a tax and without
 * a reason.
 */
export function smallBusinessNoteOf(value: unknown): string {
  if (typeof value !== 'string')
    throw new DocumentLayoutError('invalid_small_business_note');
  const trimmed = value.replace(/\r\n?/g, '\n').trim();
  if (
    !trimmed ||
    trimmed.length > smallBusinessNoteMaxLength ||
    [...trimmed].some((character) => {
      const code = character.codePointAt(0)!;
      return code !== 0x0a && (code < 0x20 || (code >= 0x7f && code <= 0x9f));
    })
  )
    throw new DocumentLayoutError('invalid_small_business_note');
  return trimmed;
}

// The event date is independent of the date the document was issued.
function eventLine(
  values: Partial<Record<TemplatePlaceholder, string>>,
): string {
  const name = oneLine(values.event),
    day = oneLine(values.date),
    place = oneLine(values.location);
  if (!name && !day && !place) return '';
  const context = [name, place].filter(Boolean).join(' - ');
  return `    <p>${escapeHtml(
    `für das Event${day ? ` am ${day}` : ''}${context ? ` (${context})` : ''}`,
  )}</p>\n`;
}

const documentTitles: Record<DocumentKind, string> = {
  invoice: 'Rechnung',
  offer: 'Angebot',
  order_confirmation: 'Auftragsbestätigung',
  deposit_invoice: 'Anzahlungsrechnung',
  correction: 'Rechnungskorrektur',
  reminder: 'Mahnung',
  delivery_note: 'Lieferschein',
  packing_list: 'Packliste',
};

// Basis points to a plain percentage: 1900 -> '19', 750 -> '7,50'.
function percent(basisPoints: number): string {
  const whole = Math.floor(basisPoints / 100),
    rest = basisPoints % 100;
  return rest ? `${whole},${String(rest).padStart(2, '0')}` : String(whole);
}

export type DocumentInfoLine = { kind: 'info'; description: string };

export type DocumentLineInput =
  | (TotalsLine & {
      kind?: never;
      description: string;
      infoText?: string;
      unit: string;
    })
  | DocumentInfoLine;
export type DocumentRenderInput = {
  layout: DocumentLayoutInput;
  // A supplementary correction PDF uses its own heading.
  kind?: DocumentKind;
  documentNumber: string;
  issuedAt: Date;
  validUntil?: string;
  timeZone: string;
  recipientName: string;
  recipientAddress: string;
  subject: string;
  introText: string;
  outroText: string;
  lines: readonly DocumentLineInput[];
  details?: ReadonlyArray<{ label: string; value: string }>;
  values: Partial<Record<TemplatePlaceholder, string>>;
  logoDataUri?: string;
};

// Deterministic by construction: no clock, no locale lookup beyond the tenant
// timezone, and prices formatted by hand rather than by Intl currency.
export function renderDocumentHtml(input: DocumentRenderInput): string {
  const { layout } = input,
    serviceLines = input.lines.filter((line) => line.kind !== 'info'),
    hasOptional = serviceLines.some((line) => line.optional),
    // DOC-NET-BOLD-01: a net document reads net first, so its net sum prints
    // bold like the gross total. Gross documents keep their exact bytes.
    netDocument =
      serviceLines.length > 0 &&
      serviceLines.every((line) => line.priceBasis === 'net'),
    totals = documentTotals(serviceLines),
    // BKP019.c2: a credit note prints the signed sum of the same magnitudes it
    // stores - the negation happens here, never in `document-totals` and never
    // in the row. Positive amounts stay positive for a debit.
    reference = layout.correctionReference,
    // BKP019.c3.2: the settlement block of a final invoice. Every amount is a
    // gross magnitude; nothing here is signed and nothing is deducted twice.
    settlement = layout.depositReference,
    sign = reference?.direction === 'credit' ? -1 : 1,
    printed = (minor: number) => sign * minor,
    // KU-01: tax-free paper only when the rule is on *and* nothing is taxed,
    // so a correction of an older taxed invoice never hides its tax.
    // VA-01: a delivery note or packing list lists what goes out - quantity
    // and unit only, no price column, no totals and no tax statement.
    quantityOnly =
      input.kind !== undefined && quantityOnlyKinds.has(input.kind),
    smallBusinessNote =
      !quantityOnly &&
      layout.smallBusiness &&
      layout.smallBusinessNote?.trim() &&
      serviceLines.every((line) => line.taxBasisPoints === 0)
        ? layout.smallBusinessNote.trim()
        : undefined;
  const subject = renderTemplate(input.subject, input.values);
  const title = input.kind
    ? `${input.kind === 'invoice' && settlement ? 'Schlussrechnung' : documentTitles[input.kind]} Nr. ${input.documentNumber}`
    : subject;
  let position = 0;
  const rows = input.lines.map((line) => {
      if (line.kind === 'info')
        return `    <tr class="position-info"><td colspan="${(layout.showPositionNumbers ? 5 : 4) - (quantityOnly ? 2 : 0)}">${lines(line.description)}</td></tr>`;
      if (quantityOnly) {
        position += 1;
        const cells = [
          ...(layout.showPositionNumbers ? [String(position)] : []),
          (line.optional ? 'Optional: ' : '') +
            escapeHtml(line.description) +
            (line.infoText
              ? `<br><span class="position-info-text">${lines(line.infoText)}</span>`
              : ''),
          `${line.quantity} ${escapeHtml(line.unit)}`,
        ];
        return `    <tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
      }
      const computed = totals.lines[position]!;
      position += 1;
      // A fixed amount replaces the percentage in the same span - never both,
      // and never a new CSS rule. NULL keeps the old percentage print.
      const discount =
        line.discountAmountMinor === undefined ||
        line.discountAmountMinor === null
          ? line.discountBasisPoints
            ? `<br><span class="position-discount">Rabatt ${percent(line.discountBasisPoints)} %</span>`
            : ''
          : `<br><span class="position-discount">Rabatt ${formatMinorUnits(line.discountAmountMinor)} €</span>`;
      const cells = [
        ...(layout.showPositionNumbers ? [String(position)] : []),
        (line.optional ? 'Optional: ' : '') +
          escapeHtml(line.description) +
          (line.infoText
            ? `<br><span class="position-info-text">${lines(line.infoText)}</span>`
            : '') +
          discount,
        `${formatMinorUnits(line.unitPriceMinor)} €`,
        `${line.quantity} ${escapeHtml(line.unit)}`,
        // A row reads in its own price basis: a net unit price leads to the
        // net line amount, a gross one to the gross amount. The tax is added
        // only once, in the totals block below.
        `${formatMinorUnits(
          line.priceBasis === 'net' ? computed.netMinor : computed.grossMinor,
        )} €`,
      ];
      return `    <tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
    }),
    head = quantityOnly
      ? [
          ...(layout.showPositionNumbers ? ['Pos.'] : []),
          'Beschreibung',
          'Menge',
        ]
      : [
          ...(layout.showPositionNumbers ? ['Pos.'] : []),
          'Beschreibung',
          'Einzelpreis',
          'Menge',
          'Preis',
        ],
    taxRows =
      totals.taxGroups
        .map(
          (group) =>
            `      <tr><td>Umsatzsteuer ${percent(
              group.taxBasisPoints,
            )} %</td><td>${formatMinorUnits(printed(group.taxMinor))} €</td></tr>`,
        )
        .join('\n') ||
      (hasOptional
        ? ''
        : '      <tr><td>Umsatzsteuer 0 %</td><td>0,00 €</td></tr>');
  const mainTotals =
    !quantityOnly && (serviceLines.length > 0 || input.lines.length === 0)
      ? `    <table class="totals totals-main">
${hasOptional ? '      <caption class="totals-note">Optionale Positionen sind nicht in der Gesamtsumme berücksichtigt.</caption>\n' : ''}${
          smallBusinessNote
            ? `      <tr><td>Gesamtbetrag</td><td>${formatMinorUnits(printed(totals.grossMinor))} €</td></tr>`
            : `      <tr${netDocument ? ' class="totals-net"' : ''}><td>Netto</td><td>${formatMinorUnits(printed(totals.netMinor))} €</td></tr>
${taxRows}
      <tr><td>Brutto</td><td>${formatMinorUnits(printed(totals.grossMinor))} €</td></tr>`
        }
    </table>
`
      : '';
  // DOC-PRODUCT-01.5: a discount for the whole document prints below the sum
  // block, never inside it - the position sums and the tax rows stay exactly as
  // they are. No new CSS rule: the block reuses the existing `.totals` table.
  // The amount carries the sign of the document, like every printed magnitude,
  // and the one final payable line belongs to the settlement or correction block
  // when one exists, so the paper never shows two contradicting totals.
  // QW7: below the deduction, net and tax of every rate after its share of the
  // discount - the Entgeltminderung on paper. One rate needs no rate label on
  // the net line.
  const discountGroups = smallBusinessNote
      ? []
      : (layout.totalDiscount?.taxGroups ?? []),
    discountTaxRows = discountGroups
      .map(
        (group) =>
          `      <tr><td>Netto nach Rabatt${
            discountGroups.length > 1
              ? ` (${percent(group.taxBasisPoints)} %)`
              : ''
          }</td><td>${formatMinorUnits(printed(group.netMinor))} €</td></tr>
      <tr><td>Umsatzsteuer ${percent(group.taxBasisPoints)} % nach Rabatt</td><td>${formatMinorUnits(
        printed(group.taxMinor),
      )} €</td></tr>
`,
      )
      .join('');
  const discountBlock =
    layout.totalDiscount && !quantityOnly
      ? `    <table class="totals">
      <tr><td>Gesamtrabatt${
        // DOC-DISCOUNT-NET-01: a net amount prints as typed; the rows below
        // show what it leaves of net and tax.
        layout.totalDiscount.kind === 'net_amount' ? ' netto' : ''
      }${
        layout.totalDiscount.note
          ? ` (${lines(layout.totalDiscount.note)})`
          : ''
      }</td><td>${formatMinorUnits(
        -printed(
          layout.totalDiscount.kind === 'net_amount'
            ? layout.totalDiscount.value
            : layout.totalDiscount.discountMinor,
        ),
      )} €</td></tr>
${discountTaxRows}${
          settlement || reference
            ? ''
            : `      <tr><td>Zu zahlender Betrag</td><td>${formatMinorUnits(
                printed(layout.totalDiscount.payableMinor),
              )} €</td></tr>\n`
        }    </table>
`
      : '';
  const bankAccount = layout.bankAccount?.trim(),
    footer = [
      layout.footerLeft,
      layout.footerCenter,
      layout.footerRight,
      ...(bankAccount ? [bankAccount] : []),
    ].map((column) => (column ?? '').replace(/\r\n/g, '\n').trim()),
    hasFooter = footer.some(Boolean),
    // Keep the no-footer rendering byte-identical when this layout is absent.
    footerStyles = hasFooter
      ? `      .document-footer { ${documentFooterGrid} margin-top: 6mm; font-size: 8pt; overflow-wrap: anywhere; }\n`
      : `      .document-footer { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 2mm; margin-top: 6mm; font-size: 8pt; overflow-wrap: anywhere; }
      .document-footer div:nth-child(2) { text-align: center; }
`,
    pageNumbers =
      layout.showPageNumbers && !hasFooter
        ? `      @page {
        @bottom-center {
          content: "Seite " counter(page) " von " counter(pages);
          color: ${layout.primaryColor};
          font-family: ${fontStacks[layout.fontFamily]};
          font-size: 8pt;
          vertical-align: bottom;
          padding-bottom: 3mm;
        }
      }
`
        : '';
  return `<!doctype html>
<html lang="de">
  <head>
    <meta charset="utf-8">
    <title>${escapeHtml(input.documentNumber)}</title>
    <style>
      body { color: ${layout.textColor}; font-family: ${fontStacks[layout.fontFamily]}; font-size: 10pt; margin: 18mm 20mm; }
      h1 { font-size: 16pt; font-weight: normal; margin: 0; overflow-wrap: anywhere; }
      .title { display: flex; align-items: baseline; justify-content: space-between; gap: 5mm; margin: 6mm 0 3mm; }
      .title time { white-space: nowrap; }
      .sender { border-bottom: 1px solid #aaaaaa; font-size: 8pt; padding-bottom: 1mm; }
      address { font-style: normal; }
      table { border-collapse: collapse; width: 100%; }
      thead { background: #eeeeee; }
      th { text-align: left; }
      td, th { padding: 1.5mm 1mm; vertical-align: top; }
      .positions { font-size: 9pt; overflow-wrap: anywhere; }
      .positions tr, .totals { break-inside: avoid; }
      .positions td:nth-last-child(3), .positions th:nth-last-child(3),
      td:last-child, th:last-child { text-align: right; }
      .positions th:nth-last-child(5), .positions td:nth-last-child(5),
      .positions td:nth-last-child(3), .positions td:last-child,
      .totals td { white-space: nowrap; }
      .positions td:nth-last-child(3), .positions td:last-child { width: 13%; }
      .positions td:nth-last-child(2) { width: 12%; white-space: nowrap; }
${input.lines.length > serviceLines.length ? `      .positions .position-info td { width: auto; text-align: left; white-space: normal; }\n` : ''}${
    quantityOnly
      ? `      .positions.quantities td:nth-child(n), .positions.quantities th:nth-child(n) { width: auto; white-space: normal; text-align: left; }
      .positions.quantities td:last-child, .positions.quantities th:last-child { width: 18%; white-space: nowrap; text-align: right; }
`
      : ''
  }      .position-discount { font-size: 8pt; }
      .totals { margin-top: 3mm; margin-left: auto; width: auto; min-width: 60mm; font-size: 9pt; }
      .totals tr:last-child { background: #eeeeee; font-weight: bold; }
      .totals-main { width: 100%; }
${hasOptional ? '      .totals-note { caption-side: bottom; text-align: left; padding-top: 1.5mm; }\n' : ''}${netDocument ? '      .totals-net { font-weight: bold; }\n' : ''}      .totals-main tr:not(:last-child) td:first-child { text-align: right; }
      .totals-main td:last-child { width: 23%; }
${footerStyles}      @media print {
        body { margin: 0; }
        .document-footer { display: none; }
      }
${pageNumbers}      .logo { display: block; max-height: 25mm; max-width: 50mm; width: auto; height: auto; margin-left: auto; margin-bottom: 2mm; }
    </style>
  </head>
  <body>
${
  input.logoDataUri
    ? `    <img class="logo" src="${escapeHtml(input.logoDataUri)}" alt="">\n`
    : ''
}    <p class="sender">${[
    layout.senderName,
    layout.senderStreet,
    layout.senderPostalCode + ' ' + layout.senderCity,
  ]
    .map(escapeHtml)
    .join(' · ')}${
    // DOC-RG04-01: the tax number sits right under the sender address - the
    // place an invoice names the business, and the place Bookitup prints it.
    // `lines()` escapes and line-breaks the value like the printed account, so
    // no new CSS rule appears and a layout without one keeps every byte.
    layout.taxNumber
      ? `<br>Steuernummer / USt-IdNr: ${lines(layout.taxNumber)}`
      : ''
  }</p>
    <address>${lines(input.recipientName + '\n' + input.recipientAddress)}</address>
${input.kind ? '' : `    <p>Nummer ${escapeHtml(input.documentNumber)}</p>\n`}${
    reference
      ? `    <p>Korrektur zu ${escapeHtml(reference.number)} vom ${escapeHtml(reference.date)}</p>\n`
      : ''
  }${
    input.validUntil
      ? `    <p>Gültig bis ${escapeHtml(input.validUntil)}</p>\n`
      : ''
  }${
    layout.invoiceDates?.serviceDate
      ? `    <p>Leistungsdatum ${escapeHtml(
          layout.invoiceDates.serviceDate,
        )}</p>\n`
      : ''
  }${
    layout.invoiceDates?.dueDate !== undefined &&
    layout.invoiceDates.paymentTermDays !== undefined
      ? `    <p>Zahlungsziel: ${layout.invoiceDates.paymentTermDays} Tage, fällig ${escapeHtml(
          layout.invoiceDates.dueDate,
        )}</p>\n`
      : ''
  }${
    // RG-07b: the account prints word for word under the due line. `lines()`
    // escapes the text and turns a real line break into a `<br>` - no new CSS
    // rule, because the shared `<style>` block must stay identical for every
    // document that has no account.
    !bankAccount && layout.invoiceDates?.bankAccount
      ? `    <p>Bankverbindung: ${lines(layout.invoiceDates.bankAccount)}</p>\n`
      : ''
  }    <div class="title">
      <h1>${escapeHtml(title)}</h1>
      <time>Datum ${formatDocumentDate(input.issuedAt, input.timeZone)}</time>
    </div>
${eventLine(input.values)}    <p>${lines(renderTemplate(input.introText, input.values))}</p>
${
  input.details
    ? input.details
        .map(
          ({ label, value }) =>
            `    <p><strong>${escapeHtml(label)}</strong><br>${lines(value)}</p>\n`,
        )
        .join('')
    : `    <table class="positions${quantityOnly ? ' quantities' : ''}">
      <thead><tr>${head.map((cell) => `<th>${cell}</th>`).join('')}</tr></thead>
      <tbody>
${rows.join('\n')}
      </tbody>
    </table>
${mainTotals}${discountBlock}`
}${
    settlement
      ? `    <p>Schlussrechnung zu ${escapeHtml(settlement.number)} vom ${escapeHtml(
          settlement.date,
        )}</p>
    <table class="totals">
      <tr><td>Anzahlungen gesamt</td><td>${formatMinorUnits(
        settlement.appliedMinor,
      )} €</td></tr>
      <tr><td>davon geleistet</td><td>${formatMinorUnits(
        settlement.paidMinor,
      )} €</td></tr>
      <tr><td>Zu zahlender Betrag</td><td>${formatMinorUnits(
        settlement.payableMinor,
      )} €</td></tr>
    </table>\n`
      : ''
  }${
    reference
      ? `    <table class="totals">
      <tr><td>Rechnungsbetrag</td><td>${formatMinorUnits(reference.sourcePayableMinor)} €</td></tr>
      <tr><td>${
        reference.direction === 'credit'
          ? 'Offene Gutschrift'
          : 'Nachberechnung'
      }</td><td>${formatMinorUnits(
        printed(reference.correctionPayableMinor),
      )} €</td></tr>
      <tr><td>Korrigierter Betrag</td><td>${formatMinorUnits(
        reference.correctedPayableMinor,
      )} €</td></tr>
    </table>\n`
      : ''
  }${
    smallBusinessNote
      ? `    <p class="small-business-note">${lines(smallBusinessNote)}</p>\n`
      : ''
  }    <p>${lines(renderTemplate(input.outroText, input.values))}</p>
${hasFooter ? `    <footer class="document-footer" data-page-numbers="${layout.showPageNumbers}">${footer.map((column) => `<div>${lines(column)}</div>`).join('')}</footer>\n` : ''}  </body>
</html>
`;
}

export const footerText = {
  type: 'string',
  maxLength: 198,
  pattern:
    '^(?:[^\\x00-\\x1f\\x7f-\\x9f]{0,48}\\r?\\n){0,3}[^\\x00-\\x1f\\x7f-\\x9f]{0,48}(?![\\s\\S])',
};

function bankAccountOfLayout(value: string | undefined, previous = '') {
  if (value === undefined) return previous;
  if (!new RegExp(footerText.pattern, 'u').test(value))
    throw new DocumentLayoutError('invalid_bank_account');
  return value.trim();
}

type Transaction = Parameters<
  Parameters<ReturnType<typeof database>['transaction']>[0]
>[0];

// KU-01: every rate a new document could inherit becomes 0 %, and every open
// draft is recomputed from its own lines, so its stored sums match its paper.
async function removeTaxes(tx: Transaction, tenantId: string) {
  await tx
    .update(products)
    .set({ taxBasisPoints: 0 })
    .where(
      and(eq(products.tenantId, tenantId), ne(products.taxBasisPoints, 0)),
    );
  await tx
    .update(documentTemplatePositions)
    .set({ taxBasisPoints: 0 })
    .where(
      and(
        eq(documentTemplatePositions.tenantId, tenantId),
        ne(documentTemplatePositions.taxBasisPoints, 0),
      ),
    );
  const drafts = await tx
    .select({ id: documents.id })
    .from(documents)
    .where(
      and(
        eq(documents.tenantId, tenantId),
        eq(documents.state, 'draft'),
        ne(documents.kind, 'correction'),
      ),
    );
  if (!drafts.length) return;
  const ids = drafts.map((draft) => draft.id);
  await tx
    .update(documentLines)
    .set({ taxBasisPoints: 0 })
    .where(
      and(
        eq(documentLines.tenantId, tenantId),
        inArray(documentLines.documentId, ids),
        eq(documentLines.isInformation, false),
      ),
    );
  const lines = await tx
    .select()
    .from(documentLines)
    .where(
      and(
        eq(documentLines.tenantId, tenantId),
        inArray(documentLines.documentId, ids),
        eq(documentLines.isInformation, false),
      ),
    );
  for (const id of ids) {
    const totals = documentTotals(
      lines
        .filter((line) => line.documentId === id)
        .map((line) => ({
          quantity: line.quantity!,
          unitPriceMinor: line.unitPriceMinor!,
          taxBasisPoints: 0,
          discountBasisPoints: line.discountBasisPoints ?? 0,
          discountAmountMinor: line.discountAmountMinor,
          priceBasis: line.priceBasis as TotalsLine['priceBasis'],
          optional: line.isOptional,
        })),
    );
    await tx
      .update(documents)
      .set({
        netMinor: totals.netMinor,
        taxMinor: totals.taxMinor,
        grossMinor: totals.grossMinor,
        version: sql`${documents.version} + 1`,
      })
      .where(and(eq(documents.tenantId, tenantId), eq(documents.id, id)));
  }
}

type VatState = { smallBusiness: boolean; vatBasisPoints: number };

// KU-03: every rate a new document is made of follows Bookitup's settings.
async function moveRate(
  tx: Transaction,
  tenantId: string,
  from: number,
  to: number,
) {
  if (from === to) return;
  await tx
    .update(products)
    .set({ taxBasisPoints: to })
    .where(
      and(eq(products.tenantId, tenantId), eq(products.taxBasisPoints, from)),
    );
  await tx
    .update(documentTemplatePositions)
    .set({ taxBasisPoints: to })
    .where(
      and(
        eq(documentTemplatePositions.tenantId, tenantId),
        eq(documentTemplatePositions.taxBasisPoints, from),
      ),
    );
}

// KU-01/KU-03: like Bookitup, switching the § 19 rule on removes the tax from
// everything a new document is made of - products, template positions and the
// open drafts - in the same transaction. Switching it off gives products and
// template positions at 0 % the general rate again, and a new general rate
// moves everything that still carries the old one. Final documents keep their
// stored paper and sums; corrections keep the tax of the invoice they correct.
async function applyVatChange(
  tx: Transaction,
  tenantId: string,
  before: VatState | null,
  after: VatState,
) {
  const was = before ?? { smallBusiness: false, vatBasisPoints: 1900 };
  if (after.smallBusiness) {
    if (!was.smallBusiness) await removeTaxes(tx, tenantId);
    return;
  }
  await moveRate(
    tx,
    tenantId,
    was.smallBusiness ? 0 : was.vatBasisPoints,
    after.vatBasisPoints,
  );
}

export type VatSettingsInput = {
  vatBasisPoints?: number;
  smallBusiness?: boolean;
  smallBusinessNote?: string;
};

export function vatRateOf(value: unknown): number {
  if (
    !Number.isInteger(value) ||
    (value as number) < 0 ||
    (value as number) > 10000
  )
    throw new DocumentLayoutError('invalid_vat_rate');
  return value as number;
}

export function vatSettingsOf(row: typeof documentLayouts.$inferSelect) {
  return {
    vatBasisPoints: row.vatBasisPoints,
    smallBusiness: row.smallBusiness,
    smallBusinessNote: row.smallBusinessNote,
    version: row.version,
  };
}

/** COMPANY-01: the part of the layout the operator edits as Stammdaten. */
export type LayoutSender = {
  name: string;
  street: string;
  postalCode: string;
  city: string;
  taxNumber: string;
  bankAccount: string;
};

// Writes only the sender; the caller holds the tenant lock and checked the
// administrator. Without a layout the neutral start values are created.
export async function saveLayoutSender(
  tx: Transaction,
  tenantId: string,
  actorId: string,
  input: LayoutSender,
  version: number,
) {
  const scope = eq(documentLayouts.tenantId, tenantId);
  const [old] = await tx.select().from(documentLayouts).where(scope);
  if ((old?.version ?? 0) !== version)
    throw new DocumentLayoutError('conflict');
  const values = {
    senderName: input.name.trim(),
    senderStreet: input.street.trim(),
    senderPostalCode: input.postalCode.trim(),
    senderCity: input.city.trim(),
    taxNumber: taxNumberOf(input.taxNumber),
    bankAccount: bankAccountOfLayout(input.bankAccount),
    version: version + 1,
  };
  if (old) await tx.update(documentLayouts).set(values).where(scope);
  else
    await tx.insert(documentLayouts).values({
      ...values,
      tenantId,
      primaryColor: '#2f6f4f',
      textColor: '#1b1b1b',
      fontFamily: 'system',
    });
  await appendAudit(tx, tenantId, 'document_layout.updated', actorId);
}

export function documentLayoutRepository(
  pool: Pool,
  tenantId: string,
  store: StorageAdapter,
) {
  const scope = eq(documentLayouts.tenantId, tenantId);
  return {
    async get() {
      const [row] = await database(pool)
        .select()
        .from(documentLayouts)
        .where(scope);
      return row ?? null;
    },
    async save(actorId: string, input: DocumentLayoutInput, version?: number) {
      return database(pool).transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const [old] = await tx.select().from(documentLayouts).where(scope);
        if (!old && version !== undefined)
          throw new DocumentLayoutError('not_found');
        if (old && old.version !== version)
          throw new DocumentLayoutError('conflict');
        // BKP019.c2: the correction reference is a per-render print option, not
        // a layout column. The stored values are therefore listed explicitly
        // instead of spreading the input.
        const values = {
          senderName: input.senderName.trim(),
          senderStreet: input.senderStreet,
          senderPostalCode: input.senderPostalCode,
          senderCity: input.senderCity,
          primaryColor: input.primaryColor,
          textColor: input.textColor,
          fontFamily: input.fontFamily,
          showPageNumbers: input.showPageNumbers,
          showPositionNumbers: input.showPositionNumbers,
          footerLeft: input.footerLeft?.trim() ?? old?.footerLeft ?? '',
          footerCenter: input.footerCenter?.trim() ?? old?.footerCenter ?? '',
          footerRight: input.footerRight?.trim() ?? old?.footerRight ?? '',
          bankAccount: bankAccountOfLayout(input.bankAccount, old?.bankAccount),
          // DOC-RG04-01: undefined keeps the stored number, null and blank text
          // clear it. The column is nullable, so the honest "no number" is NULL.
          taxNumber:
            input.taxNumber === undefined
              ? (old?.taxNumber ?? null)
              : taxNumberOf(input.taxNumber),
          // KU-01: undefined keeps the stored switch and statement.
          smallBusiness: input.smallBusiness ?? old?.smallBusiness ?? false,
          ...(input.smallBusinessNote === undefined
            ? {}
            : {
                smallBusinessNote: smallBusinessNoteOf(input.smallBusinessNote),
              }),
          version: (old?.version ?? 0) + 1,
        };
        await applyVatChange(tx, tenantId, old ?? null, {
          smallBusiness: values.smallBusiness,
          vatBasisPoints: old?.vatBasisPoints ?? 1900,
        });
        const [row] = old
          ? await tx
              .update(documentLayouts)
              .set(values)
              .where(scope)
              .returning()
          : await tx
              .insert(documentLayouts)
              .values({ ...values, tenantId })
              .returning();
        await appendAudit(tx, tenantId, 'document_layout.updated', actorId);
        return row!;
      });
    },
    // KU-03: the Mehrwertsteuer settings write only their three fields. They
    // share the layout's version, so a stale layout form conflicts honestly.
    async saveVat(actorId: string, input: VatSettingsInput, version: number) {
      return database(pool).transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const [old] = await tx.select().from(documentLayouts).where(scope);
        if (!old) throw new DocumentLayoutError('not_found');
        if (old.version !== version) throw new DocumentLayoutError('conflict');
        const values = {
          vatBasisPoints:
            input.vatBasisPoints === undefined
              ? old.vatBasisPoints
              : vatRateOf(input.vatBasisPoints),
          smallBusiness: input.smallBusiness ?? old.smallBusiness,
          smallBusinessNote:
            input.smallBusinessNote === undefined
              ? old.smallBusinessNote
              : smallBusinessNoteOf(input.smallBusinessNote),
          version: old.version + 1,
        };
        await applyVatChange(tx, tenantId, old, values);
        const [row] = await tx
          .update(documentLayouts)
          .set(values)
          .where(scope)
          .returning();
        await appendAudit(tx, tenantId, 'document_layout.updated', actorId);
        return vatSettingsOf(row!);
      });
    },
    async preview(
      actorId: string,
      input: DocumentLayoutInput,
      render: PdfRenderer,
    ) {
      const context = await database(pool).transaction(async (tx) => {
        await tx.execute(
          sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`,
        );
        await requireAdministrator(tx, tenantId, actorId);
        const [tenant] = await tx
            .select({ timeZone: tenants.timezone })
            .from(tenants)
            .where(eq(tenants.id, tenantId)),
          [layout] = await tx
            .select({
              logoKey: documentLayouts.logoKey,
              logoMediaType: documentLayouts.logoMediaType,
              smallBusiness: documentLayouts.smallBusiness,
              smallBusinessNote: documentLayouts.smallBusinessNote,
              vatBasisPoints: documentLayouts.vatBasisPoints,
            })
            .from(documentLayouts)
            .where(scope);
        if (!tenant) throw new DocumentLayoutError('missing_reference');
        return {
          timeZone: tenant.timeZone,
          logoKey: layout?.logoKey,
          logoMediaType: layout?.logoMediaType,
          // KU-03: the layout form no longer carries the VAT settings, so the
          // preview prints the stored ones unless the request names its own.
          smallBusiness: input.smallBusiness ?? layout?.smallBusiness ?? false,
          smallBusinessNote:
            input.smallBusinessNote ?? layout?.smallBusinessNote,
          vatBasisPoints: layout?.vatBasisPoints ?? 1900,
        };
      });
      let logoDataUri: string | undefined;
      if (context.logoKey && context.logoMediaType) {
        try {
          const logo = await store.read(context.logoKey);
          logoDataUri = `data:${context.logoMediaType};base64,${logo.toString('base64')}`;
        } catch (error) {
          throw new DocumentLayoutError(
            error instanceof StorageError && error.reason === 'missing'
              ? 'missing_reference'
              : 'preview_failed',
          );
        }
      }
      const html = renderDocumentHtml({
        layout: {
          ...input,
          smallBusiness: context.smallBusiness,
          ...(context.smallBusinessNote
            ? { smallBusinessNote: context.smallBusinessNote }
            : {}),
        },
        kind: 'offer',
        documentNumber: 'VORSCHAU',
        issuedAt: new Date('2030-10-26T10:00:00.000Z'),
        timeZone: context.timeZone,
        recipientName: 'Beispielkunde',
        recipientAddress: 'Beispielstraße 1\n12345 Beispielstadt',
        subject: 'Beispielangebot',
        introText: 'Vielen Dank für Ihre Anfrage.',
        outroText: 'Wir freuen uns auf Ihre Rückmeldung.',
        lines: [
          {
            description: 'Beispielposition',
            unit: 'Stück',
            quantity: 1,
            unitPriceMinor: 10000,
            // KU-01: under § 19 the sample position carries no tax either.
            taxBasisPoints: context.smallBusiness ? 0 : context.vatBasisPoints,
            discountBasisPoints: 0,
            priceBasis: 'gross',
          },
        ],
        values: {
          // DOC-EVENTINFO-01: the preview shows the event line with fictional
          // values. Its day is the event day, so it differs from the document
          // day the heading prints (26.10.2030).
          event: 'Fiktives Sommerfest',
          date: '14.11.2030',
          location: 'Beispielsaal',
        },
        ...(logoDataUri ? { logoDataUri } : {}),
      });
      try {
        return await renderDocumentPdf(html, render);
      } catch (error) {
        if (error instanceof DocumentPdfError)
          throw new DocumentLayoutError('preview_failed');
        throw error;
      }
    },
    async previewTemplate(
      actorId: string,
      input: DocumentTemplateInput,
      render: PdfRenderer,
    ) {
      await database(pool).transaction(async (tx) => {
        await tx.execute(
          sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`,
        );
        await requireAdministrator(tx, tenantId, actorId);
      });
      try {
        assertTemplateText(input.subject, input.introText, input.outroText);
        const issuedAt = new Date('2030-10-26T10:00:00.000Z'),
          timeZone = 'Europe/Berlin',
          // An omitted basis keeps the old meaning, gross.
          positions = input.positions.map((position) => ({
            ...position,
            priceBasis: position.priceBasis ?? ('gross' as const),
          })),
          totals = documentTotals(positions),
          values: Partial<Record<TemplatePlaceholder, string>> = {
            contact: 'Alex Beispiel',
            event: 'Fiktives Sommerfest',
            date: formatDocumentDate(issuedAt, timeZone),
            location: 'Beispielsaal',
            eventType: 'Feier',
            package: 'Paket Beispiel',
            total: `${formatMinorUnits(totals.grossMinor)} €`,
            documentLink: 'https://example.invalid/vorschau',
          };
        return await renderDocumentPdf(
          renderDocumentHtml({
            layout: fictionalPreviewLayout,
            kind: input.kind,
            documentNumber: 'VORSCHAU',
            issuedAt,
            ...(input.kind === 'offer' && input.validityDays > 0
              ? {
                  validUntil: validityDate(
                    issuedAt,
                    input.validityDays,
                    timeZone,
                  )
                    .toString()
                    .split('-')
                    .reverse()
                    .join('.'),
                }
              : {}),
            timeZone,
            recipientName: 'Alex Beispiel',
            recipientAddress: 'Beispielweg 7\n12345 Beispielstadt',
            subject: input.subject,
            introText: input.introText,
            outroText: input.outroText,
            lines: positions,
            values,
          }),
          render,
        );
      } catch (error) {
        if (error instanceof DocumentTemplateError) throw error;
        if (error instanceof DocumentTotalsError)
          throw new DocumentLayoutError('invalid_template');
        if (error instanceof DocumentPdfError)
          throw new DocumentLayoutError('preview_failed');
        throw error;
      }
    },
    // The logo lives outside the row: the bytes go to the storage adapter and
    // the layout only keeps the derived key and media type.
    // Keep old and uncertain-upload bytes: checkpoints and in-flight renders
    // may still reference them. Unique keys make failed writes harmless.
    async saveLogo(actorId: string, bytes: Buffer, declared: string) {
      const mediaType = assertLogo(bytes, declared),
        key = `logo-${tenantId}-${randomUUID()}.${mediaType === 'image/png' ? 'png' : 'jpg'}`;
      return database(pool).transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const [old] = await tx.select().from(documentLayouts).where(scope);
        if (!old) throw new DocumentLayoutError('not_found');
        await store.put(key, bytes);
        const [updated] = await tx
          .update(documentLayouts)
          .set({
            logoKey: key,
            logoMediaType: mediaType,
            version: old.version + 1,
          })
          .where(scope)
          .returning();
        await appendAudit(tx, tenantId, 'document_layout.updated', actorId);
        return updated!;
      });
    },
  };
}

export function registerDocumentLayoutRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
  store: StorageAdapter,
  render: PdfRenderer,
) {
  const repo = documentLayoutRepository(pool, tenantId, store);
  // Raw image bodies never pass through JSON; the parser limit is the first
  // size guard, the repository repeats it for direct callers.
  for (const type of ['image/png', 'image/jpeg'])
    if (!app.hasContentTypeParser(type))
      app.addContentTypeParser(
        type,
        { parseAs: 'buffer', bodyLimit: logoLimit },
        (_request, body, done) => done(null, body),
      );
  const fields = {
    senderName: {
      type: 'string',
      minLength: 1,
      maxLength: 120,
      pattern: '\\S',
    },
    senderStreet: { type: 'string', maxLength: 120 },
    senderPostalCode: { type: 'string', maxLength: 20 },
    senderCity: { type: 'string', maxLength: 80 },
    primaryColor: { type: 'string', pattern: '^#[0-9a-f]{6}$' },
    textColor: { type: 'string', pattern: '^#[0-9a-f]{6}$' },
    fontFamily: { type: 'string', enum: ['system', 'sans', 'serif'] },
    showPageNumbers: { type: 'boolean' },
    showPositionNumbers: { type: 'boolean' },
  };
  const taxNumberText = {
      anyOf: [
        {
          type: 'string',
          maxLength: taxNumberMaxLength,
          pattern:
            '^(?![\\s\\S]*[\\u0000-\\u0009\\u000b-\\u001f\\u007f-\\u009f\\r])[\\s\\S]*$',
        },
        { type: 'null' },
      ],
    },
    properties = {
      ...fields,
      footerLeft: footerText,
      footerCenter: footerText,
      footerRight: footerText,
      bankAccount: footerText,
      taxNumber: taxNumberText,
      smallBusiness: { type: 'boolean' },
      smallBusinessNote: {
        type: 'string',
        minLength: 1,
        maxLength: smallBusinessNoteMaxLength,
        pattern:
          '^(?![\\s\\S]*[\\u0000-\\u0009\\u000b-\\u001f\\u007f-\\u009f])[\\s\\S]*\\S[\\s\\S]*$',
      },
    };
  const version = { type: 'integer', minimum: 1 };
  function failure(error: unknown, reply: FastifyReply) {
    if (error instanceof AccessError)
      return reply.code(403).send({ error: 'forbidden' });
    if (error instanceof DocumentTemplateError)
      return reply.code(400).send({ error: error.reason });
    if (error instanceof DocumentLayoutError) {
      if (error.reason === 'not_found')
        return reply.code(404).send({ error: 'not_found' });
      if (error.reason === 'conflict')
        return reply.code(409).send({ error: 'conflict' });
      if (error.reason === 'missing_reference')
        return reply.code(404).send({ error: 'missing_reference' });
      if (error.reason === 'preview_failed')
        return reply.code(500).send({ error: 'preview_failed' });
      if (error.reason === 'invalid_template')
        return reply.code(400).send({ error: 'invalid_template' });
      // The parser limit already rejects oversized bodies, so a size error
      // here can only come from a direct repository caller.
      return reply.code(400).send({ error: error.reason });
    }
    throw error;
  }
  app.get('/api/v1/vat-settings', async (_request, reply) => {
    const row = await repo.get();
    return row
      ? vatSettingsOf(row)
      : reply.code(404).send({ error: 'not_found' });
  });
  app.put<{ Body: VatSettingsInput & { version: number } }>(
    '/api/v1/vat-settings',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['version'],
          properties: {
            vatBasisPoints: { type: 'integer', minimum: 0, maximum: 10000 },
            smallBusiness: properties.smallBusiness,
            smallBusinessNote: properties.smallBusinessNote,
            version,
          },
        },
      },
    },
    async (request, reply) => {
      try {
        const { version: expected, ...input } = request.body;
        return await repo.saveVat(request.authSession!.userId, input, expected);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.get('/api/v1/document-layout', async (_request, reply) => {
    const row = await repo.get();
    return row ?? reply.code(404).send({ error: 'not_found' });
  });
  app.post<{ Body: DocumentLayoutInput }>(
    '/api/v1/document-layout',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: Object.keys(fields),
          properties,
        },
      },
    },
    async (request, reply) => {
      try {
        return reply
          .code(201)
          .send(await repo.save(request.authSession!.userId, request.body));
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.put<{ Body: DocumentLayoutInput & { version: number } }>(
    '/api/v1/document-layout',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: [...Object.keys(fields), 'version'],
          properties: { ...properties, version },
        },
      },
    },
    async (request, reply) => {
      try {
        return await repo.save(
          request.authSession!.userId,
          request.body,
          request.body.version,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.post<{ Body: DocumentLayoutInput }>(
    '/api/v1/document-layout/preview',
    {
      preValidation: async (request, reply) => {
        const body = request.body;
        if (
          !body ||
          typeof body !== 'object' ||
          Array.isArray(body) ||
          Object.keys(body).some(
            (field) => !Object.hasOwn(properties, field),
          ) ||
          Object.keys(fields).some((field) => !(field in body))
        )
          return reply.code(400).send({ error: 'invalid_layout' });
      },
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: Object.keys(fields),
          properties,
        },
      },
    },
    async (request, reply) => {
      try {
        const pdf = await repo.preview(
          request.authSession!.userId,
          request.body,
          render,
        );
        return reply
          .type('application/pdf')
          .header('Cache-Control', 'no-store')
          .header('Content-Disposition', 'inline; filename="VORSCHAU.pdf"')
          .send(pdf.bytes);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.post<{ Body: DocumentTemplateInput }>(
    '/api/v1/document-templates/preview',
    {
      preValidation: async (request, reply) => {
        const body = request.body;
        const input = body as Record<string, unknown> | null;
        const fields = Object.keys(documentTemplateFields);
        const positionFields = [
          'description',
          'quantity',
          'unit',
          'unitPriceMinor',
          'taxBasisPoints',
          'discountBasisPoints',
        ];
        const optionalPositionFields = ['discountAmountMinor', 'priceBasis'];
        const validPosition = (position: unknown) => {
          if (
            !position ||
            typeof position !== 'object' ||
            Array.isArray(position)
          )
            return false;
          const row = position as Record<string, unknown>;
          const keys = Object.keys(row);
          return (
            keys.every(
              (key) =>
                positionFields.includes(key) ||
                optionalPositionFields.includes(key) ||
                key === 'productId',
            ) &&
            positionFields.every((key) => key in row) &&
            typeof row.description === 'string' &&
            typeof row.unit === 'string' &&
            [
              'quantity',
              'unitPriceMinor',
              'taxBasisPoints',
              'discountBasisPoints',
            ].every((key) => typeof row[key] === 'number') &&
            // The amount is optional; when present it is a whole, non-negative
            // number. The line sum is the domain's bound, not the preview's.
            (!('discountAmountMinor' in row) ||
              row.discountAmountMinor === null ||
              (typeof row.discountAmountMinor === 'number' &&
                Number.isSafeInteger(row.discountAmountMinor) &&
                row.discountAmountMinor >= 0)) &&
            // DOC-PRODUCT-01.3: the editor sends its stored basis; absent keeps
            // the old meaning, gross.
            (!('priceBasis' in row) ||
              row.priceBasis === 'gross' ||
              row.priceBasis === 'net') &&
            (!('productId' in row) ||
              row.productId === null ||
              typeof row.productId === 'string')
          );
        };
        if (
          !input ||
          typeof input !== 'object' ||
          Array.isArray(input) ||
          Object.keys(input).length !== fields.length ||
          fields.some((field) => !Object.hasOwn(input, field)) ||
          !['kind', 'name', 'subject', 'introText', 'outroText', 'state'].every(
            (field) => typeof input[field] === 'string',
          ) ||
          typeof input.validityDays !== 'number' ||
          !Array.isArray(input.positions) ||
          !input.positions.every(validPosition)
        )
          return reply.code(400).send({ error: 'invalid_template' });
      },
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: Object.keys(documentTemplateFields),
          properties: documentTemplateFields,
        },
      },
    },
    async (request, reply) => {
      try {
        const pdf = await repo.previewTemplate(
          request.authSession!.userId,
          request.body,
          render,
        );
        return reply
          .type('application/pdf')
          .header('Cache-Control', 'no-store')
          .header('Content-Disposition', 'inline; filename="VORSCHAU.pdf"')
          .send(pdf.bytes);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.put<{ Body: Buffer }>(
    '/api/v1/document-layout/logo',
    async (request, reply) => {
      try {
        const declared = String(request.headers['content-type'] ?? '')
          .split(';')[0]!
          .trim()
          .toLowerCase();
        return await repo.saveLogo(
          request.authSession!.userId,
          request.body,
          declared,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}
