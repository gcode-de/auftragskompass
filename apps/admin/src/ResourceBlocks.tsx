import { useEffect, useRef, useState } from 'react';
import { EventTimeField } from './EventTimeField.js';
import {
  resolveEventTime,
  type AmbiguousTimeChoice,
  type LocalTime,
} from './event-time.js';
import { StatusLine } from './StatusLine.js';
type Overview = {
  timeZone: string;
  units: {
    id: string;
    name: string;
    code: string;
    ordinal: number;
    enabled: boolean;
    state: string;
  }[];
  blocks: {
    id: string;
    unitId: string;
    startsAt: string;
    endsAt: string;
    timeZone: string;
    state: string;
    reason: string;
  }[];
};
const errors: Record<string, string> = {
  resource_conflict:
    'Der Zeitraum überschneidet sich mit einer festen Buchung oder Sperre.',
  idempotency_conflict:
    'Diese Speicherung wurde bereits mit anderen Werten verarbeitet. Aktuellen Stand prüfen und neue Sperre beginnen.',
  unit_unavailable: 'Diese Einheit ist inaktiv oder archiviert.',
  invalid_period: 'Einen gültigen, noch nicht beendeten Zeitraum angeben.',
  invalid_reason: 'Einen Sperrgrund mit höchstens 200 Zeichen angeben.',
  not_found: 'Sperre nicht gefunden. Liste aktualisieren.',
};
// A local wall clock that does not exist (spring gap) or is still ambiguous
// (autumn overlap) is explained by EventTimeField itself. Saving only has to
// focus that control; the choice select carries its own error text.
function intrinsicField(resolution: LocalTime, name: string) {
  if (resolution.kind === 'nonexistent' || resolution.kind === 'invalid')
    return name;
  if (resolution.kind === 'ambiguous') return name + 'Choice';
  return '';
}
type BlockUnit = Overview['units'][number];
// DESIGN-63 (Nr. 28): the calendar hands unit and day through this pending
// prefill; the management consumes it once and removes it again.
export const blockPrefillKey = 'ak:block-prefill';
type BlockPrefill = {
  unitId?: string;
  startsAt: string;
  endsAt: string;
} | null;
// DESIGN-63 (Nr. 28): one overlap at the period, named before saving.
type Conflict = {
  id: string;
  state: string;
  startsAt: string;
  endsAt: string;
  title: string;
};
// The creation form keeps its own dirty flag inside, so remounting it with a
// new key (after a confirmed save or an explicit adoption) clears both the
// DOM values and that flag together.
function BlockForm({
  draftKey,
  timeZone,
  units,
  prefill,
  errorsByField,
  onDraft,
  onClear,
  onPreview,
  onSubmit,
  disabled,
}: {
  draftKey: number;
  timeZone: string;
  units: BlockUnit[];
  prefill: BlockPrefill;
  errorsByField: Record<string, string>;
  onDraft: (dirty: boolean) => void;
  onClear: (name: string) => void;
  onPreview: (form: HTMLFormElement) => void;
  onSubmit: (form: HTMLFormElement) => void;
  disabled: boolean;
}) {
  return (
    <form
      key={draftKey}
      onChange={(event) => {
        const name = (event.target as HTMLElement).getAttribute('name') ?? '';
        onClear(name);
        if (['unitId', 'reason', 'start', 'end'].includes(name)) onDraft(true);
        // DESIGN-63: a period edit re-runs the conflict preview; the form
        // element is read synchronously, never from a later state update.
        if (
          ['unitId', 'start', 'end', 'startChoice', 'endChoice'].includes(name)
        )
          onPreview(event.currentTarget);
      }}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(event.currentTarget);
      }}
    >
      <fieldset disabled={disabled}>
        <legend>Zeitraum einer Einheit sperren</legend>
        <label>
          Zu sperrende Einheit
          {/* DESIGN-63: a calendar prefill arrives with its unit selected. */}
          <select name="unitId" required defaultValue={prefill?.unitId ?? ''}>
            <option value="">Bitte wählen</option>
            {units.map((unit) => (
              <option
                key={unit.id}
                value={unit.id}
                disabled={!unit.enabled || unit.state !== 'active'}
              >
                {unit.name} · Einheit {unit.ordinal} ({unit.code})
              </option>
            ))}
          </select>
        </label>
        <label>
          Sperrgrund
          <input name="reason" required maxLength={200} />
        </label>
        <EventTimeField
          name="start"
          label="Sperrbeginn"
          timeZone={timeZone}
          idPrefix="block-start"
          instant={prefill?.startsAt ?? null}
          error={errorsByField.start}
        />
        <EventTimeField
          name="end"
          label="Sperrende"
          timeZone={timeZone}
          idPrefix="block-end"
          instant={prefill?.endsAt ?? null}
          error={errorsByField.end}
        />
        <button className="primary-action">Zeitraum sperren</button>
      </fieldset>
    </form>
  );
}

