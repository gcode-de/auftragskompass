import { useEffect, useRef, useState } from 'react';
import { parseHundredths, formatHundredths } from './decimal.js';
import { registerUnsavedChanges } from './unsaved-changes.js';
import { ModalDialog } from './ModalDialog.js';
import {
  menuPanelProps,
  menuRendered,
  menuToggleProps,
  rowMenuState,
} from './popover-menu.js';
import { Snackbar } from './Snackbar.js';
import { PositionRemoveDialog } from './PositionRemoveDialog.js';
import { useSmallBusiness, zeroRate } from './small-business.js';

type Product = {
  id: string;
  version: number;
  name: string;
  description: string;
  unit: string;
  priceMinor: number;
  priceBasis: string;
  taxBasisPoints: number;
  state: string;
  position: number;
  printLayout?: boolean | undefined;
};
type Draft = {
  name: string;
  description: string;
  unit: string;
  price: string;
  priceBasis: string;
  tax: string;
  position: string;
  state: string;
  printLayout: boolean;
};
type MoneyField = 'price' | 'tax';
const stateLabels: Record<string, string> = {
  active: 'Aktiv',
  inactive: 'Inaktiv',
  archived: 'Archiviert',
};
const fieldLabels: Record<MoneyField, string> = {
  price: 'Preis in Euro',
  tax: 'Steuersatz in Prozent',
};
const discardMessage =
  'Ungespeicherte Eingaben verwerfen und den Produktdialog schließen?';
const loadFailureMessage = 'Produkte konnten nicht geladen werden.';
const reloadFailureMessage =
  'Produkt gespeichert, die Liste konnte nicht aktualisiert werden.';
const unknownOutcomeMessage =
  'Ausgang unklar. Vor erneutem Speichern die Liste neu laden.';
const reloadedMessage =
  'Liste neu geladen. Prüfe, ob das Produkt gespeichert wurde.';
const conflictMessage =
  'Inzwischen geändert. Produkte aktualisieren und erneut bearbeiten.';
const saveFailureMessage =
  'Speichern fehlgeschlagen. Preis, Steuer und Anmeldung prüfen.';
const archiveFailureMessage =
  'Archivieren fehlgeschlagen. Produkt und Berechtigung prüfen.';
const archiveMissingMessage =
  'Produkt nicht mehr vorhanden. Bitte Produkte aktualisieren.';
const archiveUnclearMessage =
  'Archivierungsstand unklar. Bitte Produkte neu laden, bevor du erneut archivierst.';
const deletingMessage = 'Produkt wird gelöscht …';
const deletedMessage = 'Produkt gelöscht.';
const archivedMessage = 'Produkt archiviert.';
const deleteMissingMessage =
  'Produkt nicht mehr vorhanden. Bitte Produkte aktualisieren.';
const deleteConflictMessage =
  'Inzwischen geändert. Produkte aktualisieren und erneut löschen.';
const deleteFailureMessage =
  'Löschen fehlgeschlagen. Produkt und Berechtigung prüfen.';
const deleteUnclearMessage =
  'Löschung unklar. Bitte Produkte neu laden, bevor du erneut löschst.';
const deleteReloadFailureMessage =
  'Produkt gelöscht, die Liste konnte nicht aktualisiert werden.';
// Every message in this set is a failure the user must act on; the rest are
// progress or confirmation and stay a polite status line.
const errorMessages = new Set([
  loadFailureMessage,
  reloadFailureMessage,
  conflictMessage,
  archiveFailureMessage,
  archiveMissingMessage,
  archiveUnclearMessage,
  deleteMissingMessage,
  deleteConflictMessage,
  deleteFailureMessage,
  deleteUnclearMessage,
  deleteReloadFailureMessage,
]);
// decimal.ts owns the exact hundredths conversion. These two patterns only
// split its single rejection so the field can name its own problem; the
// arithmetic stays BigInt-based inside parseHundredths.
const decimalPattern = /^\d+(?:[.,]\d{1,2})?$/;
const tooManyDecimalsPattern = /^\d+[.,]\d{3,}$/;

