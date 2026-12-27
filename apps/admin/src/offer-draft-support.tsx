/**
 * DESIGN-82 (UX-Schritt 3): the offer-draft helpers in their own module:
 * draft types, value conversion, validation wording, the compact-fields
 * hook and the position row actions. Pure code, no editor state.
 */
import { useEffect, useRef, useState } from 'react';
import {
  menuPanelProps,
  menuRendered,
  menuToggleProps,
} from './popover-menu.js';
import { formatHundredths, parseHundredths } from './decimal.js';
import { exactMinorUnits } from './FilesPanel.js';
import { zeroRate } from './small-business.js';
import {
  PositionProductStatus,
  usePositionProduct,
  type PositionProductSource,
} from './SavePositionAsProduct.js';

export type DraftValues = {
  contactId: string | null;
  subject: string;
  introText: string;
  outroText: string;
  validityDays: string;
  // DOC-DATE-01: the chosen document day; empty = day of finalization.
  documentDate: string;
  // RG-07: only an invoice family draft shows these two fields. They stay in the
  // form values for every kind, so one dirty comparison covers the whole editor.
  serviceDate: string;
  paymentTermDays: string;
  // DOC-PRODUCT-01.5: one discount for the whole document. An empty kind is the
  // deliberate "no discount" choice; both values are kept apart so a switch
  // never converts or reinterprets one of them.
  totalDiscountKind: '' | 'percent' | 'amount';
  totalDiscountPercent: string;
  totalDiscountAmount: string;
  totalDiscountNote: string;
};
export type DraftItem = {
  kind?: never;
  id: string;
  position: number;
  productId: string | null;
  description: string;
  infoText?: string;
  optional?: boolean;
  quantity: number;
  unit: string;
  unitPriceMinor: number;
  taxBasisPoints: number;
  discountBasisPoints: number;
  /**
   * DOC-PRODUCT-01.4: a stored fixed discount. Absent or null keeps the
   * percentage meaning of `discountBasisPoints`.
   */
  discountAmountMinor?: number | null;
  /** An older payload omits it; a stored line without a basis is gross. */
  priceBasis?: 'gross' | 'net';
};
export type DraftInfo = {
  kind: 'info';
  id: string;
  position: number;
  description: string;
};
export type DraftLine = DraftItem | DraftInfo;
export const infoTextLimit = 4000;
// DOC-PRODUCT-01.5: the comment printed behind "Gesamtrabatt" is bounded by the
// same number the core enforces.
export const totalDiscountNoteLimit = 500;

export type DraftItemValues = {
  kind?: never;
  key: string;
  productId: string | null;
  description: string;
  infoText: string;
  optional: boolean;
  quantity: string;
  unit: string;
  unitPrice: string;
  tax: string;
  discount: string;
  // DOC-PRODUCT-01.4: one discount per line. The mode decides which value the
  // core uses; both values are kept so a switch never converts or resets one.
  discountMode: 'percent' | 'amount';
  discountAmount: string;
  priceBasis: 'gross' | 'net';
};
export type DraftLineValues =
  DraftItemValues | { kind: 'info'; key: string; description: string };
export type DraftDetail = {
  id: string;
  contactId?: string | null;
  templateId: string | null;
  state: string;
  version: number;
  subject: string | null;
  introText: string | null;
  outroText: string | null;
  validityDays: number | null;
  // DOC-DATE-01: absent in older payloads.
  documentDate?: string | null;
  // RG-07: the invoice dates. Absent for every other kind and in older payloads.
  serviceDate?: string | null;
  paymentTermDays?: number | null;
  dueDate?: string | null;
  /**
   * DOC-PRODUCT-01.5: the one document discount. Absent on every answer without
   * one, so an old payload keeps exactly its old shape. DOC-DISCOUNT-NET-01:
   * `net_amount` is the euro discount of a net-priced document.
   */
  totalDiscountKind?: 'percent' | 'amount' | 'net_amount' | null;
  totalDiscountValue?: number | null;
  totalDiscountNote?: string | null;
  netMinor: number;
  taxMinor: number;
  grossMinor: number;
  lines: DraftLine[];
};
export type DraftTemplate = {
  id: string;
  subject: string;
  introText: string;
  outroText: string;
  validityDays: number;
};
// DESIGN-65 (Nr. 30): the read-only simulation answer for the saved draft,
// exactly as GET /api/v1/documents/:id/reservation-simulation returns it.
export type ReservationExample = {
  reason: 'ok' | 'event_date_missing' | 'event_inactive';
  period: { startsAt: string; endsAt: string } | null;
  rows: {
    resourceId: string;
    name: string;
    needed: number;
    free: number;
    missing: number;
  }[];
  optional: { productId: string; name: string; quantity: number }[];
  unlinked: { productId: string; name: string }[];
};

