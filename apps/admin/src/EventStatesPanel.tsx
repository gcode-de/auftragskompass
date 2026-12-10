import { useEffect, useRef, useState } from 'react';
import { registerUnsavedChanges } from './unsaved-changes.js';

// STATUS-01: the tenant's event statuses, grouped by the five base statuses.
// The base decides what a status does (reservations, deadlines, filters); the
// name and emoji are free. The last status of a base can be renamed, never
// deleted - an event always needs a status.
export type EventState = {
  id: string;
  baseStatus: string;
  name: string;
  emoji: string;
  position: number;
  version: number;
  eventCount?: number;
};
export const baseStatuses = [
  ['inquiry', 'Anfrage'],
  ['option', 'Option'],
  ['booked', 'Gebucht'],
  ['unavailable', 'Nicht verfügbar'],
  ['cancelled', 'Annulliert'],
] as const;
const baseHints: Record<string, string> = {
  inquiry: 'zählt als offene Anfrage',
  option: 'Ressourcen werden vorgemerkt',
  booked: 'Ressourcen werden fest reserviert',
  unavailable: 'Termin war nicht verfügbar',
  cancelled: 'mit Absagegrund',
};
/** The label shown for an event: its own status, else the first of its base. */
export function stateLabel(
  states: EventState[],
  status: string,
  stateId?: string | null,
) {
  const state =
    states.find((entry) => entry.id === stateId) ??
    states.find((entry) => entry.baseStatus === status);
  if (!state) return undefined;
  return state.emoji ? state.emoji + ' ' + state.name : state.name;
}

type Draft = {
  baseStatus: string;
  name: string;
  emoji: string;
  position: number;
};
const empty: Draft = {
  baseStatus: 'option',
  name: '',
  emoji: '',
  position: 10,
};

