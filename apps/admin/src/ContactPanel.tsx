import { keepLastState, readLastState } from './last-state.js';
import { LoadingNote } from './LoadingNote.js';
import { Snackbar } from './Snackbar.js';
import { useEffect, useRef, useState } from 'react';
import { rememberHit, returnToHit, type OpenedHit } from './return-to-hit.js';
import { ContactDetails, type ContactRecord } from './ContactDetails.js';
import { ContactDialog } from './ContactDialog.js';
import { PositionRemoveDialog } from './PositionRemoveDialog.js';
import { mailtoHref, telHref } from './contact-links.js';
import { useCopiesPhone } from './phone-tap.js';
import { ContactIcon, contactInitials } from './ContactMark.js';
import { emptyEventFilters, updateUrlSearch } from './url-state.js';
import {
  menuPanelProps,
  menuRendered,
  menuToggleProps,
  rowMenuState,
} from './popover-menu.js';
type NextEvent = { id: string; name: string; date: string; status: string };
type Contact = ContactRecord & {
  version: number;
  /** DESIGN-108: only the list answers it; a saved contact comes without. */
  nextEvent?: NextEvent | null;
};
type View = 'all' | 'upcoming' | 'private' | 'company';
const views: readonly [View, string][] = [
  ['all', 'Alle'],
  ['upcoming', 'Mit kommendem Event'],
  ['private', 'Privat'],
  ['company', 'Firmen'],
];
function inView(row: Contact, view: View) {
  return (
    view === 'all' ||
    (view === 'upcoming' ? Boolean(row.nextEvent) : row.kind === view)
  );
}
const archiveGroup = 'Archiviert';
/** The letter a contact stands under: umlauts with their vowel, everything
 * that is no letter under "#", archived contacts at the very end. */
export function contactGroup(row: Pick<Contact, 'name' | 'state'>) {
  if (row.state === 'archived') return archiveGroup;
  const letter = row.name
    .trim()
    .charAt(0)
    .normalize('NFD')
    .charAt(0)
    .toLocaleUpperCase('de');
  return /\p{L}/u.test(letter) ? letter : '#';
}
export function groupContacts<Row extends Pick<Contact, 'name' | 'state'>>(
  rows: Row[],
) {
  const order = (label: string) =>
    label === archiveGroup ? 2 : label === '#' ? 1 : 0;
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const label = contactGroup(row);
    groups.set(label, [...(groups.get(label) ?? []), row]);
  }
  return [...groups]
    .map(([label, members]) => ({ label, rows: members }))
    .sort(
      (a, b) =>
        order(a.label) - order(b.label) || a.label.localeCompare(b.label, 'de'),
    );
}
function dateText(day: string) {
  const [year, month, date] = day.split('-');
  return `${date}.${month}.${year}`;
}
const loadFailureMessage = 'Kontakte konnten nicht geladen werden.';
const reloadFailureMessage =
  'Kontakt gespeichert, die Liste konnte nicht neu geladen werden.';