function blankDraft(taxBasisPoints = 1900): Draft {
  return {
    name: '',
    description: '',
    unit: 'Stück',
    price: formatHundredths(0),
    priceBasis: 'gross',
    tax: formatHundredths(taxBasisPoints),
    position: '0',
    state: 'active',
    printLayout: false,
  };
}
function productDraft(row: Product): Draft {
  return {
    name: row.name,
    description: row.description,
    unit: row.unit,
    price: formatHundredths(row.priceMinor),
    priceBasis: row.priceBasis,
    tax: formatHundredths(row.taxBasisPoints),
    position: String(row.position),
    state: row.state,
    printLayout: row.printLayout ?? false,
  };
}
function hundredths(
  field: MoneyField,
  raw: string,
): { value: number } | { error: string } {
  const value = raw.trim();
  if (tooManyDecimalsPattern.test(value))
    return {
      error: `${fieldLabels[field]}: höchstens zwei Nachkommastellen erlaubt.`,
    };
  if (!decimalPattern.test(value))
    return {
      error: `${fieldLabels[field]}: gültige Zahl mit höchstens zwei Nachkommastellen eingeben.`,
    };
  try {
    return { value: parseHundredths(value) };
  } catch {
    return { error: `${fieldLabels[field]}: Wert zu groß.` };
  }
}
function priceText(row: Product) {
  const amount = formatHundredths(row.priceMinor).replace('.', ',');
  return `${amount} € ${row.priceBasis === 'gross' ? 'Brutto' : 'Netto'}`;
}
function taxText(basisPoints: number) {
  const percent = formatHundredths(basisPoints)
    .replace('.', ',')
    .replace(/,00$/, '');
  return `${percent} %`;
}
function label(state: string) {
  return stateLabels[state] ?? state;
}
function summary(row: Product, smallBusiness = false) {
  // KU-02: without VAT the basis and a 0 % rate say nothing.
  if (smallBusiness && row.taxBasisPoints === 0)
    return `${formatHundredths(row.priceMinor).replace('.', ',')} € – ${row.unit} – ${label(row.state)}`;
  return `${priceText(row)} – ${taxText(row.taxBasisPoints)} – ${row.unit} – ${label(row.state)}`;
}

