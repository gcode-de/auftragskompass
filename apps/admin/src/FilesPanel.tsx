import { keepLastState, readLastState } from './last-state.js';
import { LoadingNote } from './LoadingNote.js';
import { useEffect, useRef, useState } from 'react';
import { useAutoRefresh } from './auto-refresh.js';
import { documentStanding } from './document-standing.js';
import { localDay } from './Tasks.js';
import {
  QuickAcceptanceDialog,
  QuickPaymentDialog,
} from './DocumentQuickActions.js';
import { PaymentReminderDialog } from './PaymentReminderDialog.js';
import { PaymentCancelDialog } from './PaymentCancelDialog.js';
import { statusChangeMessage } from './event-documents-support.js';
import { Snackbar } from './Snackbar.js';
import { actionHref, isOpenClaim, ReceivablesWork } from './ReceivablesWork.js';
import {
  eventTargetHref,
  filesPage,
  filesRequest,
  updateUrlSearch,
  useUrlSearch,
} from './url-state.js';

// H035: the Dateien page lists the existing business documents. It shows only
// what the document list actually knows; uploaded files live in the separate
// library region below (BKP020.1).
export const fileKinds = [
  ['', 'Alle Arten'],
  ['offer', 'Angebot'],
  ['order_confirmation', 'Auftragsbestätigung'],
  ['deposit_invoice', 'Anzahlungsrechnung'],
  ['invoice', 'Rechnung'],
  ['correction', 'Rechnungskorrektur'],
] as const;
export const fileStates = [
  ['', 'Alle Zustände'],
  ['draft', 'Entwurf'],
  ['final', 'Finalisiert'],
  ['withdrawn', 'Zurückgezogen'],
] as const;
// BKP019.e: the derived payment state of a claim, labelled like the event file.
// "Überfällig" is deliberately its own axis (a date comparison), never merged
// into the payment state.
export const filePayments = [
  ['', 'Alle Zahlungsstände'],
  // QW4: every claim with money still owed - "Offen" and "Teilweise bezahlt".
  ['open', 'Noch offen'],
  ['none', 'Offen'],
  ['partial', 'Teilweise bezahlt'],
  ['paid', 'Bezahlt'],
] as const;
// The tri-state of the late filter. Absent means "every document", so the third
// value is a real filter and not a synonym for leaving the field empty.
export const fileOverdueOptions = [
  ['', 'Alle Fälligkeiten'],
  ['true', 'Nur überfällig'],
  ['false', 'Nicht überfällig'],
] as const;
// The label maps are only for display. Validation uses the explicit enum lists
// below, so a row claiming `constructor` or `toString` is rejected instead of
// matching an inherited object key.
export const kindLabels = Object.fromEntries(
    fileKinds.filter(([value]) => value),
  ) as Record<string, string>,
  stateLabels = Object.fromEntries(
    fileStates.filter(([value]) => value),
  ) as Record<string, string>;
const kindList: readonly string[] = fileKinds
    .map(([value]) => value)
    .filter(Boolean),
  stateList: readonly string[] = fileStates
    .map(([value]) => value)
    .filter(Boolean),
  paymentList: readonly string[] = filePayments
    .map(([value]) => value)
    .filter(Boolean);
// A row answers one of the three derived states; `open` is a filter only.
const rowPaymentStates: readonly string[] = ['none', 'partial', 'paid'];
function knownKind(value: unknown): value is string {
  return typeof value === 'string' && kindList.includes(value);
}
function knownState(value: unknown): value is string {
  return typeof value === 'string' && stateList.includes(value);
}
export const pageSize = 25;
// The URL namespace stays the deep-link contract. The four additive keys are
// validated here rather than in `url-state.ts`, because that module owns the
// established `df_*` set and an invalid value must never reach the server.
const dfKeys = [
  'df_kind',
  'df_state',
  'df_from',
  'df_to',
  'df_due_from',
  'df_due_to',
  'df_overdue',
  'df_payment',
  'df_q',
  'df_scope',
  'df_page',
];
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
// A visible control must show exactly what the request uses, so a day the API
// would refuse (31 February, month 13) is dropped instead of displayed.
function validDay(value: string | null): string {
  if (!value || !dayPattern.test(value)) return '';
  const [year, month, day] = value.split('-').map(Number) as [
    number,
    number,
    number,
  ];
  const probe = new Date(Date.UTC(year, month - 1, day));
  return probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
    ? value
    : '';
}
// The list carries exact minor units. Dividing by 100 first would round the
// largest safe value by one cent, so the euro and cent parts are split as
// integers and only the thousands separator is added.
export function exactMinorUnits(minor: number): string | null {
  if (!Number.isSafeInteger(minor) || minor < 0) return null;
  const padded = String(minor).padStart(3, '0'),
    euros = padded.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return euros + ',' + padded.slice(-2);
}

