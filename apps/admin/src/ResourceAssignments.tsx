import { suggestResources, type ResourceSet } from './resource-suggestion.js';
import { useStatusNames } from './status-names.js';
import { useEffect, useRef, useState } from 'react';
import { canonicalEventRow, validEventRow } from './EventInlineEditor.js';
import type { EventRow } from './EventPanel.js';
import { EventTimeField } from './EventTimeField.js';
import {
  localDateTime,
  resolveEventTime,
  type AmbiguousTimeChoice,
  type LocalTime,
} from './event-time.js';
import { StatusLine } from './StatusLine.js';
type Unit = {
  unitId: string;
  resourceId: string;
  name: string;
  code: string;
  category: string;
  ordinal: number;
  selected: boolean;
  periodSource: string;
  baseStart: string | null;
  baseEnd: string | null;
  beforeDays: number;
  afterDays: number;
  startsAt: string | null;
  endsAt: string | null;
  expiresAt: string | null;
  available: boolean;
  reason: string | null;
  conflicts: {
    id: string;
    eventId: string | null;
    state: string;
    startsAt: string;
    endsAt: string;
  }[];
};
type Assignment =
  | { unitId: string; periodSource: 'event' }
  | {
      unitId: string;
      periodSource: 'manual';
      baseStart: string;
      baseEnd: string;
    };
