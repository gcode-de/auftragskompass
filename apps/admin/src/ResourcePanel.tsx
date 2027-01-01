import { keepLastState, readLastState } from './last-state.js';
import { LoadingNote } from './LoadingNote.js';
import { ResourceBlocks } from './ResourceBlocks.js';
import { useEffect, useRef, useState } from 'react';
import { ModalDialog } from './ModalDialog.js';
import {
  ResourceRecord,
  resourceKinds as kinds,
  type RecordResource,
} from './ResourceRecord.js';
import { registerUnsavedChanges } from './unsaved-changes.js';
import { StatusLine } from './StatusLine.js';
import { emptyEventFilters, updateUrlSearch } from './url-state.js';

type Resource = RecordResource & {
  /** DESIGN-110: only the list answers it; a saved resource comes without. */
  nextUse?: {
    eventId: string;
    eventName: string;
    date: string;
    confirmed: boolean;
  } | null;
};
// One card per category, in the order the categories first appear in the
// operator's own sorting.
export function categoryGroups<Row extends { category: string }>(rows: Row[]) {
  const groups = new Map<string, Row[]>();
  for (const row of rows)
    groups.set(row.category, [...(groups.get(row.category) ?? []), row]);
  return [...groups].map(([category, members]) => ({
    category,
    rows: members,
  }));
}
function dateText(day: string) {
  const [year, month, date] = day.split('-');
  return `${date}.${month}.${year}`;
}
// RES-REC-01: like Bookitup a resource starts with name, type and category;
// everything else waits in its record with sensible defaults.
type Draft = { name: string; kind: string; category: string };
const kindLabel = (kind: string) =>
  kinds.find(([value]) => value === kind)?.[1] ?? kind;
const stateLabels: Record<string, string> = {
  active: 'Aktiv',
  inactive: 'Inaktiv',
  archived: 'Archiviert',
};
const discardMessage =
  'Ungespeicherte Eingaben verwerfen und den Ressourcendialog schließen?';
const loadFailureMessage = 'Ressourcen konnten nicht geladen werden.';
const reloadFailureMessage =
  'Ressource gespeichert, die Liste konnte nicht neu geladen werden.';
function blankDraft(): Draft {
  return { name: '', kind: 'item', category: '' };
}
function label(state: string): string {
  return stateLabels[state] ?? state;
}