export type Props = {
  documentId: string;
  csrfToken: string;
  eventContact?: { id: string; name: string | null };
  // BKP019.b2: one editor serves both draft kinds; only the heading names the
  // document. An offer is the default, so its wording cannot change.
  kind?: string;
  finalizing?: boolean;
  onClose: () => void;
  onDirtyChange: (dirty: boolean) => void;
  onBusyChange: (busy: boolean) => void;
  onProtectedChange: ((protectedEditor: boolean) => void) | undefined;
  onSavedMetadata: (
    metadata: Pick<
      DraftDetail,
      | 'version'
      | 'contactId'
      | 'netMinor'
      | 'taxMinor'
      | 'grossMinor'
      | 'serviceDate'
      | 'paymentTermDays'
      | 'dueDate'
    > & { hasPricedLines: boolean },
  ) => void;
};

// RG-07: what the editor loads from a document or a template. The invoice
// fields are optional because a template and an older payload never carry them.
export type DraftContentValues = {
  subject: string;
  introText: string;
  outroText: string;
  validityDays: number;
  documentDate?: string | null;
  serviceDate?: string | null;
  paymentTermDays?: number | null;
  totalDiscountKind?: 'percent' | 'amount' | 'net_amount' | null;
  totalDiscountValue?: number | null;
  totalDiscountNote?: string | null;
};

export function valuesOf(
  values: DraftContentValues,
  contactId: string | null,
): DraftValues {
  const totalDiscountKind =
    values.totalDiscountKind === 'percent'
      ? 'percent'
      : values.totalDiscountKind === 'amount' ||
          values.totalDiscountKind === 'net_amount'
        ? 'amount'
        : '';
  return {
    contactId,
    subject: values.subject,
    introText: values.introText,
    outroText: values.outroText,
    validityDays: String(values.validityDays),
    documentDate: values.documentDate ?? '',
    // An empty field is "not entered", never the string "null".
    serviceDate: values.serviceDate ?? '',
    paymentTermDays:
      values.paymentTermDays === null || values.paymentTermDays === undefined
        ? ''
        : String(values.paymentTermDays),
    // DOC-PRODUCT-01.5: the stored value belongs to the stored kind alone; the
    // other field starts neutral instead of mirroring it.
    totalDiscountKind,
    totalDiscountPercent:
      totalDiscountKind === 'percent'
        ? formatHundredths(values.totalDiscountValue ?? 0)
        : '0.00',
    totalDiscountAmount:
      totalDiscountKind === 'amount'
        ? formatHundredths(values.totalDiscountValue ?? 0)
        : '0.00',
    totalDiscountNote: values.totalDiscountNote ?? '',
  };
}

