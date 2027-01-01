import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useAutoRefresh } from './auto-refresh.js';
import {
  calendarDayNumber,
  calendarMonthShort,
  calendarWeekdayShort,
} from './calendar-range.js';
import { eventOpenPoints } from './event-next-action.js';
import { todayInZone } from './event-phase.js';
import { eventCardTime, type EventRow } from './EventPanel.js';
import { exactMinorUnits, validRows, type FileRow } from './FilesPanel.js';
import { keepLastState, readLastState } from './last-state.js';
import { LoadingNote } from './LoadingNote.js';
import { PaymentReminderDialog } from './PaymentReminderDialog.js';
import { isOpenClaim } from './ReceivablesWork.js';
import { Snackbar } from './Snackbar.js';
import { useStatusNames } from './status-names.js';
import {
  dueLabel,
  fromReminder,
  fromTask,
  saveItemStatus,
  type Reminder,
  type Task,
  type TaskItem,
} from './Tasks.js';
import { eventTargetHref } from './url-state.js';
import { shownVenue, type VenueChoice } from './venue.js';

// TODAY-01: the start page. It gathers from every area only what needs a hand
// now and leads there; an area with nothing to do takes one quiet line instead
// of a card. All sources already exist, so the page stores nothing itself.
type OpenMail = {
  id: string;
  subject: string;
  from: string;
  createdAt: string;
};
/** PORTAL-08: what a customer did in the portal and nobody ticked off yet. */
type PortalNotice = {
  id: string;
  eventId: string;
  eventName: string;
  kind: string;
  amount: number;
  detail: string;
  createdAt: string;
};
function noticeTitle({ kind, amount }: PortalNotice): string {
  switch (kind) {
    case 'booking_confirmed':
      return 'Buchung online bestätigt';
    case 'booking_review':
      return 'Bestätigte Buchung bitte prüfen';
    case 'withdrawal':
      return 'Vertrag widerrufen';
    case 'photos_extended':
      return 'Fotos um 30 Tage verlängert';
    case 'layout_approved':
      return 'Drucklayout freigegeben';
    case 'layout_changes':
      return 'Änderungswunsch zum Drucklayout';
    default:
      return amount === 1 ? 'Neue Datei gesendet' : `${amount} neue Dateien`;
  }
}
type Data = {
  notices: PortalNotice[];
  timeZone: string;
  today: string;
  events: EventRow[];
  inquiries: EventRow[];
  places: VenueChoice[];
  /** Website inquiries nobody turned into an event yet. */
  waiting: number;
  reminders: Reminder[];
  tasks: TaskItem[];
  mails: { count: number; items: OpenMail[] };
  claims: FileRow[];
  receivables: { overdueCount: number; overdueMinor: number };
};
const shown = 5;
const fullDay = new Intl.DateTimeFormat('de-DE', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});
const plainDay = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'UTC',
});
const at = (day: string) => new Date(day + 'T00:00:00Z');
const daysBetween = (from: string, to: string) =>
  Math.round((at(to).getTime() - at(from).getTime()) / 86_400_000);
export function inDays(days: number) {
  return days <= 0 ? 'Heute' : days === 1 ? 'Morgen' : `in ${days} Tagen`;
}
function sinceDays(days: number) {
  return days <= 0
    ? 'heute'
    : days === 1
      ? 'seit gestern'
      : `seit ${days} Tagen`;
}

async function read<T>(url: string): Promise<{ value: T; reply: Response }> {
  const reply = await fetch(url);
  if (!reply.ok) throw Error('load');
  return { value: (await reply.json()) as T, reply };
}
const list = <T,>(value: unknown) =>
  Array.isArray(value) ? (value as T[]) : [];
const active = (row: EventRow) =>
  !['cancelled', 'unavailable'].includes(row.status);
const byDate = (a: EventRow, b: EventRow) =>
  (a.eventDate ?? '9999').localeCompare(b.eventDate ?? '9999') ||
  (a.startsAt ?? '').localeCompare(b.startsAt ?? '');

type Area = 'portal' | 'events' | 'tasks' | 'inquiries' | 'mails' | 'claims';
const areaNames: Record<Area, string> = {
  portal: 'Kundenportal',
  events: 'Events',
  tasks: 'Aufgaben',
  inquiries: 'Anfragen',
  mails: 'Mails',
  claims: 'Rechnungen',
};