export type FileRow = {
  id: string;
  kind: string;
  eventId: string | null;
  number: string | null;
  state: string;
  issuedAt: string;
  issuedDate: string;
  eventName: string | null;
  // DOCS-01: Bookitup's list names the customer and the event type. An older
  // answer without them shows no customer and the bare event name.
  contactName?: string | null;
  contactId?: string | null;
  eventTypeName?: string | null;
  // UI-BKP-05: display-only facts for the event pill and the deadline badge.
  // An older answer without them reads as "no status, no deadline".
  eventStatus?: string | null;
  offerStatus?: string | null;
  mailSentAt?: string | null;
  validUntil?: string | null;
  offerExpired?: boolean;
  /** Names the state a status change was decided on. */
  version?: number;
  /** DOC-QUICK-01: a confirmation or invoice already follows this one. */
  hasFollowUp?: boolean;
  grossMinor: number;
  pdfAvailable: boolean;
  // BKP019.e: the derived payment facts of the index. `null` is the honest value
  // for a row that is no claim - never a derived zero and never "offen".
  dueDate: string | null;
  paymentState: string | null;
  openMinor: number | null;
  overdue: boolean | null;
};
type Receivables = {
  count: number;
  openMinor: number;
  overdueCount: number;
  overdueMinor: number;
};
function validReceivables(value: unknown): Receivables | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  return ['count', 'openMinor', 'overdueCount', 'overdueMinor'].every(
    (key) =>
      typeof row[key] === 'number' &&
      Number.isSafeInteger(row[key]) &&
      (row[key] as number) >= 0,
  )
    ? (row as Receivables)
    : null;
}
type FileFilters = {
  q: string;
  kind: string;
  state: string;
  from: string;
  to: string;
  dueFrom: string;
  dueTo: string;
  overdue: string;
  payment: string;
};
const emptyFilters: FileFilters = {
  q: '',
  kind: '',
  state: '',
  from: '',
  to: '',
  dueFrom: '',
  dueTo: '',
  overdue: '',
  payment: '',
};
// The one field-to-deep-link map: the column and the sheet write the same keys,
// so no control can invent a name the reader does not know.
const filterKeys: Record<keyof FileFilters, string> = {
  q: 'df_q',
  kind: 'df_kind',
  state: 'df_state',
  from: 'df_from',
  to: 'df_to',
  dueFrom: 'df_due_from',
  dueTo: 'df_due_to',
  overdue: 'df_overdue',
  payment: 'df_payment',
};
// One reader for the whole page: the form controls and the request are built from
// the same validated values, so the panel can never send a filter it does not
// show.
function readFilters(search: string): FileFilters {
  const source = new URLSearchParams(search),
    payment = source.get('df_payment') ?? '',
    overdue = source.get('df_overdue') ?? '',
    q = source.get('df_q') ?? '';
  return {
    q: q.length <= 100 && q.trim() ? q : '',
    kind: source.get('df_kind') ?? '',
    state: source.get('df_state') ?? '',
    from: validDay(source.get('df_from')),
    to: validDay(source.get('df_to')),
    dueFrom: validDay(source.get('df_due_from')),
    dueTo: validDay(source.get('df_due_to')),
    overdue: overdue === 'true' || overdue === 'false' ? overdue : '',
    payment: paymentList.includes(payment) ? payment : '',
  };
}
// UI-01: the compact access names how many criteria are applied. The applied URL
// is counted, never the sheet's draft, so the number always matches the request.
export function activeFileCriteria(filters: FileFilters): number {
  return Object.values(filters).filter(Boolean).length;
}
// The quiet group carries the payment and due axes. It starts folded unless one
// of them is applied, so the first viewport stays a list with four choices.
function hasDueFilters(filters: FileFilters): boolean {
  return Boolean(
    filters.dueFrom || filters.dueTo || filters.overdue || filters.payment,
  );
}
// The additive filters are appended to the established request, in the order the
// API documents them. An unset filter adds no parameter at all.
function filterExtras(filters: FileFilters): string {
  const params = new URLSearchParams();
  if (filters.q.trim()) params.set('q', filters.q.trim());
  if (filters.dueFrom) params.set('due_from', filters.dueFrom);
  if (filters.dueTo) params.set('due_to', filters.dueTo);
  if (filters.overdue) params.set('overdue', filters.overdue);
  if (filters.payment) params.set('payment', filters.payment);
  const query = params.toString();
  return query ? '&' + query : '';
}
// DOC-CURRENT-01: the overview opens with what still waits for something;
// `df_scope=all` is the one way to say otherwise.
const showsAll = (search: string) =>
  new URLSearchParams(search).get('df_scope') === 'all';
function listRequest(search: string, size: number, current: boolean): string {
  return (
    filesRequest(search, size) +
    filterExtras(readFilters(search)) +
    (current ? '&current=true' : '')
  );
}
function documentFilterKey(search: string) {
  const params = new URLSearchParams(search);
  return [...params.entries()]
    .filter(([key]) => key.startsWith('df_'))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => key + '=' + value)
    .join('&');
}
// UI-01: the sheet commits its whole draft in one write. Building the nine keys
// here keeps the one completion a single history entry.
function draftValues(filters: FileFilters): Record<string, string> {
  const values: Record<string, string> = {};
  for (const field of Object.keys(filterKeys) as (keyof FileFilters)[])
    values[filterKeys[field]] = filters[field];
  return values;
}
// UI-01: the measured breakpoint. The shell keeps 18rem of sidebar and the page
// 2.5/1.75rem of padding, so 1024 px leave 638 px for the section content; a
// 192 px context column plus the table's 40rem would need 848 px there. Only at
// 1280 px do the column (192 px), the gap (16 px) and the compacted table
// (measured 684 px) share one row without the body or the table scrolling.
export const wideFileFilters = '(min-width: 1280px)';
function useWideFileFilters() {
  const [wide, setWide] = useState(
    () =>
      typeof window.matchMedia !== 'function' ||
      window.matchMedia(wideFileFilters).matches,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const viewport = window.matchMedia(wideFileFilters);
    const changed = () => setWide(viewport.matches);
    viewport.addEventListener('change', changed);
    return () => viewport.removeEventListener('change', changed);
  }, []);
  return wide;
}
const loadFailure = 'Dateien konnten nicht geladen werden.';
const emptyText = 'Keine Dokumente für diese Filter.';

