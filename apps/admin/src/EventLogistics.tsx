import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Temporal } from '@js-temporal/polyfill';
import {
  ContactPicker,
  useContactSearch,
  type ContactHit,
} from './ContactPicker.js';
import { StatusLine } from './StatusLine.js';

// DESIGN-59 (Nr. 24): the agreed logistics of one event. Pickup, delivery
// and return each stay one row; only agreed kinds become chronological rows.
// Missing details and reservation conflicts stay text, and the checklist
// decides "erledigt" - the rows never move a reservation.

type LogisticsKind = 'pickup' | 'delivery' | 'return';
type Item = { id: string; label: string; done: boolean };
type Conflict = {
  reservationId: string;
  resourceName: string;
  startsAt: string;
  endsAt: string;
};
type Row = {
  id: string;
  kind: LogisticsKind;
  windowStart: string | null;
  windowEnd: string | null;
  location: string;
  contactId: string | null;
  contactName: string | null;
  checklist: Item[];
  done: boolean;
  version: number;
  conflicts: Conflict[];
};
type DraftItem = { key: string; id?: string; label: string; done: boolean };

const kindLabels: Record<LogisticsKind, string> = {
  pickup: 'Abholung',
  delivery: 'Lieferung',
  return: 'Rückgabe',
};
const kindOrder: LogisticsKind[] = ['pickup', 'delivery', 'return'];
const pad = (part: number) => String(part).padStart(2, '0');

// A stored instant is a real point in time; the datetime-local field wants
// the tenant's wall clock, so the same zone that displays the record fills
// the field (the pattern of the document acceptance).
function wallClock(value: string, timeZone: string): string {
  const local = Temporal.Instant.fromEpochMilliseconds(
    Date.parse(value),
  ).toZonedDateTimeISO(timeZone);
  return (
    local.toPlainDate().toString() +
    'T' +
    pad(local.hour) +
    ':' +
    pad(local.minute)
  );
}
// The reverse: a wall-clock value is an agreement in the tenant zone, so the
// browser's own zone never decides it.
function instantOf(value: string, timeZone: string): string {
  return Temporal.ZonedDateTime.from(value + '[' + timeZone + ']')
    .toInstant()
    .toString();
}
function dayText(value: string, timeZone: string) {
  const parts = Temporal.Instant.fromEpochMilliseconds(Date.parse(value))
    .toZonedDateTimeISO(timeZone)
    .toPlainDate()
    .toString()
    .split('-');
  return parts[2]! + '.' + parts[1]! + '.' + parts[0]!;
}
function timeText(value: string, timeZone: string) {
  const local = Temporal.Instant.fromEpochMilliseconds(
    Date.parse(value),
  ).toZonedDateTimeISO(timeZone);
  return pad(local.hour) + ':' + pad(local.minute);
}
function windowText(row: Row, timeZone: string) {
  if (!row.windowStart || !row.windowEnd) return '';
  const from = dayText(row.windowStart, timeZone),
    to = dayText(row.windowEnd, timeZone),
    start = timeText(row.windowStart, timeZone),
    end = timeText(row.windowEnd, timeZone);
  // A window over midnight names both days.
  return from === to
    ? from + ', ' + start + ' – ' + end
    : from + ' ' + start + ' – ' + to + ' ' + end;
}