export function isDetail(value: unknown): value is DraftDetail {
  if (!value || typeof value !== 'object') return false;
  const detail = value as Partial<DraftDetail>;
  const allNull =
      detail.subject === null &&
      detail.introText === null &&
      detail.outroText === null &&
      detail.validityDays === null,
    savedContent =
      typeof detail.subject === 'string' &&
      detail.subject.length <= 200 &&
      typeof detail.introText === 'string' &&
      detail.introText.length <= 4000 &&
      typeof detail.outroText === 'string' &&
      detail.outroText.length <= 4000 &&
      Number.isInteger(detail.validityDays) &&
      detail.validityDays! >= 0 &&
      detail.validityDays! <= 365;
  return (
    typeof detail.id === 'string' &&
    (typeof detail.templateId === 'string' || detail.templateId === null) &&
    detail.state === 'draft' &&
    Number.isInteger(detail.version) &&
    Number.isSafeInteger(detail.netMinor) &&
    detail.netMinor! >= 0 &&
    Number.isSafeInteger(detail.taxMinor) &&
    detail.taxMinor! >= 0 &&
    Number.isSafeInteger(detail.grossMinor) &&
    detail.grossMinor! >= 0 &&
    // DOC-PRODUCT-01.5: the discount is optional and judged by the server; the
    // editor only refuses an answer it could not show honestly.
    (detail.totalDiscountKind === undefined ||
      detail.totalDiscountKind === null ||
      detail.totalDiscountKind === 'percent' ||
      detail.totalDiscountKind === 'amount' ||
      detail.totalDiscountKind === 'net_amount') &&
    (detail.totalDiscountValue === undefined ||
      detail.totalDiscountValue === null ||
      (Number.isSafeInteger(detail.totalDiscountValue) &&
        detail.totalDiscountValue >= 0)) &&
    (detail.totalDiscountNote === undefined ||
      detail.totalDiscountNote === null ||
      (typeof detail.totalDiscountNote === 'string' &&
        detail.totalDiscountNote.length <= totalDiscountNoteLimit)) &&
    Array.isArray(detail.lines) &&
    (detail.templateId === null || detail.lines.length >= 1) &&
    detail.lines.length <= 1000 &&
    detail.lines.every(
      (line) =>
        line &&
        typeof line.id === 'string' &&
        Number.isInteger(line.position) &&
        typeof line.description === 'string' &&
        (line.kind === 'info'
          ? !invalidInfoText(line.description)
          : line.kind === undefined &&
            (line.productId === null || typeof line.productId === 'string') &&
            line.description.length <= 300 &&
            (line.optional === undefined ||
              typeof line.optional === 'boolean') &&
            (line.infoText === undefined ||
              (typeof line.infoText === 'string' &&
                line.infoText.length <= infoTextLimit)) &&
            typeof line.unit === 'string' &&
            line.unit.length <= 40 &&
            Number.isInteger(line.quantity) &&
            line.quantity >= 1 &&
            line.quantity <= 100000 &&
            Number.isSafeInteger(line.unitPriceMinor) &&
            line.unitPriceMinor >= 0 &&
            Number.isInteger(line.taxBasisPoints) &&
            line.taxBasisPoints >= 0 &&
            line.taxBasisPoints <= 10000 &&
            Number.isInteger(line.discountBasisPoints) &&
            line.discountBasisPoints >= 0 &&
            line.discountBasisPoints <= 10000 &&
            (line.discountAmountMinor === undefined ||
              line.discountAmountMinor === null ||
              (Number.isSafeInteger(line.discountAmountMinor) &&
                line.discountAmountMinor >= 0)) &&
            (line.priceBasis === undefined ||
              line.priceBasis === 'gross' ||
              line.priceBasis === 'net')),
    ) &&
    (allNull || savedContent)
  );
}

export function hasSavedContent(detail: DraftDetail): detail is DraftDetail & {
  subject: string;
  introText: string;
  outroText: string;
  validityDays: number;
} {
  return (
    typeof detail.subject === 'string' &&
    typeof detail.introText === 'string' &&
    typeof detail.outroText === 'string' &&
    Number.isInteger(detail.validityDays) &&
    detail.validityDays! >= 0 &&
    detail.validityDays! <= 365
  );
}