/** Every area is read on its own, so one failure never hides the others. */
async function loadAll(): Promise<{ data: Partial<Data>; failed: Area[] }> {
  const day = todayInZone(Intl.DateTimeFormat().resolvedOptions().timeZone),
    data: Partial<Data> = {},
    failed: Area[] = [];
  type Listing = { timeZone: string; events: EventRow[] };
  const part = async (area: Area, work: () => Promise<Partial<Data>>) => {
    try {
      Object.assign(data, await work());
    } catch {
      failed.push(area);
    }
  };
  await Promise.all([
    part('events', async () => {
      const [{ value }, places] = await Promise.all([
        read<Listing>('/api/v1/events?from=' + day),
        // Without the saved places an event simply shows none.
        read<VenueChoice[]>('/api/v1/locations').then(
          (answer) => list<VenueChoice>(answer.value),
          () => [],
        ),
      ]);
      const today = todayInZone(value.timeZone);
      return {
        timeZone: value.timeZone,
        today,
        places,
        events: list<EventRow>(value.events)
          .filter(
            (row) =>
              active(row) &&
              row.status !== 'inquiry' &&
              row.eventDate &&
              row.eventDate >= today,
          )
          .sort(byDate),
      };
    }),
    part('portal', async () => ({
      notices: list<PortalNotice>(
        (await read<unknown>('/api/v1/portal-notices')).value,
      ),
    })),
    part('inquiries', async () => {
      const [{ value }, website] = await Promise.all([
        read<Listing>('/api/v1/events?status=inquiry'),
        read<{ total?: number }>('/api/v1/website-inquiries').then(
          (answer) => answer.value.total ?? 0,
          () => 0,
        ),
      ]);
      return {
        waiting: website,
        inquiries: list<EventRow>(value.events)
          .filter((row) => !row.eventDate || row.eventDate >= day)
          .sort(byDate),
      };
    }),
    part('tasks', async () => {
      const [tasks, reminders] = await Promise.all([
        read<Task[]>('/api/v1/tasks?status=open'),
        read<Reminder[]>('/api/v1/reminders?state=open'),
      ]);
      const zone = tasks.reply.headers.get('x-tenant-time-zone'),
        today = zone ? todayInZone(zone) : day,
        due = list<Reminder>(reminders.value);
      return {
        reminders: due,
        tasks: [
          ...list<Task>(tasks.value).map(fromTask),
          // An unanswered inquiry already stands under „Anfragen“.
          ...due.filter((entry) => entry.kind === 'offer').map(fromReminder),
        ]
          .filter((item) => item.dueDate <= today)
          .sort((a, b) =>
            (a.dueDate + (a.dueTime ?? '')).localeCompare(
              b.dueDate + (b.dueTime ?? ''),
            ),
          ),
      };
    }),
    part('mails', async () => {
      const { value } = await read<Partial<Data['mails']>>(
        '/api/v1/mail/open-inbound',
      );
      return {
        mails: { count: value.count ?? 0, items: list<OpenMail>(value.items) },
      };
    }),
    part('claims', async () => {
      const [rows, sums] = await Promise.all([
        read<unknown>(
          '/api/v1/documents?include=metadata&payment=open&overdue=true&limit=50',
        ),
        read<Partial<Data['receivables']> | null>(
          '/api/v1/documents/receivables',
        ),
      ]);
      const claims = validRows(rows.value);
      if (!claims) throw Error('shape');
      return {
        claims: claims
          .filter((row) => isOpenClaim(row) && row.overdue)
          .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? '')),
        receivables: {
          overdueCount: sums.value?.overdueCount ?? 0,
          overdueMinor: sums.value?.overdueMinor ?? 0,
        },
      };
    }),
  ]);
  return { data, failed };
}

const storedName = 'today';
/** The last state of this device, read for the day it is now. */
function lastToday() {
  const last = readLastState<Data>(
    storedName,
    (value) => Array.isArray(value?.events) && Array.isArray(value.tasks),
  );
  if (!last) return null;
  const today = todayInZone(last.value.timeZone);
  return {
    at: last.at,
    value: {
      ...last.value,
      today,
      events: last.value.events.filter((row) => row.eventDate! >= today),
    },
  };
}