export function EventLogistics({
  eventId,
  csrfToken,
  timeZone,
  active,
}: {
  eventId: string;
  csrfToken: string;
  timeZone: string;
  active?: boolean;
}) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [editing, setEditing] = useState<LogisticsKind | null>(null);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [location, setLocation] = useState('');
  const [contactId, setContactId] = useState('');
  const [contact, setContact] = useState<ContactHit | null>(null);
  const [items, setItems] = useState<DraftItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const contactSearch = useContactSearch();
  const sequence = useRef(0),
    itemKeys = useRef(0);

  useEffect(() => {
    if (!active) return;
    const current = ++sequence.current;
    void fetch('/api/v1/events/' + encodeURIComponent(eventId) + '/logistics')
      .then(async (response) => {
        if (!response.ok) throw Error('load');
        return (await response.json()) as Row[];
      })
      .then((data) => {
        if (current === sequence.current) {
          setRows(data);
          setFailure(null);
        }
      })
      .catch(() => {
        if (current === sequence.current)
          setFailure('Die Logistik konnte nicht geladen werden.');
      });
  }, [active, eventId]);

  function openEdit(kind: LogisticsKind, row?: Row) {
    setEditing(kind);
    setMessage(null);
    setStart(row?.windowStart ? wallClock(row.windowStart, timeZone) : '');
    setEnd(row?.windowEnd ? wallClock(row.windowEnd, timeZone) : '');
    setLocation(row?.location ?? '');
    setContactId(row?.contactId ?? '');
    setContact(
      row?.contactId
        ? { id: row.contactId, name: row.contactName ?? '', state: 'active' }
        : null,
    );
    setItems(
      (row?.checklist ?? []).map((item) => ({
        key: String(++itemKeys.current),
        ...item,
      })),
    );
  }

  async function send(kind: LogisticsKind, body: Record<string, unknown>) {
    if (busy) return false;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(
        '/api/v1/events/' + encodeURIComponent(eventId) + '/logistics/' + kind,
        {
          method: 'PUT',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify(body),
        },
      );
      if (!response.ok) throw Error('save');
      const saved = (await response.json()) as Row;
      setRows((current) => [
        ...(current ?? []).filter((row) => row.kind !== kind),
        saved,
      ]);
      return true;
    } catch {
      setMessage('Die Vereinbarung konnte nicht gespeichert werden.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!editing || busy) return;
    if ((start === '') !== (end === '')) {
      setMessage('Bitte für das Zeitfenster Anfang und Ende angeben.');
      return;
    }
    const row = rows?.find((candidate) => candidate.kind === editing);
    const saved = await send(editing, {
      windowStart: start ? instantOf(start, timeZone) : null,
      windowEnd: end ? instantOf(end, timeZone) : null,
      location: location.trim(),
      contactId: contactId || null,
      // An unnamed point carries no agreement; the server would reject it.
      checklist: items
        .filter((item) => item.label.trim())
        .map((item) => ({
          id: item.id,
          label: item.label,
          done: item.done,
        })),
      ...(row ? { version: row.version } : {}),
    });
    if (saved) {
      setEditing(null);
      setMessage(kindLabels[editing] + ' gespeichert.');
    }
  }

  async function toggleItem(row: Row, item: Item) {
    const saved = await send(row.kind, {
      checklist: row.checklist.map((other) =>
        other.id === item.id ? { ...other, done: !other.done } : other,
      ),
      version: row.version,
    });
    if (saved) setMessage('Checkliste aktualisiert.');
  }

  const missing = kindOrder.filter(
    (kind) => !(rows ?? []).some((row) => row.kind === kind),
  );
  return (
    <div className="event-logistics">
      {message && <StatusLine message={message} />}
      {failure && <p role="alert">{failure}</p>}
      {rows == null && !failure && <p>Logistik wird geladen…</p>}
      {(rows ?? []).length > 0 && (
        <ul className="logistics-rows">
          {kindOrder.map((kind) => {
            const row = (rows ?? []).find(
              (candidate) => candidate.kind === kind,
            );
            if (!row) return null;
            return (
              <li
                key={row.id}
                className="logistics-row"
                id={'logistics-' + kind}
              >
                <details>
                  <summary>
                    <span className="logistics-kind">{kindLabels[kind]}</span>
                    <span>
                      {windowText(row, timeZone) || 'Zeitfenster fehlt'}
                    </span>
                    <span>{row.location || 'Ort fehlt'}</span>
                    <span
                      className={row.done ? 'logistics-done' : 'logistics-open'}
                    >
                      {row.done ? 'Erledigt' : 'Offen'}
                    </span>
                  </summary>
                  <div className="logistics-detail">
                    <p>
                      Ansprechpartner:{' '}
                      {row.contactName ||
                        (row.contactId ? 'unbenannt' : 'fehlt')}
                    </p>
                    {row.conflicts.map((conflict) => (
                      <p
                        key={conflict.reservationId}
                        className="logistics-conflict"
                      >
                        Zeitfenster überschneidet sich mit{' '}
                        {conflict.resourceName}:{' '}
                        {dayText(conflict.startsAt, timeZone)}{' '}
                        {timeText(conflict.startsAt, timeZone)} –{' '}
                        {timeText(conflict.endsAt, timeZone)}
                      </p>
                    ))}
                    {row.checklist.length > 0 ? (
                      <ul className="logistics-checklist">
                        {row.checklist.map((item) => (
                          <li key={item.id}>
                            <label>
                              <input
                                type="checkbox"
                                checked={item.done}
                                disabled={busy}
                                onChange={() => void toggleItem(row, item)}
                              />
                              {item.label}
                            </label>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p>Noch keine Zubehör-Checkliste.</p>
                    )}
                    <button
                      type="button"
                      className="tertiary-action"
                      disabled={busy}
                      onClick={() => openEdit(kind, row)}
                    >
                      {kindLabels[kind]} bearbeiten
                    </button>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
      {rows?.length === 0 && !editing && <p>Noch nichts vereinbart.</p>}
      {editing ? (
        <form
          className="logistics-form"
          aria-label={kindLabels[editing] + ' vereinbaren'}
          onSubmit={(event) => void save(event)}
        >
          <label>
            Zeitfenster Anfang
            <input
              type="datetime-local"
              value={start}
              onChange={(event) => setStart(event.currentTarget.value)}
            />
          </label>
          <label>
            Zeitfenster Ende
            <input
              type="datetime-local"
              value={end}
              onChange={(event) => setEnd(event.currentTarget.value)}
            />
          </label>
          <label>
            Ort
            <input
              type="text"
              maxLength={200}
              value={location}
              onChange={(event) => setLocation(event.currentTarget.value)}
            />
          </label>
          <ContactPicker
            idPrefix="logistics"
            compact
            label="Ansprechpartner suchen"
            search={contactSearch}
            value={contactId}
            selected={contact}
            hiddenName="logisticsContactId"
            disabled={busy}
            onSelect={(hit) => {
              setContactId(hit.id);
              setContact(hit);
            }}
            onClear={() => {
              setContactId('');
              setContact(null);
            }}
          />
          <fieldset>
            <legend>Zubehör-Checkliste</legend>
            {items.map((item, index) => (
              <div key={item.key} className="logistics-item">
                <input
                  type="text"
                  maxLength={120}
                  value={item.label}
                  aria-label={'Zubehör ' + (index + 1)}
                  onChange={(event) => {
                    // The updater runs after the event: read the value now.
                    const value = event.currentTarget.value;
                    setItems((current) =>
                      current.map((other) =>
                        other.key === item.key
                          ? { ...other, label: value }
                          : other,
                      ),
                    );
                  }}
                />
                <button
                  type="button"
                  className="tertiary-action"
                  aria-label={
                    'Punkt entfernen: ' + (item.label || 'Punkt ' + (index + 1))
                  }
                  onClick={() =>
                    setItems((current) =>
                      current.filter((other) => other.key !== item.key),
                    )
                  }
                >
                  Entfernen
                </button>
              </div>
            ))}
            <button
              type="button"
              className="tertiary-action"
              onClick={() =>
                setItems((current) => [
                  ...current,
                  { key: String(++itemKeys.current), label: '', done: false },
                ])
              }
            >
              Punkt hinzufügen
            </button>
          </fieldset>
          <div className="logistics-form-actions">
            <button type="submit" className="primary-action" disabled={busy}>
              Speichern
            </button>
            <button
              type="button"
              className="tertiary-action"
              disabled={busy}
              onClick={() => {
                setEditing(null);
                setMessage(null);
              }}
            >
              Abbrechen
            </button>
          </div>
        </form>
      ) : (
        missing.length > 0 && (
          <div className="logistics-add">
            {missing.map((kind) => (
              <button
                key={kind}
                type="button"
                className="tertiary-action"
                onClick={() => openEdit(kind)}
              >
                {kindLabels[kind]} vereinbaren
              </button>
            ))}
          </div>
        )
      )}
    </div>
  );
}