export function validRows(reply: unknown): FileRow[] | null {
  if (!Array.isArray(reply)) return null;
  const rows: FileRow[] = [];
  for (const entry of reply as Partial<FileRow>[]) {
    // Every field is narrowed before it is used, so one off-shape row rejects
    // the answer as a whole instead of throwing halfway through the table.
    if (
      !entry ||
      typeof entry.id !== 'string' ||
      !knownKind(entry.kind) ||
      !knownState(entry.state) ||
      typeof entry.issuedDate !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(entry.issuedDate) ||
      typeof entry.grossMinor !== 'number' ||
      !Number.isSafeInteger(entry.grossMinor) ||
      entry.grossMinor < 0 ||
      typeof entry.pdfAvailable !== 'boolean' ||
      // A missing payment fact is not "nothing is open": the answer is refused
      // instead of being displayed as an invented state.
      (entry.dueDate !== null && !dayPattern.test(String(entry.dueDate))) ||
      (entry.paymentState !== null &&
        !rowPaymentStates.includes(String(entry.paymentState))) ||
      (entry.openMinor !== null &&
        (typeof entry.openMinor !== 'number' ||
          !Number.isSafeInteger(entry.openMinor) ||
          entry.openMinor < 0)) ||
      (entry.overdue !== null && typeof entry.overdue !== 'boolean') ||
      (entry.eventStatus != null && typeof entry.eventStatus !== 'string') ||
      (entry.validUntil != null &&
        !dayPattern.test(String(entry.validUntil))) ||
      (entry.offerExpired !== undefined &&
        typeof entry.offerExpired !== 'boolean')
    )
      return null;
    rows.push(entry as FileRow);
  }
  return rows;
}

export function dateText(day: string) {
  const [year, month, date] = day.split('-');
  return `${date}.${month}.${year}`;
}

// DESIGN-109: the documents of one month form a card, like the events do.
export function monthGroups<Row extends { issuedDate: string }>(rows: Row[]) {
  const groups: { month: string; rows: Row[] }[] = [];
  for (const row of rows) {
    const month = row.issuedDate.slice(0, 7),
      last = groups.at(-1);
    if (last?.month === month) last.rows.push(row);
    else groups.push({ month, rows: [row] });
  }
  return groups;
}
const monthName = new Intl.DateTimeFormat('de-DE', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const weekday = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  timeZone: 'UTC',
});
const utcDay = (day: string) => new Date(day + 'T00:00:00Z');
// The ranges the books are asked for most often; any other day pair stays
// possible below them.
export function dateRanges(today: string): [string, string, string][] {
  const [year, month] = today.split('-').map(Number) as [number, number];
  const day = (y: number, m: number, d: number) =>
    new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
  return [
    ['Dieser Monat', day(year, month - 1, 1), day(year, month, 0)],
    ['Letzter Monat', day(year, month - 2, 1), day(year, month - 1, 0)],
    ['Dieses Jahr', day(year, 0, 1), day(year, 11, 31)],
  ];
}