function Card({
  title,
  count,
  more,
  children,
}: {
  title: string;
  count?: string | number | undefined;
  more?: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <section className="list-group today-card" aria-label={title}>
      <h2>
        {title}
        {count !== undefined && <span className="frame-count">{count}</span>}
      </h2>
      {children}
      {more && (
        <p className="today-more">
          <a className="tertiary-action" href={more.href}>
            {more.label}
          </a>
        </p>
      )}
    </section>
  );
}

export function TodayPanel({ csrfToken }: { csrfToken: string }) {
  const sequence = useRef(0),
    statusName = useStatusNames();
  const [last] = useState(lastToday);
  const [data, setData] = useState<Partial<Data> | null>(last?.value ?? null),
    // LASTSTATE-01: the time of the shown state while it is this device's.
    [since, setSince] = useState(last?.at ?? null),
    [loading, setLoading] = useState(true),
    [failed, setFailed] = useState<Area[]>([]),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [undo, setUndo] = useState<TaskItem | null>(null),
    [undoNotice, setUndoNotice] = useState<PortalNotice | null>(null),
    [reminding, setReminding] = useState<FileRow | null>(null);

  async function load() {
    const current = ++sequence.current;
    setLoading(true);
    const next = await loadAll();
    if (current !== sequence.current) return;
    setLoading(false);
    if (!next.failed.length) {
      setSince(null);
      keepLastState(storedName, next.data);
    }
    // The last good answer of a failed area stays visible.
    setData((before) => ({ ...before, ...next.data }));
    setFailed(next.failed);
  }
  useEffect(() => {
    void load();
    return () => {
      ++sequence.current;
    };
  }, []);
  useAutoRefresh(
    () => void load(),
    () => busy || reminding !== null,
  );

  async function tick(entry: PortalNotice, seen: boolean) {
    if (busy) return;
    setBusy(true);
    setNotice('');
    setUndo(null);
    setUndoNotice(null);
    try {
      const reply = await fetch('/api/v1/portal-notices/' + entry.id, {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ seen }),
      });
      if (!reply.ok) throw Error('save');
      if (seen) setUndoNotice(entry);
      setNotice((seen ? 'Erledigt: ' : 'Wieder offen: ') + noticeTitle(entry));
      await load();
    } catch {
      setNotice('Speichern fehlgeschlagen. Bitte erneut versuchen.');
    } finally {
      setBusy(false);
    }
  }
  async function decide(item: TaskItem, status: 'done' | 'open') {
    if (busy) return;
    setBusy(true);
    setNotice('');
    setUndo(null);
    setUndoNotice(null);
    try {
      const reply = await saveItemStatus(csrfToken, item, status);
      if (reply.status === 409)
        setNotice('Inzwischen geändert. Die Liste ist neu geladen.');
      else if (!reply.ok) throw Error('save');
      else {
        // The stored version moved with the decision.
        const saved = item.task ? ((await reply.json()) as Task) : undefined;
        if (status === 'done') setUndo(saved ? { ...item, task: saved } : item);
        setNotice(
          (status === 'done' ? 'Erledigt: ' : 'Wieder offen: ') + item.title,
        );
      }
      await load();
    } catch {
      setNotice('Speichern fehlgeschlagen. Bitte erneut versuchen.');
    } finally {
      setBusy(false);
    }
  }

  if (!data)
    return (
      <section className="today" aria-label="Heute" data-frame="">
        <p role="status">Heute wird geladen …</p>
      </section>
    );
  const today =
      data.today ??
      todayInZone(Intl.DateTimeFormat().resolvedOptions().timeZone),
    notices = data.notices ?? [],
    events = data.events ?? [],
    tasks = data.tasks ?? [],
    inquiries = data.inquiries ?? [],
    waiting = data.waiting ?? 0,
    mails = data.mails ?? { count: 0, items: [] },
    claims = data.claims ?? [],
    late = new Map(
      (data.reminders ?? [])
        .filter((entry) => entry.kind === 'inquiry')
        .map((entry) => [entry.eventId, entry.since]),
    );
  // Who has waited longest comes first, then the nearest date.
  const asked = [...inquiries].sort((a, b) =>
    (late.get(a.id) ?? '9999').localeCompare(late.get(b.id) ?? '9999'),
  );
  const localTime = (instant: string) =>
    new Intl.DateTimeFormat('de-DE', {
      timeZone: data.timeZone ?? 'Europe/Berlin',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(instant));
  const quiet = (
    [
      ['tasks', tasks.length],
      ['inquiries', inquiries.length + waiting],
      ['mails', mails.count],
      ['claims', claims.length],
    ] as const
  )
    .filter(([area, count]) => !count && !failed.includes(area))
    .map(([area]) => areaNames[area]);

  return (
    <section className="today" aria-label="Heute" data-frame="">
      <LoadingNote loading={loading} empty={false} since={since}>
        Heute wird geladen …
      </LoadingNote>
      <p className="today-date">{fullDay.format(at(today))}</p>
      {failed.length > 0 && (
        <p role="alert" className="today-failed">
          Nicht geladen: {failed.map((area) => areaNames[area]).join(', ')}.{' '}
          <button
            type="button"
            className="tertiary-action"
            onClick={() => void load()}
          >
            Erneut laden
          </button>
        </p>
      )}
      <div className="today-columns">
        <div>
          {(events.length > 0 || !failed.includes('events')) && (
            <Card
              title="Nächste Events"
              more={{ href: '#events', label: 'Alle Events' }}
            >
              {events.length ? (
                <ul>
                  {events.slice(0, shown).map((row) => {
                    const days = daysBetween(today, row.eventDate!),
                      missing = eventOpenPoints(row)[0],
                      units = [
                        ...new Set(
                          (row.resources?.units ?? []).map((unit) => unit.name),
                        ),
                      ];
                    return (
                      <li key={row.id} data-today={days === 0 || undefined}>
                        <a className="today-event" href={'#event-' + row.id}>
                          <span className="today-day" aria-hidden="true">
                            <strong>{calendarDayNumber(row.eventDate!)}</strong>
                            {calendarWeekdayShort(row.eventDate!)} /{' '}
                            {calendarMonthShort(row.eventDate!)}
                          </span>
                          <span className="today-text">
                            <strong>{row.name}</strong>
                            <span>
                              <b>{inDays(days)}</b>
                              {[
                                row.startsAt && eventCardTime(row, localTime),
                                shownVenue(
                                  row,
                                  data.places?.find(
                                    (place) => place.id === row.locationId,
                                  ),
                                ),
                              ]
                                .filter(Boolean)
                                .map((text) => ' · ' + text)}
                            </span>
                            {units.length > 0 && (
                              <span>{units.join(', ')}</span>
                            )}
                            {(missing || row.status !== 'booked') && (
                              <span className="today-tags">
                                {row.status !== 'booked' && (
                                  <span className="files-state">
                                    {statusName(row.status, row.stateId)}
                                  </span>
                                )}
                                {missing && (
                                  <span
                                    className="files-state"
                                    data-tone="todo"
                                  >
                                    {missing.reason}
                                  </span>
                                )}
                              </span>
                            )}
                          </span>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p>Kein gebuchtes oder optioniertes Event steht an.</p>
              )}
            </Card>
          )}
          {tasks.length > 0 && (
            <Card
              title="Fällige Aufgaben"
              count={tasks.length}
              more={{ href: '#tasks', label: 'Alle Aufgaben' }}
            >
              <ul>
                {tasks.slice(0, shown).map((item) => (
                  <li key={item.key} className="today-row">
                    <a
                      className="today-text"
                      href={item.eventId ? '#event-' + item.eventId : '#tasks'}
                    >
                      <strong>{item.title}</strong>
                      <span>
                        <span data-late={item.dueDate < today || undefined}>
                          {dueLabel(item, today)}
                        </span>
                        {item.eventName && ' · ' + item.eventName}
                      </span>
                    </a>
                    <button
                      type="button"
                      className="secondary-action"
                      aria-label={'Erledigt: ' + item.title}
                      disabled={busy}
                      onClick={() => void decide(item, 'done')}
                    >
                      Erledigt
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
        <div>
          {notices.length > 0 && (
            <Card title="Aus dem Kundenportal" count={notices.length}>
              <ul>
                {notices.slice(0, shown).map((entry) => (
                  <li key={entry.id} className="today-row">
                    <a className="today-text" href={'#event-' + entry.eventId}>
                      <strong>{noticeTitle(entry)}</strong>
                      <span
                        data-late={
                          entry.kind === 'booking_review' ||
                          entry.kind === 'withdrawal' ||
                          undefined
                        }
                      >
                        {entry.eventName}
                        {entry.detail &&
                          entry.kind !== 'booking_review' &&
                          ' · ' + entry.detail}
                      </span>
                    </a>
                    <button
                      type="button"
                      className="secondary-action"
                      aria-label={
                        'Erledigt: ' +
                        noticeTitle(entry) +
                        ', ' +
                        entry.eventName
                      }
                      disabled={busy}
                      onClick={() => void tick(entry, true)}
                    >
                      Erledigt
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {inquiries.length + waiting > 0 && (
            <Card
              title="Offene Anfragen"
              count={inquiries.length + waiting}
              more={{
                href: '/?statuses=inquiry#events',
                label: 'Alle Anfragen',
              }}
            >
              <ul>
                {waiting > 0 && (
                  <li>
                    <a className="today-text" href="#postfach">
                      <strong>
                        {waiting === 1
                          ? '1 neue Anfrage von der Website'
                          : `${waiting} neue Anfragen von der Website`}
                      </strong>
                      <span>Noch kein Event angelegt</span>
                    </a>
                  </li>
                )}
                {asked.slice(0, shown).map((row) => {
                  const since = late.get(row.id);
                  return (
                    <li key={row.id}>
                      <a className="today-text" href={'#event-' + row.id}>
                        <strong>{row.name}</strong>
                        <span>
                          {row.eventDate
                            ? plainDay.format(at(row.eventDate))
                            : 'Datum offen'}
                          {since && (
                            <span data-late="">
                              {' · unbeantwortet '}
                              {sinceDays(
                                daysBetween(since.slice(0, 10), today),
                              )}
                            </span>
                          )}
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
          {mails.count > 0 && (
            <Card
              title="Unerledigte Mails"
              count={mails.count}
              more={{ href: '#postfach', label: 'Zum Postfach' }}
            >
              <ul>
                {mails.items.slice(0, shown).map((mail) => (
                  <li key={mail.id}>
                    <a
                      className="today-text"
                      href={
                        '#postfach?tasksource=' + encodeURIComponent(mail.id)
                      }
                    >
                      <strong>{mail.subject.trim() || '(ohne Betreff)'}</strong>
                      <span>
                        {mail.from} ·{' '}
                        {new Date(mail.createdAt).toLocaleString('de-DE', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {claims.length > 0 && (
            <Card
              title="Überfällige Rechnungen"
              count={
                exactMinorUnits(data.receivables?.overdueMinor ?? 0) + ' €'
              }
              more={{
                href: '/?df_overdue=true#documents',
                label: 'Alle überfälligen Rechnungen',
              }}
            >
              <ul>
                {claims.slice(0, shown).map((row) => (
                  <li key={row.id} className="today-row">
                    <a
                      className="today-text"
                      href={
                        row.eventId
                          ? eventTargetHref('', row.eventId, row.id)
                          : '/?df_overdue=true#documents'
                      }
                    >
                      <strong>
                        {exactMinorUnits(row.openMinor!)} €
                        {row.contactName && ' · ' + row.contactName}
                      </strong>
                      <span>
                        {row.number}
                        {row.dueDate && (
                          <span data-late="">
                            {' · fällig '}
                            {sinceDays(daysBetween(row.dueDate, today))}
                          </span>
                        )}
                      </span>
                    </a>
                    {row.pdfAvailable && (
                      <button
                        type="button"
                        className="secondary-action"
                        aria-label={'Erinnern: Rechnung ' + row.number}
                        onClick={() => {
                          setNotice('');
                          setUndo(null);
                          setUndoNotice(null);
                          setReminding(row);
                        }}
                      >
                        Erinnern
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {quiet.length > 0 && (
            <p className="today-quiet">
              {quiet.length === 4
                ? 'Alles erledigt: keine fälligen Aufgaben, Anfragen, Mails oder Rechnungen.'
                : 'Nichts offen: ' + quiet.join(', ')}
            </p>
          )}
        </div>
      </div>
      {reminding && (
        <PaymentReminderDialog
          row={reminding}
          name={'Rechnung ' + reminding.number}
          csrfToken={csrfToken}
          onClose={() => setReminding(null)}
          onDone={(message) => {
            setReminding(null);
            setNotice(message);
            void load();
          }}
        />
      )}
      <Snackbar
        message={notice}
        action={
          undo
            ? {
                label: 'Rückgängig',
                disabled: busy,
                onClick: () => void decide(undo, 'open'),
              }
            : undoNotice && {
                label: 'Rückgängig',
                disabled: busy,
                onClick: () => void tick(undoNotice, false),
              }
        }
      />
    </section>
  );
}
