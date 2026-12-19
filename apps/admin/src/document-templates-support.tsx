/**
 * DESIGN-83 (UX-Schritt 3): the document-template helpers in their own
 * module: template and position types, kind and state labels, filter
 * matching and draft defaults. Pure code, no panel state.
 */
import { useEffect, useState } from 'react';
import { formatHundredths, parseHundredths } from './decimal.js';
import { PlaceholderMenu } from './PlaceholderMenu.js';
import type { CatalogProduct } from './ProductPickerDialog.js';

export type Position = {
  id?: string;
  productId: string | null;
  description: string;
  quantity: number;
  unit: string;
  unitPriceMinor: number;
  taxBasisPoints: number;
  discountBasisPoints: number;
  /** DOC-PRODUCT-01.4: absent or null keeps the percentage meaning. */
  discountAmountMinor?: number | null;
  /** Omitted by an older payload; a stored price without a basis is gross. */
  priceBasis?: string;
};
export type Template = {
  id: string;
  version: number;
  kind: string;
  name: string;
  subject: string;
  introText: string;
  outroText: string;
  validityDays: number;
  state: string;
  positions: Position[];
};
export type TemplatePayload = Omit<Template, 'id' | 'version'>;
export type CreateAttempt = {
  requestId: string;
  body: string;
  payload: TemplatePayload;
};
export type SaveRecovery =
  | { kind: 'confirmed'; template: Template }
  | { kind: 'put'; id: string; version: number };
export type ArchiveReconciliation = {
  id: string;
  outcome: 'unknown' | 'stale' | 'confirmed';
  confirmed?: Template;
};
export type ArchiveFocusTarget = 'actions' | 'reconcile' | 'heading';
export type ArchiveFocusRequest = {
  id: string;
  target: ArchiveFocusTarget;
};
export type ArchiveFocusIntent = {
  id: string;
  moved: boolean;
  stop: () => void;
};
export type Product = CatalogProduct;
export type DraftPosition = {
  productId: string;
  description: string;
  quantity: string;
  unit: string;
  price: string;
  priceBasis: 'gross' | 'net';
  tax: string;
  discount: string;
  // DOC-PRODUCT-01.4: one discount per position; both values stay untouched so
  // a mode switch never converts or resets one.
  discountMode: 'percent' | 'amount';
  discountAmount: string;
};
export const kinds: [string, string][] = [
  ['offer', 'Angebot'],
  ['order_confirmation', 'Auftragsbestätigung'],
  ['deposit_invoice', 'Anzahlungsrechnung'],
  ['invoice', 'Rechnung'],
  ['correction', 'Rechnungskorrektur'],
  ['reminder', 'Mahnung'],
  ['delivery_note', 'Lieferschein'],
  ['packing_list', 'Packliste'],
];
// VA-01: like Bookitup, a delivery note and a packing list carry only
// quantity and unit; their positions store no price, tax or discount.
export const quantityOnlyKinds = new Set(['delivery_note', 'packing_list']);
export const templateKindGroups: [string, string][] = [
  ['offer', 'Angebote'],
  ['order_confirmation', 'Auftragsbestätigungen'],
  ['deposit_invoice', 'Anzahlungsrechnungen'],
  ['invoice', 'Rechnungen'],
  ['correction', 'Rechnungskorrekturen'],
  ['reminder', 'Mahnungen'],
  ['delivery_note', 'Lieferscheine'],
  ['packing_list', 'Packlisten'],
];
export const states: [string, string][] = [
  ['active', 'Aktiv'],
  ['inactive', 'Inaktiv'],
  ['archived', 'Archiviert'],
];
// The search and the two narrowing selects are an explicit user requirement,
// not an observed Bookitup function: B35 showed no search or archive filters on
// the examined desktop list. The filters therefore run client-side over the
// loaded list and keep GET /api/v1/document-templates queryless.
export const otherKindFilterValue = 'other';
export const otherKindGroupName = 'Weitere Dokumentarten';
export const isKnownTemplateKind = (kind: string) =>
  templateKindGroups.some(([known]) => known === kind);
export function matchesTemplateFilters(
  row: Template,
  search: string,
  kindFilter: string,
  stateFilter: string,
) {
  const needle = search.trim().toLowerCase();
  if (needle !== '' && !row.name.toLowerCase().includes(needle)) return false;
  if (kindFilter !== '') {
    if (kindFilter === otherKindFilterValue) {
      if (isKnownTemplateKind(row.kind)) return false;
    } else if (row.kind !== kindFilter) return false;
  }
  return stateFilter === '' || row.state === stateFilter;
}
export const emptyPosition = (tax = '19,00'): DraftPosition => ({
  productId: '',
  description: '',
  quantity: '1',
  unit: 'Stück',
  price: '0,00',
  priceBasis: 'gross',
  tax,
  discount: '0,00',
  discountMode: 'percent',
  discountAmount: '0,00',
});
export const storedPriceBasis = (position: Position): 'gross' | 'net' =>
  position.priceBasis === 'net' ? 'net' : 'gross';