export function lineValuesOf(
  lines: DraftLine[],
  previous: DraftLineValues[] = [],
) {
  return lines.map((line, index): DraftLineValues => {
    const key = previous[index]?.key ?? `saved-${line.id}`;
    if (line.kind === 'info') {
      return { key, kind: 'info', description: line.description };
    }
    return {
      key,
      productId: line.productId,
      description: line.description,
      infoText: line.infoText ?? '',
      optional: line.optional ?? false,
      quantity: String(line.quantity),
      unit: line.unit,
      unitPrice: formatHundredths(line.unitPriceMinor),
      tax: formatHundredths(line.taxBasisPoints),
      discount: formatHundredths(line.discountBasisPoints),
      // A stored amount is euro mode; an absent or null one keeps percentage
      // mode. The untouched value starts neutral instead of mirroring the rate.
      discountMode:
        typeof line.discountAmountMinor === 'number' ? 'amount' : 'percent',
      discountAmount:
        typeof line.discountAmountMinor === 'number'
          ? formatHundredths(line.discountAmountMinor)
          : '0.00',
      priceBasis: line.priceBasis === 'net' ? 'net' : 'gross',
    };
  });
}

export function invalidInfoText(description: string) {
  return !description.trim() || description.length > infoTextLimit;
}

export function lineDraft(line: DraftLineValues) {
  if (line.kind === 'info') {
    if (invalidInfoText(line.description)) throw new Error('info');
    return { kind: line.kind, description: line.description };
  }
  if (!line.description.trim() || line.description.length > 300)
    throw new Error('description');
  if (line.infoText.length > infoTextLimit) throw new Error('info');
  if (!line.unit.trim() || line.unit.length > 40) throw new Error('unit');
  if (!/^\d+$/.test(line.quantity)) throw new Error('quantity');
  const quantity = Number(line.quantity);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100000)
    throw new Error('quantity');
  const unitPriceMinor = parseHundredths(line.unitPrice),
    taxBasisPoints = parseHundredths(line.tax),
    discountBasisPoints = parseHundredths(line.discount);
  if (taxBasisPoints > 10000 || discountBasisPoints > 10000)
    throw new Error('percent');
  return {
    productId: line.productId,
    description: line.description,
    ...(line.infoText.trim() ? { infoText: line.infoText } : {}),
    ...(line.optional ? { optional: true } : {}),
    quantity,
    unit: line.unit,
    unitPriceMinor,
    taxBasisPoints,
    discountBasisPoints,
    // DOC-PRODUCT-01.4: percentage mode names null, never 0 - a zero amount
    // would print "Rabatt 0,00 €". Euro mode sends the exact minor amount.
    discountAmountMinor:
      line.discountMode === 'amount'
        ? parseHundredths(line.discountAmount)
        : null,
    priceBasis: line.priceBasis,
  };
}

export function decimalInvalid(value: string) {
  try {
    parseHundredths(value);
    return false;
  } catch {
    return true;
  }
}

// DOC-PRODUCT-01.5: kind and value are one decision, so "Kein Gesamtrabatt"
// names both halves and the note as null. The percentage is sent in basis points
// like a position, the euro amount as exact minor units like a price; a blank
// note is null, never an empty string that would print empty brackets.
// DOC-DISCOUNT-NET-01: a euro discount counts in the price basis of the
// document - net prices take a net amount, gross or mixed prices a gross one.
export function totalDiscountDraft(
  values: DraftValues,
  basis: 'gross' | 'net' | 'mixed',
) {
  if (
    values.totalDiscountKind !== 'percent' &&
    values.totalDiscountKind !== 'amount'
  )
    return {
      totalDiscountKind: null,
      totalDiscountValue: null,
      totalDiscountNote: null,
    };
  return {
    totalDiscountKind:
      values.totalDiscountKind === 'amount' && basis === 'net'
        ? ('net_amount' as const)
        : values.totalDiscountKind,
    totalDiscountValue: parseHundredths(
      values.totalDiscountKind === 'percent'
        ? values.totalDiscountPercent
        : values.totalDiscountAmount,
    ),
    totalDiscountNote: values.totalDiscountNote.trim()
      ? values.totalDiscountNote
      : null,
  };
}

export type LiveTotals = {
  netMinor: number;
  taxMinor: number;
  grossMinor: number;
  discountMinor: number | null;
  payableMinor: number | null;
};