export function EventStatesPanel({ csrfToken }: { csrfToken: string }) {
  const editor = useRef<HTMLDetailsElement>(null),
    nameInput = useRef<HTMLInputElement>(null),
    saving = useRef(false);
  const [rows, setRows] = useState<EventState[]>([]),
    [editing, setEditing] = useState<EventState | null>(null),
    [draft, setDraft] = useState<Draft>(empty),
    [removing, setRemoving] = useState<EventState | null>(null),
    [replacement, setReplacement] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [loadFailed, setLoadFailed] = useState(false);
  const baseline: Draft = editing ?? empty;
  const dirty =
    draft.name !== baseline.name ||
    draft.emoji !== baseline.emoji ||
    draft.position !== baseline.position ||
    draft.baseStatus !== baseline.baseStatus;
  useEffect(() => registerUnsavedChanges(() => dirty), [dirty]);
  async function refresh() {
    const response = await fetch('/api/v1/event-states');
    if (!response.ok) throw new Error('load');
    setRows((await response.json()) as EventState[]);
    setLoadFailed(false);
  }
  useEffect(() => {
    void refresh().catch(() => setLoadFailed(true));
  }, []);
  function failureText(error: string) {
    return error === 'conflict'
      ? 'Inzwischen geändert. Bitte Liste neu laden und erneut bearbeiten.'
      : error === 'name_exists'
        ? 'Diesen Namen gibt es schon.'
        : error === 'last_of_base'
          ? 'Der letzte Status eines Grundstatus kann nur umbenannt werden.'
          : 'Speichern fehlgeschlagen. Bitte Eingabe und Anmeldung prüfen.';
  }
  async function send(url: string, method: string, body?: unknown) {
    if (saving.current) return false;
    saving.current = true;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(url, {
        method,
        headers: {
          ...(body ? { 'content-type': 'application/json' } : {}),
          'x-csrf-token': csrfToken,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      if (!response.ok) {
        const result = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        setMessage(failureText(result.error ?? ''));
        return false;
      }
      await refresh().catch(() =>
        setMessage('Gespeichert, aber die Liste konnte nicht geladen werden.'),
      );
      return true;
    } catch {
      setMessage('Verbindung fehlgeschlagen. Deine Eingabe bleibt erhalten.');
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  async function save() {
    const body = {
      name: draft.name,
      emoji: draft.emoji,
      position: draft.position,
    };
    const done = editing
      ? await send('/api/v1/event-states/' + editing.id, 'PUT', {
          ...body,
          version: editing.version,
        })
      : await send('/api/v1/event-states', 'POST', {
          ...body,
          baseStatus: draft.baseStatus,
        });
    if (!done) return;
    setEditing(null);
    setDraft(empty);
    if (editor.current) editor.current.open = false;
    setMessage('Gespeichert.');
  }
  async function remove(state: EventState) {
    const query =
      '?version=' +
      state.version +
      (replacement ? '&replacementId=' + replacement : '');
    if (await send('/api/v1/event-states/' + state.id + query, 'DELETE')) {
      setRemoving(null);
      setMessage('„' + state.name + '“ gelöscht.');
    }
  }
  return (
    <section aria-label="Event-Status" className="event-states">
      <h2>Event-Status</h2>
      <p>
        Jeder Status gehört zu einem Grundstatus. Der Grundstatus steuert
        Reservierungen, Fristen und Filter; Name und Emoji sind frei.
      </p>
      {loadFailed && <p role="alert">Status konnten nicht geladen werden.</p>}
      <p role="status">{message}</p>
      {baseStatuses.map(([code, label]) => {
        const group = rows.filter((row) => row.baseStatus === code);
        return (
          <div key={code} className="event-states-group">
            <h3>
              {label} <small>· {baseHints[code]}</small>
            </h3>
            <ul className="master-data-list">
              {group.map((row) => {
                const siblings = group.filter((entry) => entry.id !== row.id);
                return (
                  <li key={row.id}>
                    <span>
                      {row.emoji && (
                        <span aria-hidden="true">{row.emoji} </span>
                      )}
                      {row.name}
                      {row.eventCount ? (
                        <small>
                          {' '}
                          · {row.eventCount}{' '}
                          {row.eventCount === 1 ? 'Event' : 'Events'}
                        </small>
                      ) : null}
                    </span>{' '}
                    <button
                      type="button"
                      className="secondary-action"
                      disabled={busy}
                      aria-label={'Bearbeiten: ' + row.name}
                      onClick={() => {
                        if (
                          dirty &&
                          !window.confirm('Ungespeicherte Eingaben verwerfen?')
                        )
                          return;
                        setRemoving(null);
                        setEditing(row);
                        setDraft({
                          baseStatus: row.baseStatus,
                          name: row.name,
                          emoji: row.emoji,
                          position: row.position,
                        });
                        if (editor.current) editor.current.open = true;
                        nameInput.current?.focus();
                      }}
                    >
                      Bearbeiten
                    </button>{' '}
                    <button
                      type="button"
                      className="tertiary-action"
                      disabled={busy || !siblings.length}
                      title={
                        siblings.length
                          ? undefined
                          : 'Letzter Status von „' +
                            label +
                            '“ – nur umbenennen möglich.'
                      }
                      aria-label={'Löschen: ' + row.name}
                      onClick={() => {
                        setRemoving(row);
                        setReplacement(siblings[0]!.id);
                      }}
                    >
                      Löschen
                    </button>
                    {removing?.id === row.id && (
                      <div
                        className="event-states-remove"
                        role="group"
                        aria-label={'„' + row.name + '“ löschen'}
                      >
                        <label>
                          Events mit diesem Status bekommen
                          <select
                            value={replacement}
                            onChange={(event) =>
                              setReplacement(event.target.value)
                            }
                          >
                            {siblings.map((entry) => (
                              <option key={entry.id} value={entry.id}>
                                {entry.emoji ? entry.emoji + ' ' : ''}
                                {entry.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button
                          type="button"
                          className="secondary-action"
                          disabled={busy}
                          onClick={() => void remove(row)}
                        >
                          Endgültig löschen
                        </button>
                        <button
                          type="button"
                          className="tertiary-action"
                          disabled={busy}
                          onClick={() => setRemoving(null)}
                        >
                          Abbrechen
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      <details className="master-data-editor" ref={editor}>
        <summary>
          {editing ? 'Status bearbeiten' : 'Status hinzufügen'}
          {dirty && <span> · Ungespeichert</span>}
        </summary>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <fieldset disabled={busy}>
            <legend>{editing ? 'Status bearbeiten' : 'Neuer Status'}</legend>
            <label htmlFor="event-state-name">Name</label>
            <input
              ref={nameInput}
              id="event-state-name"
              required
              maxLength={60}
              value={draft.name}
              onChange={(event) =>
                setDraft({ ...draft, name: event.target.value })
              }
            />
            <label htmlFor="event-state-emoji">Emoji (optional)</label>
            <input
              id="event-state-emoji"
              maxLength={16}
              value={draft.emoji}
              onChange={(event) =>
                setDraft({ ...draft, emoji: event.target.value })
              }
            />
            <label htmlFor="event-state-base">Grundstatus</label>
            <select
              id="event-state-base"
              value={draft.baseStatus}
              disabled={editing !== null}
              onChange={(event) =>
                setDraft({ ...draft, baseStatus: event.target.value })
              }
            >
              {baseStatuses.map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
            <label htmlFor="event-state-position">Sortierung</label>
            <input
              id="event-state-position"
              type="number"
              min={0}
              max={9999}
              required
              value={draft.position}
              onChange={(event) =>
                setDraft({ ...draft, position: Number(event.target.value) })
              }
            />
            <button className="secondary-action">Speichern</button>
            {editing && (
              <button
                type="button"
                className="tertiary-action"
                onClick={() => {
                  setEditing(null);
                  setDraft(empty);
                }}
              >
                Abbrechen
              </button>
            )}
          </fieldset>
        </form>
      </details>
    </section>
  );
}