export const priceLabel = (priceBasis: string) =>
  `Einzelpreis (${priceBasis === 'net' ? 'Netto' : 'Brutto'}) in Euro`;

// EDITOR-MOBILE-01: the same rule as in the document editor. Below 44rem - the
// widest field-grid breakpoint in the stylesheet - the six value fields of a
// template position fold into one disclosure; without matchMedia the wide
// layout stays the safe default.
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

// The folded summary keeps the typed values readable. They are shown exactly as
// typed; the template editor never converts or rounds a value for a preview.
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

// The same judgement the save uses. A value the core would refuse may never be
// hidden behind a closed summary.
export function decimalInvalid(value: string) {
  try {
    parseHundredths(value);
    return false;
  } catch {
    return true;
  }
}

export function percentInvalid(value: string) {
  try {
    return parseHundredths(value) > 10000;
  } catch {
    return true;
  }
}

export function templatePositionInvalid(position: DraftPosition) {
  return (
    !/^\d+$/.test(position.quantity) ||
    Number(position.quantity) < 1 ||
    Number(position.quantity) > 100000 ||
    !position.unit.trim() ||
    position.unit.length > 40 ||
    decimalInvalid(position.price) ||
    percentInvalid(position.tax) ||
    (position.discountMode === 'percent'
      ? percentInvalid(position.discount)
      : decimalInvalid(position.discountAmount))
  );
}
export const toDraft = (position: Position): DraftPosition => ({
  productId: position.productId ?? '',
  description: position.description,
  quantity: String(position.quantity),
  unit: position.unit,
  price: formatHundredths(position.unitPriceMinor),
  priceBasis: storedPriceBasis(position),
  tax: formatHundredths(position.taxBasisPoints),
  discount: formatHundredths(position.discountBasisPoints),
  discountMode:
    typeof position.discountAmountMinor === 'number' ? 'amount' : 'percent',
  discountAmount:
    typeof position.discountAmountMinor === 'number'
      ? formatHundredths(position.discountAmountMinor)
      : '0,00',
});

export function isTemplate(value: unknown): value is Template {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === 'string' &&
    Number.isSafeInteger(row.version) &&
    Number(row.version) > 0 &&
    typeof row.kind === 'string' &&
    typeof row.name === 'string' &&
    typeof row.subject === 'string' &&
    typeof row.introText === 'string' &&
    typeof row.outroText === 'string' &&
    Number.isSafeInteger(row.validityDays) &&
    Number(row.validityDays) >= 0 &&
    Number(row.validityDays) <= 365 &&
    (row.state === 'active' ||
      row.state === 'inactive' ||
      row.state === 'archived') &&
    Array.isArray(row.positions) &&
    row.positions.length <= 200 &&
    row.positions.every((position: unknown) => {
      if (!position || typeof position !== 'object') return false;
      const line = position as Record<string, unknown>;
      return (
        (line.id === undefined || typeof line.id === 'string') &&
        (line.productId === null || typeof line.productId === 'string') &&
        typeof line.description === 'string' &&
        Number.isSafeInteger(line.quantity) &&
        Number(line.quantity) >= 1 &&
        typeof line.unit === 'string' &&
        Number.isSafeInteger(line.unitPriceMinor) &&
        Number(line.unitPriceMinor) >= 0 &&
        Number.isSafeInteger(line.taxBasisPoints) &&
        Number(line.taxBasisPoints) >= 0 &&
        Number(line.taxBasisPoints) <= 10000 &&
        Number.isSafeInteger(line.discountBasisPoints) &&
        Number(line.discountBasisPoints) >= 0 &&
        Number(line.discountBasisPoints) <= 10000 &&
        (line.discountAmountMinor === undefined ||
          line.discountAmountMinor === null ||
          (Number.isSafeInteger(line.discountAmountMinor) &&
            Number(line.discountAmountMinor) >= 0)) &&
        (line.priceBasis === undefined ||
          line.priceBasis === 'gross' ||
          line.priceBasis === 'net')
      );
    })
  );
}

export function sameTemplateContent(actual: Template, expected: Template) {
  return (
    actual.id === expected.id &&
    actual.kind === expected.kind &&
    actual.name === expected.name &&
    actual.subject === expected.subject &&
    actual.introText === expected.introText &&
    actual.outroText === expected.outroText &&
    actual.validityDays === expected.validityDays &&
    actual.positions.length === expected.positions.length &&
    actual.positions.every((position, index) => {
      const original = expected.positions[index];
      return (
        original !== undefined &&
        position.productId === original.productId &&
        position.description === original.description &&
        position.quantity === original.quantity &&
        position.unit === original.unit &&
        position.unitPriceMinor === original.unitPriceMinor &&
        position.taxBasisPoints === original.taxBasisPoints &&
        position.discountBasisPoints === original.discountBasisPoints &&
        (position.discountAmountMinor ?? null) ===
          (original.discountAmountMinor ?? null) &&
        storedPriceBasis(position) === storedPriceBasis(original)
      );
    })
  );
}