// The stored discount resolved like `applyTotalDiscount` on the server: exact
// integers, halves rounded up.
export function savedTotalDiscount(detail: {
  grossMinor: number;
  netMinor: number;
  totalDiscountKind?: 'percent' | 'amount' | 'net_amount' | null;
  totalDiscountValue?: number | null;
}) {
  const { grossMinor: gross, netMinor: net } = detail,
    value = detail.totalDiscountValue ?? 0,
    ratio = (a: number, b: number, c: number) =>
      c === 0
        ? 0
        : Number((BigInt(a) * BigInt(b) + BigInt(c) / 2n) / BigInt(c));
  const discountMinor =
    detail.totalDiscountKind === 'percent'
      ? ratio(gross, value, 10000)
      : detail.totalDiscountKind === 'amount'
        ? value
        : detail.totalDiscountKind === 'net_amount'
          ? ratio(value, gross, net)
          : null;
  return discountMinor === null
    ? null
    : { discountMinor, payableMinor: gross - discountMinor };
}

export function totalDiscountInvalid(values: DraftValues) {
  if (!values.totalDiscountKind) return false;
  const value =
    values.totalDiscountKind === 'percent'
      ? values.totalDiscountPercent
      : values.totalDiscountAmount;
  try {
    parseHundredths(value);
  } catch {
    return true;
  }
  return (
    (values.totalDiscountKind === 'percent' && percentInvalid(value)) ||
    values.totalDiscountNote.length > totalDiscountNoteLimit
  );
}

export function percentInvalid(value: string) {
  try {
    return parseHundredths(value) > 10000;
  } catch {
    return true;
  }
}

// The price field names the basis it stores. Switching the basis only renames
// the field; the amount moves unconverted and the core does the arithmetic.
export function priceLabel(priceBasis: 'gross' | 'net') {
  return `Einzelpreis (${priceBasis === 'net' ? 'Netto' : 'Brutto'}) in Euro`;
}

// EDITOR-MOBILE-01: below the widest field-grid breakpoint (44rem, the width the
// stylesheet uses for the full field row) a phone-sized editor folds the five
// value fields of a position (quantity, unit, single price, tax and the discount
// with its kind switch) into one disclosure. The price basis is no longer one of
// them - since EDITOR-VISUAL-01 it is a switch of the row header. The query
// mirrors that breakpoint; without matchMedia the wide layout is the safe
// default.
export const compactFieldsQuery = '(max-width: 43.99rem)';

export function useCompactFields() {
  const [compact, setCompact] = useState(
    () =>
      typeof window.matchMedia === 'function' &&
      window.matchMedia(compactFieldsQuery).matches,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const viewport = window.matchMedia(compactFieldsQuery);
    const changed = () => setCompact(viewport.matches);
    viewport.addEventListener('change', changed);
    return () => viewport.removeEventListener('change', changed);
  }, []);
  return compact;
}

// The folded summary keeps the typed values readable: quantity and unit, the
// price with its unit and the tax rate. The values are shown exactly as typed -
// the editor never converts or rounds them for a preview.
export function priceFieldsPreview(
  quantity: string,
  unit: string,
  price: string,
  tax: string,
) {
  const parts: string[] = [];
  const measure = `${quantity} ${unit}`.trim();
  if (measure) parts.push(measure);
  if (price) parts.push(`${price} €`);
  if (tax) parts.push(`${tax} %`);
  return parts.join(' · ');
}

// The same judgements the inputs publish as aria-invalid. They are named once so
// the disclosure and the field can never disagree about an error.
export function quantityInvalid(value: string) {
  return !/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 100000;
}

export function unitInvalid(value: string) {
  return !value.trim() || value.length > 40;
}

// EDITOR-MOBILE-01: the five folded fields decide together whether the group may
// stay closed - an invalid value is never hidden behind the summary.
export function valueFieldsInvalid(line: DraftItemValues) {
  return (
    quantityInvalid(line.quantity) ||
    unitInvalid(line.unit) ||
    decimalInvalid(line.unitPrice) ||
    percentInvalid(line.tax) ||
    (line.discountMode === 'percent'
      ? percentInvalid(line.discount)
      : decimalInvalid(line.discountAmount))
  );
}