export function ResourcePanel({ csrfToken }: { csrfToken: string }) {
  const sequence = useRef(0);
  const saving = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const errorMessage = useRef<HTMLParagraphElement>(null);
  const createTrigger = useRef<HTMLButtonElement>(null);
  const filterTrigger = useRef<HTMLButtonElement>(null);
  const filterGroup = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const [wideFilters, setWideFilters] = useState(
    () =>
      typeof window.matchMedia !== 'function' ||
      window.matchMedia('(min-width: 1024px)').matches,
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  // RES-BKP-03: `#resource-<id>` opens the resource's record.
  const readRecord = () =>
    window.location.hash.startsWith('#resource-')
      ? window.location.hash.slice('#resource-'.length)
      : null;
  const [recordId, setRecordId] = useState<string | null>(readRecord);
  const shownRecord = useRef(recordId);
  useEffect(() => {
    const changed = () => {
      const next = readRecord();
      shownRecord.current = next;
      setRecordId(next);
    };
    window.addEventListener('hashchange', changed);
    window.addEventListener('popstate', changed);
    return () => {
      window.removeEventListener('hashchange', changed);
      window.removeEventListener('popstate', changed);
    };
  }, []);
  // LASTSTATE-01
  const [last] = useState(() =>
    readLastState<Resource[]>('resources', Array.isArray),
  );
  const [rows, setRows] = useState<Resource[]>(last?.value ?? []),
    [since, setSince] = useState(last?.at ?? null),
    [answered, setAnswered] = useState(false),
    [open, setOpen] = useState(false),
    [values, setValues] = useState<Draft>(blankDraft),
    [baseline, setBaseline] = useState<Draft>(blankDraft),
    [search, setSearch] = useState(''),
    [category, setCategory] = useState(''),
    [kind, setKind] = useState(''),
    [showArchived, setShowArchived] = useState(false),
    [knownCategories, setKnownCategories] = useState<string[]>([]),
    [message, setMessage] = useState(''),
    [formError, setFormError] = useState(''),
    [errorFocus, setErrorFocus] = useState(0),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [loadFailed, setLoadFailed] = useState(false),
    [reloadFailed, setReloadFailed] = useState(false);
  // The search and the categories stand in view; the count names the rest.
  const filterCount = Number(Boolean(kind)) + Number(showArchived);
  const dirty = open && JSON.stringify(values) !== JSON.stringify(baseline);
  const needle = search.trim().toLowerCase();
  const categories = Array.from(
    new Set([...knownCategories, ...rows.map((row) => row.category)]),
  ).sort((left, right) => left.localeCompare(right, 'de'));
  // Like Bookitup, archived resources only show on request.
  const inScope = rows.filter((row) => {
    if (kind && row.kind !== kind) return false;
    if (!showArchived && row.state === 'archived') return false;
    if (!needle) return true;
    return [row.name, row.code, row.category].some((value) =>
      value.toLowerCase().includes(needle),
    );
  });

  const filtered = category
    ? inScope.filter((row) => row.category === category)
    : inScope;
  /** Narrowing the list while a record is open leads back to the list. */
  function narrow(change: () => void) {
    change();
    if (!recordId) return;
    window.history.replaceState(null, '', '#resources');
    shownRecord.current = null;
    setRecordId(null);
  }

  useEffect(() => {
    if (answered) keepLastState('resources', rows);
  }, [answered, rows]);
  async function refresh() {
    const current = ++sequence.current;
    setLoading(true);
    setLoadFailed(false);
    try {
      const response = await fetch('/api/v1/resources');
      if (!response.ok) throw Error('load');
      const next = (await response.json()) as Resource[];
      if (current === sequence.current) {
        setRows(next);
        setSince(null);
        setAnswered(true);
        setReloadFailed(false);
        setMessage((text) => (text === loadFailureMessage ? '' : text));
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
  // RES-BKP-02: the managed categories feed the filter and the suggestions;
  // without them the list's own categories still work.
  async function loadCategories() {
    try {
      const response = await fetch('/api/v1/resource-categories');
      if (!response.ok) return;
      const list = (await response.json()) as unknown;
      // Only a real category list counts (name and parent per row).
      if (
        Array.isArray(list) &&
        list.every(
          (row) =>
            typeof row?.name === 'string' && 'parentId' in (row as object),
        )
      )
        setKnownCategories(list.map((row: { name: string }) => row.name));
    } catch {
      // The list's own categories remain.
    }
  }
  useEffect(() => {
    void loadCategories();
  }, []);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const viewport = window.matchMedia('(min-width: 1024px)');
    const changed = () => {
      if (
        !viewport.matches &&
        filterGroup.current?.contains(document.activeElement)
      )
        setFiltersOpen(true);
      const moveFocus =
        viewport.matches && document.activeElement === filterTrigger.current;
      setWideFilters(viewport.matches);
      if (moveFocus)
        requestAnimationFrame(() => {
          if (viewport.matches)
            filterGroup.current
              ?.querySelector<HTMLInputElement>('input')
              ?.focus();
        });
    };
    viewport.addEventListener('change', changed);
    return () => viewport.removeEventListener('change', changed);
  }, []);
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
  function openNew() {
    if (open || saving.current) return;
    returnFocus.current =
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
        ? document.activeElement
        : createTrigger.current;
    const next = blankDraft();
    setValues(next);
    setBaseline(next);
    setFormError('');
    setMessage('');
    setOpen(true);
  }
  function close() {
    if (saving.current || busy) return;
    if (dirty && !window.confirm(discardMessage)) return;
    setOpen(false);
    const next = blankDraft();
    setValues(next);
    setBaseline(next);
    setFormError('');
    restoreFocus();
  }
  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }
  async function submit() {
    if (saving.current) return;
    saving.current = true;
    dialog.current?.focus({ preventScroll: true });
    setBusy(true);
    setFormError('');
    // The server derives the internal code from the name.
    const input = {
      name: values.name.trim(),
      category: values.category.trim(),
      kind: values.kind,
      description: '',
      quantity: 1,
      beforeDays: 1,
      afterDays: 1,
      position: 0,
      state: 'active',
      blocked: false,
    };
    try {
      const response = await fetch('/api/v1/resources', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify(input),
      });
      if (!response.ok) {
        setFormError('Anlegen fehlgeschlagen. Eingabe und Anmeldung prüfen.');
        focusErrorSoon();
        return;
      }
      const created = (await response.json()) as Resource;
      setOpen(false);
      const next = blankDraft();
      setValues(next);
      setBaseline(next);
      returnFocus.current = null;
      // The POST is confirmed: the new record opens at once, like Bookitup.
      // A failing reload is a refresh problem, not a reason to send again.
      setRows((current) => [...current, created]);
      setMessage('Ressource angelegt.');
      window.location.hash = 'resource-' + created.id;
      try {
        await refresh();
      } catch {
        setReloadFailed(true);
      }
    } catch {
      setFormError('Verbindung fehlgeschlagen. Deine Eingabe bleibt erhalten.');
      focusErrorSoon();
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  async function retryList() {
    try {
      await refresh();
    } catch {
      setMessage(loadFailureMessage);
    }
  }
  async function retryReload() {
    try {
      await refresh();
    } catch {
      setReloadFailed(true);
    }
  }
  const title = 'Ressource anlegen';
  const record = rows.find((row) => row.id === recordId) ?? null;
  // Closing the record returns to the list and to the resource's name, once
  // the list is shown again.
  const focusName = useRef<string | null>(null);
  function closeRecord() {
    focusName.current = recordId;
    window.location.hash = 'resources';
    shownRecord.current = null;
    setRecordId(null);
  }
  useEffect(() => {
    const id = focusName.current;
    if (recordId || !id) return;
    focusName.current = null;
    document
      .querySelector<HTMLElement>(`a[href="#resource-${id}"]`)
      ?.focus({ preventScroll: true });
  }, [recordId]);
  return (
    <section
      id="resources"
      aria-label="Ressourcen"
      aria-busy={loading || busy}
      data-frame=""
      data-record={record ? '' : undefined}
    >
      {/* UI-BKP-14: like Bookitup the page title, the plus and the filters
          form the context column beside the rail; the list fills the canvas. */}
      <div className="resource-layout">
        <div className="resource-filter-column">
          <div className="section-heading">
            <h2>Ressourcen</h2>
            <button
              ref={createTrigger}
              type="button"
              className="icon-action tier-primary-icon"
              aria-label="Ressource anlegen"
              title="Ressource anlegen"
              disabled={busy}
              onClick={openNew}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
          </div>
          <div className="resource-search">
            <label>
              Ressourcen suchen
              <input
                type="search"
                value={search}
                maxLength={200}
                placeholder="Name oder Kategorie"
                onChange={(event) => {
                  const value = event.target.value;
                  narrow(() => setSearch(value));
                }}
              />
            </label>
          </div>
          <div
            className="frame-views"
            role="group"
            aria-labelledby="resource-category-filter"
          >
            <span id="resource-category-filter" className="sr-only">
              Kategorie
            </span>
            {['', ...categories].map((entry) => {
              const count = entry
                ? inScope.filter((row) => row.category === entry).length
                : inScope.length;
              return (
                <button
                  key={entry}
                  type="button"
                  className="frame-view"
                  aria-pressed={category === entry}
                  onClick={() => narrow(() => setCategory(entry))}
                >
                  {entry || 'Alle'}
                  {count > 0 && (
                    <>
                      {' '}
                      <span className="frame-count">{count}</span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
          {!wideFilters && (
            <button
              ref={filterTrigger}
              type="button"
              className="secondary-action resource-filter-trigger"
              aria-label={`Filter, aktive Kriterien: ${filterCount}`}
              aria-expanded={filtersOpen}
              aria-controls="resource-filter-panel"
              onClick={() => setFiltersOpen((current) => !current)}
            >
              Filter
              {filterCount > 0 && (
                <>
                  {' '}
                  <span className="event-count">{filterCount}</span>
                </>
              )}
            </button>
          )}
          <div
            ref={filterGroup}
            id="resource-filter-panel"
            className="resource-toolbar"
            role="group"
            aria-label="Ressourcenfilter"
            hidden={!wideFilters && !filtersOpen}
          >
            <div
              className="resource-filter-list"
              role="group"
              aria-labelledby="resource-kind-filter"
            >
              <span id="resource-kind-filter" className="resource-filter-label">
                Typ
              </span>
              {[...kinds]
                .sort(
                  ([a], [b]) =>
                    // Bookitup's order: Set, Case, Item.
                    ['set', 'case', 'item'].indexOf(a) -
                    ['set', 'case', 'item'].indexOf(b),
                )
                .map(([value, text]) => (
                  <button
                    key={value}
                    type="button"
                    className="frame-chip"
                    aria-pressed={kind === value}
                    onClick={() =>
                      narrow(() =>
                        setKind((current) => (current === value ? '' : value)),
                      )
                    }
                  >
                    {text}
                  </button>
                ))}
            </div>
            <label className="resource-archive-filter">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(event) => {
                  const checked = event.target.checked;
                  narrow(() => setShowArchived(checked));
                }}
              />
              Archivierte anzeigen
            </label>
            <a className="resource-categories-link" href="#settings-resources">
              Kategorien bearbeiten
            </a>
          </div>
        </div>
        <div className="resource-results">
          {record && (
            <ResourceRecord
              key={record.id}
              resource={record}
              candidates={rows}
              categories={categories}
              csrfToken={csrfToken}
              onSaved={(row) =>
                setRows((current) =>
                  current.map((entry) =>
                    entry.id === row.id ? { ...entry, ...row } : entry,
                  ),
                )
              }
              onClose={closeRecord}
            />
          )}
          <div className="resource-list-body" hidden={Boolean(record)}>
            <LoadingNote loading={loading} empty={!rows.length} since={since}>
              Ressourcen werden geladen …
            </LoadingNote>
            {!loading && !loadFailed && !rows.length && (
              <div className="empty-state">
                <p>
                  Noch keine Ressourcen. Erfasse hier Fotoboxen und Zubehör, um
                  sie Events zuzuweisen.
                </p>
                <button
                  type="button"
                  className="primary-action"
                  onClick={openNew}
                >
                  Erste Ressource anlegen
                </button>
              </div>
            )}
            {!loading && rows.length > 0 && !filtered.length && (
              <div className="empty-state">
                <p>Keine Treffer für die aktuellen Filter.</p>
                <button
                  type="button"
                  className="tertiary-action"
                  onClick={() => {
                    setSearch('');
                    setCategory('');
                    setKind('');
                    setShowArchived(false);
                  }}
                >
                  Filter zurücksetzen
                </button>
              </div>
            )}
            {categoryGroups(filtered).map((group) => (
              <section
                key={group.category}
                className="list-group"
                aria-label={group.category}
              >
                <h3>
                  {group.category}{' '}
                  <span className="frame-count">{group.rows.length}</span>
                </h3>
                <ul className="resource-list">
                  {group.rows.map((row) => (
                    <li
                      key={row.id}
                      className="resource-row"
                      data-kind={row.kind ?? 'item'}
                      data-state={row.state}
                    >
                      <span className="resource-cell-kind">
                        {kindLabel(row.kind ?? 'item')}
                        <span className="sr-only">: </span>
                      </span>
                      <span className="resource-summary">
                        <a
                          className="resource-name-link"
                          href={'#resource-' + row.id}
                        >
                          <strong>{row.name}</strong>
                        </a>
                        <span className="sr-only"> – </span>
                        {/* One accessible line, shown as table cells. */}
                        <span className="resource-cell-quantity">
                          {String(row.quantity)} Stück
                        </span>
                        <span className="sr-only"> – </span>
                        <span className="resource-cell-category">
                          {row.category}
                        </span>
                        <span className="sr-only"> – </span>
                        <span className="resource-cell-state">
                          {label(row.state)}
                          {row.blocked && (
                            <>
                              <span className="sr-only"> – </span>
                              <span className="resource-blocked">Gesperrt</span>
                            </>
                          )}
                        </span>
                      </span>
                      {row.nextUse && (
                        <a
                          className="contact-next-event resource-next-use"
                          data-status={
                            row.nextUse.confirmed ? 'booked' : 'option'
                          }
                          href={'#event-' + row.nextUse.eventId}
                          onClick={() => updateUrlSearch(emptyEventFilters)}
                        >
                          <time dateTime={row.nextUse.date}>
                            {dateText(row.nextUse.date)}
                          </time>{' '}
                          <span>{row.nextUse.eventName}</span>
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <StatusLine message={message} />
            {reloadFailed ? (
              <div className="reload-warning">
                <p role="status">{reloadFailureMessage}</p>
                <button
                  type="button"
                  className="tertiary-action"
                  disabled={busy}
                  onClick={() => void retryReload()}
                >
                  Ressourcen erneut laden
                </button>
              </div>
            ) : loadFailed ? (
              <button
                type="button"
                className="tertiary-action"
                disabled={busy}
                onClick={() => void retryList()}
              >
                Ressourcen aktualisieren
              </button>
            ) : null}
          </div>
        </div>
      </div>
      {open && (
        <ModalDialog
          className="form-dialog resource-dialog"
          aria-busy={busy}
          aria-labelledby="resource-dialog-title"
          ref={dialog}
          tabIndex={-1}
          busy={busy}
          onDismiss={close}
        >
          <header className="form-dialog-header">
            <h3 id="resource-dialog-title">{title}</h3>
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
                Bezeichnung
                <input
                  name="name"
                  required
                  maxLength={120}
                  autoComplete="off"
                  value={values.name}
                  onChange={(event) => update('name', event.target.value)}
                />
              </label>
              <label>
                Typ
                <select
                  name="kind"
                  value={values.kind}
                  aria-describedby="resource-kind-hint"
                  onChange={(event) => update('kind', event.target.value)}
                >
                  {kinds.map(([value, text]) => (
                    <option key={value} value={value}>
                      {text}
                    </option>
                  ))}
                </select>
              </label>
              <p id="resource-kind-hint" className="field-hint">
                {kinds.find(([value]) => value === values.kind)?.[2]}
              </p>
              <label>
                Kategorie
                <input
                  name="category"
                  required
                  maxLength={120}
                  autoComplete="off"
                  // RES-BKP-02: Bookitup suggests the known categories.
                  list="resource-category-options"
                  aria-describedby="resource-category-hint"
                  value={values.category}
                  onChange={(event) => update('category', event.target.value)}
                />
              </label>
              <p id="resource-category-hint" className="field-hint">
                Wird automatisch angelegt.
              </p>
              <datalist id="resource-category-options">
                {categories.map((entry) => (
                  <option key={entry} value={entry} />
                ))}
              </datalist>
              {formError && (
                <p
                  className="field-error"
                  role="alert"
                  tabIndex={-1}
                  ref={errorMessage}
                >
                  {formError}
                </p>
              )}
              <p className="sr-only" role="status">
                {busy ? 'Ressource wird angelegt …' : ''}
              </p>
            </fieldset>
            <div className="form-dialog-footer">
              <button
                type="button"
                className="secondary-action"
                disabled={busy}
                onClick={close}
              >
                Ressource abbrechen
              </button>
              <button className="primary-action" disabled={busy}>
                {busy ? 'Wird angelegt …' : 'Ressource speichern'}
              </button>
            </div>
          </form>
        </ModalDialog>
      )}
      <div hidden={Boolean(record)}>
        <ResourceBlocks csrfToken={csrfToken} />
      </div>
    </section>
  );
}
