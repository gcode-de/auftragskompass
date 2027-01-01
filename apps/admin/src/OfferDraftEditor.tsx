import { SaveButton } from './SaveButton.js';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { registerUnsavedChanges } from './unsaved-changes.js';
import { exactMinorUnits } from './FilesPanel.js';
import { formatHundredths, parseHundredths } from './decimal.js';
import { convertMinor } from './price-basis.js';
import { isAppleApp, showFile } from './file-view.js';
import { Snackbar } from './Snackbar.js';
import { DiscountField } from './DiscountField.js';
import { ModalDialog } from './ModalDialog.js';
import { PositionRemoveDialog } from './PositionRemoveDialog.js';
import { useSmallBusiness, zeroRate } from './small-business.js';
import {
  ProductPickerDialog,
  catalogProductsOf,
  type CatalogProduct,
} from './ProductPickerDialog.js';
import { StatusLine } from './StatusLine.js';
import type {
  DraftValues,
  DraftItemValues,
  DraftLineValues,
  DraftDetail,
  DraftTemplate,
  ReservationExample,
  Props,
  DraftContentValues,
  LiveTotals,
} from './offer-draft-support.js';
import {
  infoTextLimit,
  totalDiscountNoteLimit,
  valuesOf,
  isDetail,
  hasSavedContent,
  lineValuesOf,
  invalidInfoText,
  lineDraft,
  decimalInvalid,
  totalDiscountDraft,
  savedTotalDiscount,
  totalDiscountInvalid,
  percentInvalid,
  priceLabel,
  useCompactFields,
  positionInvalid,
  positionPreview,
  quantityInvalid,
  unitInvalid,
  editorHeading,
  showsInvoiceDates,
  editorDiscardMessage,
  PositionRowActions,
} from './offer-draft-support.js';
const savedMessage = 'Änderungen gespeichert.';