// EDITOR-MOBILE-02: a position may only be folded into one line while every
// field of it would be accepted by a save.
export function positionInvalid(line: DraftLineValues) {
  try {
    lineDraft(line);
    return false;
  } catch {
    return true;
  }
}

/**
 * The folded line in the German spelling of the document. It names the typed
 * values and computes nothing; a discount appears only when there is one.
 */
export function positionPreview(
  line: DraftLineValues,
  { quantityOnly, untaxed }: { quantityOnly: boolean; untaxed: boolean },
) {
  if (line.kind === 'info') return '';
  const percent = line.discountMode === 'percent',
    discount = percent ? line.discount : line.discountAmount,
    euro = (value: string) =>
      exactMinorUnits(parseHundredths(value)) + '\u00a0€',
    share = (value: string) =>
      formatHundredths(parseHundredths(value))
        .replace(/\.?0+$/, '')
        .replace('.', ',') + '\u00a0%';
  return [
    `${line.quantity} ${line.unit}`.trim(),
    ...(quantityOnly
      ? []
      : [
          euro(line.unitPrice),
          untaxed && zeroRate(line.tax) ? '' : share(line.tax) + '\u00a0USt.',
          parseHundredths(discount) > 0
            ? 'Rabatt\u00a0' + (percent ? share(discount) : euro(discount))
            : '',
        ]),
    line.optional ? 'Optional' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

// BKP019.b2: the same editor edits an offer, an order confirmation and an
// invoice draft. The heading says which document is being corrected; anything
// else keeps the offer wording that existed before.
// BKP019.c2b: a correction draft is a draft like any other, so it is corrected
// here too - a wrong position must not be fixable only through the API.
// BKP019.c3.1: a deposit draft is corrected here as well; the heading names the
// advance so no invoice or offer wording can leak onto it.
export function editorHeading(kind: string | undefined) {
  if (kind === 'order_confirmation') return 'Auftragsbestätigung bearbeiten';
  if (kind === 'correction') return 'Rechnungskorrektur bearbeiten';
  if (kind === 'deposit_invoice') return 'Anzahlungsrechnung bearbeiten';
  // VA-02: Bookitup's Mahnung, Lieferschein and Packliste.
  if (kind === 'reminder') return 'Mahnung bearbeiten';
  if (kind === 'delivery_note') return 'Lieferschein bearbeiten';
  if (kind === 'packing_list') return 'Packliste bearbeiten';
  return kind === 'invoice' ? 'Rechnung bearbeiten' : 'Angebot bearbeiten';
}

// RG-07: the service day and the payment term are invoice fields. Only an
// invoice family draft shows them - an offer has no invoice day, and the server
// refuses the fields on every other kind instead of dropping them silently.
export function showsInvoiceDates(kind: string | undefined) {
  return (
    kind === 'invoice' || kind === 'deposit_invoice' || kind === 'correction'
  );
}

export function editorDiscardMessage(kind: string | undefined) {
  if (kind === 'order_confirmation')
    return 'Ungespeicherte Änderungen an der Auftragsbestätigung verwerfen?';
  if (kind === 'correction')
    return 'Ungespeicherte Änderungen an der Rechnungskorrektur verwerfen?';
  if (kind === 'deposit_invoice')
    return 'Ungespeicherte Änderungen an der Anzahlungsrechnung verwerfen?';
  if (kind === 'reminder')
    return 'Ungespeicherte Änderungen an der Mahnung verwerfen?';
  if (kind === 'delivery_note')
    return 'Ungespeicherte Änderungen am Lieferschein verwerfen?';
  if (kind === 'packing_list')
    return 'Ungespeicherte Änderungen an der Packliste verwerfen?';
  return kind === 'invoice'
    ? 'Ungespeicherte Rechnungsänderungen verwerfen?'
    : 'Ungespeicherte Angebotsänderungen verwerfen?';
}

// EDITOR-VISUAL-02 (Bookitup parity, B37 deviation 1): the four row actions of
// a document position are one menu at the end of its header. The toggle is the
// only visible action and names its row; the group behind it carries the four
// entries. Every entry names the row and keeps the visible wording inside that
// name (axe rule label-content-name-mismatch), closes the menu and returns the
// focus to the toggle. The product status stays outside the closed menu, so its
// live messages keep being announced.
export type PositionRowActionsProps = {
  title: string;
  menuId: string;
  canReorder: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  removeDisabled: boolean;
  productDisabled: boolean;
  product: PositionProductSource | null;
  csrfToken: string;
  onMove: (direction: -1 | 1, origin: HTMLButtonElement) => void;
  onRemove: () => void;
  registerRemoveOrigin: (element: HTMLButtonElement | null) => void;
};

export function PositionRowActions({
  title,
  menuId,
  canReorder,
  canMoveUp,
  canMoveDown,
  removeDisabled,
  productDisabled,
  product,
  csrfToken,
  onMove,
  onRemove,
  registerRemoveOrigin,
}: PositionRowActionsProps) {
  const [open, setOpen] = useState(false),
    toggle = useRef<HTMLButtonElement | null>(null),
    productState = usePositionProduct({
      position: product,
      csrfToken,
      disabled: productDisabled,
    }),
    menuLabel = `Aktionen für ${title}`;

  // House pattern: a chosen entry closes the group and the focus returns to the
  // toggle that opened it, never to an entry that is hidden again.
  function closeAndFocus() {
    setOpen(false);
    const element = toggle.current;
    if (element?.isConnected) element.focus({ preventScroll: true });
  }

  function choose(destination: -1 | 1) {
    const origin = toggle.current;
    closeAndFocus();
    if (origin) onMove(destination, origin);
  }

  return (
    <div
      className="offer-draft-position-actions"
      role="group"
      aria-label="Aktionen dieser Zeile"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        // Escape closes the menu only; without stopping here the editor-level
        // handler would close the whole draft.
        event.preventDefault();
        event.stopPropagation();
        closeAndFocus();
      }}
    >
      <button
        ref={(element) => {
          toggle.current = element;
          registerRemoveOrigin(element);
        }}
        type="button"
        className="icon-action tier-quiet-icon offer-draft-actions-toggle"
        aria-label={menuLabel}
        title={menuLabel}
        aria-controls={menuId}
        {...menuToggleProps(menuId, open, setOpen)}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="16"
          height="16"
          fill="currentColor"
        >
          <circle cx="5" cy="12" r="1.7" />
          <circle cx="12" cy="12" r="1.7" />
          <circle cx="19" cy="12" r="1.7" />
        </svg>
      </button>
      {menuRendered(open) && (
        <div
          className="offer-draft-actions-menu popover-menu"
          role="group"
          aria-label={menuLabel}
          {...menuPanelProps(menuId, open, setOpen)}
        >
          <button
            type="button"
            className="tertiary-action"
            aria-label={`${title} nach oben schieben`}
            disabled={!canReorder}
            aria-disabled={!canMoveUp}
            onClick={() => choose(-1)}
          >
            Nach oben schieben
          </button>
          <button
            type="button"
            className="tertiary-action"
            aria-label={`${title} nach unten schieben`}
            disabled={!canReorder}
            aria-disabled={!canMoveDown}
            onClick={() => choose(1)}
          >
            Nach unten schieben
          </button>
          {product && (
            <button
              type="button"
              className="tertiary-action"
              aria-label={`${title} als Produkt speichern`}
              disabled={productDisabled || productState.createLocked}
              onClick={() => {
                closeAndFocus();
                void productState.create();
              }}
            >
              Als Produkt speichern
            </button>
          )}
          <button
            type="button"
            className="tertiary-action"
            aria-label={`${title}: Position entfernen`}
            disabled={removeDisabled}
            onClick={() => {
              closeAndFocus();
              onRemove();
            }}
          >
            Position entfernen
          </button>
        </div>
      )}
      {product && (
        <PositionProductStatus
          state={productState}
          disabled={productDisabled}
        />
      )}
    </div>
  );
}