export function ContactPanel({
  csrfToken,
  showHeading = true,
}: {
  csrfToken: string;
  showHeading?: boolean;
}) {
  const copies = useCopiesPhone(),
    callLabel = copies ? 'Nummer kopieren' : 'Anrufen';
  const sequence = useRef(0);
  const deleting = useRef(false);
  const inlineDirty = useRef(false);
  const editedSearchId = useRef<string | null>(null);
  const scrolledDetail = useRef<string | null>(null);
  const createTrigger = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  // UX-Prüfung Nr. 35 (DESIGN-70): the browser back hands the keyboard focus
  // back to the hit that opened the record.
  const openedHit = useRef<OpenedHit | null>(null);
  const query = new URLSearchParams(window.location.search).get('q') ?? '';
  const appliedSearch = useRef(query);
  // LASTSTATE-01: only the whole list is kept, never a search.
  const [last] = useState(() =>
    query ? null : readLastState<Contact[]>('contacts', Array.isArray),
  );
  const [rows, setRows] = useState<Contact[]>(last?.value ?? []),
    [since, setSince] = useState(last?.at ?? null),
    [answered, setAnswered] = useState(false),
    [editing, setEditing] = useState<Contact | null>(null),
    [open, setOpen] = useState(false),
    [search, setSearch] = useState(query),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [loadFailed, setLoadFailed] = useState(false),
    [reloadFailed, setReloadFailed] = useState(false),
    [editorEpoch, setEditorEpoch] = useState(0),
    [detailId, setDetailId] = useState<string | null>(null),
    [editedSearchRecord, setEditedSearchRecord] = useState(false),
    [openMenu, setOpenMenu] = useState(''),
    [view, setView] = useState<View>('all'),
    [confirming, setConfirming] = useState<Contact | null>(null),
    [deleteUnconfirmed, setDeleteUnconfirmed] = useState(false);
  useEffect(() => {
    if (answered && !appliedSearch.current) keepLastState('contacts', rows);
  }, [answered, rows]);
  async function refresh(query = '') {
    const current = ++sequence.current;
    setLoading(true);
    setLoadFailed(false);
    try {
      const response = await fetch(
        '/api/v1/contacts' + (query ? '?q=' + encodeURIComponent(query) : ''),
      );
      if (!response.ok) throw Error('load');
      const rows = (await response.json()) as Contact[];
      if (current === sequence.current) {
        if (inlineDirty.current) return;
        setRows(rows);
        appliedSearch.current = query;
        setSince(null);
        setAnswered(true);
        editedSearchId.current = null;
        setEditedSearchRecord(false);
        setEditorEpoch((value) => value + 1);
        setReloadFailed(false);
        setDeleteUnconfirmed(false);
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
    // A fragment navigation (for example opening a contact record) carries no
    // new query, so it must never throw away a local search. A deliberate
    // re-application through `updateUrlSearch` keeps the whole address and
    // still resets the local search, as before.
    let seen = window.location.href;
    const changed = () => {
      const href = window.location.href;
      if (href !== seen && new URL(href).search === new URL(seen).search) {
        seen = href;
        return;
      }
      seen = href;
      const value = new URLSearchParams(window.location.search).get('q') ?? '';
      setSearch(value);
      void refresh(value).catch(() => setMessage(loadFailureMessage));
    };
    changed();
    window.addEventListener('popstate', changed);
    return () => window.removeEventListener('popstate', changed);
  }, []);
  useEffect(() => {
    // BKP011.1: the hash selects the reading record, exactly like the event
    // panel. A hash without a loaded row stays silent – no stale editor.
    const changed = () => {
      const id = window.location.hash.slice(1);
      if (
        editedSearchId.current &&
        id !== 'contact-' + editedSearchId.current &&
        !inlineDirty.current
      ) {
        void refreshEditedSearch();
      }
      if (!id.startsWith('contact-')) {
        scrolledDetail.current = null;
        setDetailId(null);
        // DESIGN-70: the list route returns the focus to the opened hit.
        returnToHit(openedHit.current);
        openedHit.current = null;
        return;
      }
      if (rows.some((row) => 'contact-' + row.id === id)) {
        // DESIGN-70: remember the hit link for the browser back.
        openedHit.current = rememberHit(
          document
            .getElementById(id)
            ?.querySelector<HTMLElement>('.contact-name-link'),
        );
        setDetailId(id.slice('contact-'.length));
        if (scrolledDetail.current !== id) {
          scrolledDetail.current = id;
          document.getElementById(id)?.scrollIntoView?.();
        }
      } else setDetailId(null);
    };
    changed();
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, [rows]);
  function restoreFocus() {
    const target = returnFocus.current;
    returnFocus.current = null;
    if (target?.isConnected) target.focus({ preventScroll: true });
    else createTrigger.current?.focus({ preventScroll: true });
  }
  function openNew() {
    if (open || busy) return;
    if (inlineDirty.current) {
      setMessage(
        'Bitte die Kontaktänderungen zuerst speichern oder abgleichen.',
      );
      return;
    }
    returnFocus.current =
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
        ? document.activeElement
        : createTrigger.current;
    setEditing(null);
    setMessage('');
    setOpen(true);
  }
  function openEdit(row: Contact) {
    if (open || busy) return;
    if (inlineDirty.current) {
      setMessage(
        'Bitte die Kontaktänderungen zuerst speichern oder abgleichen.',
      );
      return;
    }
    returnFocus.current =
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
        ? document.activeElement
        : null;
    setEditing(row);
    setMessage('');
    setOpen(true);
  }
  function closeDialog() {
    setOpen(false);
    setEditing(null);
    restoreFocus();
  }
  function askRemove(row: Contact, trigger: HTMLElement) {
    if (open || busy || confirming || deleteUnconfirmed) return;
    if (inlineDirty.current) {
      setMessage(
        'Bitte die Kontaktänderungen zuerst speichern oder abgleichen.',
      );
      return;
    }
    returnFocus.current = trigger;
    setOpenMenu('');
    setMessage('');
    setConfirming(row);
  }
  function closeRemove() {
    if (deleting.current) return;
    setConfirming(null);
    restoreFocus();
  }
  async function removeContact() {
    if (!confirming || deleting.current) return;
    const row = confirming;
    deleting.current = true;
    setBusy(true);
    try {
      const response = await fetch('/api/v1/contacts/' + row.id, {
        method: 'DELETE',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ version: row.version }),
      });
      if (response.status === 204 || response.status === 404) {
        ++sequence.current;
        setLoading(false);
        setRows((current) => current.filter((entry) => entry.id !== row.id));
        returnFocus.current = null;
        if (detailId === row.id) {
          setDetailId(null);
          window.history.replaceState(null, '', '#contacts');
        }
        setMessage(
          response.status === 204
            ? 'Kontakt gelöscht.'
            : 'Kontakt bereits entfernt.',
        );
      } else if (response.status === 409) {
        setDeleteUnconfirmed(true);
        setMessage(
          'Der Kontakt wurde inzwischen geändert. Bitte Kontakte erneut laden.',
        );
      } else {
        setMessage('Der Kontakt konnte nicht gelöscht werden.');
      }
    } catch {
      setDeleteUnconfirmed(true);
      setMessage('Löschstand unklar. Bitte Kontakte erneut laden.');
    } finally {
      deleting.current = false;
      setBusy(false);
      closeRemove();
    }
  }
  function adoptContact(row: Contact) {
    ++sequence.current;
    setLoading(false);
    setRows((current) =>
      current.some((entry) => entry.id === row.id)
        ? current.map((entry) =>
            entry.id === row.id ? { ...entry, ...row } : entry,
          )
        : [row, ...current],
    );
  }
  function refreshEditedSearch() {
    if (!editedSearchId.current) return Promise.resolve();
    editedSearchId.current = null;
    setEditedSearchRecord(false);
    return refresh(appliedSearch.current).catch(() => {
      setReloadFailed(true);
    });
  }
  function savedContact(row: Contact) {
    adoptContact(row);
    setEditorEpoch((value) => value + 1);
    setOpen(false);
    setEditing(null);
    setMessage('Kontakt gespeichert.');
    setTimeout(
      () =>
        void (async () => {
          try {
            await refresh(search);
          } catch {
            setReloadFailed(true);
          }
          // The list actions are disabled while busy; restore focus after React
          // has re-enabled them instead of dropping it onto the document body.
          setTimeout(restoreFocus, 0);
        })(),
      0,
    );
  }
  // DESIGN-108: the list follows the typing; Enter still searches at once.
  // An open draft is never replaced, and a record steps aside for the hits.
  useEffect(() => {
    if (search.trim() === appliedSearch.current.trim()) return;
    const timer = window.setTimeout(() => {
      if (inlineDirty.current) return;
      if (window.location.hash.startsWith('#contact-')) {
        window.history.replaceState(null, '', '#contacts');
        scrolledDetail.current = null;
        openedHit.current = null;
        setDetailId(null);
      }
      void refresh(search).catch(() => setMessage(loadFailureMessage));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);
  async function retryList() {
    if (inlineDirty.current) {
      setMessage(
        'Bitte die Kontaktänderungen zuerst speichern oder abgleichen.',
      );
      return;
    }
    try {
      await refresh(search);
    } catch {
      setMessage(loadFailureMessage);
    }
  }
  // Closing the record returns to the list without touching the local search,
  // the loaded rows or the scroll position: only the hash changes.
  function closeDetail(id: string) {
    if (inlineDirty.current) {
      setMessage(
        'Bitte die Kontaktänderungen zuerst speichern oder abgleichen.',
      );
      return;
    }
    window.location.hash = 'contacts';
    setDetailId(null);
    function focusList() {
      requestAnimationFrame(() => {
        const link = document
          .getElementById('contact-' + id)
          ?.querySelector<HTMLAnchorElement>('.contact-name-link');
        if (link) link.focus({ preventScroll: true });
        else createTrigger.current?.focus({ preventScroll: true });
      });
    }
    if (editedSearchRecord) {
      void refreshEditedSearch().finally(focusList);
    } else focusList();
  }
  // The open record stays, whatever the view would hide.
  const visible = rows.filter(
    (row) => inView(row, view) || row.id === detailId,
  );
  const groups =
    showHeading || appliedSearch.current
      ? visible.length
        ? [{ label: '', rows: visible }]
        : []
      : groupContacts(visible);
  return (
    <section
      id="contacts"
      aria-label="Kontakte"
      data-frame={showHeading ? undefined : ''}
      aria-busy={loading}
      // Plain attributes instead of :has() rules: a 500-row list must not
      // pay for selector invalidation on every change (PERF-MENU-01).
      data-record={detailId ? '' : undefined}
    >
      {showHeading && <h2>Kontakte</h2>}
      {/* UI-BKP-12: Bookitup's contacts frame - a context column with the
          title, the plus and the search; the list fills the canvas. */}
      {/* In the global search the contacts follow the events as a plain
          block; only the Kontakte page itself gets the column. */}
      <div
        className="contacts-layout"
        data-column={showHeading ? undefined : ''}
      >
        <aside className="contacts-context" aria-label="Kontaktsuche">
          <div className="section-heading">
            {/* The column names the page visually; the h1 stays the one
                heading for assistive technology. */}
            <span className="context-title" aria-hidden="true">
              Kontakte
            </span>
            <button
              ref={createTrigger}
              type="button"
              className="icon-action tier-primary-icon"
              aria-label="Kontakt anlegen"
              title="Kontakt anlegen"
              disabled={busy}
              onClick={openNew}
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
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (inlineDirty.current) {
                setMessage(
                  'Bitte die Kontaktänderungen zuerst speichern oder abgleichen.',
                );
                return;
              }
              void refresh(search).catch(() => setMessage(loadFailureMessage));
            }}
          >
            <label>
              Kontakte suchen
              <input
                ref={searchInput}
                value={search}
                maxLength={200}
                type="search"
                placeholder="Name, Ort oder Telefon"
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            {(search || appliedSearch.current) && (
              <button
                type="button"
                className="contacts-search-reset"
                aria-label="Kontaktsuche zurücksetzen"
                disabled={busy}
                onClick={() => {
                  if (inlineDirty.current) {
                    setMessage(
                      'Bitte die Kontaktänderungen zuerst speichern oder abgleichen.',
                    );
                    return;
                  }
                  setSearch('');
                  searchInput.current?.focus({ preventScroll: true });
                  void refresh('').catch(() => setMessage(loadFailureMessage));
                }}
              >
                Zurücksetzen
              </button>
            )}
          </form>
          {showHeading || rows.length === 0 ? null : (
            <div className="frame-views" role="group" aria-label="Ansicht">
              {views.map(([value, label]) => {
                const count = rows.filter((row) => inView(row, value)).length;
                return (
                  <button
                    key={value}
                    type="button"
                    className="frame-view"
                    aria-pressed={view === value}
                    onClick={() => {
                      if (inlineDirty.current) {
                        setMessage(
                          'Bitte die Kontaktänderungen zuerst speichern oder abgleichen.',
                        );
                        return;
                      }
                      setView(value);
                      if (detailId) window.location.hash = 'contacts';
                    }}
                  >
                    {label}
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
          )}
        </aside>
        <div className="contacts-results">
          <LoadingNote loading={loading} empty={!rows.length} since={since}>
            Kontakte werden geladen …
          </LoadingNote>
          {!loading && !loadFailed && !visible.length && (
            <div className="empty-state">
              <p>Keine Kontakte gefunden.</p>
              {rows.length > 0 && (
                <button
                  type="button"
                  className="secondary-action"
                  onClick={() => setView('all')}
                >
                  Alle Kontakte zeigen
                </button>
              )}
            </div>
          )}
          {groups.map((group) => (
            <section
              key={group.label || 'all'}
              className="list-group contact-group"
              aria-label={group.label || 'Treffer'}
              data-other={
                detailId && !group.rows.some((row) => row.id === detailId)
                  ? ''
                  : undefined
              }
            >
              {group.label && (
                <h2>
                  {group.label}{' '}
                  <span className="frame-count">{group.rows.length}</span>
                </h2>
              )}
              <ul className="contact-list">
                {group.rows.map((row) => {
                  const shown = detailId === row.id;
                  const phones = [
                    ...(row.phone
                      ? [{ label: 'Festnetz', value: row.phone }]
                      : []),
                    ...(row.mobile && telHref(row.mobile) !== telHref(row.phone)
                      ? [{ label: 'Mobil', value: row.mobile }]
                      : []),
                  ];
                  return (
                    <li
                      key={row.id}
                      id={'contact-' + row.id}
                      data-other={detailId && !shown ? '' : undefined}
                    >
                      {/* The summary steps aside while the record is open; the row
              itself stays mounted so search, scroll and focus survive. */}
                      <div className="contact-row" hidden={shown}>
                        <span
                          className="contact-avatar"
                          data-kind={row.kind}
                          aria-hidden="true"
                        >
                          {contactInitials(row)}
                        </span>
                        <a
                          className="contact-name-link"
                          href={'#contact-' + row.id}
                          onClick={(event) => {
                            if (
                              detailId &&
                              detailId !== row.id &&
                              inlineDirty.current
                            ) {
                              event.preventDefault();
                              setMessage(
                                'Bitte die Kontaktänderungen zuerst speichern oder abgleichen.',
                              );
                            }
                          }}
                        >
                          {row.name}
                        </a>{' '}
                        <span className="contact-cell-meta">
                          {row.contactPerson && (
                            <span>{row.contactPerson}</span>
                          )}{' '}
                          {row.city && <span>{row.city}</span>}{' '}
                          {row.state === 'archived' && !group.label && (
                            <span className="contact-archived">Archiviert</span>
                          )}
                        </span>
                        {row.nextEvent && (
                          <a
                            className="contact-next-event"
                            data-status={row.nextEvent.status}
                            href={'#event-' + row.nextEvent.id}
                            onClick={() => updateUrlSearch(emptyEventFilters)}
                          >
                            <time dateTime={row.nextEvent.date}>
                              {dateText(row.nextEvent.date)}
                            </time>{' '}
                            <span>{row.nextEvent.name}</span>
                          </a>
                        )}
                        <span className="contact-cell-mail">
                          {row.email && (
                            <a href={mailtoHref(row.email)}>{row.email}</a>
                          )}
                        </span>
                        <span className="contact-cell-phone">
                          {phones.map((phone) => (
                            <span
                              className="contact-phone-target"
                              key={phone.label}
                            >
                              {phones.length > 1 && (
                                <span className="contact-phone-label">
                                  {phone.label}
                                </span>
                              )}
                              <a href={telHref(phone.value)}>{phone.value}</a>
                            </span>
                          ))}
                        </span>
                        {/* On narrow screens the ways to reach someone are icons;
                        a second number waits in the menu. */}
                        <span className="contact-quick">
                          {phones.length > 0 && (
                            <a
                              className="icon-action tier-quiet-icon"
                              href={telHref(phones.at(-1)!.value)}
                              aria-label={callLabel + ': ' + row.name}
                              title={callLabel}
                            >
                              <ContactIcon kind="phone" />
                            </a>
                          )}
                          {row.email && (
                            <a
                              className="icon-action tier-quiet-icon"
                              href={mailtoHref(row.email)}
                              aria-label={'Mail schreiben: ' + row.name}
                              title="Mail schreiben"
                            >
                              <ContactIcon kind="mail" />
                            </a>
                          )}
                        </span>
                        <span className="contact-cell-menu">
                          <button
                            type="button"
                            className="icon-action tier-quiet-icon row-menu-toggle"
                            disabled={busy}
                            title="Weitere Aktionen"
                            aria-label={`Weitere Aktionen: ${row.name}`}
                            aria-haspopup="true"
                            {...menuToggleProps(
                              'contact-menu-' + row.id,
                              openMenu === row.id,
                              (open) =>
                                setOpenMenu(rowMenuState(row.id, open, '')),
                            )}
                          >
                            <svg
                              aria-hidden="true"
                              viewBox="0 0 24 24"
                              width="18"
                              height="18"
                              fill="currentColor"
                            >
                              <circle cx="5" cy="12" r="1.7" />
                              <circle cx="12" cy="12" r="1.7" />
                              <circle cx="19" cy="12" r="1.7" />
                            </svg>
                          </button>
                          {menuRendered(openMenu === row.id) && (
                            <span
                              className="popover-menu"
                              role="group"
                              aria-label={`Aktionen für ${row.name}`}
                              onKeyDown={(event) => {
                                if (event.key !== 'Escape') return;
                                event.preventDefault();
                                setOpenMenu('');
                                event.currentTarget.parentElement
                                  ?.querySelector<HTMLElement>(
                                    '.row-menu-toggle',
                                  )
                                  ?.focus();
                              }}
                              {...menuPanelProps(
                                'contact-menu-' + row.id,
                                openMenu === row.id,
                                (open) =>
                                  setOpenMenu(rowMenuState(row.id, open, '')),
                              )}
                            >
                              {/* Only the open menu renders its action. */}
                              {openMenu === row.id && (
                                <>
                                  {phones.map((phone) => (
                                    <a
                                      key={phone.label}
                                      className="tertiary-action"
                                      href={telHref(phone.value)}
                                    >
                                      {phone.label}{' '}
                                      {copies ? 'kopieren' : 'anrufen'}:{' '}
                                      {phone.value}
                                    </a>
                                  ))}
                                  <button
                                    type="button"
                                    className="tertiary-action"
                                    disabled={busy}
                                    aria-label={`Kontakt bearbeiten: ${row.name}`}
                                    onClick={(event) => {
                                      // The toggle, not the closing menu, gets the focus back.
                                      event.currentTarget.parentElement?.parentElement
                                        ?.querySelector<HTMLElement>(
                                          '.row-menu-toggle',
                                        )
                                        ?.focus();
                                      setOpenMenu('');
                                      openEdit(row);
                                    }}
                                  >
                                    Bearbeiten
                                  </button>
                                  <button
                                    type="button"
                                    className="tertiary-action"
                                    disabled={busy || deleteUnconfirmed}
                                    aria-label={`Kontakt löschen: ${row.name}`}
                                    onClick={(event) => {
                                      const toggle = event.currentTarget
                                        .closest('.contact-cell-menu')
                                        ?.querySelector<HTMLElement>(
                                          '.row-menu-toggle',
                                        );
                                      askRemove(
                                        row,
                                        toggle ?? event.currentTarget,
                                      );
                                    }}
                                  >
                                    Löschen
                                  </button>
                                </>
                              )}
                            </span>
                          )}
                        </span>
                      </div>
                      {shown && (
                        <>
                          {editedSearchRecord && (
                            <p role="status">
                              Der geänderte Kontakt bleibt bis zum Schließen
                              geöffnet. Die Trefferliste wird nach dem Schließen
                              aktualisiert.
                            </p>
                          )}
                          <ContactDetails
                            contact={row}
                            csrfToken={csrfToken}
                            onConfirmed={(confirmed) => {
                              adoptContact(confirmed);
                              if (appliedSearch.current) {
                                editedSearchId.current = confirmed.id;
                                setEditedSearchRecord(true);
                              }
                            }}
                            editorEpoch={editorEpoch}
                            inlineVisible={!open}
                            onDirtyChange={(dirty) => {
                              inlineDirty.current = dirty;
                            }}
                            onEdit={() => openEdit(row)}
                            onRemove={
                              deleteUnconfirmed
                                ? undefined
                                : (trigger) => askRemove(row, trigger)
                            }
                            onClose={() => closeDetail(row.id)}
                          />
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {!loadFailed && rows.length > 0 && (
            <div className="contacts-result-toolbar">
              <p className="contacts-result-count" aria-live="polite">
                {visible.length} {visible.length === 1 ? 'Kontakt' : 'Kontakte'}
              </p>
              <a
                className="contacts-export"
                href="/api/v1/contacts/export.csv"
                download="contacts.csv"
              >
                Kontakte als CSV exportieren
              </a>
            </div>
          )}
        </div>
      </div>
      <Snackbar message={message} />
      {reloadFailed && (
        <div className="reload-warning">
          <p role="status">{reloadFailureMessage}</p>
          <button
            type="button"
            className="tertiary-action"
            disabled={busy}
            onClick={() => void retryList()}
          >
            Kontakte erneut laden
          </button>
        </div>
      )}
      {!reloadFailed && (loadFailed || deleteUnconfirmed) && (
        <button
          type="button"
          className="tertiary-action"
          disabled={busy}
          onClick={() => void retryList()}
        >
          Kontakte erneut laden
        </button>
      )}
      {confirming && (
        <PositionRemoveDialog
          position={confirming.name}
          heading="Kontakt löschen?"
          confirmLabel="Löschen"
          busy={busy}
          message={`„${confirming.name}“ wird aus den Kontakten entfernt. Bestehende Zuordnungen bleiben erhalten.`}
          onConfirm={() => void removeContact()}
          onCancel={closeRemove}
        />
      )}
      {open && (
        <ContactDialog
          csrfToken={csrfToken}
          contact={editing}
          onBusyChange={setBusy}
          onClose={closeDialog}
          onSaved={savedContact}
        />
      )}
    </section>
  );
}