// UI-BKP-05: Bookitup's deadline badge - grey while running, green once the
// offer is accepted or the claim paid, red when it lapsed or is overdue.
function deadline(
  row: FileRow,
): { text: string; day: string; tone: string } | null {
  if (row.kind === 'offer' && row.validUntil)
    return {
      text: 'Gültig bis',
      day: row.validUntil,
      tone:
        row.offerStatus === 'accepted'
          ? 'ok'
          : row.offerExpired
            ? 'late'
            : 'open',
    };
  if (row.dueDate)
    return {
      // The state already says "Überfällig"; the day only says since when.
      text: row.overdue ? 'Seit' : 'Fällig',
      day: row.dueDate,
      tone: row.paymentState === 'paid' ? 'ok' : row.overdue ? 'late' : 'open',
    };
  return null;
}
/** Why a settled-looking document is still listed as current. */
function missingStep(row: FileRow): string {
  if (row.state !== 'final') return '';
  if (row.kind === 'order_confirmation') return 'Rechnung fehlt';
  return row.kind === 'offer' && row.offerStatus === 'accepted'
    ? 'Bestätigung fehlt'
    : '';
}
export function FilesPanel({
  active = true,
  revision = 0,
  documentsOnly = false,
  csrfToken = '',
}: {
  active?: boolean;
  revision?: number;
  documentsOnly?: boolean;
  csrfToken?: string;
} = {}) {
  // DOC-QUICK-01: the step taken from a row menu.
  const [quick, setQuick] = useState<{
    kind: 'payment' | 'acceptance' | 'cancel' | 'reminder';
    row: FileRow;
  } | null>(null);
  const [notice, setNotice] = useState('');
  const quickTrigger = useRef<HTMLElement | null>(null),
    marking = useRef(false);
  const [workRows, setWorkRows] = useState<FileRow[] | null>(null);
  const workFilters = useRef('');
  const requestFor = (search: string) =>
    listRequest(search, pageSize, documentsOnly && !showsAll(search));
  const sequence = useRef(0),
    // LASTSTATE-01: the list this page opened with last time on this device.
    [last] = useState(() =>
      readLastState<{ rows: FileRow[] }>(
        'files:' + requestFor(window.location.search),
        (value) => validRows(value?.rows) !== null,
      ),
    ),
    [since, setSince] = useState(last?.at ?? null),
    [rows, setRows] = useState<FileRow[]>(
      last?.value.rows.slice(0, pageSize) ?? [],
    ),
    [loading, setLoading] = useState(true),
    [failed, setFailed] = useState(false),
    [hasNext, setHasNext] = useState((last?.value.rows.length ?? 0) > pageSize),
    // QW4: the sum of what is still owed; `null` hides it (not loaded/failed).
    [receivables, setReceivables] = useState<Receivables | null>(null),
    [filters, setFilters] = useState<FileFilters>(() =>
      readFilters(window.location.search),
    );
  // UI-01: the filters live in a context column on wide screens and in one modal
  // sheet behind a compact access below that. `null` means no sheet is open; the
  // sheet's copy is taken from the applied URL on open.
  const wide = useWideFileFilters(),
    drawer = useRef<HTMLDialogElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    firstField = useRef<HTMLButtonElement>(null),
    [open, setOpen] = useState(false),
    [draft, setDraft] = useState<FileFilters | null>(null),
    // The quiet group stays folded unless it is in use; it is opened by a
    // payment filter and never force-closed by an unrelated change.
    [dueOpen, setDueOpen] = useState(() =>
      hasDueFilters(readFilters(window.location.search)),
    ),
    dueApplied = hasDueFilters(filters);
  // The whole page follows the URL, so every filter, page and browser-back
  // step re-reads exactly one source of truth.
  const search = useUrlSearch(),
    { page } = filesPage(search, pageSize),
    criteria = activeFileCriteria(filters),
    current = documentsOnly && !showsAll(search);
  useEffect(() => {
    if (active && workRows && workFilters.current !== documentFilterKey(search))
      setWorkRows(null);
  }, [active, workRows, search]);
  async function load() {
    const current = ++sequence.current;
    setLoading(true);
    try {
      // One extra row only decides whether a next page exists; it is never
      // counted as a total and never displayed.
      void loadReceivables(current);
      const request = requestFor(window.location.search);
      const reply = await fetch(request);
      if (!reply.ok) throw Error('load');
      const parsed = validRows(await reply.json());
      if (!parsed) throw Error('shape');
      if (current !== sequence.current) return;
      setRows(parsed.slice(0, pageSize));
      setSince(null);
      if (!filesPage(window.location.search, pageSize).page)
        keepLastState('files:' + request, { rows: parsed });
      setHasNext(parsed.length > pageSize);
      setFailed(false);
    } catch {
      // Last good rows stay visible; only the honest failure is added.
      if (current === sequence.current) setFailed(true);
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }
  // The menu closes itself only on a press outside of it.
  function leaveMenu(button: HTMLElement, rowId: string) {
    button.closest<HTMLElement>('[popover]')?.hidePopover?.();
    quickTrigger.current = document.querySelector<HTMLElement>(
      `[popovertarget="file-menu-${rowId}"]`,
    );
  }
  function closeQuick() {
    setQuick(null);
    quickTrigger.current?.focus();
  }
  /** A change without a question; the list and the message tell the result. */
  async function change(
    row: FileRow,
    path: 'offer-status' | 'reactivate',
    body: { status?: 'sent' },
    done: string,
  ) {
    if (marking.current) return;
    marking.current = true;
    setNotice('');
    try {
      const reply = await fetch('/api/v1/documents/' + row.id + '/' + path, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ ...body, version: row.version }),
      });
      const failure = reply.ok
        ? null
        : ((await reply.json()) as { error?: string });
      setNotice(
        failure
          ? statusChangeMessage(failure.error ?? '')
          : done + ': ' + rowName(row),
      );
    } catch {
      setNotice('Keine Antwort vom Server. Bitte den Stand prüfen.');
    } finally {
      marking.current = false;
      void load();
    }
  }
  // The next step of a document leads its menu; reading comes after.
  function nextSteps(row: FileRow) {
    if (!csrfToken || row.state !== 'final') return null;
    const inEvent = row.eventId && uuidPattern.test(row.eventId);
    const step = (action: string, label: string) =>
      inEvent && (
        <a href={actionHref(search, row.eventId!, row.id, action, false)}>
          {label}
        </a>
      );
    const undecided =
      row.kind === 'offer' &&
      (!row.offerStatus || row.offerStatus === 'sent') &&
      Number.isSafeInteger(row.version);
    return (
      <>
        {isOpenClaim(row) && (
          <button
            type="button"
            onClick={(event) => {
              leaveMenu(event.currentTarget, row.id);
              setNotice('');
              setQuick({ kind: 'payment', row });
            }}
          >
            Als bezahlt markieren
          </button>
        )}
        {isOpenClaim(row) && row.overdue && row.pdfAvailable && (
          <button
            type="button"
            onClick={(event) => {
              leaveMenu(event.currentTarget, row.id);
              setNotice('');
              setQuick({ kind: 'reminder', row });
            }}
          >
            Zahlungserinnerung senden
          </button>
        )}
        {undecided && (
          <button
            type="button"
            onClick={(event) => {
              leaveMenu(event.currentTarget, row.id);
              setNotice('');
              setQuick({ kind: 'acceptance', row });
            }}
          >
            Als angenommen markieren
          </button>
        )}
        {undecided && !row.offerStatus && (
          <button
            type="button"
            onClick={(event) => {
              leaveMenu(event.currentTarget, row.id);
              quickTrigger.current?.focus();
              void change(
                row,
                'offer-status',
                { status: 'sent' },
                'Als versendet markiert',
              );
            }}
          >
            Als versendet markieren
          </button>
        )}
        {row.kind === 'offer' &&
          row.offerStatus === 'withdrawn' &&
          Number.isSafeInteger(row.version) && (
            <button
              type="button"
              onClick={(event) => {
                leaveMenu(event.currentTarget, row.id);
                quickTrigger.current?.focus();
                void change(row, 'reactivate', {}, 'Wieder aktiviert');
              }}
            >
              Wieder aktivieren
            </button>
          )}
        {row.hasFollowUp === false &&
          row.kind === 'offer' &&
          row.offerStatus === 'accepted' &&
          step('confirmation', 'Auftragsbestätigung erstellen')}
        {row.hasFollowUp === false &&
          ((row.kind === 'offer' && row.offerStatus === 'accepted') ||
            row.kind === 'order_confirmation') &&
          step('invoice', 'Rechnung erstellen')}
        {row.pdfAvailable &&
          row.offerStatus !== 'withdrawn' &&
          step('delivery', 'Per Mail bereitstellen')}
        {(row.paymentState === 'partial' || row.paymentState === 'paid') && (
          <button
            type="button"
            onClick={(event) => {
              leaveMenu(event.currentTarget, row.id);
              setNotice('');
              setQuick({ kind: 'cancel', row });
            }}
          >
            Zahlung stornieren
          </button>
        )}
      </>
    );
  }
  async function loadReceivables(current: number) {
    try {
      const reply = await fetch('/api/v1/documents/receivables');
      const value: unknown = reply.ok ? await reply.json() : null;
      if (current !== sequence.current) return;
      setReceivables(validReceivables(value));
    } catch {
      if (current === sequence.current) setReceivables(null);
    }
  }
  // Only load while this page is the visible area. The panel stays mounted, so
  // the filters and rows survive a trip into an event and back.
  useEffect(() => {
    if (!active) return;
    setFilters(readFilters(search));
    void load();
    // A hidden page is never re-fetched; coming back re-reads the current URL,
    // and the sequence guard discards a late answer from an older combination.
  }, [active, search, page, revision]);
  // A deep link or an applied payment filter is a reason to unfold the quiet
  // group; closing it by hand stays closed until the next applied change.
  useEffect(() => {
    if (dueApplied) setDueOpen(true);
  }, [dueApplied]);
  useEffect(() => {
    if (!open || wide) return;
    const sheet = drawer.current;
    if (!sheet) return;
    if (!sheet.open) sheet.showModal();
    firstField.current?.focus({ preventScroll: true });
  }, [open, wide]);
  useEffect(() => {
    if (wide) {
      setOpen(false);
      setDraft(null);
    }
  }, [wide]);
  useAutoRefresh(
    () => {
      if (active) void load();
    },
    () => loading,
  );
  useEffect(() => {
    return () => {
      ++sequence.current;
    };
  }, []);
  function apply(changes: Record<string, string>) {
    // A filter change always returns to the first page in one history entry and
    // never touches the global search parameters.
    updateUrlSearch({ ...changes, df_page: '' }, undefined, dfKeys);
  }
  function applyFilters(changes: Partial<FileFilters>) {
    // Keep controlled inputs in step with keystrokes. The URL listener
    // also updates filters, but that effect runs after React paints.
    setFilters({ ...filters, ...changes });
    apply(
      Object.fromEntries(
        (Object.keys(changes) as (keyof FileFilters)[]).map((field) => [
          filterKeys[field],
          changes[field]!,
        ]),
      ),
    );
  }
  function claimViews(sums: Receivables) {
    return [
      {
        label: 'Offen',
        minor: sums.openMinor,
        count: sums.count,
        overdue: '',
        on: filters.payment === 'open' && !filters.overdue,
      },
      {
        label: 'Überfällig',
        minor: sums.overdueMinor,
        count: sums.overdueCount,
        overdue: 'true',
        on: filters.payment === 'open' && filters.overdue === 'true',
      },
    ].filter((claim) => claim.count > 0);
  }
  function showAll(all: boolean) {
    apply({ df_scope: all ? 'all' : '' });
  }
  function goToPage(next: number) {
    updateUrlSearch({ df_page: next > 0 ? String(next) : '' });
  }
  function reset() {
    setFilters(emptyFilters);
    updateUrlSearch({
      df_kind: '',
      df_state: '',
      df_from: '',
      df_to: '',
      df_due_from: '',
      df_due_to: '',
      df_overdue: '',
      df_payment: '',
      df_q: '',
      df_page: '',
    });
  }
  function openFilters() {
    // The sheet starts from what is applied, never from an abandoned draft.
    setDraft(readFilters(window.location.search));
    setOpen(true);
  }
  function closeFilters() {
    drawer.current?.close();
    setOpen(false);
    // Cancel is a real cancel: the sheet's copy dies with the sheet.
    setDraft(null);
    trigger.current?.focus({ preventScroll: true });
  }
  function eventHref(id: string | null) {
    return id && uuidPattern.test(id) ? eventTargetHref(search, id) : null;
  }
  function rowName(row: FileRow) {
    const kind = kindLabels[row.kind];
    if (row.number) return kind + ' ' + row.number;
    // Without a number the real state names the row; a withdrawn document is
    // not a draft just because the number is missing.
    return kind + ' · ' + stateLabels[row.state];
  }
  // DESIGN-109: the search never waits behind the filter sheet; it applies
  // with every keystroke at any width.
  const searchField = (
    <fieldset className="files-filter-group files-search">
      <label>
        Dokumente durchsuchen
        <input
          type="search"
          aria-label="Dokumente durchsuchen"
          placeholder="Nummer oder Kunde"
          maxLength={100}
          value={filters.q}
          onChange={(event) => applyFilters({ q: event.target.value })}
        />
      </label>
    </fieldset>
  );
  // The same form in both frames, with opposite writing rules: the column
  // applies every choice immediately (the URL is its state), the sheet keeps one
  // draft until „Ergebnisse anzeigen“.
  function filterPanel(mobile: boolean) {
    const drafting = mobile && draft !== null,
      values = (drafting && draft) || filters;
    function choose(changes: Partial<FileFilters>) {
      if (drafting) setDraft({ ...values, ...changes });
      else applyFilters(changes);
    }
    function chooseOne(field: keyof FileFilters, value: string) {
      choose({ [field]: value });
    }
    const ranges = dateRanges(localDay(new Date())),
      ownRange =
        Boolean(values.from || values.to) &&
        !ranges.some(
          ([, from, to]) => values.from === from && values.to === to,
        );
    return (
      <form
        className="files-filter-form"
        key={mobile ? 'files-filter-draft' : 'files-filter-applied'}
        onSubmit={(event) => {
          event.preventDefault();
          // BKP007 pattern: the sheet commits its whole draft in one write, one
          // history entry and one reload; then the same close path as cancel.
          if (!drafting) return;
          apply(draftValues(values));
          closeFilters();
        }}
      >
        {!mobile && searchField}
        {/* UI-BKP-05: Bookitup's single choice as list rows, the chosen one
            tinted with its marker - the same rows as the event status. */}
        <fieldset className="files-filter-group files-kind-choices">
          <legend>Dokumentart</legend>
          {fileKinds.map(([value, label], index) => (
            <button
              key={value}
              ref={mobile && index === 0 ? firstField : undefined}
              type="button"
              className="frame-view"
              aria-pressed={values.kind === value}
              onClick={() => chooseOne('kind', value)}
            >
              {label}
            </button>
          ))}
        </fieldset>
        <fieldset className="files-filter-group">
          <legend>Datumsbereich</legend>
          <div className="files-ranges">
            {ranges.map(([label, from, to]) => {
              const on = values.from === from && values.to === to;
              return (
                <button
                  key={label}
                  type="button"
                  className="frame-chip"
                  aria-pressed={on}
                  onClick={() =>
                    choose(on ? { from: '', to: '' } : { from, to })
                  }
                >
                  {label}
                </button>
              );
            })}
          </div>
          <details className="files-own-range" open={ownRange || undefined}>
            <summary>Eigener Zeitraum</summary>
            <label>
              Von
              <input
                type="date"
                value={values.from}
                onChange={(event) => chooseOne('from', event.target.value)}
              />
            </label>
            <label>
              Bis
              <input
                type="date"
                value={values.to}
                onChange={(event) => chooseOne('to', event.target.value)}
              />
            </label>
          </details>
        </fieldset>
        {/* UI-BKP-05: the state as one segmented switch. */}
        <fieldset className="files-filter-group">
          <legend>Status</legend>
          <div className="files-segments">
            {fileStates.map(([value, label]) => (
              <button
                key={value}
                type="button"
                className="tertiary-action"
                aria-pressed={values.state === value}
                onClick={() => chooseOne('state', value)}
              >
                {value ? label : 'Alle'}
              </button>
            ))}
          </div>
        </fieldset>
        {/* The quiet subgroup: same four axes, folded away until one is used. */}
        <details
          className="files-filter-group files-filter-quiet"
          open={mobile || dueOpen}
          onToggle={
            mobile ? undefined : (event) => setDueOpen(event.currentTarget.open)
          }
        >
          <summary>Zahlung und Frist</summary>
          <label>
            Fällig von
            <input
              type="date"
              value={values.dueFrom}
              onChange={(event) => chooseOne('dueFrom', event.target.value)}
            />
          </label>
          <label>
            Fällig bis
            <input
              type="date"
              value={values.dueTo}
              onChange={(event) => chooseOne('dueTo', event.target.value)}
            />
          </label>
          <label>
            Überfällig
            <select
              value={values.overdue}
              onChange={(event) => chooseOne('overdue', event.target.value)}
            >
              {fileOverdueOptions.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Zahlungsstand
            <select
              value={values.payment}
              onChange={(event) => chooseOne('payment', event.target.value)}
            >
              {filePayments.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </details>
        <div className="files-filter-actions">
          {mobile ? (
            <>
              <button className="secondary-action">Ergebnisse anzeigen</button>
              <button
                type="button"
                className="tertiary-action"
                onClick={closeFilters}
              >
                Abbrechen
              </button>
            </>
          ) : null}
          {/* A way back only while there is something to go back from. */}
          {activeFileCriteria(values) > 0 && (
            <button
              type="button"
              className="tertiary-action"
              // In the sheet the reset clears the draft only; the applied
              // filter changes when the operator completes the draft.
              onClick={() => {
                if (drafting) setDraft({ ...emptyFilters, q: values.q });
                else reset();
              }}
            >
              Filter zurücksetzen
            </button>
          )}
        </div>
      </form>
    );
  }
  return (
    <section
      id="files"
      className={
        documentsOnly ? 'files-panel documents-workspace' : 'files-panel'
      }
      data-frame={documentsOnly ? '' : undefined}
      aria-label={documentsOnly ? 'Dokumente' : 'Dateien'}
    >
      {!documentsOnly && (
        <p className="files-subtitle">
          Geschäftsdokumente aus Angeboten und Rechnungen. Hochgeladene Dateien
          stehen in der Dateibibliothek darunter.
        </p>
      )}
      <div className="files-layout">
        {wide ? (
          <aside
            className="files-context files-filters"
            aria-label={documentsOnly ? 'Dokumentfilter' : 'Dateifilter'}
          >
            {documentsOnly && (
              <span className="context-title" aria-hidden="true">
                Dokumente
              </span>
            )}
            {filterPanel(false)}
          </aside>
        ) : (
          <>
            {/* The narrow frame shows the list first; the whole filter set lives
                behind this one access, with its applied criteria count. */}
            <div className="files-filter-access">
              {searchField}
              <button
                ref={trigger}
                type="button"
                className="secondary-action files-filter-trigger"
                aria-haspopup="dialog"
                aria-expanded={open}
                aria-controls="file-filter-panel"
                aria-label={
                  criteria > 0
                    ? `Filter, ${criteria} aktive Kriterien`
                    : 'Filter'
                }
                onClick={() => openFilters()}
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
                  <path d="M4 5h16l-6 7v6l-4 2v-8Z" />
                </svg>
                Filter
                {criteria > 0 && (
                  <>
                    {' '}
                    <span
                      className="event-count"
                      data-testid="file-filter-count"
                    >
                      {criteria}
                    </span>
                  </>
                )}
              </button>
              {criteria > 0 && (
                <button
                  type="button"
                  className="tertiary-action"
                  onClick={reset}
                >
                  Zurücksetzen
                </button>
              )}
            </div>
            <dialog
              id="file-filter-panel"
              className="event-filter-drawer files-filter-drawer"
              aria-label={documentsOnly ? 'Dokumentfilter' : 'Dateifilter'}
              ref={drawer}
              onCancel={(event) => {
                event.preventDefault();
                closeFilters();
              }}
              onClose={() => {
                setOpen(false);
                setDraft(null);
                trigger.current?.focus({ preventScroll: true });
              }}
            >
              {open && (
                <>
                  <div className="event-filter-drawer-head">
                    <h2>Filter</h2>
                    <button
                      type="button"
                      className="icon-action tier-quiet-icon"
                      aria-label="Filter schließen"
                      title="Filter schließen"
                      onClick={closeFilters}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        aria-hidden="true"
                      >
                        <path d="M6 6l12 12M18 6 6 18" />
                      </svg>
                    </button>
                  </div>
                  {filterPanel(true)}
                </>
              )}
            </dialog>
          </>
        )}
        {workRows && (
          <ReceivablesWork
            initialRows={workRows}
            csrfToken={csrfToken}
            active={active}
            search={search}
            listUrl={listRequest(search, pageSize, false)}
            onClose={() => {
              setWorkRows(null);
              void load();
            }}
          />
        )}
        <div className="files-results" hidden={!!workRows}>
          {documentsOnly && (
            <div className="files-scope">
              <div
                className="files-scope-choice"
                role="group"
                aria-label="Umfang"
              >
                {[['Aktuell', false] as const, ['Alle', true] as const].map(
                  ([label, all]) => (
                    <button
                      key={label}
                      type="button"
                      className="frame-chip"
                      aria-pressed={all !== current}
                      onClick={() => showAll(all)}
                    >
                      {label}
                    </button>
                  ),
                )}
              </div>
              <p>
                {current
                  ? 'Alles, was noch auf einen Schritt wartet'
                  : 'Alle Dokumente, auch erledigte'}
              </p>
            </div>
          )}
          {receivables && (
            <div
              className="files-receivables"
              role="group"
              aria-label="Offene Posten"
            >
              {receivables.count ? (
                claimViews(receivables).map((claim) => (
                  <button
                    key={claim.label}
                    type="button"
                    className="files-claims"
                    data-tone={claim.overdue ? 'late' : undefined}
                    aria-pressed={claim.on}
                    onClick={() =>
                      applyFilters(
                        claim.on
                          ? { payment: '', overdue: '' }
                          : { payment: 'open', overdue: claim.overdue },
                      )
                    }
                  >
                    <span>{claim.label}</span>{' '}
                    <strong>{exactMinorUnits(claim.minor)} €</strong>{' '}
                    <span>
                      {claim.count}{' '}
                      {claim.count === 1 ? 'Rechnung' : 'Rechnungen'}
                    </span>
                  </button>
                ))
              ) : (
                <p className="muted">Keine offenen Posten.</p>
              )}
            </div>
          )}
          {documentsOnly &&
            filters.payment === 'open' &&
            !loading &&
            !failed &&
            rows.some(isOpenClaim) && (
              <button
                type="button"
                className="secondary-action files-work"
                onClick={() => {
                  workFilters.current = documentFilterKey(search);
                  setWorkRows(rows.filter(isOpenClaim));
                }}
              >
                Forderungen bearbeiten
              </button>
            )}
          {failed && (
            <div className="reload-warning">
              <p role="alert">
                {documentsOnly
                  ? 'Dokumente konnten nicht geladen werden.'
                  : loadFailure}{' '}
                Angezeigt ist der letzte Stand; die Filter zeigen den
                angeforderten Stand.
              </p>
              <button
                type="button"
                className="tertiary-action"
                onClick={() => void load()}
              >
                {documentsOnly
                  ? 'Dokumente erneut laden'
                  : 'Dateien erneut laden'}
              </button>
            </div>
          )}
          <LoadingNote loading={loading} empty={!rows.length} since={since}>
            {documentsOnly
              ? 'Dokumente werden geladen …'
              : 'Dateien werden geladen …'}
          </LoadingNote>
          {loading && !rows.length ? null : rows.length ? (
            <div
              className="files-table-shell"
              role={documentsOnly ? 'region' : undefined}
              aria-label={documentsOnly ? 'Dokumenttabelle' : undefined}
              tabIndex={documentsOnly ? 0 : undefined}
            >
              <table className="documents-table">
                <caption className="sr-only">
                  Geschäftsdokumente je Monat mit Datum, Art, Kunde, Event,
                  Status, Frist und Betrag
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Datum</th>
                    <th scope="col">Dokument</th>
                    <th scope="col">Kunde und Event</th>
                    <th scope="col">Status und Frist</th>
                    <th scope="col">Betrag</th>
                    <th scope="col">Aktionen</th>
                  </tr>
                </thead>
                {monthGroups(rows).map((group) => (
                  <tbody key={group.month} className="list-group">
                    <tr className="files-month">
                      <th scope="rowgroup" colSpan={6}>
                        {monthName.format(utcDay(group.month + '-01'))}
                      </th>
                    </tr>
                    {group.rows.map((row) => {
                      const href = eventHref(row.eventId),
                        due = deadline(row),
                        standing = documentStanding(row),
                        title = row.number ? (
                          <>
                            {kindLabels[row.kind]}{' '}
                            <span className="files-number">{row.number}</span>
                          </>
                        ) : (
                          rowName(row)
                        );
                      return (
                        <tr key={row.id} id={'file-' + row.id}>
                          <td className="files-day">
                            <time dateTime={row.issuedDate}>
                              <span className="sr-only">
                                {dateText(row.issuedDate)}
                              </span>
                              <span aria-hidden="true">
                                {row.issuedDate.slice(8)}
                              </span>
                              <span aria-hidden="true">
                                {weekday.format(utcDay(row.issuedDate))}
                              </span>
                            </time>
                          </td>
                          {/* UI-BKP-10: like Bookitup the document opens in
                            its event's "Dateien" - a draft in its editor. */}
                          <th scope="row">
                            {href ? (
                              <a
                                className="files-document-link"
                                href={eventTargetHref(
                                  search,
                                  row.eventId!,
                                  row.id,
                                )}
                              >
                                {title}
                              </a>
                            ) : (
                              title
                            )}
                          </th>
                          <td className="files-subject">
                            {row.contactName && <span>{row.contactName}</span>}
                            {href ? (
                              <a
                                className="files-event-pill"
                                data-status={row.eventStatus ?? undefined}
                                href={href}
                              >
                                {[
                                  row.eventTypeName,
                                  row.eventName ?? 'Event öffnen',
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </a>
                            ) : (
                              <span className="muted">Kein Event</span>
                            )}
                          </td>
                          <td className="files-status">
                            {/* DESIGN-102: what the document still needs leads;
                              "Finalisiert" says nothing to act on. */}
                            <span className="files-states">
                              {standing && (
                                <span
                                  className="files-state"
                                  data-tone={standing.tone}
                                >
                                  {standing.label}
                                </span>
                              )}
                              {row.paymentState === 'partial' && (
                                <span className="files-state">
                                  Teilweise bezahlt
                                </span>
                              )}
                              {current && missingStep(row) && (
                                <span className="files-state" data-tone="todo">
                                  {missingStep(row)}
                                </span>
                              )}
                              {row.mailSentAt && (
                                <span className="files-state">Versendet</span>
                              )}
                            </span>
                            {/* BKP019.e: the frozen due day, never a guessed one. */}
                            {due && (
                              <span className="files-due" data-tone={due.tone}>
                                {due.text}{' '}
                                <time dateTime={due.day}>
                                  {dateText(due.day)}
                                </time>
                              </span>
                            )}
                          </td>
                          <td className="numeric">
                            <span>{exactMinorUnits(row.grossMinor)} €</span>
                            {/* What is left, once a part of it arrived. */}
                            {row.paymentState === 'partial' &&
                              row.openMinor !== null && (
                                <small>
                                  {exactMinorUnits(row.openMinor)} € offen
                                </small>
                              )}
                          </td>
                          {/* UI-BKP-05: the row actions behind Bookitup's ⋯ menu,
                            a native popover in the top layer so the scrolling
                            table shell never clips it; anchored to its toggle. */}
                          <td className="files-menu-cell">
                            <button
                              type="button"
                              className="icon-action tier-quiet-icon row-menu-toggle"
                              popoverTarget={'file-menu-' + row.id}
                              aria-label={'Weitere Aktionen: ' + rowName(row)}
                              title="Weitere Aktionen"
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
                            <div
                              id={'file-menu-' + row.id}
                              popover="auto"
                              className="files-row-menu"
                            >
                              {nextSteps(row)}
                              {row.pdfAvailable ? (
                                <a
                                  href={'/api/v1/documents/' + row.id + '/pdf'}
                                  target="_blank"
                                  rel="noreferrer"
                                  aria-label={rowName(row) + ' als PDF öffnen'}
                                >
                                  PDF öffnen
                                </a>
                              ) : (
                                <span className="muted">
                                  {row.state === 'draft'
                                    ? 'Als Entwurf im Event'
                                    : 'Keine PDF'}
                                </span>
                              )}
                              {href && <a href={href}>Im Event öffnen</a>}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                ))}
              </table>
            </div>
          ) : (
            <div className="empty-state">
              <p>
                {!current
                  ? emptyText
                  : criteria > 0
                    ? 'Kein aktuelles Dokument passt zu diesen Filtern.'
                    : 'Alles erledigt. Kein Dokument wartet auf den nächsten Schritt.'}
              </p>
              {current && (
                <button
                  type="button"
                  className="secondary-action"
                  onClick={() => showAll(true)}
                >
                  {criteria > 0
                    ? 'In allen Dokumenten suchen'
                    : 'Alle Dokumente zeigen'}
                </button>
              )}
              {criteria > 0 && (
                <button
                  type="button"
                  className={current ? 'tertiary-action' : 'secondary-action'}
                  onClick={reset}
                >
                  {current ? 'Filter zurücksetzen' : 'Alle Dokumente zeigen'}
                </button>
              )}
            </div>
          )}
          {(page > 0 || hasNext) && (
            <div className="files-pager">
              <button
                type="button"
                className="icon-action tier-quiet-icon"
                aria-label="Vorherige Seite"
                title="Vorherige Seite"
                disabled={page === 0 || loading}
                onClick={() => goToPage(page - 1)}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M14 6l-6 6 6 6" />
                </svg>
              </button>
              <span aria-live="polite">Seite {page + 1}</span>
              <button
                type="button"
                className="icon-action tier-quiet-icon"
                aria-label="Nächste Seite"
                title="Nächste Seite"
                disabled={!hasNext || loading}
                onClick={() => goToPage(page + 1)}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M10 6l6 6-6 6" />
                </svg>
              </button>
            </div>
          )}
          {documentsOnly && (
            <p className="files-subtitle">
              Neue Angebote legst du im Event unter „Dateien“ an.{' '}
              <a href="#events">Zur Eventübersicht</a>
            </p>
          )}
        </div>
      </div>
      {quick?.kind === 'payment' && (
        <QuickPaymentDialog
          row={rows.find((row) => row.id === quick.row.id) ?? quick.row}
          name={rowName(quick.row)}
          csrfToken={csrfToken}
          onClose={closeQuick}
          onStale={() => void load()}
          onDone={(message) => {
            closeQuick();
            setNotice(message);
            void load();
          }}
        />
      )}
      {quick?.kind === 'reminder' && (
        <PaymentReminderDialog
          row={quick.row}
          name={rowName(quick.row)}
          csrfToken={csrfToken}
          onClose={closeQuick}
          onDone={(message) => {
            closeQuick();
            setNotice(message);
            void load();
          }}
        />
      )}
      {quick?.kind === 'cancel' && (
        <PaymentCancelDialog
          documentId={quick.row.id}
          name={rowName(quick.row)}
          csrfToken={csrfToken}
          onClose={closeQuick}
          onDone={(message) => {
            closeQuick();
            setNotice(message);
            void load();
          }}
        />
      )}
      {quick?.kind === 'acceptance' && (
        <QuickAcceptanceDialog
          row={rows.find((row) => row.id === quick.row.id) ?? quick.row}
          name={rowName(quick.row)}
          csrfToken={csrfToken}
          onClose={closeQuick}
          onStale={() => void load()}
          onDone={(message) => {
            closeQuick();
            setNotice(message);
            void load();
          }}
        />
      )}
      <Snackbar message={notice} />
    </section>
  );
}