export function ResourceBlocks({ csrfToken }: { csrfToken: string }) {
  const [data, setData] = useState<Overview | null>(null),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [errorsByField, setErrorsByField] = useState<Record<string, string>>({}),
    [reloadWarning, setReloadWarning] = useState(false),
    [message, setMessage] = useState(''),
    // DESIGN-99: only an unread or uncertain list offers a manual reload.
    [stale, setStale] = useState(false);
  // A stored instant keeps its exact instant (offset, seconds, milliseconds)
  // only while the field still shows that very wall clock; EventTimeField owns
  // that comparison and clears it on any edit. The instants come exclusively
  // from the explicit "Zeiten übernehmen" action: a fresh block form starts
  // empty, so saving cannot silently repeat an existing window.
  const [prefill, setPrefill] = useState<BlockPrefill>(null);
  const [draftKey, setDraftKey] = useState(0);
  // An uncertain POST is retried with the same ID until the input changes.
  const request = useRef<{ id: string; body: string } | null>(null);
  // Reports whether the block form holds unsaved input, so adopting a stored
  // window can ask before it discards that draft.
  const [draft, setDraft] = useState(false);
  // DESIGN-63 (Nr. 28): the overlap preview at the period. It only runs for
  // a complete period and never blocks the save, which the exclusion
  // constraint protects independently.
  const [conflicts, setConflicts] = useState<Conflict[] | null>(null);
  const previewSequence = useRef(0);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The rare maintenance management stays one deliberate disclosure; it only
  // exists while it is open (BKP009.2). The state lives in this component, so
  // filters, the editor dialog and hash switches keep it without any storage.
  const [open, setOpen] = useState(false);
  const summary = useRef<HTMLElement>(null);
  const details = useRef<HTMLDetailsElement>(null);
  // Only an explicit adoption moves focus into the form; opening the
  // disclosure leaves focus on the summary and the fields one Tab away.
  const focusForm = useRef(false);

  useEffect(() => {
    if (!open || !focusForm.current) return;
    focusForm.current = false;
    details.current
      ?.querySelector<HTMLElement>('select[name="unitId"]')
      ?.focus({ preventScroll: true });
  }, [open, draftKey]);

  function loadFailed() {
    setStale(true);
    setMessage('Sperren konnten nicht geladen werden.');
  }
  async function refresh() {
    const response = await fetch('/api/v1/resource-blocks');
    if (!response.ok) throw Error('load');
    const result = (await response.json()) as Overview;
    if (!Array.isArray(result.units) || !Array.isArray(result.blocks))
      throw Error('load');
    setData(result);
    setStale(false);
  }
  useEffect(() => {
    void refresh()
      .catch(loadFailed)
      .finally(() => setLoading(false));
  }, []);
  // DESIGN-63 (Nr. 28): the calendar hands unit and day through the pending
  // prefill. It is consumed exactly once, when the resources page becomes
  // visible (hash switch) or on a mount that still carries the handover; the
  // storage never survives that, so a reload cannot reopen it silently.
  useEffect(() => {
    const consume = () => {
      if (window.location.hash.slice(1) !== 'resources') return;
      const raw = sessionStorage.getItem(blockPrefillKey);
      if (!raw) return;
      sessionStorage.removeItem(blockPrefillKey);
      let handed: { unitId?: string; startsAt?: string; endsAt?: string };
      try {
        handed = JSON.parse(raw);
      } catch {
        return;
      }
      if (!handed.unitId || !handed.startsAt || !handed.endsAt) return;
      setPrefill({
        unitId: handed.unitId,
        startsAt: handed.startsAt,
        endsAt: handed.endsAt,
      });
      setDraftKey((current) => current + 1);
      setDraft(true);
      focusForm.current = true;
      setOpen(true);
    };
    consume();
    window.addEventListener('hashchange', consume);
    window.addEventListener('popstate', consume);
    return () => {
      window.removeEventListener('hashchange', consume);
      window.removeEventListener('popstate', consume);
    };
  }, []);
  // DESIGN-63 (Nr. 28): a calendar handover arrives with a complete period
  // and previews its overlaps right away; a fresh form starts without one.
  useEffect(() => {
    if (!prefill?.unitId) return;
    void queryConflicts(prefill.unitId, prefill.startsAt, prefill.endsAt);
  }, [prefill]);
  useEffect(() => {
    setConflicts(null);
  }, [draftKey]);
  useEffect(
    () => () => {
      if (previewTimer.current) clearTimeout(previewTimer.current);
    },
    [],
  );
  function clearFieldError(name: string) {
    const base = name.replace(/Choice$/, '');
    setErrorsByField((current) => {
      const next = { ...current };
      delete next[base];
      return next;
    });
  }
  // DESIGN-63 (Nr. 28): query the overlaps at an exact period; a stale
  // answer never replaces the newer one, and a failed preview stays silent
  // because the save keeps its own protection.
  async function queryConflicts(
    unitId: string,
    startsAt: string,
    endsAt: string,
  ) {
    const sequence = ++previewSequence.current;
    try {
      const response = await fetch(
        '/api/v1/resource-blocks/conflicts?unitId=' +
          encodeURIComponent(unitId) +
          '&startsAt=' +
          encodeURIComponent(startsAt) +
          '&endsAt=' +
          encodeURIComponent(endsAt),
      );
      if (!response.ok) throw Error('preview');
      const result = (await response.json()) as { conflicts?: unknown };
      if (sequence !== previewSequence.current) return;
      setConflicts(
        Array.isArray(result.conflicts)
          ? (result.conflicts as Conflict[])
          : null,
      );
    } catch {
      if (sequence === previewSequence.current) setConflicts(null);
    }
  }
  // DESIGN-63: a period edit debounces the preview; an incomplete period
  // clears it without querying.
  function previewFromForm(form: HTMLFormElement) {
    if (previewTimer.current) clearTimeout(previewTimer.current);
    previewTimer.current = setTimeout(() => {
      if (!data) return;
      const fields = new FormData(form),
        value = (key: string) => String(fields.get(key) ?? ''),
        resolved = (name: 'start' | 'end') => {
          const choice = value(name + 'Choice');
          return resolveEventTime(value(name), data!.timeZone, {
            originalInstant:
              prefill?.[name === 'start' ? 'startsAt' : 'endsAt'] ?? null,
            choice:
              choice === 'earlier' || choice === 'later'
                ? (choice as AmbiguousTimeChoice)
                : '',
          });
        };
      const start = resolved('start'),
        end = resolved('end'),
        unitId = value('unitId');
      if (
        !unitId ||
        start.kind !== 'unique' ||
        end.kind !== 'unique' ||
        Date.parse(start.instant) >= Date.parse(end.instant)
      ) {
        setConflicts(null);
        return;
      }
      void queryConflicts(unitId, start.instant, end.instant);
    }, 250);
  }
  async function save(form: HTMLFormElement) {
    const fields = new FormData(form),
      value = (key: string) => String(fields.get(key) ?? ''),
      // An adopted window is kept byte for byte while its wall clock and saved
      // offset stay unchanged. Every other input resolves freshly in the tenant
      // timezone, so no earlier offset can leak across a date change.
      resolved = (name: 'start' | 'end', storedInstant: string | null) => {
        const choice = value(name + 'Choice');
        return resolveEventTime(value(name), data!.timeZone, {
          originalInstant: storedInstant,
          choice:
            choice === 'earlier' || choice === 'later'
              ? (choice as AmbiguousTimeChoice)
              : '',
        });
      },
      nextErrors: Record<string, string> = {};
    let focus = '';
    // Resolve before any await so the synchronous form values decide.
    const start = resolved('start', prefill?.startsAt ?? null),
      end = resolved('end', prefill?.endsAt ?? null);
    const mark = (name: string) => {
      if (!focus) focus = name;
    };
    // Validate in DOM order so the first reported problem is also focused.
    for (const [name, resolution] of [
      ['start', start],
      ['end', end],
    ] as const) {
      const field = intrinsicField(resolution, name);
      if (field) mark(field);
      else if (resolution.kind === 'empty') {
        nextErrors[name] =
          name === 'start'
            ? 'Bitte einen Sperrbeginn angeben.'
            : 'Bitte ein Sperrende angeben.';
        mark(name);
      }
    }
    if (
      start.kind === 'unique' &&
      end.kind === 'unique' &&
      Date.parse(start.instant) >= Date.parse(end.instant)
    ) {
      nextErrors.end = 'Das Sperrende muss nach dem Beginn liegen.';
      mark('end');
    }
    if (focus) {
      setErrorsByField(nextErrors);
      setMessage('Sperrzeiten prüfen: markierte Felder korrigieren.');
      form.querySelector<HTMLElement>(`[name="${focus}"]`)?.focus();
      return;
    }
    setErrorsByField({});
    setBusy(true);
    setMessage('');
    try {
      const input = {
        unitId: value('unitId'),
        reason: value('reason'),
        startsAt: start.kind === 'unique' ? start.instant : '',
        endsAt: end.kind === 'unique' ? end.instant : '',
      };
      const body = JSON.stringify(input);
      // Retry an uncertain request with the same ID; changed input starts a new intent.
      if (request.current?.body !== body)
        request.current = { id: crypto.randomUUID(), body };
      const response = await fetch('/api/v1/resource-blocks', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ ...input, requestId: request.current.id }),
      });
      if (!response.ok) {
        const error = (await response.json()) as { error: string };
        setStale(['not_found', 'idempotency_conflict'].includes(error.error));
        setMessage(
          errors[error.error] ??
            'Sperre konnte nicht gespeichert werden. Eingaben und Anmeldung prüfen.',
        );
        return;
      }
      // The POST is confirmed. Report it first; a failing reload is a refresh
      // problem, not a reason to send the block again.
      setMessage('Zeitraum gesperrt.');
      request.current = null;
      form.reset();
      // The remount clears the loaded values; the next block is a new one.
      setPrefill(null);
      setDraftKey((current) => current + 1);
      // A confirmed save leaves no draft behind, so closing never asks.
      setDraft(false);
      try {
        await refresh();
        setReloadWarning(false);
      } catch {
        setReloadWarning(true);
      }
    } catch {
      setStale(true);
      setMessage(
        'Verbindung fehlgeschlagen. Vor erneutem Speichern den aktuellen Stand prüfen.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function release(id: string) {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(
        '/api/v1/resource-blocks/' + id + '/release',
        { method: 'POST', headers: { 'x-csrf-token': csrfToken } },
      );
      if (!response.ok) {
        const error = (await response.json()) as { error: string };
        setStale(['not_found', 'idempotency_conflict'].includes(error.error));
        setMessage(
          errors[error.error] ??
            'Sperre konnte nicht freigegeben werden. Anmeldung prüfen.',
        );
        return;
      }
      await refresh();
      setMessage('Sperre freigegeben.');
    } catch {
      setStale(true);
      setMessage(
        'Verbindung fehlgeschlagen. Den aktuellen Stand vor einer Wiederholung laden.',
      );
    } finally {
      setBusy(false);
    }
  }
  function retryLoad() {
    setLoading(true);
    setReloadWarning(false);
    void refresh()
      .catch(loadFailed)
      .finally(() => setLoading(false));
  }
  function time(value: string, zone: string) {
    return new Intl.DateTimeFormat('de-DE', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: zone,
    }).format(new Date(value));
  }
  function toggle() {
    if (!open) {
      setOpen(true);
      return;
    }
    // A running request must not be unmounted mid-flight: the form keeps its
    // draft and the retry keeps its request ID.
    if (busy) return;
    if (
      draft &&
      !window.confirm(
        'Ungespeicherte Sperrzeiten verwerfen und die Sperrverwaltung schließen?',
      )
    )
      return;
    // Closing discards what the form showed; the next opening starts empty.
    setOpen(false);
    setDraft(false);
    setPrefill(null);
    setErrorsByField({});
    setDraftKey((current) => current + 1);
    summary.current?.focus({ preventScroll: true });
  }
  const current = (data?.blocks ?? [])
    .filter(
      (block) =>
        block.state === 'blocked' && Date.parse(block.endsAt) > Date.now(),
    )
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return (
    <section
      aria-label="Zeitweise Ressourcensperren"
      aria-busy={loading || busy}
    >
      <h2>Sperrzeiten</h2>
      <StatusLine message={message} />
      {reloadWarning && (
        <div className="reload-warning">
          <p role="alert">
            Sperre gespeichert, aber die Sperrliste konnte nicht neu geladen
            werden. Nicht erneut speichern.
          </p>
          <button
            type="button"
            className="tertiary-action"
            disabled={busy}
            onClick={retryLoad}
          >
            Sperrliste erneut laden
          </button>
        </div>
      )}
      {stale && (
        <button
          type="button"
          className="tertiary-action"
          disabled={busy || loading}
          onClick={() => {
            setLoading(true);
            void refresh()
              .catch(loadFailed)
              .finally(() => setLoading(false));
          }}
        >
          Sperren aktualisieren
        </button>
      )}
      {loading && <p>Sperren werden geladen …</p>}
      {/* Without a loaded overview there is nothing to disclose: the error and
          the reload control above stay the only offered next steps. */}
      {/* DESIGN-110: what is blocked now or soon stands in view; only changing
          it is the deliberate step below. */}
      {data && !open && current.length > 0 && (
        <ul className="block-list">
          {current.map((block) => {
            const unit = data.units.find((entry) => entry.id === block.unitId);
            return (
              <li key={block.id}>
                <strong>
                  {unit
                    ? unit.name + ' · Einheit ' + unit.ordinal
                    : 'Historische Einheit'}
                </strong>
                <span>
                  {time(block.startsAt, block.timeZone)} bis{' '}
                  {time(block.endsAt, block.timeZone)}
                </span>
                <span className="muted">{block.reason}</span>
              </li>
            );
          })}
        </ul>
      )}
      {data && !open && !current.length && (
        <p className="muted">Zurzeit ist nichts gesperrt.</p>
      )}
      {data && (
        <details className="resource-blocks" open={open} ref={details}>
          <summary
            ref={summary}
            onClick={(event) => {
              // The disclosure guards an unsaved draft itself, so the native
              // toggle must not run behind that guard.
              event.preventDefault();
              toggle();
            }}
          >
            {open ? 'Sperrverwaltung schließen' : 'Sperrverwaltung öffnen'}
          </summary>
          {open && (
            <>
              <p>
                Für Wartung, Reparatur oder Eigenbedarf. Die Zeiten gelten in{' '}
                {data.timeZone} und genau so, ohne zusätzliche Transportpuffer.
              </p>
              <BlockForm
                draftKey={draftKey}
                timeZone={data.timeZone}
                units={data.units}
                prefill={prefill}
                errorsByField={errorsByField}
                onDraft={setDraft}
                onClear={clearFieldError}
                onPreview={previewFromForm}
                onSubmit={(form) => void save(form)}
                disabled={busy || loading}
              />
              {/* DESIGN-63 (Nr. 28): the overlaps at the period, explained
                  before saving; a hard one is rejected by the save itself. */}
              {conflicts && data && (
                <div>
                  {conflicts.length ? (
                    <>
                      <p>
                        {conflicts.some((row) => row.state !== 'hold')
                          ? 'Harte Überschneidung: Speichern wird abgelehnt, bis sie aufgelöst ist.'
                          : 'Weiche Überschneidung mit einer Vormerkung: Speichern ist möglich, der Konflikt bleibt sichtbar.'}
                      </p>
                      <ul>
                        {conflicts.map((row) => (
                          <li key={row.id}>
                            {row.state === 'hold'
                              ? 'Vormerkung'
                              : row.state === 'blocked'
                                ? 'Sperre'
                                : 'Gebucht'}{' '}
                            – {row.title} – {time(row.startsAt, data.timeZone)}{' '}
                            bis {time(row.endsAt, data.timeZone)}
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <p>Keine Überschneidungen am Zeitraum.</p>
                  )}
                </div>
              )}
              {!data.blocks.length && <p>Noch keine zeitweisen Sperren.</p>}
              <ul>
                {data.blocks.map((block) => {
                  const unit = data.units.find(
                    (unit) => unit.id === block.unitId,
                  );
                  return (
                    <li key={block.id}>
                      {block.reason || 'Zeitweise Sperre'} –{' '}
                      {unit
                        ? unit.name + ' · Einheit ' + unit.ordinal
                        : 'Historische Einheit'}{' '}
                      – {time(block.startsAt, block.timeZone)} bis{' '}
                      {time(block.endsAt, block.timeZone)} –{' '}
                      {block.state === 'released' ? 'Freigegeben' : 'Gesperrt'}{' '}
                      <button
                        type="button"
                        className="tertiary-action"
                        disabled={busy || loading}
                        onClick={() => {
                          // Looking at a stored window never replaces the draft on its
                          // own; the operator either edits on or discards it.
                          if (
                            draft &&
                            !window.confirm(
                              'Gespeicherte Sperrzeiten in das Formular übernehmen und den aktuellen Entwurf ersetzen?',
                            )
                          )
                            return;
                          setPrefill({
                            startsAt: block.startsAt,
                            endsAt: block.endsAt,
                          });
                          setDraftKey((current) => current + 1);
                          // The form now holds unsaved input, and the adopted
                          // window is only useful once it is actually shown.
                          setDraft(true);
                          focusForm.current = true;
                          setOpen(true);
                        }}
                      >
                        Zeiten übernehmen: {block.reason || 'Zeitweise Sperre'}
                      </button>
                      {block.state === 'blocked' && (
                        <button
                          type="button"
                          className="secondary-action"
                          disabled={busy || loading}
                          onClick={() => void release(block.id)}
                        >
                          Sperre freigeben: {block.reason || 'Zeitweise Sperre'}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </details>
      )}
    </section>
  );
}