export function matchesTemplateWrite(
  value: unknown,
  expected: TemplatePayload,
  id: string | undefined,
  version: number,
): value is Template {
  if (!isTemplate(value)) return false;
  return (
    value.id.trim().length > 0 &&
    (!id || value.id === id) &&
    value.version === version &&
    value.kind === expected.kind &&
    value.name === expected.name.trim() &&
    value.subject === expected.subject &&
    value.introText === expected.introText &&
    value.outroText === expected.outroText &&
    value.validityDays === expected.validityDays &&
    value.state === expected.state &&
    value.positions.length === expected.positions.length &&
    value.positions.every((position, index) => {
      const sent = expected.positions[index];
      return (
        typeof position.id === 'string' &&
        position.id.trim().length > 0 &&
        sent !== undefined &&
        position.productId === (sent.productId ?? null) &&
        position.description === sent.description.trim() &&
        position.quantity === sent.quantity &&
        position.unit === sent.unit.trim() &&
        position.unitPriceMinor === sent.unitPriceMinor &&
        position.taxBasisPoints === sent.taxBasisPoints &&
        position.discountBasisPoints === sent.discountBasisPoints &&
        (position.discountAmountMinor ?? null) ===
          (sent.discountAmountMinor ?? null) &&
        storedPriceBasis(position) === storedPriceBasis(sent)
      );
    })
  );
}

export type PlaceholderField = 'subject' | 'introText' | 'outroText';
// The plain-language meaning of every offered placeholder follows the actual
// render sites in packages/core/src/documents.ts: contact → contact.name,
// event → event.name, date → the event date in the tenant timezone,
// location → the venue override or the linked venue (it may stay empty),
// eventType/package → the master data name, total → the gross sum of the
// positions, documentLink → a link back into the administration. Exported so a
// test can prove the offer matches templatePlaceholders of the core package.
export const templatePlaceholderOffers = [
  {
    name: 'contact',
    label: 'Kunde',
    meaning: 'Name des Hauptkontakts',
    description:
      'Ersetzt durch den Namen des Hauptkontakts, zum Beispiel Alex Beispiel.',
  },
  {
    name: 'event',
    label: 'Veranstaltung',
    meaning: 'Name der Veranstaltung',
    description:
      'Ersetzt durch den Namen der Veranstaltung, zum Beispiel Fiktives Sommerfest.',
  },
  {
    name: 'date',
    label: 'Datum',
    meaning: 'Datum der Veranstaltung',
    description:
      'Ersetzt durch das Datum der Veranstaltung, zum Beispiel 26.10.2030.',
  },
  {
    name: 'location',
    label: 'Ort',
    meaning: 'Ort der Veranstaltung',
    description:
      'Ersetzt durch den Ort der Veranstaltung, zum Beispiel Beispielsaal. Ohne hinterlegten Ort bleibt die Stelle leer.',
  },
  {
    name: 'eventType',
    label: 'Veranstaltungsart',
    meaning: 'Art der Veranstaltung',
    description: 'Ersetzt durch die Art der Veranstaltung, zum Beispiel Feier.',
  },
  {
    name: 'package',
    label: 'Paket',
    meaning: 'Name des gebuchten Pakets',
    description:
      'Ersetzt durch den Namen des gebuchten Pakets, zum Beispiel Paket Beispiel.',
  },
  {
    name: 'total',
    label: 'Gesamtbetrag',
    meaning: 'Bruttosumme der Positionen',
    description:
      'Ersetzt durch die Bruttosumme aller Positionen mit Euro-Zeichen.',
  },
  {
    name: 'documentLink',
    label: 'Dokumentlink',
    meaning: 'Verweis in die Verwaltung',
    description:
      'Ersetzt durch einen Verweis in die Verwaltung, zum Beispiel https://example.invalid/vorschau.',
  },
] as const;
export const placeholderFields: Record<PlaceholderField, string> = {
  subject: 'Betreff',
  introText: 'Einleitungstext',
  outroText: 'Schlusstext',
};

// PLACEHOLDER-MENU-01: the # menu of the field above; choosing inserts at
// the remembered caret at once, a full field says so instead.
export function PlaceholderPicker({
  field,
  label,
  notice,
  onOpen,
  onPick,
}: {
  field: PlaceholderField;
  label: string;
  notice: string;
  onOpen: () => void;
  onPick: (name: string) => void;
}) {
  return (
    <div className="template-placeholder-picker">
      <PlaceholderMenu
        id={`template-placeholder-${field}`}
        label={`Platzhalter in den ${label} einfügen`}
        menuLabel={`Platzhalter für den ${label}`}
        offers={templatePlaceholderOffers}
        onOpen={onOpen}
        onPick={onPick}
      />
      {notice && <p className="document-hint">{notice}</p>}
    </div>
  );
}