export function OfferDraftEditor({
  documentId,
  csrfToken,
  eventContact,
  kind,
  finalizing = false,
  onClose,
  onDirtyChange,
  onBusyChange,
  onProtectedChange,
  onSavedMetadata,
}: Props) {
  const formId = useId();
  const [values, setValues] = useState<DraftValues | null>(null),
    [baseline, setBaseline] = useState<DraftValues | null>(null),
    [lineValues, setLineValues] = useState<DraftLineValues[]>([]),
    [baselineLines, setBaselineLines] = useState<DraftLineValues[]>([]),
    [detail, setDetail] = useState<DraftDetail | null>(null),
    [loading, setLoading] = useState(false),
    [saving, setSaving] = useState(false),
    [savedByKey, setSavedByKey] = useState(false),
    [previewUrl, setPreviewUrl] = useState(''),
    [previewFailed, setPreviewFailed] = useState(false),
    [legacy, setLegacy] = useState(false),
    [conflict, setConflict] = useState(false),
    [uncertain, setUncertain] = useState(false),
    [message, setMessage] = useState(''),
    [error, setError] = useState(false),
    // DOC-PRODUCT-01.5: a server refusal that names the content marks the
    // discount field, without a second alert beside the one message line.
    [discountRejected, setDiscountRejected] = useState(false),
    [focusInitialEditor, setFocusInitialEditor] = useState(false),
    [productPickerOpen, setProductPickerOpen] = useState(false),
    [catalogProducts, setCatalogProducts] = useState<CatalogProduct[]>([]),
    [catalogState, setCatalogState] = useState<
      'idle' | 'loading' | 'ready' | 'error'
    >('idle'),
    [catalogMessage, setCatalogMessage] = useState(''),
    // DESIGN-65 (Nr. 30): the read-only "Beispiel prüfen" simulation of the
    // saved draft. It never writes a reservation, a task or an audit entry.
    [simulationOpen, setSimulationOpen] = useState(false),
    [simulating, setSimulating] = useState(false),
    [simulation, setSimulation] = useState<ReservationExample | null>(null),
    [simulationFailed, setSimulationFailed] = useState(false),
    [dropTarget, setDropTarget] = useState(''),
    // EDITOR-MOBILE-02: on a phone a position is one line. It is opened by its
    // key and stays open until the operator closes it. A field error opens it
    // regardless, so a mistake can never hide behind the line.
    [openPositions, setOpenPositions] = useState<string[]>([]),
    // EDITOR-ACTIONS-01: the row that waits for its removal confirmation. No
    // position changes until the question is answered.
    [removeCandidate, setRemoveCandidate] = useState<{
      key: string;
      title: string;
    } | null>(null),
    [moveAnnouncement, setMoveAnnouncement] = useState({
      sequence: 0,
      text: '',
    }),
    draggedLine = useRef(''),
    pendingMoveFocus = useRef<HTMLButtonElement | null>(null),
    shortcutFocus = useRef<HTMLElement | null>(null),
    lastField = useRef<HTMLElement | null>(null),
    previewObject = useRef(''),
    removeButtonRefs = useRef(new Map<string, HTMLButtonElement>()),
    request = useRef(0),
    lineSequence = useRef(0),
    catalogRequest = useRef<Promise<void> | null>(null),
    // EDITOR-PICKER-01: one add per gesture. The dialog closes itself, and this
    // lock keeps a same-tick double activation from appending twice.
    catalogAddInFlight = useRef(false),
    busyRef = useRef(false),
    dirtyRef = useRef(false),
    subjectInput = useRef<HTMLInputElement | null>(null),
    productButtonRef = useRef<HTMLButtonElement | null>(null),
    foldRefs = useRef(new Map<string, HTMLButtonElement>()),
    lineInputRefs = useRef(
      new Map<string, HTMLInputElement | HTMLTextAreaElement>(),
    ),
    pendingLineFocus = useRef(''),
    callbacks = useRef({
      onDirtyChange,
      onBusyChange,
      onSavedMetadata,
      onProtectedChange,
    });
  callbacks.current = {
    onDirtyChange,
    onBusyChange,
    onSavedMetadata,
    onProtectedChange,
  };

  const compactFields = useCompactFields();
  const busy = saving || finalizing;
  const dirty = Boolean(
    values &&
    baseline &&
    (JSON.stringify(values) !== JSON.stringify(baseline) ||
      JSON.stringify(lineValues) !== JSON.stringify(baselineLines)),
  );
  dirtyRef.current = dirty;
  const needsSave = dirty || legacy;
  // RG-07: both fields are optional; an empty input means "not entered". The
  // calendar day and the range are judged again on the server, which owns the
  // tenant clock - this guard only keeps an obviously wrong value from being
  // sent.
  // VA-02: like Bookitup, a delivery note or packing list lists quantity and
  // unit only - no price, tax, discount, basis switch or sums.
  const quantityOnly = kind === 'delivery_note' || kind === 'packing_list';
  const showsDates = showsInvoiceDates(kind),
    serviceDay = values?.serviceDate.trim() ?? '',
    documentDay = values?.documentDate.trim() ?? '',
    validDocumentDay = !documentDay || /^\d{4}-\d{2}-\d{2}$/.test(documentDay),
    paymentTerm = values?.paymentTermDays.trim() ?? '',
    validServiceDay =
      !showsDates || !serviceDay || /^\d{4}-\d{2}-\d{2}$/.test(serviceDay),
    validPaymentTerm =
      !showsDates ||
      !paymentTerm ||
      (/^\d{1,3}$/.test(paymentTerm) && Number(paymentTerm) <= 365);
  // DOC-PRODUCT-01.5: the one document discount. Only the field the chosen kind
  // drives is shown, so no hidden value can ever be sent by accident.
  const totalDiscountKind = values?.totalDiscountKind ?? '',
    totalDiscountValue =
      totalDiscountKind === 'percent'
        ? (values?.totalDiscountPercent ?? '')
        : totalDiscountKind === 'amount'
          ? (values?.totalDiscountAmount ?? '')
          : '',
    totalDiscountValueInvalid = values ? totalDiscountInvalid(values) : false,
    validTotalDiscount = !totalDiscountValueInvalid,
    totalDiscountNote = values?.totalDiscountNote ?? '';
  const days = Number(values?.validityDays),
    validDays = Number.isInteger(days) && days >= 0 && days <= 365,
    validLines =
      lineValues.length >= 1 &&
      lineValues.length <= 1000 &&
      lineValues.every((line) => {
        try {
          lineDraft(line);
          return true;
        } catch {
          return false;
        }
      }),
    isBlocked = conflict || uncertain;
  const saveDisabled =
    !values ||
    !needsSave ||
    !validDays ||
    !validDocumentDay ||
    !validServiceDay ||
    !validPaymentTerm ||
    !validTotalDiscount ||
    !validLines ||
    busy ||
    loading ||
    isBlocked;
  const savedDiscount = detail ? savedTotalDiscount(detail) : null;
  const [liveTotals, setLiveTotals] = useState<LiveTotals | null>(null),
    [liveFailed, setLiveFailed] = useState(false);
  const hasPricedLines = lineValues.some((line) => line.kind !== 'info'),
    hasOptionalLines = lineValues.some(
      (line) => line.kind !== 'info' && line.optional,
    );

  const loadDraft = useCallback(
    async (focusEditor = false) => {
      setPreviewFailed(false);
      setPreviewUrl('');
      const ticket = ++request.current;
      setLoading(true);
      callbacks.current.onBusyChange(true);
      setMessage('');
      setError(false);
      try {
        const reply = await fetch('/api/v1/documents/' + documentId);
        if (!reply.ok) throw new Error('detail');
        const loaded: unknown = await reply.json();
        if (!isDetail(loaded) || loaded.id !== documentId)
          throw new Error('detail');
        // Reload the invoice fields before editing so the next save keeps them.
        let next: DraftContentValues | null = hasSavedContent(loaded)
          ? {
              subject: loaded.subject,
              introText: loaded.introText,
              outroText: loaded.outroText,
              validityDays: loaded.validityDays,
              documentDate: loaded.documentDate ?? null,
              serviceDate: loaded.serviceDate ?? null,
              paymentTermDays: loaded.paymentTermDays ?? null,
              // DOC-PRODUCT-01.5: the stored discount travels with the same
              // payload; a missing one is the deliberate "no discount".
              totalDiscountKind: loaded.totalDiscountKind ?? null,
              totalDiscountValue: loaded.totalDiscountValue ?? null,
              totalDiscountNote: loaded.totalDiscountNote ?? null,
            }
          : null;
        let fromLegacy = false;
        if (!next) {
          const templateReply = await fetch('/api/v1/document-templates');
          if (!templateReply.ok) throw new Error('template');
          const templates = (await templateReply.json()) as DraftTemplate[];
          const template = Array.isArray(templates)
            ? templates.find((entry) => entry.id === loaded.templateId)
            : undefined;
          if (
            !template ||
            typeof template.subject !== 'string' ||
            typeof template.introText !== 'string' ||
            typeof template.outroText !== 'string' ||
            !Number.isInteger(template.validityDays) ||
            template.validityDays < 0 ||
            template.validityDays > 365
          )
            throw new Error('template');
          next = template;
          fromLegacy = true;
        }
        if (ticket !== request.current) return;
        const formValues = valuesOf(next, loaded.contactId ?? null);
        const formLines = lineValuesOf(loaded.lines);
        setDetail(loaded);
        setValues(formValues);
        setBaseline(formValues);
        setLineValues(formLines);
        setBaselineLines(formLines);
        setLegacy(fromLegacy);
        setConflict(false);
        setUncertain(false);
        setDiscountRejected(false);
        callbacks.current.onDirtyChange(
          fromLegacy || loaded.lines.length === 0,
        );
        callbacks.current.onSavedMetadata({
          version: loaded.version,
          netMinor: loaded.netMinor,
          taxMinor: loaded.taxMinor,
          grossMinor: loaded.grossMinor,
          hasPricedLines: loaded.lines.some((line) => line.kind !== 'info'),
          // RG-07: the row shows the saved invoice dates without a reload.
          serviceDate: loaded.serviceDate ?? null,
          paymentTermDays: loaded.paymentTermDays ?? null,
          dueDate: loaded.dueDate ?? null,
        });
        setMessage(fromLegacy ? '' : 'Entwurf geladen.');
        if (focusEditor) setFocusInitialEditor(true);
      } catch {
        if (ticket !== request.current) return;
        setError(true);
        setMessage(
          'Entwurf konnte nicht geladen werden. Ihre Eingaben bleiben erhalten. Bitte erneut laden.',
        );
      } finally {
        if (ticket === request.current) {
          setLoading(false);
          callbacks.current.onBusyChange(false);
        }
      }
    },
    [documentId],
  );

  useEffect(() => {
    void loadDraft(true);
    return () => {
      request.current += 1;
      callbacks.current.onDirtyChange(false);
      callbacks.current.onBusyChange(false);
    };
  }, [loadDraft]);

  // DESIGN-65 (Nr. 30): the reservation note needs the catalog links, so a
  // draft that already carries product positions loads the catalog right
  // away; without such positions the picker keeps its on-demand load.
  useEffect(() => {
    if (catalogState !== 'idle') return;
    if (lineValues.some((line) => line.kind !== 'info' && line.productId))
      void loadCatalog();
  }, [lineValues]);

  useEffect(() => {
    callbacks.current.onDirtyChange(
      needsSave || isBlocked || lineValues.length === 0,
    );
  }, [isBlocked, lineValues.length, needsSave]);
  useEffect(() => {
    if (!focusInitialEditor || !values) return;
    subjectInput.current?.scrollIntoView?.({ block: 'start' });
    subjectInput.current?.focus();
    setFocusInitialEditor(false);
  }, [focusInitialEditor, values]);
  useEffect(() => {
    if (pendingMoveFocus.current) {
      pendingMoveFocus.current.focus();
      pendingMoveFocus.current = null;
    }
    if (!pendingLineFocus.current) return;
    const input =
      // A folded position is reached through its line, never a hidden field.
      foldRefs.current.get(pendingLineFocus.current) ??
      lineInputRefs.current.get(pendingLineFocus.current);
    if (input) {
      input.scrollIntoView?.({ block: 'nearest' });
      input.focus();
    }
    pendingLineFocus.current = '';
  }, [lineValues]);
  const protectedRef = useRef(false);
  const protectedEditor = dirty || busy;
  protectedRef.current = protectedEditor;
  useEffect(() => registerUnsavedChanges(() => protectedRef.current, true), []);
  useEffect(() => {
    callbacks.current.onProtectedChange?.(protectedEditor);
    return () => callbacks.current.onProtectedChange?.(false);
  }, [protectedEditor]);

  function close() {
    if (busyRef.current || finalizing) return;
    if (dirtyRef.current && !window.confirm(editorDiscardMessage(kind))) return;
    callbacks.current.onDirtyChange(false);
    onClose();
  }

  function change<K extends keyof DraftValues>(key: K, value: DraftValues[K]) {
    if (finalizing) return;
    setValues((current) => (current ? { ...current, [key]: value } : current));
  }

  // DOC-PRODUCT-01.5: "Kein Gesamtrabatt" clears the whole discount, so a later
  // switch never revives an amount or a note the operator already dropped.
  function changeTotalDiscountKind(next: DraftValues['totalDiscountKind']) {
    if (finalizing) return;
    setDiscountRejected(false);
    setValues((current) =>
      current
        ? {
            ...current,
            totalDiscountKind: next,
            ...(next
              ? {}
              : {
                  totalDiscountPercent: '0.00',
                  totalDiscountAmount: '0.00',
                  totalDiscountNote: '',
                }),
          }
        : current,
    );
  }

  function changeLine<K extends keyof DraftItemValues>(
    key: string,
    field: K,
    value: DraftItemValues[K],
  ) {
    if (finalizing) return;
    openPosition(key);
    setLineValues((current) =>
      current.map((line) =>
        line.key === key && field in line ? { ...line, [field]: value } : line,
      ),
    );
  }

  // KU-02: under § 19 UStG the basis means nothing while every rate is 0 %;
  // a position that still carries a rate keeps all its fields visible.
  const { on: smallBusiness, rate: generalRate } = useSmallBusiness(),
    untaxed = lineValues.every(
      (line) => line.kind === 'info' || zeroRate(line.tax),
    );
  // UI-BKP-11: the document's price basis. Every position shares it; an
  // older draft may still mix both until one is chosen for the whole document.
  const documentBasis: 'gross' | 'net' | 'mixed' = (() => {
    const bases = new Set(
      lineValues.flatMap((line) =>
        line.kind === 'info' ? [] : [line.priceBasis],
      ),
    );
    return bases.size > 1 ? 'mixed' : bases.has('net') ? 'net' : 'gross';
  })();
  // DOC-LIVE-TOTALS-01: an unsaved change shows its sums at once. The server
  // computes them with the arithmetic of a save (nothing is stored), so the
  // browser never keeps a second total. Typing waits for a short pause.
  const liveBody = (() => {
    if (!values || !dirty || quantityOnly || !validTotalDiscount) return null;
    try {
      const discount = totalDiscountDraft(values, documentBasis);
      return JSON.stringify({
        lines: lineValues.map(lineDraft),
        totalDiscountKind: discount.totalDiscountKind,
        totalDiscountValue: discount.totalDiscountValue,
      });
    } catch {
      return null;
    }
  })();
  useEffect(() => {
    // The last live sum stays while the next one is computed; only a saved
    // or invalid state falls back to the stored sums.
    setLiveFailed(false);
    if (!liveBody) return setLiveTotals(null);
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const reply = await fetch('/api/v1/documents/totals', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-csrf-token': csrfToken,
            },
            body: liveBody,
            signal: controller.signal,
          });
          const result = reply.ok ? ((await reply.json()) as LiveTotals) : null;
          if (
            result &&
            [result.netMinor, result.taxMinor, result.grossMinor].every(
              (value) => Number.isSafeInteger(value) && value >= 0,
            )
          )
            setLiveTotals(result);
          else {
            setLiveTotals(null);
            setLiveFailed(true);
          }
        } catch {
          // An aborted request belongs to an older input.
          if (!controller.signal.aborted) {
            setLiveTotals(null);
            setLiveFailed(true);
          }
        }
      })();
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [liveBody, csrfToken]);
  const shownTotals = liveTotals ??
      detail ?? { netMinor: 0, taxMinor: 0, grossMinor: 0 },
    liveRequest =
      liveTotals && liveBody
        ? (JSON.parse(liveBody!) as {
            totalDiscountKind: string | null;
            totalDiscountValue: number | null;
          })
        : null,
    shownDiscount = liveTotals
      ? liveTotals.discountMinor !== null && liveTotals.payableMinor !== null
        ? {
            discountMinor: liveTotals.discountMinor,
            payableMinor: liveTotals.payableMinor,
            netValue:
              liveRequest?.totalDiscountKind === 'net_amount'
                ? (liveRequest.totalDiscountValue ?? 0)
                : null,
          }
        : null
      : savedDiscount
        ? {
            ...savedDiscount,
            netValue:
              detail?.totalDiscountKind === 'net_amount'
                ? (detail.totalDiscountValue ?? 0)
                : null,
          }
        : null;
  // Switching converts each entered price (and a euro discount) so the sums
  // stay the same up to cent rounding; an unreadable value is left for the
  // field's own validation.
  function setDocumentBasis(basis: 'gross' | 'net') {
    if (finalizing) return;
    const convert = (value: string, tax: string) => {
      try {
        return formatHundredths(
          convertMinor(parseHundredths(value), parseHundredths(tax), basis),
        );
      } catch {
        return value;
      }
    };
    setLineValues((current) =>
      current.map((line) =>
        line.kind === 'info' || line.priceBasis === basis
          ? line
          : {
              ...line,
              priceBasis: basis,
              unitPrice: convert(line.unitPrice, line.tax),
              discountAmount:
                line.discountMode === 'amount'
                  ? convert(line.discountAmount, line.tax)
                  : line.discountAmount,
            },
      ),
    );
    setError(false);
    setMessage(
      basis === 'net'
        ? 'Preise auf Netto umgerechnet. Rundung auf volle Cent kann einzelne Beträge um einen Cent verändern.'
        : 'Preise auf Brutto umgerechnet. Rundung auf volle Cent kann einzelne Beträge um einen Cent verändern.',
    );
  }

  // EDITOR-MOBILE-02: opening and closing is one deliberate act of the operator.
  // The state survives blur, save and re-renders, so nothing folds away while
  // someone is still working in the position.
  const isFolded = (line: DraftLineValues) =>
    compactFields &&
    !openPositions.includes(line.key) &&
    !positionInvalid(line);
  function openPosition(key: string) {
    setOpenPositions((current) =>
      current.includes(key) ? current : [...current, key],
    );
  }
  function togglePosition(line: DraftLineValues) {
    if (positionInvalid(line)) return;
    if (isFolded(line)) openPosition(line.key);
    else
      setOpenPositions((current) =>
        current.filter((entry) => entry !== line.key),
      );
  }

  function registerLineInput(
    key: string,
    element: HTMLInputElement | HTMLTextAreaElement | null,
  ) {
    if (element) lineInputRefs.current.set(key, element);
    else lineInputRefs.current.delete(key);
  }

  function addLine() {
    if (lineValues.length >= 1000 || busyRef.current || finalizing || isBlocked)
      return;
    lineSequence.current += 1;
    const key = `free-${lineSequence.current}`;
    pendingLineFocus.current = key;
    openPosition(key);
    setLineValues((current) => [
      ...current,
      {
        key,
        productId: null,
        description: '',
        infoText: '',
        quantity: '1',
        unit: 'Stück',
        unitPrice: '0.00',
        tax: smallBusiness ? '0.00' : formatHundredths(generalRate),
        discount: '0.00',
        discountMode: 'percent',
        discountAmount: '0.00',
        priceBasis: documentBasis === 'net' ? 'net' : 'gross',
        optional: false,
      },
    ]);
  }

  function loadCatalog() {
    if (catalogRequest.current) return catalogRequest.current;
    setCatalogState('loading');
    setCatalogMessage('');
    const pending = (async () => {
      try {
        const response = await fetch('/api/v1/products');
        if (!response.ok) throw new Error('catalog');
        const loaded: unknown = await response.json();
        const active = catalogProductsOf(loaded);
        if (!active) throw new Error('catalog');
        setCatalogProducts(active);
        setCatalogState('ready');
        setCatalogMessage('');
      } catch {
        setCatalogState('error');
        setCatalogMessage('Produktkatalog konnte nicht geladen werden.');
      } finally {
        catalogRequest.current = null;
      }
    })();
    catalogRequest.current = pending;
    return pending;
  }

  // DESIGN-65 (Nr. 30): "Beispiel prüfen" asks the server what the saved
  // draft would reserve for its event. The dialog stays open while the check
  // runs and says so when the check fails.
  async function runReservationExample() {
    setSimulationOpen(true);
    setSimulating(true);
    setSimulation(null);
    setSimulationFailed(false);
    try {
      const response = await fetch(
        `/api/v1/documents/${documentId}/reservation-simulation`,
      );
      if (!response.ok) throw new Error('simulation');
      setSimulation((await response.json()) as ReservationExample);
    } catch {
      setSimulationFailed(true);
    } finally {
      setSimulating(false);
    }
  }

  function openProductPicker() {
    if (
      busyRef.current ||
      finalizing ||
      loading ||
      isBlocked ||
      lineValues.length >= 1000
    )
      return;
    catalogAddInFlight.current = false;
    setCatalogMessage('');
    setProductPickerOpen(true);
    if (catalogState === 'idle' || catalogState === 'error') void loadCatalog();
  }

  // EDITOR-PICKER-01: one deliberate add appends every chosen product as a
  // position, in the order the catalog list showed them. The values are the
  // unchanged catalog snapshot; the core converts and rounds, never the editor.
  function addCatalogProducts(selected: CatalogProduct[]) {
    if (
      catalogAddInFlight.current ||
      busyRef.current ||
      finalizing ||
      loading ||
      isBlocked ||
      catalogState !== 'ready' ||
      selected.length === 0
    )
      return;
    if (lineValues.length + selected.length > 1000) {
      setCatalogMessage(
        'Ein Dokument kann höchstens 1.000 Positionen enthalten. Wählen Sie weniger Produkte.',
      );
      return;
    }
    const information = selected.map(
      (product) => product.description?.trim() ?? '',
    );
    if (information.some((text) => text.length > infoTextLimit)) {
      setCatalogMessage(
        'Der Infotext eines Produkts ist zu lang. Kürzen Sie die Beschreibung im Katalog auf höchstens 4.000 Zeichen.',
      );
      return;
    }
    catalogAddInFlight.current = true;
    const targetBasis: 'gross' | 'net' =
        documentBasis === 'net' ? 'net' : 'gross',
      productBasis = (product: CatalogProduct) =>
        product.priceBasis === 'net' ? 'net' : 'gross';
    let added: DraftItemValues[];
    try {
      added = selected.map((product, index): DraftItemValues => {
        lineSequence.current += 1;
        return {
          key: `catalog-${lineSequence.current}`,
          productId: product.id,
          description: product.name,
          infoText: information[index] ?? '',
          quantity: '1',
          unit: product.unit,
          // UI-BKP-11: a catalog price joins in the document's basis.
          unitPrice: formatHundredths(
            productBasis(product) === targetBasis
              ? product.priceMinor
              : convertMinor(
                  product.priceMinor,
                  product.taxBasisPoints,
                  targetBasis,
                ),
          ),
          priceBasis: targetBasis,
          tax: formatHundredths(product.taxBasisPoints),
          discount: '0.00',
          discountMode: 'percent',
          discountAmount: '0.00',
          optional: false,
        };
      });
    } catch {
      catalogAddInFlight.current = false;
      setCatalogMessage(
        'Ein Katalogpreis lässt sich nicht in die Preisbasis des Dokuments umrechnen. Prüfen Sie den Preis im Katalog.',
      );
      return;
    }
    pendingLineFocus.current = added[0]!.key;
    setLineValues((current) => [...current, ...added]);
    setProductPickerOpen(false);
    setCatalogMessage('');
  }

  // EDITOR-ACTIONS-01: removal is a deliberate two-step action. The question
  // reuses the shared form dialog; every cancel path returns the focus to the
  // icon that asked, and only the confirmation removes the position.
  function askRemove(key: string, title: string) {
    if (finalizing || busyRef.current) return;
    setRemoveCandidate({ key, title });
  }

  function cancelRemove() {
    const candidate = removeCandidate;
    setRemoveCandidate(null);
    if (candidate) removeButtonRefs.current.get(candidate.key)?.focus();
  }

  function confirmRemove() {
    const candidate = removeCandidate;
    setRemoveCandidate(null);
    if (candidate) removeLine(candidate.key);
  }

  function removeLine(key: string) {
    if (finalizing) return;
    if (lineValues.length <= 1) return;
    const index = lineValues.findIndex((line) => line.key === key);
    setLineValues((current) => {
      const remaining = current.filter((line) => line.key !== key),
        next = remaining[Math.min(index, remaining.length - 1)];
      pendingLineFocus.current = next?.key ?? '';
      return remaining;
    });
  }

  function moveLine(
    key: string,
    destination: number,
    control?: HTMLButtonElement,
  ) {
    if (busyRef.current || busy || loading || isBlocked) return;
    const source = lineValues.findIndex((line) => line.key === key);
    if (
      source < 0 ||
      destination < 0 ||
      destination >= lineValues.length ||
      source === destination
    )
      return;
    const next = [...lineValues];
    const [moved] = next.splice(source, 1);
    next.splice(destination, 0, moved!);
    pendingMoveFocus.current = control ?? null;
    setLineValues(next);
    setMoveAnnouncement(({ sequence }) => ({
      sequence: sequence + 1,
      text: `Zeile von Stelle ${source + 1} an Stelle ${destination + 1} verschoben.`,
    }));
  }

  function clearDrag() {
    draggedLine.current = '';
    setDropTarget('');
  }

  async function reload() {
    if (busyRef.current || finalizing) return;
    if (
      dirtyRef.current &&
      !window.confirm(
        'Ungespeicherte Eingaben verwerfen und aktuellen Serverstand laden?',
      )
    )
      return;
    await loadDraft();
  }

  useEffect(
    () => () => {
      if (previewObject.current) URL.revokeObjectURL(previewObject.current);
    },
    [],
  );

  useEffect(() => {
    if (needsSave) {
      setPreviewFailed(false);
      setPreviewUrl('');
    }
  }, [needsSave]);

  function previewWindow() {
    // The installed app shows the PDF itself and needs no window.
    if (isAppleApp()) return null;
    const popup = window.open('', '_blank');
    if (popup) popup.opener = null;
    return popup;
  }

  async function openPreview(version: number, popup: Window | null) {
    setPreviewFailed(false);
    setPreviewUrl('');
    try {
      const pdf = await fetch('/api/v1/documents/' + documentId + '/preview', {
        cache: 'no-store',
      });
      if (!pdf.ok) throw new Error('preview');
      const blob = await pdf.blob();
      if (blob.type !== 'application/pdf' || blob.size === 0)
        throw new Error('pdf');
      const check = await fetch('/api/v1/documents/' + documentId, {
        cache: 'no-store',
      });
      const current: unknown = check.ok ? await check.json() : null;
      if (
        !isDetail(current) ||
        current.id !== documentId ||
        current.version !== version
      )
        throw new Error('version');
      if (previewObject.current) URL.revokeObjectURL(previewObject.current);
      const url = URL.createObjectURL(blob);
      previewObject.current = url;
      if (popup && !popup.closed) popup.location.href = url;
      else if (!showFile({ blob, name: 'Vorschau.pdf' })) setPreviewUrl(url);
    } catch {
      popup?.close();
      setPreviewFailed(true);
      setError(true);
      setMessage(
        'Die Vorschau konnte für diesen Stand nicht geöffnet werden. Bitte erneut versuchen oder den Entwurf neu laden.',
      );
    }
  }

  async function retryPreview() {
    if (!detail || busyRef.current || isBlocked || needsSave) return;
    busyRef.current = true;
    setSaving(true);
    callbacks.current.onBusyChange(true);
    setError(false);
    setMessage('');
    const popup = previewWindow();
    try {
      await openPreview(detail.version, popup);
    } finally {
      busyRef.current = false;
      setSaving(false);
      callbacks.current.onBusyChange(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      busyRef.current ||
      finalizing ||
      !values ||
      !detail ||
      !needsSave ||
      !validDays ||
      !validDocumentDay ||
      !validServiceDay ||
      !validPaymentTerm ||
      !validTotalDiscount ||
      !validLines ||
      isBlocked
    )
      return;
    setPreviewFailed(false);
    setPreviewUrl('');
    const withPreview =
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') ===
      'preview';
    const popup = withPreview ? previewWindow() : null;
    if (withPreview) {
      shortcutFocus.current = lastField.current;
      setPreviewFailed(false);
      setPreviewUrl('');
    }
    let confirmed = false;
    busyRef.current = true;
    setSavedByKey(false);
    setSaving(true);
    callbacks.current.onBusyChange(true);
    setMessage('');
    setError(false);
    setDiscountRejected(false);
    try {
      const body = JSON.stringify({
        version: detail.version,
        ...(values.contactId && values.contactId !== detail.contactId
          ? { contactId: values.contactId }
          : {}),
        subject: values.subject,
        introText: values.introText,
        outroText: values.outroText,
        validityDays: days,
        // DOC-DATE-01: sent only when changed, so every other save keeps the
        // body it always sent and a revision never names it.
        ...(documentDay !== (baseline?.documentDate.trim() ?? '')
          ? { documentDate: documentDay || null }
          : {}),
        // DOC-PRODUCT-01.5: kind and value travel together, and "Kein
        // Gesamtrabatt" names both halves as null. The editor never computes a
        // second total - the server owns every sum.
        ...totalDiscountDraft(values, documentBasis),
        // RG-07: only an invoice family body carries the two dates, so the
        // offer and the confirmation keep exactly the body they always sent.
        ...(showsDates
          ? {
              serviceDate: serviceDay || null,
              paymentTermDays: paymentTerm === '' ? null : Number(paymentTerm),
            }
          : {}),
        lines: lineValues.map(lineDraft),
      });
      // The draft endpoint uses Fastify's default 1 MiB request-body limit.
      if (new TextEncoder().encode(body).byteLength > 1024 * 1024) {
        setError(true);
        setMessage(
          'Der Entwurf ist zu groß. Bitte kürzen Sie die Texte und speichern Sie erneut.',
        );
        return;
      }
      const reply = await fetch('/api/v1/documents/' + documentId + '/draft', {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body,
      });
      if (!reply.ok) {
        const result = (await reply.json().catch(() => ({}))) as {
          error?: string;
        };
        if (reply.status === 409) {
          setConflict(true);
          setError(true);
          setMessage(
            'Der Entwurf wurde zwischenzeitlich geändert. Ihre Eingaben bleiben erhalten. Laden Sie den aktuellen Serverstand neu.',
          );
        } else {
          setError(true);
          setMessage(
            result.error === 'invalid_state'
              ? 'Der Entwurf ist nicht mehr bearbeitbar. Bitte neu laden.'
              : result.error === 'forbidden'
                ? 'Speichern nicht erlaubt. Bitte Anmeldung und Berechtigung prüfen.'
                : result.error === 'invalid_line'
                  ? 'Eine Position ist ungültig. Prüfen Sie insbesondere den Rabattbetrag: Er darf die Positionssumme nicht übersteigen.'
                  : // DOC-PRODUCT-01.5: the one document discount has its own
                    // bound - an amount above the total is a typing mistake.
                    result.error === 'invalid_content'
                    ? 'Der Gesamtrabatt wurde abgelehnt. Prüfen Sie Art und Betrag: Der Abzug darf den Gesamtbetrag nicht übersteigen. Auch die Anmerkung darf keine Steuerzeichen enthalten.'
                    : result.error === 'missing_reference'
                      ? 'Der gewählte Hauptkontakt ist nicht mehr verfügbar. Bitte den aktuellen Eventkontakt prüfen.'
                      : 'Änderungen wurden nicht gespeichert. Bitte Eingaben prüfen und erneut versuchen.',
          );
          if (result.error === 'invalid_content') setDiscountRejected(true);
        }
        return;
      }
      const saved: unknown = await reply.json();
      if (
        !isDetail(saved) ||
        saved.id !== documentId ||
        !hasSavedContent(saved)
      )
        throw new Error('uncertain');
      const savedValues = valuesOf(saved, saved.contactId ?? null);
      const savedLines = lineValuesOf(saved.lines, lineValues);
      setDetail(saved);
      setValues(savedValues);
      setBaseline(savedValues);
      setLineValues(savedLines);
      setBaselineLines(savedLines);
      setLegacy(false);
      setConflict(false);
      setUncertain(false);
      callbacks.current.onSavedMetadata({
        version: saved.version,
        ...(saved.contactId !== undefined
          ? { contactId: saved.contactId }
          : {}),
        netMinor: saved.netMinor,
        taxMinor: saved.taxMinor,
        grossMinor: saved.grossMinor,
        hasPricedLines: saved.lines.some((line) => line.kind !== 'info'),
        // RG-07: the row shows the saved invoice dates without a reload.
        serviceDate: saved.serviceDate ?? null,
        paymentTermDays: saved.paymentTermDays ?? null,
        dueDate: saved.dueDate ?? null,
      });
      confirmed = true;
      setSavedByKey(Boolean(shortcutFocus.current));
      setMessage(savedMessage);
      if (withPreview) await openPreview(saved.version, popup);
    } catch {
      setUncertain(true);
      setError(true);
      setMessage(
        'Speicherstatus ist unklar. Bitte den Entwurf neu laden, bevor Sie erneut speichern.',
      );
    } finally {
      if (!confirmed) popup?.close();
      busyRef.current = false;
      setSaving(false);
      callbacks.current.onBusyChange(false);
    }
  }

  // The field is temporarily disabled while the PUT is outstanding. Wait
  // for React to re-enable it and respect a focus move during the request.
  useEffect(() => {
    if (saving) return;
    const restore = shortcutFocus.current;
    shortcutFocus.current = null;
    if (restore?.isConnected && document.activeElement === document.body)
      restore.focus({ preventScroll: true });
  }, [saving, message]);

  function saveShortcut(event: KeyboardEvent<HTMLFormElement>) {
    if (
      event.key.toLowerCase() !== 's' ||
      (!event.ctrlKey && !event.metaKey) ||
      event.altKey ||
      event.shiftKey ||
      event.nativeEvent.isComposing ||
      (event.target instanceof Element &&
        event.target.closest('dialog[open], [role="dialog"]'))
    )
      return;
    event.preventDefault();
    if (event.repeat || saveDisabled) return;
    const active = document.activeElement;
    shortcutFocus.current =
      active instanceof HTMLInputElement ||
      active instanceof HTMLTextAreaElement ||
      active instanceof HTMLSelectElement
        ? active
        : null;
    event.currentTarget.requestSubmit();
    if (!busyRef.current) shortcutFocus.current = null;
  }

  function escape(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }

  // EDITOR-MOBILE-02: on a phone the action bar stays in view, so the answer to
  // a save is read there and not above the fold.
  const messageInBar =
    compactFields &&
    detail !== null &&
    (error || (message === savedMessage && !needsSave));

  let itemNumber = 0;
  return (
    <section
      className="offer-draft-editor"
      aria-labelledby={'offer-editor-' + documentId}
      onKeyDown={escape}
    >
      {/* UI-BKP-06: Bookitup's editor head - the way back as a breadcrumb
          "Dateien / …", save changes before offering a preview. */}
      <div className="offer-draft-editor-heading">
        <p className="offer-draft-breadcrumb">
          <button
            type="button"
            className="tertiary-action"
            disabled={busy}
            onClick={close}
          >
            Dateien <span className="sr-only">– Bearbeitung schließen</span>
          </button>
          <span aria-hidden="true">/</span>
        </p>
        <h5 id={'offer-editor-' + documentId}>{editorHeading(kind)}</h5>
        {detail && compactFields ? null : detail && needsSave ? (
          <div className="offer-draft-heading-actions">
            <button
              type="submit"
              form={formId}
              className="secondary-action"
              disabled={saveDisabled}
              aria-keyshortcuts="Control+S Meta+S"
              title="Speichern (Strg+S oder ⌘+S)"
            >
              Speichern
            </button>
            <button
              type="submit"
              form={formId}
              value="preview"
              className="primary-action"
              disabled={saveDisabled}
            >
              Speichern und Vorschau
            </button>
          </div>
        ) : previewFailed ? (
          <button
            type="button"
            className="primary-action"
            disabled={busy || isBlocked}
            onClick={() => void retryPreview()}
          >
            Vorschau erneut versuchen
          </button>
        ) : dirty || legacy || busy || loading || isBlocked || !validLines ? (
          <button type="button" className="primary-action" disabled>
            Vorschau
          </button>
        ) : (
          <a
            className="primary-action offer-draft-preview"
            href={'/api/v1/documents/' + documentId + '/preview'}
            target="_blank"
            rel="noreferrer"
          >
            Vorschau
          </a>
        )}
      </div>
      {messageInBar ? null : savedByKey && !error && !needsSave ? (
        <Snackbar message={message} />
      ) : (
        <StatusLine message={message} error={error} />
      )}
      {previewUrl && !needsSave && !compactFields && (
        <a
          className="document-download"
          href={previewUrl}
          target="_blank"
          rel="noreferrer"
        >
          PDF-Vorschau öffnen
        </a>
      )}
      {finalizing && <p role="status">Dokument wird finalisiert …</p>}
      {legacy && (
        <p className="document-hint">
          Dieser ältere Entwurf enthält keine gespeicherten Texte. Die aktuelle
          Vorlage dient nur als Ausgangspunkt; erst beim Speichern werden diese
          Werte in den Entwurf übernommen.
        </p>
      )}
      {detail && (
        <>
          <form
            id={formId}
            onSubmit={(event) => void save(event)}
            onKeyDown={saveShortcut}
            onFocusCapture={(event) => {
              if (
                event.target instanceof HTMLInputElement ||
                event.target instanceof HTMLTextAreaElement ||
                event.target instanceof HTMLSelectElement
              )
                lastField.current = event.target;
            }}
          >
            {/* EDITOR-LAYOUT-01: the head fields are one named group instead of
                a loose grid, so a narrow editor stacks them without squeezing a
                label or a value. */}
            <fieldset className="offer-draft-group">
              <legend>Kopfdaten und Einleitung</legend>
              <div className="offer-draft-fields">
                {(kind === 'invoice' || kind === 'deposit_invoice') &&
                  eventContact &&
                  eventContact.id !== detail.contactId && (
                    <label className="offer-draft-position-option">
                      <input
                        type="checkbox"
                        checked={values?.contactId === eventContact.id}
                        disabled={!values || loading || busy}
                        onChange={(event) =>
                          change(
                            'contactId',
                            event.target.checked
                              ? eventContact.id
                              : (detail.contactId ?? null),
                          )
                        }
                      />
                      Hauptkontakt als Rechnungsempfänger übernehmen
                      {eventContact.name ? ' (' + eventContact.name + ')' : ''}
                    </label>
                  )}
                <label>
                  Betreff
                  <input
                    ref={subjectInput}
                    className="offer-draft-subject"
                    value={values?.subject ?? ''}
                    maxLength={200}
                    disabled={!values || loading || busy}
                    onChange={(event) => change('subject', event.target.value)}
                  />
                </label>
                <label>
                  Einleitung
                  <textarea
                    value={values?.introText ?? ''}
                    maxLength={4000}
                    rows={4}
                    disabled={!values || loading || busy}
                    onChange={(event) =>
                      change('introText', event.target.value)
                    }
                  />
                </label>
                <label>
                  Dokumentdatum (optional)
                  <input
                    type="date"
                    aria-describedby={'document-date-hint-' + documentId}
                    value={values?.documentDate ?? ''}
                    disabled={!values || loading || busy}
                    aria-invalid={!validDocumentDay}
                    onChange={(event) =>
                      change('documentDate', event.target.value)
                    }
                  />
                </label>
                <small
                  id={'document-date-hint-' + documentId}
                  className="document-hint hint-focus"
                >
                  Leer = Tag des Finalisierens. Gültigkeit und Fälligkeit
                  rechnen ab diesem Datum.
                </small>
                <label>
                  Gültigkeit in Tagen
                  <input
                    type="number"
                    min={0}
                    max={365}
                    step={1}
                    aria-describedby={'offer-validity-hint-' + documentId}
                    value={values?.validityDays ?? ''}
                    disabled={!values || loading || busy}
                    onChange={(event) =>
                      change('validityDays', event.target.value)
                    }
                  />
                </label>
                <small
                  id={'offer-validity-hint-' + documentId}
                  className="document-hint hint-focus"
                >
                  0 = ohne Gültigkeit; das Angebot nennt dann kein „Gültig bis“.
                </small>
                {/* RG-07: the two invoice dates. A draft keeps the input; the due
                  day is computed by the server when the document is finalized. */}
                {showsDates && (
                  <>
                    <label>
                      Leistungsdatum (optional)
                      <input
                        type="date"
                        value={values?.serviceDate ?? ''}
                        disabled={!values || loading || busy}
                        aria-invalid={!validServiceDay}
                        onChange={(event) =>
                          change('serviceDate', event.target.value)
                        }
                      />
                    </label>
                    <label>
                      Zahlungsziel in Tagen (optional)
                      <input
                        type="number"
                        min={0}
                        max={365}
                        step={1}
                        value={values?.paymentTermDays ?? ''}
                        disabled={!values || loading || busy}
                        aria-invalid={!validPaymentTerm}
                        onChange={(event) =>
                          change('paymentTermDays', event.target.value)
                        }
                      />
                    </label>
                    <p className="document-hint">
                      Das Fälligkeitsdatum wird beim Finalisieren aus
                      Rechnungsdatum und Zahlungsziel berechnet und danach nicht
                      mehr geändert. 0 Tage bedeutet „sofort fällig“.
                    </p>
                  </>
                )}
              </div>
            </fieldset>
            <section
              className="offer-draft-positions"
              aria-labelledby={'offer-positions-' + documentId}
            >
              {/* UI-BKP-11: Bookitup's Brutto/Netto switch, once for the
                  whole document instead of on every position. */}
              <div className="offer-draft-positions-head">
                <h6 id={'offer-positions-' + documentId}>Positionen</h6>
                {/* KU-02: no basis switch while nothing is taxed. */}
                {!quantityOnly && !(smallBusiness && untaxed) && (
                  <div
                    className="offer-draft-basis"
                    role="radiogroup"
                    aria-label="Preise des Dokuments"
                  >
                    {(['gross', 'net'] as const).map((basis) => (
                      <label key={basis}>
                        <input
                          type="radio"
                          name={'document-basis-' + documentId}
                          value={basis}
                          checked={documentBasis === basis}
                          disabled={finalizing || busy}
                          onChange={() => setDocumentBasis(basis)}
                        />
                        {basis === 'net' ? 'Netto' : 'Brutto'}
                      </label>
                    ))}
                  </div>
                )}
                {/* DESIGN-65 (Nr. 30): the example check reads the saved
                    draft, so untyped changes hold it back with a reason. */}
                <button
                  type="button"
                  className="tertiary-action"
                  disabled={
                    needsSave || busy || loading || isBlocked || simulating
                  }
                  title={
                    needsSave
                      ? 'Änderungen zuerst speichern'
                      : 'Zeigt, was der gespeicherte Entwurf reservieren würde'
                  }
                  onClick={() => void runReservationExample()}
                >
                  Beispiel prüfen
                </button>
              </div>
              {documentBasis === 'mixed' &&
                !quantityOnly &&
                !(smallBusiness && untaxed) && (
                  <p className="document-hint">
                    Die Positionen nutzen noch Brutto und Netto gemischt. Wähle
                    oben eine Preisbasis für das ganze Dokument.
                  </p>
                )}
              {!quantityOnly && !compactFields && (
                <>
                  <p>Änderungen werden beim Speichern neu berechnet.</p>
                  <p className="document-hint">
                    Je Position gilt eine Rabattart: Prozent oder Euro. Ein
                    Euro-Betrag ersetzt den Prozentsatz, der Prozentwert bleibt
                    dabei unverändert gespeichert.
                  </p>
                </>
              )}
              <div className="sr-only" aria-live="polite">
                {/* Renew the live-region content even when the spoken text repeats. */}
                {moveAnnouncement.text && (
                  <span key={moveAnnouncement.sequence}>
                    {moveAnnouncement.text}
                  </span>
                )}
              </div>
              <div className="offer-draft-position-list">
                {lineValues.map((line, index) => {
                  const title =
                    line.kind === 'info'
                      ? 'Infotext'
                      : `Position ${++itemNumber}`;
                  const canReorder =
                    lineValues.length > 1 && !busy && !loading && !isBlocked;
                  const folded = isFolded(line),
                    bodyId = `offer-draft-body-${formId}-${line.key}`;
                  // DESIGN-65 (Nr. 30): a linked product names the resources
                  // it would reserve; an optional position says it stays out
                  // of the reservation until the customer decides.
                  const linkedResources =
                    line.kind !== 'info' && line.productId
                      ? (catalogProducts.find(
                          (product) => product.id === line.productId,
                        )?.resources ?? [])
                      : [];
                  const reservationNote =
                    line.kind !== 'info' && linkedResources.length
                      ? 'Reserviert bei: ' +
                        linkedResources.map((row) => row.name).join(', ') +
                        (line.quantity.trim() && line.unit.trim()
                          ? ` · je ${line.quantity.trim()} ${line.unit.trim()}`
                          : '') +
                        (line.optional ? ' – bleibt optional' : '')
                      : null;
                  return (
                    <fieldset
                      className="offer-draft-position"
                      data-drop-target={dropTarget === line.key || undefined}
                      onDragOver={(event) => {
                        if (
                          !canReorder ||
                          !draggedLine.current ||
                          draggedLine.current === line.key
                        )
                          return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                        setDropTarget(line.key);
                      }}
                      onDragLeave={(event) => {
                        if (
                          !event.currentTarget.contains(
                            event.relatedTarget as Node | null,
                          )
                        )
                          setDropTarget((current) =>
                            current === line.key ? '' : current,
                          );
                      }}
                      onDrop={(event) => {
                        if (!draggedLine.current) return;
                        event.preventDefault();
                        moveLine(draggedLine.current, index);
                        clearDrag();
                      }}
                      disabled={busy || loading}
                      key={line.key}
                    >
                      {/* EDITOR-ACTIONS-01: the legend names the group for
                          assistive technology; the visible header carries the
                          title and one compact icon group for every row
                          action. */}
                      <legend className="sr-only">{title}</legend>
                      <div className="offer-draft-position-head">
                        {lineValues.length > 1 && (
                          <span
                            className="offer-draft-position-grip"
                            aria-hidden="true"
                            title="Zum Verschieben ziehen"
                            draggable={canReorder}
                            onDragStart={(event) => {
                              if (!canReorder || busyRef.current) {
                                event.preventDefault();
                                return;
                              }
                              event.dataTransfer.effectAllowed = 'move';
                              event.dataTransfer.setData(
                                'application/x-auftragskompass-draft-row',
                                line.key,
                              );
                              draggedLine.current = line.key;
                            }}
                            onDragEnd={clearDrag}
                          >
                            <svg
                              viewBox="0 0 16 16"
                              width="16"
                              height="16"
                              fill="currentColor"
                            >
                              <circle cx="6" cy="4" r="1" />
                              <circle cx="10" cy="4" r="1" />
                              <circle cx="6" cy="8" r="1" />
                              <circle cx="10" cy="8" r="1" />
                              <circle cx="6" cy="12" r="1" />
                              <circle cx="10" cy="12" r="1" />
                            </svg>
                          </span>
                        )}
                        {compactFields ? (
                          <button
                            ref={(element) => {
                              if (element && folded)
                                foldRefs.current.set(line.key, element);
                              else foldRefs.current.delete(line.key);
                            }}
                            type="button"
                            className="offer-draft-position-fold"
                            aria-expanded={!folded}
                            aria-controls={bodyId}
                            aria-disabled={positionInvalid(line) || undefined}
                            onClick={() => togglePosition(line)}
                          >
                            <span className="offer-draft-position-title">
                              {title}
                            </span>
                            {folded && (
                              <>
                                <strong>{line.description}</strong>
                                <span className="offer-draft-position-preview">
                                  {positionPreview(line, {
                                    quantityOnly,
                                    untaxed: smallBusiness,
                                  })}
                                </span>
                              </>
                            )}
                          </button>
                        ) : (
                          <span
                            className="offer-draft-position-title"
                            aria-hidden="true"
                          >
                            {title}
                          </span>
                        )}
                        {/* EDITOR-VISUAL-02: one compact menu per position
                            replaces the four unnamed icons. The toggle stays
                            the single visible row action; the group holds the
                            four named entries; the product status keeps its
                            place in the row outside the closed group. */}
                        <PositionRowActions
                          title={title}
                          menuId={`offer-draft-actions-${line.key}`}
                          canReorder={canReorder}
                          canMoveUp={index > 0}
                          canMoveDown={
                            lineValues.length > 1 &&
                            index < lineValues.length - 1
                          }
                          removeDisabled={
                            lineValues.length <= 1 || busy || loading
                          }
                          productDisabled={busy || loading || isBlocked}
                          product={
                            line.kind === 'info'
                              ? null
                              : {
                                  description: line.description,
                                  infoText: line.infoText,
                                  unit: line.unit,
                                  price: line.unitPrice,
                                  priceBasis: line.priceBasis,
                                  tax: line.tax,
                                }
                          }
                          csrfToken={csrfToken}
                          onMove={(direction, origin) =>
                            moveLine(line.key, index + direction, origin)
                          }
                          onRemove={() => askRemove(line.key, title)}
                          registerRemoveOrigin={(element) => {
                            if (element)
                              removeButtonRefs.current.set(line.key, element);
                            else removeButtonRefs.current.delete(line.key);
                          }}
                        />
                      </div>
                      {/* The same field nodes stay mounted while a position is
                          folded, so no typed value can be lost. */}
                      <div id={bodyId} hidden={folded}>
                        {reservationNote && (
                          <p className="offer-draft-position-reservation">
                            {reservationNote}
                          </p>
                        )}
                        {line.kind === 'info' ? (
                          <label className="offer-draft-info-field">
                            Text
                            <textarea
                              ref={(element) =>
                                registerLineInput(line.key, element)
                              }
                              value={line.description}
                              maxLength={infoTextLimit}
                              rows={3}
                              required
                              aria-invalid={invalidInfoText(line.description)}
                              onChange={(event) =>
                                changeLine(
                                  line.key,
                                  'description',
                                  event.target.value,
                                )
                              }
                            />
                          </label>
                        ) : (
                          <div className="offer-draft-position-fields">
                            <label className="offer-draft-position-wide-field">
                              Beschreibung
                              <textarea
                                ref={(element) =>
                                  registerLineInput(line.key, element)
                                }
                                value={line.description}
                                maxLength={300}
                                rows={2}
                                required
                                aria-invalid={
                                  !line.description.trim() ||
                                  line.description.length > 300
                                }
                                onChange={(event) =>
                                  changeLine(
                                    line.key,
                                    'description',
                                    event.target.value,
                                  )
                                }
                              />
                            </label>
                            <div className="offer-draft-position-price-group">
                              <div className="offer-draft-position-price-fields">
                                <label>
                                  Menge
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    value={line.quantity}
                                    required
                                    aria-invalid={quantityInvalid(
                                      line.quantity,
                                    )}
                                    onChange={(event) =>
                                      changeLine(
                                        line.key,
                                        'quantity',
                                        event.target.value,
                                      )
                                    }
                                  />
                                </label>
                                <label>
                                  Einheit
                                  <input
                                    value={line.unit}
                                    maxLength={40}
                                    required
                                    aria-invalid={unitInvalid(line.unit)}
                                    onChange={(event) =>
                                      changeLine(
                                        line.key,
                                        'unit',
                                        event.target.value,
                                      )
                                    }
                                  />
                                </label>
                                {!quantityOnly && (
                                  <>
                                    <label className="offer-draft-position-wide-field">
                                      {smallBusiness && zeroRate(line.tax)
                                        ? 'Einzelpreis in Euro'
                                        : priceLabel(line.priceBasis)}
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        value={line.unitPrice}
                                        required
                                        aria-invalid={decimalInvalid(
                                          line.unitPrice,
                                        )}
                                        onChange={(event) =>
                                          changeLine(
                                            line.key,
                                            'unitPrice',
                                            event.target.value,
                                          )
                                        }
                                      />
                                    </label>
                                    {/* EDITOR-VISUAL-01: the basis is the switch of the
                                  row header; only the price label keeps naming
                                  the stored basis here. */}
                                    {!(smallBusiness && zeroRate(line.tax)) && (
                                      <label>
                                        Steuer in Prozent
                                        <input
                                          type="text"
                                          inputMode="decimal"
                                          value={line.tax}
                                          required
                                          aria-invalid={percentInvalid(
                                            line.tax,
                                          )}
                                          onChange={(event) =>
                                            changeLine(
                                              line.key,
                                              'tax',
                                              event.target.value,
                                            )
                                          }
                                        />
                                      </label>
                                    )}
                                    {/* DOC-PRODUCT-01.4 / EDITOR-LAYOUT-01: one
                                  number field with its unit switch beside it.
                                  The mode decides which stored value the core
                                  uses and the inactive one keeps its value
                                  untouched. */}
                                    <DiscountField
                                      mode={line.discountMode}
                                      value={
                                        line.discountMode === 'percent'
                                          ? line.discount
                                          : line.discountAmount
                                      }
                                      valueLabel={
                                        line.discountMode === 'percent'
                                          ? 'Rabatt in Prozent'
                                          : 'Rabatt in Euro'
                                      }
                                      valueInvalid={
                                        line.discountMode === 'percent'
                                          ? percentInvalid(line.discount)
                                          : decimalInvalid(line.discountAmount)
                                      }
                                      required
                                      onValueChange={(value) =>
                                        changeLine(
                                          line.key,
                                          line.discountMode === 'percent'
                                            ? 'discount'
                                            : 'discountAmount',
                                          value,
                                        )
                                      }
                                      onModeChange={(mode) =>
                                        changeLine(
                                          line.key,
                                          'discountMode',
                                          mode,
                                        )
                                      }
                                    />
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        )}
                        {line.kind !== 'info' && (
                          <label className="offer-draft-position-option">
                            <input
                              type="checkbox"
                              checked={line.optional}
                              onChange={(event) =>
                                changeLine(
                                  line.key,
                                  'optional',
                                  event.target.checked,
                                )
                              }
                            />
                            Optionale Position
                          </label>
                        )}
                        {line.kind !== 'info' && (
                          <label className="offer-draft-info-field offer-draft-item-info">
                            Infotext (optional)
                            <textarea
                              value={line.infoText}
                              maxLength={infoTextLimit}
                              rows={3}
                              aria-invalid={
                                line.infoText.length > infoTextLimit
                              }
                              onChange={(event) =>
                                changeLine(
                                  line.key,
                                  'infoText',
                                  event.target.value,
                                )
                              }
                            />
                          </label>
                        )}
                      </div>
                    </fieldset>
                  );
                })}
              </div>
              <div className="document-actions">
                <button
                  type="button"
                  className="secondary-action"
                  disabled={
                    lineValues.length >= 1000 || busy || loading || isBlocked
                  }
                  onClick={() => addLine()}
                >
                  Freie Position hinzufügen
                </button>
                <button
                  ref={productButtonRef}
                  type="button"
                  className="secondary-action"
                  disabled={
                    busy ||
                    loading ||
                    (isBlocked && !productPickerOpen) ||
                    (lineValues.length >= 1000 && !productPickerOpen)
                  }
                  aria-haspopup="dialog"
                  onClick={() => openProductPicker()}
                >
                  Produkt hinzufügen
                </button>
              </div>
              {lineValues.length === 0 && (
                <p className="document-hint" role="status">
                  Noch keine Positionen. Fügen Sie eine freie Position oder ein
                  Produkt hinzu.
                </p>
              )}
              {lineValues.length > 0 && !validLines && (
                <p role="alert">
                  {lineValues.some(
                    (line) =>
                      line.kind === 'info' && invalidInfoText(line.description),
                  )
                    ? 'Geben Sie für jeden Infotext einen Text ein.'
                    : 'Prüfen Sie Beschreibung, Menge, Einheit, Einzelpreis, Preisbasis, Steuer, Rabatt und Infotext.'}
                </p>
              )}
              {lineValues.length > 0 && !hasPricedLines && (
                <p className="document-hint">
                  Zum Finalisieren ist mindestens eine Position erforderlich.
                </p>
              )}
            </section>
            {/* EDITOR-LAYOUT-01: the document discount is its own named group
                with one number field and the kind switch right beside it. The
                payable amount stays a server sum; this group only says what
                was agreed. */}
            {!quantityOnly && (
              <fieldset
                className="offer-draft-group offer-draft-total-discount"
                disabled={!values || loading || busy}
              >
                <legend>Gesamtrabatt</legend>
                <div className="discount-field">
                  <label>
                    Art des Gesamtrabatts
                    <select
                      value={totalDiscountKind}
                      onChange={(event) =>
                        changeTotalDiscountKind(
                          event.target.value === 'percent'
                            ? 'percent'
                            : event.target.value === 'amount'
                              ? 'amount'
                              : '',
                        )
                      }
                    >
                      <option value="">Kein Gesamtrabatt</option>
                      <option value="percent">Prozent</option>
                      <option value="amount">Euro</option>
                    </select>
                  </label>
                  {totalDiscountKind && (
                    <label>
                      {totalDiscountKind === 'percent'
                        ? 'Gesamtrabatt in Prozent'
                        : documentBasis === 'net'
                          ? 'Gesamtrabatt in Euro (netto)'
                          : 'Gesamtrabatt in Euro (brutto)'}
                      <input
                        type="text"
                        inputMode="decimal"
                        value={totalDiscountValue}
                        required
                        aria-invalid={
                          totalDiscountValueInvalid || discountRejected
                        }
                        onChange={(event) =>
                          change(
                            totalDiscountKind === 'percent'
                              ? 'totalDiscountPercent'
                              : 'totalDiscountAmount',
                            event.target.value,
                          )
                        }
                      />
                    </label>
                  )}
                </div>
                {totalDiscountKind && (
                  <label className="offer-draft-total-discount-note">
                    Anmerkung zum Gesamtrabatt (optional)
                    <textarea
                      value={totalDiscountNote}
                      maxLength={totalDiscountNoteLimit}
                      rows={2}
                      aria-invalid={
                        totalDiscountNote.length > totalDiscountNoteLimit
                      }
                      onChange={(event) =>
                        change('totalDiscountNote', event.target.value)
                      }
                    />
                  </label>
                )}
                <p className="document-hint">
                  {smallBusiness && untaxed
                    ? 'Der Gesamtrabatt mindert den Zahlbetrag.'
                    : 'Der Gesamtrabatt mindert den Zahlbetrag und wird anteilig auf die Steuersätze verteilt; das PDF zeigt Netto und Umsatzsteuer nach Rabatt.'}
                </p>
              </fieldset>
            )}
            {/* EDITOR-LAYOUT-01: the stored sum and the hints that belong to it
                keep their own named group, separate from the positions. */}
            {!quantityOnly && (
              <fieldset className="offer-draft-group">
                <legend>Summen und Hinweise</legend>
                {/* Like Bookitup's totals box: net and tax first, the gross
                  amount last - a net offer reads net until the final line.
                  The detail was validated as safe integers on load. */}
                <div className="offer-draft-totals">
                  {/* KU-02: like Bookitup and the PDF, only the total under
                    § 19 UStG - as long as nothing stored carries a tax. */}
                  {!(smallBusiness && shownTotals.taxMinor === 0) && (
                    <>
                      <p className="offer-draft-subtotal">
                        Netto: {exactMinorUnits(shownTotals.netMinor)} €
                      </p>
                      <p className="offer-draft-subtotal">
                        Umsatzsteuer: {exactMinorUnits(shownTotals.taxMinor)} €
                      </p>
                    </>
                  )}
                  <p
                    className={
                      shownDiscount
                        ? 'offer-draft-subtotal'
                        : 'offer-draft-total'
                    }
                  >
                    {liveTotals ? 'Gesamtbetrag' : 'Gespeicherter Gesamtbetrag'}
                    : {exactMinorUnits(shownTotals.grossMinor)} €
                  </p>
                  {/* DOC-DISCOUNT-NET-01: the discount and what is left to
                    pay, in the arithmetic of the PDF. */}
                  {shownDiscount && (
                    <>
                      <p className="offer-draft-subtotal">
                        {shownDiscount.netValue !== null
                          ? 'Gesamtrabatt netto'
                          : 'Gesamtrabatt'}
                        : −
                        {exactMinorUnits(
                          shownDiscount.netValue ?? shownDiscount.discountMinor,
                        )}{' '}
                        €
                      </p>
                      <p className="offer-draft-total">
                        Zu zahlender Betrag:{' '}
                        {exactMinorUnits(shownDiscount.payableMinor)} €
                      </p>
                    </>
                  )}
                </div>
                {dirty && (
                  <p className="document-hint offer-draft-live-hint">
                    {liveTotals
                      ? 'Summen der ungespeicherten Eingaben; „Speichern und Vorschau“ übernimmt sie.'
                      : liveFailed
                        ? 'Die Summen ließen sich nicht berechnen. „Speichern“ prüft die Eingaben.'
                        : liveBody
                          ? 'Summen werden berechnet …'
                          : 'Die Summen folgen, sobald alle Eingaben gültig sind.'}
                  </p>
                )}
                {hasOptionalLines && (
                  <p className="document-hint">
                    Der Gesamtbetrag wird ohne optionale Positionen berechnet.
                  </p>
                )}
              </fieldset>
            )}
            <label>
              Schlusstext
              <textarea
                value={values?.outroText ?? ''}
                maxLength={4000}
                rows={4}
                disabled={!values || loading || busy}
                onChange={(event) => change('outroText', event.target.value)}
              />
            </label>
            <div
              className="document-actions offer-draft-actions"
              data-bar={compactFields || undefined}
            >
              {compactFields && (
                <>
                  <StatusLine
                    message={messageInBar ? message : ''}
                    error={error}
                  />
                  {previewUrl && !needsSave && (
                    <a
                      className="document-download"
                      href={previewUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      PDF-Vorschau öffnen
                    </a>
                  )}
                  {!quantityOnly && (
                    <p className="offer-draft-bar-total">
                      {/* Until the new sum is known the bar names the old one
                          as what it is. */}
                      <span>
                        {dirty && !liveTotals
                          ? 'Gespeichert'
                          : shownDiscount
                            ? 'Zu zahlen'
                            : 'Gesamt'}
                      </span>
                      <strong>
                        {exactMinorUnits(
                          shownDiscount?.payableMinor ?? shownTotals.grossMinor,
                        )}{' '}
                        €
                      </strong>
                    </p>
                  )}
                </>
              )}
              <SaveButton
                busy={busy}
                saved={message === savedMessage}
                type="submit"
                className="primary-action"
                disabled={saveDisabled}
                aria-keyshortcuts="Control+S Meta+S"
                title="Speichern (Strg+S oder ⌘+S)"
              >
                {saving
                  ? 'Wird gespeichert …'
                  : compactFields
                    ? 'Speichern'
                    : 'Änderungen speichern'}
              </SaveButton>
              {needsSave ? (
                <button
                  type="submit"
                  value="preview"
                  className="secondary-action"
                  aria-label="Speichern und Vorschau"
                  disabled={saveDisabled}
                >
                  {compactFields ? 'Vorschau' : 'Speichern und Vorschau'}
                </button>
              ) : previewFailed ? (
                <button
                  type="button"
                  className="secondary-action"
                  disabled={busy || isBlocked}
                  onClick={() => void retryPreview()}
                >
                  Vorschau erneut versuchen
                </button>
              ) : dirty ||
                legacy ||
                busy ||
                loading ||
                isBlocked ||
                !validLines ? (
                <button
                  type="button"
                  className="secondary-action"
                  aria-label="Vorschau öffnen"
                  disabled
                >
                  {compactFields ? 'Vorschau' : 'Vorschau öffnen'}
                </button>
              ) : (
                <a
                  className="document-download"
                  href={'/api/v1/documents/' + documentId + '/preview'}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Vorschau öffnen"
                >
                  {compactFields ? 'Vorschau' : 'Vorschau öffnen'}
                </a>
              )}
              {needsSave && saveDisabled && !busy && (
                <span className="document-hint">
                  {isBlocked
                    ? 'Bitte zuerst den Serverstand laden.'
                    : 'Bitte prüfen Sie die Eingaben.'}
                </span>
              )}
              {(conflict ||
                uncertain ||
                previewFailed ||
                (error && !values)) && (
                <button
                  type="button"
                  className="tertiary-action"
                  disabled={loading || busy}
                  onClick={() => void reload()}
                >
                  Entwurf neu laden
                </button>
              )}
              {saving && <span role="status">Entwurf wird gespeichert …</span>}
              {loading && <span role="status">Entwurf wird geladen …</span>}
            </div>
          </form>
        </>
      )}
      {!detail && (
        <div className="offer-draft-actions">
          {loading ? (
            <p>Entwurf wird geladen …</p>
          ) : (
            <button
              type="button"
              className="secondary-action"
              disabled={busy}
              onClick={() => void loadDraft()}
            >
              Entwurf erneut laden
            </button>
          )}
        </div>
      )}
      {productPickerOpen && (
        <ProductPickerDialog
          products={catalogProducts}
          state={catalogState}
          message={catalogMessage}
          busy={busy || loading || isBlocked}
          onRetry={() => void loadCatalog()}
          onAdd={addCatalogProducts}
          onClose={() => {
            setProductPickerOpen(false);
            productButtonRef.current?.focus();
          }}
        />
      )}
      {removeCandidate && (
        <PositionRemoveDialog
          position={removeCandidate.title}
          message="Die Position wird mit ihren Angaben erst beim Speichern aus dem Dokument entfernt. Der Produktkatalog bleibt unberührt: Produkte werden dort archiviert oder gelöscht, nicht hier."
          onConfirm={confirmRemove}
          onCancel={cancelRemove}
        />
      )}
      {/* DESIGN-65 (Nr. 30): the example dialog names what the saved draft
          would reserve, what stays optional and what needs a decision. */}
      {simulationOpen && (
        <ModalDialog
          aria-labelledby={'offer-simulation-' + documentId}
          busy={simulating}
          dismissOnBackdrop
          onDismiss={() => setSimulationOpen(false)}
        >
          <h5 id={'offer-simulation-' + documentId}>Beispiel prüfen</h5>
          {simulating ? (
            <p>Wird geprüft …</p>
          ) : simulationFailed ? (
            <p role="alert">
              Die Beispielprüfung ist fehlgeschlagen. Bitte erneut versuchen.
            </p>
          ) : !simulation ? null : simulation.reason !== 'ok' ? (
            <p>
              {simulation.reason === 'event_date_missing'
                ? 'Dem Event fehlt ein Datum. Ohne Datum reserviert nichts automatisch.'
                : 'Das Event ist nicht aktiv. Es wird nichts reserviert.'}
            </p>
          ) : simulation.rows.length ||
            simulation.optional.length ||
            simulation.unlinked.length ? (
            <>
              {simulation.rows.length > 0 && (
                <section>
                  <h6>Reservierungen</h6>
                  <ul>
                    {simulation.rows.map((row) => (
                      <li key={row.resourceId}>
                        {row.needed === 0
                          ? `${row.name}: bereits gedeckt`
                          : `${row.name}: ${row.needed} nötig, ${row.free} frei` +
                            (row.missing > 0
                              ? ` – ${row.missing} fehlt`
                              : ' – gedeckt')}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {simulation.optional.length > 0 && (
                <section>
                  <h6>Optionale Positionen</h6>
                  <ul>
                    {simulation.optional.map((entry) => (
                      <li key={entry.productId}>
                        {entry.name} ({entry.quantity} ×) bleibt optional
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {simulation.unlinked.length > 0 && (
                <section>
                  <h6>Offene Entscheidungen</h6>
                  <ul>
                    {simulation.unlinked.map((entry) => (
                      <li key={entry.productId}>
                        {entry.name} hat keine verknüpfte Ressource.
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          ) : (
            <p>Diese Positionen reservieren nichts.</p>
          )}
          <div className="document-actions">
            <button
              type="button"
              className="tertiary-action"
              disabled={simulating}
              onClick={() => setSimulationOpen(false)}
            >
              Schließen
            </button>
          </div>
        </ModalDialog>
      )}
    </section>
  );
}