export function ProductPanel({ csrfToken }: { csrfToken: string }) {
  const sequence = useRef(0);
  const saving = useRef(false);
  const archiveInFlight = useRef(false);
  const deleteInFlight = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const errorMessage = useRef<HTMLParagraphElement>(null);
  const createTrigger = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const actionToggleRefs = useRef(new Map<string, HTMLButtonElement>());
  const { on: smallBusiness, rate } = useSmallBusiness();
  const [rows, setRows] = useState<Product[]>([]),
    [editing, setEditing] = useState<Product | null>(null),
    [open, setOpen] = useState(false),
    [values, setValues] = useState<Draft>(blankDraft),
    [baseline, setBaseline] = useState<Draft>(blankDraft),
    [search, setSearch] = useState(''),
    [stateFilter, setStateFilter] = useState(''),
    [message, setMessage] = useState(''),
    [formError, setFormError] = useState(''),
    [invalidField, setInvalidField] = useState<'' | MoneyField>(''),
    [errorFocus, setErrorFocus] = useState(0),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [loadFailed, setLoadFailed] = useState(false),
    [reloadFailed, setReloadFailed] = useState(false),
    [locked, setLocked] = useState(false),
    [deleteLocked, setDeleteLocked] = useState(false),
    [confirming, setConfirming] = useState<Product | null>(null),
    [openActionsId, setOpenActionsId] = useState<string | null>(null);
  const dirty = open && JSON.stringify(values) !== JSON.stringify(baseline);
  // UNDO-01: the product archived last and the state it had before.
  const [archivedLast, setArchivedLast] = useState<{
    row: Product;
    before: Product['state'];
  } | null>(null);
  const messageIsError = errorMessages.has(message);
  const needle = search.trim().toLowerCase();
  const filtered = rows.filter((row) => {
    if (stateFilter && row.state !== stateFilter) return false;
    if (!needle) return true;
    return [row.name, row.description, row.unit].some((value) =>
      value.toLowerCase().includes(needle),
    );
  });

  async function refresh() {
    const current = ++sequence.current;
    setLoading(true);
    setLoadFailed(false);
    try {
      const response = await fetch('/api/v1/products');
      if (!response.ok) throw Error('load');
      const next = (await response.json()) as Product[];
      if (current === sequence.current) {
        setRows(next);
        setReloadFailed(false);
        setLocked(false);
        setDeleteLocked(false);
        setMessage((text) => (errorMessages.has(text) ? '' : text));
      }
    } catch (error) {
      if (current === sequence.current) {
        setLoadFailed(true);
        throw error;
      }
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }
  useEffect(() => {
    void refresh().catch(() => setMessage(loadFailureMessage));
  }, []);
  function usableFocusTarget(
    element: HTMLElement | null | undefined,
  ): element is HTMLElement {
    return Boolean(
      element?.isConnected &&
      !(element instanceof HTMLButtonElement && element.disabled) &&
      !element.closest('[hidden], [inert], [aria-hidden="true"]'),
    );
  }
  function focusActionToggle(id: string) {
    const toggle = actionToggleRefs.current.get(id);
    if (usableFocusTarget(toggle)) toggle.focus({ preventScroll: true });
  }
  useEffect(() => registerUnsavedChanges(() => dirty), [dirty]);
  useEffect(() => {
    if (!open) return;
    dialog.current
      ?.querySelector<HTMLElement>('input[name="name"]')
      ?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open || !errorFocus) return;
    errorMessage.current?.focus({ preventScroll: true });
  }, [errorFocus, open]);
  function focusErrorSoon() {
    setErrorFocus((value) => value + 1);
  }
  function restoreFocus() {
    const target = returnFocus.current;
    returnFocus.current = null;
    if (target?.isConnected) target.focus({ preventScroll: true });
    else createTrigger.current?.focus({ preventScroll: true });
  }
  function rememberTrigger() {
    returnFocus.current =
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
        ? document.activeElement
        : createTrigger.current;
  }
  function start(next: Draft, row: Product | null) {
    rememberTrigger();
    setEditing(row);
    setOpenActionsId(null);
    setValues(next);
    setBaseline(next);
    // A previous attempt with an unknown outcome stays explained while the
    // dialog is reopened; saving remains locked until the list is read again.
    setFormError(locked ? unknownOutcomeMessage : '');
    setInvalidField('');
    setMessage('');
    setOpen(true);
  }
  function openNew() {
    if (open || saving.current) return;
    start(blankDraft(smallBusiness ? 0 : rate), null);
  }
  function openEdit(row: Product) {
    if (open || saving.current) return;
    start(productDraft(row), row);
  }
  function openDuplicate(row: Product) {
    if (open || saving.current) return;
    start(
      { ...productDraft(row), name: `${row.name.slice(0, 112)} (Kopie)` },
      null,
    );
  }
  function close() {
    if (saving.current || busy) return;
    if (dirty && !window.confirm(discardMessage)) return;
    setOpen(false);
    setEditing(null);
    const next = blankDraft();
    setValues(next);
    setBaseline(next);
    setFormError('');
    setInvalidField('');
    restoreFocus();
  }
  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    if (invalidField && key === invalidField) setInvalidField('');
  }
  function resetFilters() {
    setSearch('');
    setStateFilter('');
  }
  async function submit() {
    if (saving.current || locked) return;
    const price = hundredths('price', values.price);
    if ('error' in price) {
      setInvalidField('price');
      setFormError(price.error);
      focusErrorSoon();
      return;
    }
    const tax = hundredths('tax', values.tax);
    if ('error' in tax) {
      setInvalidField('tax');
      setFormError(tax.error);
      focusErrorSoon();
      return;
    }
    saving.current = true;
    let saved = false;
    dialog.current?.focus({ preventScroll: true });
    setBusy(true);
    setFormError('');
    setInvalidField('');
    const input = {
      name: values.name,
      description: values.description,
      unit: values.unit,
      priceMinor: price.value,
      priceBasis: values.priceBasis,
      taxBasisPoints: tax.value,
      position: Number(values.position),
      state: values.state,
      printLayout: values.printLayout,
    };
    try {
      const response = await fetch(
        editing ? '/api/v1/products/' + editing.id : '/api/v1/products',
        {
          method: editing ? 'PUT' : 'POST',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify({
            ...input,
            ...(editing ? { version: editing.version } : {}),
          }),
        },
      );
      if (!response.ok) {
        const result = (await response
          .json()
          .catch(() => ({ error: 'unknown' }))) as { error?: string };
        setFormError(
          result.error === 'conflict' ? conflictMessage : saveFailureMessage,
        );
        focusErrorSoon();
        return;
      }
      saved = true;
      const stored = (await response
        .json()
        .catch(() => null)) as Product | null;
      setOpen(false);
      setEditing(null);
      const next = blankDraft();
      setValues(next);
      setBaseline(next);
      // The POST/PUT is confirmed. Report it first; a failing reload is a
      // refresh problem, not a reason to send the product again.
      setMessage('Produkt gespeichert.');
      if (stored && stored.id)
        setRows((current) => [
          ...current.filter((row) => row.id !== stored.id),
          stored,
        ]);
      try {
        await refresh();
      } catch {
        setReloadFailed(true);
      }
    } catch {
      // No response at all: the mutation may or may not have reached the
      // server. Keep the dialog and its values; saving stays locked until the
      // list has been read again, and no second POST is sent.
      setLocked(true);
      setFormError(unknownOutcomeMessage);
      focusErrorSoon();
    } finally {
      saving.current = false;
      setBusy(false);
      // The list actions are disabled while busy; restore focus after React
      // has re-enabled them instead of dropping it onto the document body.
      if (saved) setTimeout(restoreFocus, 0);
    }
  }
  /** Archives a product, or brings the one archived last back. */
  async function archive(row: Product, back?: Product['state']) {
    if (
      (!back && row.state === 'archived') ||
      saving.current ||
      busy ||
      archiveInFlight.current
    )
      return;
    archiveInFlight.current = true;
    // The action belongs to the row's disclosure, which closes on use; the
    // row itself stays visible and reports progress through the status line.
    setOpenActionsId(null);
    setBusy(true);
    setMessage(
      back ? 'Produkt wird wiederhergestellt …' : 'Produkt wird archiviert …',
    );
    setArchivedLast(null);
    let reopen = false;
    try {
      const response = await fetch('/api/v1/products/' + row.id, {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({
          name: row.name,
          description: row.description,
          unit: row.unit,
          priceMinor: row.priceMinor,
          priceBasis: row.priceBasis,
          taxBasisPoints: row.taxBasisPoints,
          position: row.position,
          state: back ?? 'archived',
          version: row.version,
        }),
      });
      if (!response.ok) {
        const result = (await response
          .json()
          .catch(() => ({ error: 'unknown' }))) as { error?: string };
        reopen = true;
        setMessage(
          result.error === 'conflict'
            ? conflictMessage
            : response.status === 404
              ? archiveMissingMessage
              : archiveFailureMessage,
        );
        return;
      }
      const stored = (await response
        .json()
        .catch(() => null)) as Product | null;
      // Only a plausible, versioned archive response replaces the row; an
      // unreadable one keeps the known list and asks for a reload instead.
      if (
        !stored ||
        stored.id !== row.id ||
        stored.state !== (back ?? 'archived') ||
        stored.version !== row.version + 1
      ) {
        reopen = true;
        setMessage(archiveUnclearMessage);
        return;
      }
      setRows((current) =>
        current.map((entry) => (entry.id === stored.id ? stored : entry)),
      );
      setMessage(back ? 'Produkt wiederhergestellt.' : archivedMessage);
      if (!back) setArchivedLast({ row: stored, before: row.state });
    } catch {
      reopen = true;
      setMessage(archiveUnclearMessage);
    } finally {
      archiveInFlight.current = false;
      setBusy(false);
      // The action closes its disclosure; a failed one reappears so the user
      // keeps the row and can retry. Focus stays on the trigger, or falls back
      // to the create action when the archived row no longer matches a filter.
      if (reopen) setOpenActionsId(row.id);
      setTimeout(() => {
        const toggle = actionToggleRefs.current.get(row.id);
        const target = usableFocusTarget(toggle)
          ? toggle
          : createTrigger.current;
        if (usableFocusTarget(target)) target.focus({ preventScroll: true });
      }, 0);
    }
  }
  async function retryList() {
    try {
      await refresh();
    } catch {
      setMessage(loadFailureMessage);
    }
  }
  function askDelete(row: Product) {
    if (
      confirming ||
      open ||
      busy ||
      deleteInFlight.current ||
      deleteLocked ||
      locked
    )
      return;
    // The confirmation owns the focus question; its trigger keeps the focus
    // after every outcome, or the create action when the row is gone.
    focusActionToggle(row.id);
    rememberTrigger();
    setOpenActionsId(null);
    setMessage('');
    setConfirming(row);
  }
  function cancelDelete() {
    if (deleteInFlight.current) return;
    setConfirming(null);
    restoreFocus();
  }
  async function removeProduct() {
    const row = confirming;
    if (!row || deleteInFlight.current) return;
    deleteInFlight.current = true;
    setBusy(true);
    setMessage(deletingMessage);
    let reopen = false;
    try {
      const response = await fetch('/api/v1/products/' + row.id, {
        method: 'DELETE',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ version: row.version }),
      });
      setConfirming(null);
      if (!response.ok) {
        const result = (await response
          .json()
          .catch(() => ({ error: 'unknown' }))) as { error?: string };
        reopen = response.status !== 404;
        setMessage(
          result.error === 'conflict'
            ? deleteConflictMessage
            : response.status === 404
              ? deleteMissingMessage
              : deleteFailureMessage,
        );
        if (response.status === 404) {
          // The product is already gone; one list read makes the catalogue
          // match again without repeating the deletion.
          try {
            await refresh();
          } catch {
            setMessage(deleteMissingMessage);
          }
        }
        return;
      }
      // The deletion is confirmed. Report it first; a failing reload is a
      // refresh problem, not a reason to send the DELETE again.
      setRows((current) => current.filter((entry) => entry.id !== row.id));
      setMessage(deletedMessage);
      try {
        await refresh();
      } catch {
        setMessage(deleteReloadFailureMessage);
      }
    } catch {
      // No response at all: the deletion may or may not have reached the
      // server. Keep the row, do not repeat the request, and require a fresh
      // list read before another deletion.
      setConfirming(null);
      setDeleteLocked(true);
      setMessage(deleteUnclearMessage);
    } finally {
      deleteInFlight.current = false;
      setBusy(false);
      // A failed deletion reopens the row actions, so a retry after
      // reloading the list is one step away.
      if (reopen) setOpenActionsId(row.id);
      setTimeout(restoreFocus, 0);
    }
  }
  async function retryReload() {
    try {
      await refresh();
    } catch {
      setReloadFailed(true);
    }
  }
  async function reloadList() {
    try {
      await refresh();
      setFormError('');
      setMessage(reloadedMessage);
    } catch {
      setFormError(unknownOutcomeMessage);
    }
  }
  const title = editing ? 'Produkt bearbeiten' : 'Produkt anlegen';
  return (
    <section id="products" aria-label="Produkte" aria-busy={loading || busy}>
      <h2>Produkte</h2>
      <div className="resource-toolbar product-toolbar">
        <label>
          Produkte suchen
          <input
            value={search}
            maxLength={200}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <label>
          Zustand filtern
          <select
            value={stateFilter}
            onChange={(event) => setStateFilter(event.target.value)}
          >
            <option value="">Alle Zustände</option>
            <option value="active">Aktiv</option>
            <option value="inactive">Inaktiv</option>
            <option value="archived">Archiviert</option>
          </select>
        </label>
        <div className="section-actions">
          {/* DESIGN-92 (UX-Review Nr. 44): the empty state names this action,
              so the button carries its visible label instead of a bare plus. */}
          <button
            ref={createTrigger}
            type="button"
            className="primary-action"
            disabled={busy}
            onClick={openNew}
          >
            Produkt anlegen
          </button>
        </div>
      </div>
      {loading && <p role="status">Produkte werden geladen …</p>}
      {!loading && !loadFailed && !rows.length && (
        <p>
          Noch keine Produkte. Über „Produkt anlegen“ das erste Produkt
          erfassen.
        </p>
      )}
      {!loading && rows.length > 0 && !filtered.length && (
        <>
          <p>Keine Treffer für die aktuellen Filter.</p>
          <button
            type="button"
            className="tertiary-action"
            onClick={resetFilters}
          >
            Filter zurücksetzen
          </button>
        </>
      )}
      <ul className="product-list">
        {filtered.map((row) => (
          <li
            key={row.id}
            className="product-row"
            onKeyDown={(event) => {
              if (event.key !== 'Escape' || openActionsId !== row.id) return;
              event.preventDefault();
              setOpenActionsId(null);
              focusActionToggle(row.id);
            }}
          >
            <span className="product-summary">
              <strong>{row.name}</strong>
              <span className="sr-only"> – </span>
              <span className="product-meta">
                {summary(row, smallBusiness)}
              </span>
            </span>{' '}
            <button
              type="button"
              className="icon-action tier-quiet-icon"
              disabled={busy}
              aria-label={`Produkt bearbeiten: ${row.name}`}
              title="Produkt bearbeiten"
              onClick={() => openEdit(row)}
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
                <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
            </button>
            <button
              ref={(element) => {
                if (element) actionToggleRefs.current.set(row.id, element);
                else actionToggleRefs.current.delete(row.id);
              }}
              type="button"
              className="icon-action tier-quiet-icon"
              disabled={busy}
              aria-label={`Weitere Aktionen für ${row.name}`}
              title="Weitere Aktionen"
              aria-controls={`product-secondary-actions-${row.id}`}
              {...menuToggleProps(
                `product-secondary-actions-${row.id}`,
                openActionsId === row.id,
                (open) => setOpenActionsId(rowMenuState(row.id, open, null)),
              )}
            >
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <circle cx="5" cy="12" r="1.5" />
                <circle cx="12" cy="12" r="1.5" />
                <circle cx="19" cy="12" r="1.5" />
              </svg>
            </button>
            {menuRendered(openActionsId === row.id) && (
              <span
                className="popover-menu"
                role="group"
                aria-label={`Aktionen für ${row.name}`}
                {...menuPanelProps(
                  `product-secondary-actions-${row.id}`,
                  openActionsId === row.id,
                  (open) => setOpenActionsId(rowMenuState(row.id, open, null)),
                )}
              >
                <button
                  className="secondary-action"
                  disabled={busy}
                  aria-label={`Produkt duplizieren: ${row.name}`}
                  onClick={() => {
                    // The trigger, not the disappearing group, owns the focus
                    // the dialog returns to.
                    focusActionToggle(row.id);
                    openDuplicate(row);
                  }}
                >
                  Duplizieren
                </button>
                <button
                  className="tertiary-action"
                  type="button"
                  disabled={busy || row.state === 'archived'}
                  aria-label={`Produkt archivieren: ${row.name}`}
                  onClick={() => {
                    focusActionToggle(row.id);
                    void archive(row);
                  }}
                >
                  Archivieren
                </button>
                <button
                  className="tertiary-action"
                  type="button"
                  disabled={busy || deleteLocked || locked}
                  aria-label={`Produkt löschen: ${row.name}`}
                  onClick={() => askDelete(row)}
                >
                  Löschen
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {messageIsError || busy ? (
        <p role={messageIsError ? 'alert' : 'status'}>{message}</p>
      ) : (
        <Snackbar
          message={message}
          action={
            archivedLast && message === archivedMessage
              ? {
                  label: 'Rückgängig',
                  disabled: locked,
                  onClick: () =>
                    void archive(archivedLast.row, archivedLast.before),
                }
              : null
          }
        />
      )}
      {reloadFailed ? (
        <div className="reload-warning">
          <p role="status">{reloadFailureMessage}</p>
          <button
            type="button"
            className="tertiary-action"
            disabled={busy}
            onClick={() => void retryReload()}
          >
            Produkte erneut laden
          </button>
        </div>
      ) : (locked || deleteLocked) && !open ? (
        <div className="reload-warning">
          <p role="status">
            {deleteLocked
              ? 'Produkte neu laden, um den Löschstand abzugleichen.'
              : unknownOutcomeMessage}
          </p>
          <button
            type="button"
            className="tertiary-action"
            disabled={busy}
            onClick={() => void reloadList()}
          >
            Produkte erneut laden
          </button>
        </div>
      ) : loadFailed ? (
        <button
          type="button"
          className="tertiary-action"
          disabled={busy}
          onClick={() => void retryList()}
        >
          Produkte aktualisieren
        </button>
      ) : null}
      {open && (
        <ModalDialog
          className="form-dialog product-dialog"
          aria-busy={busy}
          aria-labelledby="product-dialog-title"
          ref={dialog}
          tabIndex={-1}
          busy={busy}
          onDismiss={close}
        >
          <header className="form-dialog-header">
            <h3 id="product-dialog-title">{title}</h3>
            <button
              type="button"
              className="tertiary-action form-dialog-close"
              aria-label="Dialog schließen"
              title="Dialog schließen"
              disabled={busy}
              onClick={close}
            >
              <span aria-hidden="true">×</span>
            </button>
          </header>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <fieldset disabled={busy}>
              <legend className="sr-only">{title}</legend>
              <label>
                Produktname
                <input
                  name="name"
                  required
                  maxLength={120}
                  value={values.name}
                  onChange={(event) => update('name', event.target.value)}
                />
              </label>
              <label>
                Produktbeschreibung
                <textarea
                  name="description"
                  maxLength={2000}
                  value={values.description}
                  onChange={(event) =>
                    update('description', event.target.value)
                  }
                />
              </label>
              <label>
                Einheit
                <input
                  name="unit"
                  required
                  maxLength={40}
                  value={values.unit}
                  onChange={(event) => update('unit', event.target.value)}
                />
              </label>
              <label>
                Preis in Euro
                <input
                  name="price"
                  inputMode="decimal"
                  required
                  maxLength={17}
                  aria-invalid={invalidField === 'price' ? true : undefined}
                  aria-describedby={
                    invalidField === 'price' ? 'product-form-error' : undefined
                  }
                  value={values.price}
                  onChange={(event) => update('price', event.target.value)}
                />
              </label>
              {/* KU-02: like Bookitup, no basis and no rate under § 19 UStG -
                  unless this product still carries a rate worth seeing. */}
              {!(smallBusiness && zeroRate(values.tax)) && (
                <>
                  <label>
                    Preisbasis
                    <select
                      name="priceBasis"
                      value={values.priceBasis}
                      onChange={(event) =>
                        update('priceBasis', event.target.value)
                      }
                    >
                      <option value="gross">Brutto</option>
                      <option value="net">Netto</option>
                    </select>
                  </label>
                  <label>
                    Steuersatz in Prozent
                    <input
                      name="tax"
                      inputMode="decimal"
                      required
                      maxLength={6}
                      aria-invalid={invalidField === 'tax' ? true : undefined}
                      aria-describedby={
                        invalidField === 'tax'
                          ? 'product-form-error'
                          : undefined
                      }
                      value={values.tax}
                      onChange={(event) => update('tax', event.target.value)}
                    />
                  </label>
                </>
              )}
              <label>
                Produktsortierung
                <input
                  name="position"
                  type="number"
                  min={0}
                  max={9999}
                  required
                  value={values.position}
                  onChange={(event) => update('position', event.target.value)}
                />
              </label>
              {/* PRINT-01: decides whether a booking with this product
                  includes an individual print layout. */}
              <label>
                <input
                  name="printLayout"
                  type="checkbox"
                  checked={values.printLayout}
                  onChange={(event) =>
                    update('printLayout', event.target.checked)
                  }
                />
                Enthält individuelles Drucklayout
              </label>
              <label>
                Produktzustand
                <select
                  name="state"
                  value={values.state}
                  onChange={(event) => update('state', event.target.value)}
                >
                  <option value="active">Aktiv</option>
                  <option value="inactive">Inaktiv</option>
                  <option value="archived">Archiviert</option>
                </select>
              </label>
              {formError && (
                <p
                  className="field-error"
                  role="alert"
                  id="product-form-error"
                  tabIndex={-1}
                  ref={errorMessage}
                >
                  {formError}
                </p>
              )}
              {locked && (
                <button
                  type="button"
                  className="tertiary-action"
                  disabled={busy}
                  onClick={() => void reloadList()}
                >
                  Liste neu laden
                </button>
              )}
              <p className="sr-only" role="status">
                {busy
                  ? editing
                    ? 'Produkt wird gespeichert …'
                    : 'Produkt wird angelegt …'
                  : ''}
              </p>
            </fieldset>
            <div className="form-dialog-footer">
              <button
                type="button"
                className="secondary-action"
                disabled={busy}
                onClick={close}
              >
                Abbrechen
              </button>
              <button className="primary-action" disabled={busy || locked}>
                {busy ? 'Wird gespeichert …' : 'Produkt speichern'}
              </button>
            </div>
          </form>
        </ModalDialog>
      )}
      {confirming && (
        <PositionRemoveDialog
          position={confirming.name}
          heading="Produkt löschen?"
          confirmLabel="Löschen"
          busy={busy}
          message={`„${confirming.name}“ wird aus dem Produktkatalog entfernt; über die Oberfläche lässt es sich nicht wiederherstellen. Bestehende Dokument- und Vorlagenpositionen behalten ihre Referenz und ihre gespeicherten Werte. Zum Weiterverwenden das Produkt neu anlegen oder es archivieren statt löschen.`}
          onConfirm={() => void removeProduct()}
          onCancel={cancelDelete}
        />
      )}
    </section>
  );
}