const statuses = ['inquiry', 'option', 'booked', 'unavailable', 'cancelled'];
const correctableConflicts = new Set([
  'incomplete_import',
  'import_review_required',
  'reservations_need_review',
  'resource_conflict',
  'unit_unavailable',
]);
const errors: Record<string, string> = {
  incomplete_import:
    'Kontakt, Paket und Datum im Quelldatensatz vor der Bestätigung vervollständigen.',
  already_reviewed:
    'Diese Bestandszusage wurde bereits geprüft. Prüfliste aktualisieren.',
  mapping_missing:
    'Die Quellzuordnung fehlt. Übernahmebestand vor der Bestätigung klären.',
  timezone_changed:
    'Die Mandantenzeitzone wurde geändert. Termin vor der Übernahme fachlich klären.',
  import_review_required:
    'Ungeprüfte Bestandszusagen zuerst in der Import-Prüfliste abgleichen.',
  conflict:
    'Inzwischen geändert. Bitte Eingaben prüfen und den aktuellen Stand neu laden.',
  resource_conflict:
    'Belegungskonflikt. Die bisherige Buchung bleibt erhalten.',
  reservations_need_review:
    'Der Eventtermin hat sich geändert. Zuweisungen und Zeitraum prüfen.',
  unit_unavailable:
    'Eine gewählte Einheit ist gesperrt, inaktiv oder archiviert.',
  event_unavailable:
    'Bei Annulliert oder Nicht verfügbar alle Zuweisungen abwählen.',
  invalid_period: 'Einen vollständigen, gültigen Dispositionszeitraum angeben.',
  past_reservation:
    'Beendete Dispositionszeiträume können hier nicht neu zugewiesen werden.',
};
// Local wall-clock input that does not exist (spring gap) or is ambiguous
// (autumn overlap) is reported by the field itself. Saving must still focus it,
// and inside the collapsed advanced section it must be revealed first.
// RES-DAY-01: an event lends its own times, else its whole local day - the
// same rule as the server, so the check uses the period that will be booked.
function eventBase(event: EventRow): [string, string] | null {
  if (event.startsAt && event.endsAt) return [event.startsAt, event.endsAt];
  if (!event.eventDate) return null;
  const next = new Date(event.eventDate + 'T12:00:00Z');
  next.setUTCDate(next.getUTCDate() + 1);
  const start = resolveEventTime(event.eventDate + 'T00:00', event.timeZone),
    end = resolveEventTime(
      next.toISOString().slice(0, 10) + 'T00:00',
      event.timeZone,
    );
  return start.kind === 'unique' && end.kind === 'unique'
    ? [start.instant, end.instant]
    : null;
}
const days = (count: number) => count + (count === 1 ? ' Tag' : ' Tage');
function intrinsicField(resolution: LocalTime, name: string) {
  if (resolution.kind === 'nonexistent' || resolution.kind === 'invalid')
    return name;
  if (resolution.kind === 'ambiguous') return name + 'Choice';
  return '';
}
export function ResourceAssignments({
  event,
  csrfToken,
  onChanged,
  onReconcile,
  onDirtyChange,
  onConfirmed,
  canMutate,
  onMutationChange,
  onUnconfirmedChange,
  locked = false,
  importReview = false,
}: {
  event: EventRow;
  csrfToken: string;
  onChanged: () => Promise<void>;
  onReconcile?: () => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
  onConfirmed?: (row: EventRow) => void;
  canMutate?: () => boolean;
  onMutationChange?: (busy: boolean) => void;
  onUnconfirmedChange?: (value: boolean) => void;
  locked?: boolean;
  importReview?: boolean;
}) {
  const statusName = useStatusNames();
  const path =
    (importReview ? '/api/v1/imports/bookitup/promises/' : '/api/v1/events/') +
    event.id;
  const form = useRef<HTMLFormElement>(null),
    request = useRef(0),
    saving = useRef(false),
    dirty = useRef(false),
    uncertain = useRef(false);
  const [units, setUnits] = useState<Unit[]>([]),
    [sources, setSources] = useState<Record<string, string>>({}),
    [selected, setSelected] = useState(new Set<string>()),
    [verified, setVerified] = useState(new Set<string>()),
    [message, setMessage] = useState(''),
    [errorsByField, setErrorsByField] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [loaded, setLoaded] = useState(false),
    [reloadWarning, setReloadWarning] = useState(false),
    [unconfirmed, setUnconfirmed] = useState(false),
    [eventDate, setEventDate] = useState(
      event.eventDate ??
        (event.startsAt
          ? localDateTime(event.startsAt, event.timeZone).slice(0, 10)
          : ''),
    ),
    [dateDerived, setDateDerived] = useState(Boolean(event.startsAt));
  const [bookingStatus, setBookingStatus] = useState(event.status),
    [callbackEnabled, setCallbackEnabled] = useState(false);
  const touched = useRef(new Set<string>());
  const [suggestionsRequested, setSuggestionsRequested] = useState(false);
  const [suggestions, setSuggestions] = useState<{
      documents: ResourceSet[];
      products: ResourceSet[];
      wish: string | null;
    } | null>(null),
    [suggestionError, setSuggestionError] = useState(false),
    [chosenProduct, setChosenProduct] = useState(''),
    [suggestionRevision, setSuggestionRevision] = useState(0);
  useEffect(() => {
    if (importReview || !suggestionsRequested) return;
    let active = true;
    setSuggestions(null);
    setSuggestionError(false);
    void fetch(path + '/resource-suggestions')
      .then(async (response) => {
        if (!response.ok) throw Error('load');
        const data = await response.json();
        if (!Array.isArray(data.documents) || !Array.isArray(data.products))
          throw Error('load');
        if (active) setSuggestions(data);
      })
      .catch(() => {
        if (active) setSuggestionError(true);
      });
    return () => {
      active = false;
    };
  }, [path, importReview, suggestionRevision, suggestionsRequested]);
  useEffect(() => {
    let active = true;
    void fetch(path + '/availability')
      .then(async (response) => {
        if (!response.ok) throw Error('load');
        const data = (await response.json()) as Unit[];
        if (!Array.isArray(data)) throw Error('load');
        if (active) {
          setUnits(data);
          setSelected(
            new Set(
              data.filter((row) => row.selected).map((row) => row.unitId),
            ),
          );
          setVerified(new Set(data.map((row) => row.unitId)));
          setLoaded(true);
        }
      })
      .catch(() => {
        if (active)
          setMessage(
            'Ressourcen konnten nicht geladen werden. Bitte erneut versuchen.',
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [path]);
  function value(data: FormData, name: string) {
    return String(data.get(name) ?? '');
  }
  function resolveField(data: FormData, name: string, original: string | null) {
    const choice = value(data, name + 'Choice') as AmbiguousTimeChoice | '';
    return resolveEventTime(value(data, name), event.timeZone, {
      originalInstant: original,
      choice: choice === 'earlier' || choice === 'later' ? choice : '',
    });
  }
  // A corrected field must not keep the message from the last save. Pairing
  // errors belong to both fields of a period, so correcting either one clears
  // both; times that are still impossible keep their own intrinsic error from
  // EventTimeField until they become valid.
  function clearFieldErrors(name: string) {
    const base = name.replace(/Choice$/, ''),
      partner = base.startsWith('start-')
        ? 'end-' + base.slice(6)
        : base.startsWith('end-')
          ? 'start-' + base.slice(4)
          : base === 'startsAt'
            ? 'endsAt'
            : base === 'endsAt'
              ? 'startsAt'
              : '',
      stale = [base, partner].filter((key) => key && errorsByField[key]);
    if (!stale.length) return;
    const next = { ...errorsByField };
    for (const key of stale) delete next[key];
    setErrorsByField(next);
    if (!Object.keys(next).length)
      setMessage((current) =>
        current === 'Termin prüfen: markierte Felder korrigieren.'
          ? ''
          : current,
      );
  }
  function reveal(name: string) {
    const field = form.current?.querySelector<HTMLElement>(`[name="${name}"]`);
    if (!field) return;
    const details = field.closest('details');
    if (details) details.open = true;
    field.focus();
  }
  async function preview(unit: Unit) {
    const current = ++request.current;
    setBusy(true);
    setMessage('');
    try {
      const data = new FormData(form.current!),
        manual = value(data, 'source-' + unit.unitId) === 'manual',
        base = importReview ? null : eventBase(event),
        unitStart = manual
          ? resolveField(data, 'start-' + unit.unitId, unit.baseStart)
          : importReview
            ? resolveField(data, 'startsAt', event.startsAt)
            : base
              ? ({ kind: 'unique', instant: base[0] } as const)
              : ({ kind: 'empty' } as const),
        unitEnd = manual
          ? resolveField(data, 'end-' + unit.unitId, unit.baseEnd)
          : importReview
            ? resolveField(data, 'endsAt', event.endsAt)
            : base
              ? ({ kind: 'unique', instant: base[1] } as const)
              : ({ kind: 'empty' } as const);
      if (unitStart.kind !== 'unique' || unitEnd.kind !== 'unique') {
        if (!manual && !importReview) {
          setMessage(
            'Das Event hat noch kein Datum. Erst das Eventdatum eintragen.',
          );
          return;
        }
        const focusName = manual
          ? intrinsicField(unitStart, 'start-' + unit.unitId) ||
            intrinsicField(unitEnd, 'end-' + unit.unitId) ||
            'start-' + unit.unitId
          : intrinsicField(unitStart, 'startsAt') ||
            intrinsicField(unitEnd, 'endsAt');
        setMessage(
          'Für die Prüfung zuerst einen vollständigen, gültigen Zeitraum angeben.',
        );
        if (focusName) reveal(focusName);
        return;
      }
      const query = new URLSearchParams({
        unitId: unit.unitId,
        baseStart: unitStart.instant,
        baseEnd: unitEnd.instant,
      });
      const response = await fetch(path + '/availability?' + query);
      if (!response.ok) throw Error('preview');
      const [result] = (await response.json()) as Unit[];
      if (!result) throw Error('preview');
      if (current === request.current) {
        setUnits((rows) =>
          rows.map((row) =>
            row.unitId === unit.unitId
              ? {
                  ...row,
                  available: result.available,
                  reason: result.reason,
                  conflicts: result.conflicts,
                  startsAt: result.startsAt,
                  endsAt: result.endsAt,
                }
              : row,
          ),
        );
        setVerified((previous) => new Set([...previous, unit.unitId]));
        setMessage('Verfügbarkeit aktualisiert.');
      }
    } catch {
      setMessage('Verfügbarkeit konnte nicht geprüft werden.');
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (
      saving.current ||
      uncertain.current ||
      !form.current ||
      (canMutate && !canMutate())
    )
      return;
    const data = new FormData(form.current),
      nextErrors: Record<string, string> = {};
    let focus = '';
    const mark = (name: string) => {
      if (!focus) focus = name;
    };
    // In an event the schedule is edited in the event itself; only the import
    // review captures it here.
    const rawStart = importReview ? value(data, 'startsAt') : '',
      rawEnd = importReview ? value(data, 'endsAt') : '',
      start = importReview
        ? resolveField(data, 'startsAt', event.startsAt)
        : ({ kind: 'empty' } as const),
      end = importReview
        ? resolveField(data, 'endsAt', event.endsAt)
        : ({ kind: 'empty' } as const);
    // Validate in DOM order so the first reported problem is also focused.
    for (const [name, resolution] of [
      ['startsAt', start],
      ['endsAt', end],
    ] as const) {
      const field = intrinsicField(resolution, name);
      if (field) mark(field);
    }
    if (rawStart && !rawEnd) {
      nextErrors.endsAt = 'Bitte auch das Ende angeben.';
      mark('endsAt');
    }
    if (!rawStart && rawEnd) {
      nextErrors.startsAt = 'Bitte auch den Beginn angeben.';
      mark('startsAt');
    }
    if (
      start.kind === 'unique' &&
      end.kind === 'unique' &&
      Date.parse(start.instant) >= Date.parse(end.instant)
    ) {
      nextErrors.endsAt = 'Das Ende muss nach dem Beginn liegen.';
      mark('endsAt');
    }
    const assignments: Assignment[] = units
      .filter((unit) => data.has('unit-' + unit.unitId))
      .map((unit) => {
        if (value(data, 'source-' + unit.unitId) !== 'manual')
          return { unitId: unit.unitId, periodSource: 'event' };
        const startName = 'start-' + unit.unitId,
          endName = 'end-' + unit.unitId,
          unitStart = resolveField(data, startName, unit.baseStart),
          unitEnd = resolveField(data, endName, unit.baseEnd);
        for (const [name, resolution] of [
          [startName, unitStart],
          [endName, unitEnd],
        ] as const) {
          const field = intrinsicField(resolution, name);
          if (field) mark(field);
        }
        if (unitStart.kind === 'empty') {
          nextErrors[startName] = 'Bitte einen Dispositionsbeginn angeben.';
          mark(startName);
        }
        if (unitEnd.kind === 'empty') {
          nextErrors[endName] = 'Bitte ein Dispositionsende angeben.';
          mark(endName);
        }
        if (
          unitStart.kind === 'unique' &&
          unitEnd.kind === 'unique' &&
          Date.parse(unitStart.instant) >= Date.parse(unitEnd.instant)
        ) {
          nextErrors[endName] =
            'Das Dispositionsende muss nach dem Beginn liegen.';
          mark(endName);
        }
        return {
          unitId: unit.unitId,
          periodSource: 'manual',
          baseStart: unitStart.kind === 'unique' ? unitStart.instant : '',
          baseEnd: unitEnd.kind === 'unique' ? unitEnd.instant : '',
        };
      });
    if (focus) {
      setErrorsByField(nextErrors);
      setMessage('Termin prüfen: markierte Felder korrigieren.');
      reveal(focus);
      return;
    }
    setErrorsByField({});
    saving.current = true;
    onMutationChange?.(true);
    setBusy(true);
    setMessage('');
    try {
      const payload = importReview
        ? {
            ...event,
            status: value(data, 'bookingStatus'),
            eventDate:
              dateDerived && rawStart
                ? rawStart.slice(0, 10)
                : eventDate || null,
            startsAt: start.kind === 'unique' ? start.instant : null,
            endsAt: end.kind === 'unique' ? end.instant : null,
            assignments,
          }
        : {
            ...event,
            status: value(data, 'bookingStatus'),
            assignments,
            ...(value(data, 'bookingStatus') === 'option' &&
            callbackEnabled &&
            assignments.length
              ? {
                  callback: {
                    date: value(data, 'callbackDate'),
                    channel: value(data, 'callbackChannel'),
                  },
                }
              : {}),
          };
      const response = await fetch(path, {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify(
          importReview
            ? Object.fromEntries(
                Object.entries(payload).filter(
                  ([key]) => key !== 'id' && key !== 'timeZone',
                ),
              )
            : payload,
        ),
      });
      if (!response.ok) {
        const error = (await response.json()) as { error: string };
        const needsReconciliation =
          response.status >= 500 ||
          (response.status === 409 && !correctableConflicts.has(error.error));
        if (needsReconciliation) {
          uncertain.current = true;
          onUnconfirmedChange?.(true);
          setUnconfirmed(true);
          dirty.current = true;
          onDirtyChange?.(true);
          setMessage(
            response.status >= 500
              ? 'Serverantwort unklar. Vor einem erneuten Versuch den Serverstand abgleichen.'
              : (errors[error.error] ??
                  'Speichern fehlgeschlagen. Aktuellen Serverstand prüfen.'),
          );
          return;
        }
        setMessage(
          errors[error.error] ??
            'Speichern fehlgeschlagen. Eingaben und Anmeldung prüfen.',
        );
        return;
      }
      if (!importReview && onConfirmed) {
        const row: unknown = await response.json().catch(() => null);
        if (!validEventRow(row, event.id, event.version + 1))
          throw Error('unconfirmed');
        onConfirmed(canonicalEventRow(row));
      }
      // The PUT is confirmed. Report it first; a failing reload is a refresh
      // problem, not a reason to submit the booking again.
      setCallbackEnabled(false);
      setMessage('Zuweisung gespeichert.');
      dirty.current = false;
      onDirtyChange?.(false);
      try {
        await onChanged();
        setReloadWarning(false);
      } catch {
        setReloadWarning(true);
      }
    } catch {
      uncertain.current = true;
      onUnconfirmedChange?.(true);
      setUnconfirmed(true);
      dirty.current = true;
      onDirtyChange?.(true);
      setMessage(
        'Verbindung fehlgeschlagen. Aktuellen Stand vor einem erneuten Versuch laden.',
      );
    } finally {
      saving.current = false;
      onMutationChange?.(false);
      setBusy(false);
    }
  }
  async function reconcile() {
    if (
      saving.current ||
      !window.confirm('Ungespeicherte Eingaben verwerfen und neu laden?')
    )
      return;
    saving.current = true;
    onMutationChange?.(true);
    dirty.current = false;
    onDirtyChange?.(false);
    try {
      await (onReconcile ?? onChanged)();
      uncertain.current = false;
      onUnconfirmedChange?.(false);
      setUnconfirmed(false);
      setMessage('');
    } catch {
      dirty.current = true;
      onDirtyChange?.(true);
    } finally {
      saving.current = false;
      onMutationChange?.(false);
    }
  }
  function retryLoad() {
    if (
      dirty.current &&
      !window.confirm('Ungespeicherte Eingaben verwerfen und neu laden?')
    )
      return;
    dirty.current = false;
    onDirtyChange?.(false);
    setReloadWarning(false);
    void onChanged().catch(() => setReloadWarning(true));
  }
  function time(value: string | null) {
    return value
      ? new Intl.DateTimeFormat('de-DE', {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: event.timeZone,
        }).format(new Date(value))
      : 'Offen';
  }
  function periodText() {
    if (event.startsAt && event.endsAt)
      return `Zeitraum aus dem Event: ${time(event.startsAt)} – ${time(event.endsAt)}, dazu der Puffer je Ressource.`;
    if (event.eventDate)
      return `Zeitraum aus dem Event: ${new Intl.DateTimeFormat('de-DE', {
        weekday: 'short',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(
        new Date(event.eventDate + 'T12:00:00Z'),
      )}, ganzer Tag, dazu der Puffer je Ressource.`;
    return 'Das Event hat noch kein Datum. Mit einem Eventdatum lassen sich Ressourcen für den ganzen Tag reservieren.';
  }
  function manual(unit: Unit) {
    return (sources[unit.unitId] ?? unit.periodSource) === 'manual';
  }
  const selectedUnits = units.filter((unit) => selected.has(unit.unitId));
  const expiryGroups = new Map<string | null, Unit[]>();
  for (const unit of selectedUnits) {
    const expiry = unit.expiresAt ?? null;
    expiryGroups.set(expiry, [...(expiryGroups.get(expiry) ?? []), unit]);
  }
  const commonBuffer =
    units.length > 0 &&
    units.every(
      (unit) =>
        unit.beforeDays === units[0]!.beforeDays &&
        unit.afterDays === units[0]!.afterDays,
    );
  return (
    <section
      className="resource-assign"
      aria-label="Ressourcenzuweisung"
      aria-busy={loading || busy}
    >
      <h3>Ressourcen zuweisen</h3>
      <StatusLine message={message} />
      {unconfirmed && (
        <button type="button" onClick={() => void reconcile()}>
          Serverstand prüfen und Eingaben verwerfen
        </button>
      )}
      {reloadWarning && (
        <div className="reload-warning">
          <p role="alert">
            Zuweisung gespeichert, aber die Event-Details konnten nicht neu
            geladen werden. Nichts erneut buchen.
          </p>
          <button
            type="button"
            className="tertiary-action"
            disabled={busy}
            onClick={retryLoad}
          >
            Event-Details erneut laden
          </button>
        </div>
      )}
      {loading && <p>Verfügbarkeit wird geladen …</p>}
      <p>
        Jede Speicherung prüft die Belegung erneut; Vormerkungen sind keine
        feste Zusage.
      </p>
      <form
        ref={form}
        onChange={(event) => {
          const target = event.target as HTMLElement;
          const name = target.getAttribute('name') ?? '';
          clearFieldErrors(name);
          if (name.startsWith('unit-')) {
            const id = name.slice(5),
              checked = (target as HTMLInputElement).checked;
            touched.current.add(id);
            setSelected((previous) => {
              const next = new Set(previous);
              if (checked) next.add(id);
              else next.delete(id);
              return next;
            });
          } else {
            const row = /^(?:source|start|end)-(.+?)(?:Choice)?$/.exec(name);
            const globalTime =
              importReview && /^(?:startsAt|endsAt|eventDate)/.test(name);
            if (row || globalTime) {
              if (row) touched.current.add(row[1]!);
              ++request.current;
              setVerified((previous) => {
                if (globalTime) return new Set();
                const next = new Set(previous);
                next.delete(row![1]!);
                return next;
              });
            }
          }
          dirty.current = true;
          onDirtyChange?.(true);
        }}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <fieldset
          disabled={busy || loading || !loaded || locked || unconfirmed}
        >
          <legend>Buchungsstatus</legend>
          <label>
            Buchungsstatus
            <select
              name="bookingStatus"
              value={bookingStatus}
              onChange={(e) =>
                setBookingStatus(e.target.value as typeof event.status)
              }
            >
              {statuses.map((code) => (
                <option key={code} value={code}>
                  {statusName(code)}
                </option>
              ))}
            </select>
          </label>
        </fieldset>
        {!importReview && (
          <p className="resource-assign-period">{periodText()}</p>
        )}
        {importReview && (
          <fieldset
            disabled={busy || loading || !loaded || locked || unconfirmed}
          >
            <legend>Termin</legend>
            <label>
              Eventdatum
              <input
                type="date"
                name="eventDate"
                value={eventDate}
                readOnly={dateDerived}
                aria-describedby="assignment-date-help"
                onChange={(e) => setEventDate(e.currentTarget.value)}
              />
            </label>
            <EventTimeField
              name="startsAt"
              label="Eventbeginn"
              timeZone={event.timeZone}
              idPrefix="assignment"
              instant={event.startsAt}
              error={errorsByField.startsAt}
              onChange={(next) => {
                setDateDerived(Boolean(next));
                if (next) setEventDate(next.slice(0, 10));
              }}
            />
            <EventTimeField
              name="endsAt"
              label="Eventende"
              timeZone={event.timeZone}
              idPrefix="assignment"
              instant={event.endsAt}
              error={errorsByField.endsAt}
            />
            <p id="assignment-date-help">
              {dateDerived
                ? 'Wird aus dem Beginn übernommen. Um das Datum zu ändern, den Beginn ändern.'
                : 'Ohne Uhrzeiten bleibt ein Datum oder ein undatiertes Event möglich. Mit Beginn wird das Datum aus dessen lokalem Starttag übernommen.'}
            </p>
            <p>
              Beginn und Ende gemeinsam oder gar nicht. Das Ende muss nach dem
              Beginn liegen. Änderungen hier gelten für das gesamte Event.
            </p>
          </fieldset>
        )}
        {!units.length && loaded && (
          <p>
            Keine physischen Einheiten vorhanden. Zuerst Ressourcen anlegen.
          </p>
        )}
        {commonBuffer && (
          <p className="resource-assign-buffer">
            {days(units[0]!.beforeDays)} vorher, {days(units[0]!.afterDays)}{' '}
            nachher.
          </p>
        )}
        {!importReview && loaded && (
          <details
            className="resource-suggestion"
            onToggle={(e) => {
              if (e.currentTarget.open) setSuggestionsRequested(true);
            }}
          >
            <summary>Passendes Set vorschlagen</summary>
            {suggestionsRequested && !suggestions && !suggestionError && (
              <p role="status">Vorschläge werden geladen …</p>
            )}
            {!importReview && suggestionError && (
              <p role="status">
                Vorschläge konnten nicht geladen werden. Die manuelle Auswahl
                bleibt möglich.{' '}
                <button
                  type="button"
                  className="secondary-action"
                  onClick={() => setSuggestionRevision((n) => n + 1)}
                >
                  Vorschläge erneut laden
                </button>
              </p>
            )}
            {!importReview &&
              suggestions &&
              loaded &&
              (() => {
                const chosen = suggestions.products.find(
                  (product) => product.id === chosenProduct,
                );
                const sets = chosen ? [chosen] : suggestions.documents;
                const result = suggestResources(
                  sets,
                  units,
                  Boolean(event.eventDate || event.startsAt),
                  touched.current,
                  selected,
                );
                const staleSelection = [...selected].some(
                  (id) => !verified.has(id),
                );
                const unavailable =
                  busy ||
                  loading ||
                  locked ||
                  unconfirmed ||
                  staleSelection ||
                  event.status === 'cancelled' ||
                  event.status === 'unavailable';
                function applySuggestion() {
                  if (unavailable || !result.units.length || !form.current)
                    return;
                  setSelected(
                    (previous) => new Set([...previous, ...result.units]),
                  );
                  dirty.current = true;
                  onDirtyChange?.(true);
                  setMessage(
                    'Vorschlag ausgewählt. Zum Reservieren ausdrücklich speichern.',
                  );
                }
                return (
                  <div className="resource-suggestion">
                    {suggestions.wish && (
                      <p>
                        Paketwunsch der Website, unbestätigt: {suggestions.wish}
                      </p>
                    )}
                    {sets.length === 1 && <p>Quelle: {sets[0]!.name}</p>}
                    {result.reason && <p>{result.reason}</p>}
                    {staleSelection && (
                      <p>Geänderte Zeiträume zuerst prüfen.</p>
                    )}
                    {(event.status === 'cancelled' ||
                      event.status === 'unavailable') && (
                      <p>Für dieses Event ist keine Zuweisung möglich.</p>
                    )}
                    {result.units.length > 0 && (
                      <ul aria-label="Vorgeschlagene Einheiten">
                        {result.units.map((id) => {
                          const unit = units.find((row) => row.unitId === id)!;
                          return (
                            <li key={id}>
                              {unit.name} · Einheit {unit.ordinal}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {result.units.length > 0 && (
                      <button
                        type="button"
                        className="secondary-action"
                        disabled={unavailable}
                        onClick={applySuggestion}
                      >
                        Vorschlag auswählen
                      </button>
                    )}
                    {suggestions.products.length > 0 && (
                      <details>
                        <summary>Verknüpftes Produkt manuell wählen</summary>
                        <label>
                          Produkt
                          <select
                            value={chosenProduct}
                            onChange={(e) => {
                              e.stopPropagation();
                              setChosenProduct(e.target.value);
                            }}
                          >
                            <option value="">Dokumente verwenden</option>
                            {suggestions.products.map((product) => (
                              <option key={product.id} value={product.id}>
                                {product.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      </details>
                    )}
                  </div>
                );
              })()}
          </details>
        )}
        <div className="resource-assign-list">
          {units.map((unit) => {
            const label = unit.name + ' · Einheit ' + unit.ordinal,
              ownPeriod = manual(unit),
              stale = !verified.has(unit.unitId);
            return (
              <fieldset
                key={unit.unitId}
                className="resource-assign-unit"
                aria-label={label}
                disabled={busy || loading || !loaded || locked || unconfirmed}
              >
                <div className="resource-assign-row">
                  <label>
                    <input
                      type="checkbox"
                      name={'unit-' + unit.unitId}
                      aria-label={label + ' zuweisen'}
                      checked={selected.has(unit.unitId)}
                      onChange={() => {
                        /* The form handles selection and dirty state. */
                      }}
                    />
                    <span>
                      {unit.name} ·{' '}
                      <span className="resource-unit-ordinal">
                        Einheit {unit.ordinal}
                      </span>
                    </span>
                  </label>
                  <span
                    className="resource-assign-state"
                    data-state={
                      stale
                        ? 'stale'
                        : unit.reason || !unit.available
                          ? 'blocked'
                          : unit.conflicts.length
                            ? 'hold'
                            : 'free'
                    }
                  >
                    {stale
                      ? 'Geändert; Verfügbarkeit erneut prüfen.'
                      : unit.reason === 'import_review_required'
                        ? errors.import_review_required
                        : unit.reason === 'unit_unavailable'
                          ? 'Einheit nicht verfügbar.'
                          : unit.reason
                            ? 'Zeitraum noch offen oder ungültig.'
                            : !unit.available
                              ? 'Belegt oder zeitweise gesperrt.'
                              : unit.conflicts.length
                                ? 'Konkurrierende Vormerkungen vorhanden.'
                                : 'Frei'}
                  </span>
                </div>
                {(!commonBuffer || ownPeriod) && (
                  <p className="resource-assign-buffer">
                    {!commonBuffer && (
                      <>
                        {days(unit.beforeDays)} vorher, {days(unit.afterDays)}{' '}
                        nachher.{' '}
                      </>
                    )}
                    {ownPeriod && <>Eigener Zeitraum gewählt.</>}
                  </p>
                )}
                {unit.conflicts.length > 0 && (
                  <ul className="resource-assign-conflicts">
                    {unit.conflicts.map((conflict) => (
                      <li key={conflict.id}>
                        {conflict.state === 'hold'
                          ? 'Vormerkung'
                          : conflict.state === 'blocked'
                            ? 'Sperre'
                            : 'Feste Buchung'}
                        : {time(conflict.startsAt)} – {time(conflict.endsAt)}
                      </li>
                    ))}
                  </ul>
                )}
                <details>
                  <summary aria-label={'Zeitraum & Details: ' + label}>
                    Zeitraum &amp; Details
                  </summary>
                  <p className="resource-assign-buffer">
                    {unit.code} · {unit.category}. Belegt: {time(unit.startsAt)}{' '}
                    – {time(unit.endsAt)}
                  </p>
                  <label>
                    Zeitraum: {label}
                    <select
                      name={'source-' + unit.unitId}
                      defaultValue={unit.periodSource}
                      onChange={(e) =>
                        setSources((previous) => ({
                          ...previous,
                          [unit.unitId]: e.target.value,
                        }))
                      }
                    >
                      <option value="event">Aus Eventtermin</option>
                      <option value="manual">
                        Eigener Dispositionszeitraum
                      </option>
                    </select>
                  </label>
                  {ownPeriod && (
                    <>
                      <EventTimeField
                        name={'start-' + unit.unitId}
                        label={'Dispositionsbeginn: ' + label}
                        timeZone={event.timeZone}
                        idPrefix="assignment"
                        instant={unit.baseStart}
                        error={errorsByField['start-' + unit.unitId]}
                      />
                      <EventTimeField
                        name={'end-' + unit.unitId}
                        label={'Dispositionsende: ' + label}
                        timeZone={event.timeZone}
                        idPrefix="assignment"
                        instant={unit.baseEnd}
                        error={errorsByField['end-' + unit.unitId]}
                      />
                    </>
                  )}
                  <button
                    type="button"
                    className="secondary-action"
                    onClick={() => void preview(unit)}
                  >
                    Verfügbarkeit prüfen: {label}
                  </button>
                </details>
              </fieldset>
            );
          })}
        </div>
        {!importReview && bookingStatus === 'option' && selected.size > 0 && (
          <fieldset
            disabled={busy || loading || !loaded || locked || unconfirmed}
          >
            <legend>Vormerkung</legend>
            {Array.from(expiryGroups, ([expiry, group]) => (
              <p key={expiry ?? 'none'}>
                {expiryGroups.size > 1 &&
                  group
                    .map((unit) => unit.name + ' · Einheit ' + unit.ordinal)
                    .join(', ') + ' · '}
                {expiry
                  ? 'Vormerkung läuft ab: ' + time(expiry)
                  : 'Vormerkung: Kein automatischer Ablauf'}
              </p>
            ))}
            <p>Die Wiedervorlage ändert die Belegung und ihre Frist nicht.</p>
            <label>
              <input
                type="checkbox"
                checked={callbackEnabled}
                onChange={(e) => setCallbackEnabled(e.target.checked)}
              />
              Wiedervorlage anlegen
            </label>
            {callbackEnabled && (
              <>
                <label>
                  Wiedervorlage am{' '}
                  <input name="callbackDate" type="date" required />
                </label>
                <label>
                  Kontaktweg
                  <select name="callbackChannel" required defaultValue="">
                    <option value="">Bitte wählen</option>
                    <option value="phone">Telefon</option>
                    <option value="email">E-Mail</option>
                    <option value="other">Sonstiger Kontaktweg</option>
                  </select>
                </label>
              </>
            )}
          </fieldset>
        )}
        <div className="resource-assign-save">
          <span aria-live="polite">{selected.size} ausgewählt</span>
          <button
            className="primary-action"
            disabled={busy || loading || !loaded || locked || unconfirmed}
          >
            {importReview
              ? 'Geprüfte Bestandszusage übernehmen'
              : 'Zuweisung speichern'}
          </button>
        </div>
      </form>
    </section>
  );
}
