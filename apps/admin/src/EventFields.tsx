import { useEffect, useRef, useState } from 'react';
import { registerUnsavedChanges } from './unsaved-changes.js';
import { Snackbar } from './Snackbar.js';
import { StatusLine } from './StatusLine.js';

// FIELDS-01: tenant-defined event fields. The settings list defines them; the
// event record fills them in, each value saved on its own when it is left.
export type EventFieldKind =
  'text' | 'textarea' | 'number' | 'date' | 'select' | 'checkbox';
export type EventField = {
  id: string;
  label: string;
  kind: EventFieldKind;
  options: string[];
  position: number;
  version: number;
  valueCount: number;
};
type Value = string | number | boolean;

// FIELDS-02: package and source can be renamed or hidden. Every form reads
// the same answer; a hidden field stays in the form (values are kept), only
// out of sight.
export type BuiltinKey = 'package' | 'source';
export type BuiltinField = {
  key: BuiltinKey;
  label: string;
  hidden: boolean;
  version: number;
};
export const builtinDefaults: Record<BuiltinKey, BuiltinField> = {
  package: {
    key: 'package',
    label: 'Fotobox-Paket',
    hidden: false,
    version: 0,
  },
  source: { key: 'source', label: 'Anfragequelle', hidden: false, version: 0 },
};
let builtinCache: Promise<Record<BuiltinKey, BuiltinField>> | null = null;
const builtinListeners = new Set<() => void>();
function loadBuiltins() {
  builtinCache ??= fetch('/api/v1/event-builtin-fields')
    .then(async (response) => {
      const rows: unknown = response.ok ? await response.json() : null;
      const next = { ...builtinDefaults };
      if (Array.isArray(rows))
        for (const row of rows as BuiltinField[])
          if (row && row.key in next) next[row.key] = row;
      return next;
    })
    .catch(() => {
      builtinCache = null;
      return builtinDefaults;
    });
  return builtinCache;
}
/** Forget the cached answer, e.g. after a change in the settings. */
export function refreshBuiltinFields() {
  builtinCache = null;
  builtinListeners.forEach((listener) => listener());
}
export function useBuiltinFields() {
  const [fields, setFields] = useState(builtinDefaults);
  useEffect(() => {
    let current = true;
    const load = () =>
      void loadBuiltins().then((next) => current && setFields(next));
    load();
    builtinListeners.add(load);
    return () => {
      current = false;
      builtinListeners.delete(load);
    };
  }, []);
  return fields;
}
export const fieldKinds: [EventFieldKind, string][] = [
  ['text', 'Text, einzeilig'],
  ['textarea', 'Text, mehrzeilig'],
  ['number', 'Zahl'],
  ['date', 'Datum'],
  ['select', 'Auswahl'],
  ['checkbox', 'Ja/Nein'],
];
const kindLabel = Object.fromEntries(fieldKinds) as Record<
  EventFieldKind,
  string
>;

type Draft = {
  label: string;
  kind: EventFieldKind;
  options: string;
  position: number;
};
const empty: Draft = { label: '', kind: 'text', options: '', position: 10 };
const optionList = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

function failureText(error: string) {
  return error === 'conflict'
    ? 'Inzwischen geändert. Bitte Liste neu laden und erneut bearbeiten.'
    : error === 'label_exists'
      ? 'Diesen Feldnamen gibt es schon.'
      : error === 'invalid_options'
        ? 'Eine Auswahl braucht mindestens eine Option, jede nur einmal.'
        : error === 'invalid_target'
          ? 'Die Werte können nur in ein Feld derselben Art übernommen werden.'
          : 'Speichern fehlgeschlagen. Bitte Eingabe und Anmeldung prüfen.';
}

export function EventFieldsPanel({ csrfToken }: { csrfToken: string }) {
  const editor = useRef<HTMLDetailsElement>(null),
    labelInput = useRef<HTMLInputElement>(null),
    saving = useRef(false);
  const builtins = useBuiltinFields(),
    [builtinDraft, setBuiltinDraft] = useState<BuiltinField | null>(null);
  const [rows, setRows] = useState<EventField[]>([]),
    [editing, setEditing] = useState<EventField | null>(null),
    [draft, setDraft] = useState<Draft>(empty),
    [removing, setRemoving] = useState<EventField | null>(null),
    [target, setTarget] = useState(''),
    [message, setMessage] = useState(''),
    [notice, setNotice] = useState(''),
    [loadFailed, setLoadFailed] = useState(false),
    [busy, setBusy] = useState(false);
  const baseline: Draft = editing
    ? { ...editing, options: editing.options.join('\n') }
    : empty;
  const dirty =
    draft.label !== baseline.label ||
    draft.kind !== baseline.kind ||
    draft.options !== baseline.options ||
    draft.position !== baseline.position;
  useEffect(() => registerUnsavedChanges(() => dirty), [dirty]);
  async function refresh() {
    const response = await fetch('/api/v1/event-fields');
    if (!response.ok) throw new Error('load');
    setRows((await response.json()) as EventField[]);
    setLoadFailed(false);
  }
  useEffect(() => {
    void refresh().catch(() => setLoadFailed(true));
  }, []);
  async function send(url: string, method: string, body?: unknown) {
    if (saving.current) return false;
    saving.current = true;
    setBusy(true);
    setMessage('');
    setNotice('');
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
      label: draft.label,
      options: draft.kind === 'select' ? optionList(draft.options) : [],
      position: draft.position,
    };
    const done = editing
      ? await send('/api/v1/event-fields/' + editing.id, 'PUT', {
          ...body,
          version: editing.version,
        })
      : await send('/api/v1/event-fields', 'POST', {
          ...body,
          kind: draft.kind,
        });
    if (!done) return;
    setEditing(null);
    setDraft(empty);
    if (editor.current) editor.current.open = false;
    setNotice('Gespeichert.');
  }
  async function saveBuiltin(field: BuiltinField) {
    if (
      await send('/api/v1/event-builtin-fields/' + field.key, 'PUT', {
        label: field.label,
        hidden: field.hidden,
        version: builtins[field.key].version,
      })
    ) {
      refreshBuiltinFields();
      setBuiltinDraft(null);
      setNotice('Gespeichert.');
    }
  }
  async function remove(field: EventField) {
    const query =
      '?version=' + field.version + (target ? '&targetId=' + target : '');
    if (await send('/api/v1/event-fields/' + field.id + query, 'DELETE')) {
      setRemoving(null);
      setNotice('„' + field.label + '“ gelöscht.');
    }
  }
  return (
    <section aria-label="Eigene Felder" className="event-fields-settings">
      <h2>Eigene Felder</h2>
      <p>
        Zusätzliche Angaben für jedes Event, etwa Gästezahl, Motto oder
        Hintergrund. Sie stehen im Event unter den Stammdaten. Die eingebauten
        Felder lassen sich umbenennen oder ausblenden; ihre Werte bleiben
        erhalten.
      </p>
      {loadFailed && <p role="alert">Felder konnten nicht geladen werden.</p>}
      <StatusLine message={message} />
      <Snackbar message={notice} />
      <ul className="master-data-list">
        {Object.values(builtins).map((field) =>
          builtinDraft?.key === field.key ? (
            <li key={field.key}>
              <form
                className="event-builtin-edit"
                aria-label={'Feld „' + field.label + '“ bearbeiten'}
                onSubmit={(event) => {
                  event.preventDefault();
                  void saveBuiltin(builtinDraft);
                }}
              >
                <label>
                  Feldname
                  <input
                    required
                    maxLength={80}
                    value={builtinDraft.label}
                    onChange={(event) =>
                      setBuiltinDraft({
                        ...builtinDraft,
                        label: event.target.value,
                      })
                    }
                  />
                </label>
                <button className="secondary-action" disabled={busy}>
                  Speichern
                </button>
                <button
                  type="button"
                  className="tertiary-action"
                  onClick={() => setBuiltinDraft(null)}
                >
                  Abbrechen
                </button>
              </form>
            </li>
          ) : (
            <li key={field.key}>
              <span>
                {field.label}
                <small>
                  {' '}
                  · eingebaut{field.hidden ? ' · ausgeblendet' : ''}
                </small>
              </span>{' '}
              <button
                type="button"
                className="secondary-action"
                disabled={busy}
                aria-label={'Umbenennen: ' + field.label}
                onClick={() => setBuiltinDraft(field)}
              >
                Umbenennen
              </button>{' '}
              <button
                type="button"
                className="tertiary-action"
                disabled={busy}
                aria-label={
                  (field.hidden ? 'Einblenden: ' : 'Ausblenden: ') + field.label
                }
                onClick={() =>
                  void saveBuiltin({ ...field, hidden: !field.hidden })
                }
              >
                {field.hidden ? 'Einblenden' : 'Ausblenden'}
              </button>
            </li>
          ),
        )}
        {rows.map((row) => {
          const siblings = rows.filter(
            (entry) => entry.id !== row.id && entry.kind === row.kind,
          );
          return (
            <li key={row.id}>
              <span>
                {row.label}
                <small>
                  {' '}
                  · {kindLabel[row.kind]}
                  {row.kind === 'select' && ': ' + row.options.join(', ')}
                  {row.valueCount
                    ? ' · ' +
                      row.valueCount +
                      (row.valueCount === 1 ? ' Event' : ' Events')
                    : ''}
                </small>
              </span>{' '}
              <button
                type="button"
                className="secondary-action"
                disabled={busy}
                aria-label={'Bearbeiten: ' + row.label}
                onClick={() => {
                  if (
                    dirty &&
                    !window.confirm('Ungespeicherte Eingaben verwerfen?')
                  )
                    return;
                  setRemoving(null);
                  setEditing(row);
                  setDraft({ ...row, options: row.options.join('\n') });
                  if (editor.current) editor.current.open = true;
                  labelInput.current?.focus();
                }}
              >
                Bearbeiten
              </button>{' '}
              <button
                type="button"
                className="tertiary-action"
                disabled={busy}
                aria-label={'Löschen: ' + row.label}
                onClick={() => {
                  setRemoving(row);
                  setTarget('');
                }}
              >
                Löschen
              </button>
              {removing?.id === row.id && (
                <div
                  className="event-states-remove"
                  role="group"
                  aria-label={'„' + row.label + '“ löschen'}
                >
                  {row.valueCount ? (
                    <label>
                      Werte aus {row.valueCount}{' '}
                      {row.valueCount === 1 ? 'Event' : 'Events'}
                      <select
                        value={target}
                        onChange={(event) => setTarget(event.target.value)}
                      >
                        <option value="">verwerfen</option>
                        {siblings.map((entry) => (
                          <option key={entry.id} value={entry.id}>
                            übernehmen in „{entry.label}“
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <p>Kein Event hat hier einen Wert.</p>
                  )}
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
      <details className="master-data-editor" ref={editor}>
        <summary>
          {editing ? 'Feld bearbeiten' : 'Feld hinzufügen'}
          {dirty && <span> · Ungespeichert</span>}
        </summary>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <fieldset disabled={busy}>
            <legend>{editing ? 'Feld bearbeiten' : 'Neues Feld'}</legend>
            <label htmlFor="event-field-label">Feldname</label>
            <input
              ref={labelInput}
              id="event-field-label"
              required
              maxLength={80}
              value={draft.label}
              onChange={(event) =>
                setDraft({ ...draft, label: event.target.value })
              }
            />
            <label htmlFor="event-field-kind">Art</label>
            <select
              id="event-field-kind"
              value={draft.kind}
              disabled={editing !== null}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  kind: event.target.value as EventFieldKind,
                })
              }
            >
              {fieldKinds.map(([kind, label]) => (
                <option key={kind} value={kind}>
                  {label}
                </option>
              ))}
            </select>
            {draft.kind === 'select' && (
              <>
                <label htmlFor="event-field-options">
                  Optionen (eine pro Zeile)
                </label>
                <textarea
                  id="event-field-options"
                  required
                  value={draft.options}
                  onChange={(event) =>
                    setDraft({ ...draft, options: event.target.value })
                  }
                />
              </>
            )}
            <label htmlFor="event-field-position">Sortierung</label>
            <input
              id="event-field-position"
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

function without<T>(record: Record<string, T>, key: string) {
  const next = { ...record };
  delete next[key];
  return next;
}

/** The input text of a stored value; numbers keep their dot form. */
function shown(value: Value | undefined) {
  return value === undefined || typeof value === 'boolean' ? '' : String(value);
}

export function EventCustomFields({
  eventId,
  csrfToken,
}: {
  eventId: string;
  csrfToken: string;
}) {
  const [fields, setFields] = useState<EventField[]>([]),
    [values, setValues] = useState<Record<string, Value>>({}),
    [drafts, setDrafts] = useState<Record<string, string>>({}),
    [message, setMessage] = useState(''),
    [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    void fetch('/api/v1/events/' + eventId + '/fields')
      .then(async (response) => {
        if (!response.ok) throw new Error('load');
        const result = (await response.json()) as {
          fields: EventField[];
          values: Record<string, Value>;
        };
        // Only a real answer counts; anything else leaves the area away.
        if (!current || !Array.isArray(result.fields)) return;
        setFields(result.fields);
        setValues(result.values ?? {});
      })
      .catch(() => current && setMessage('Eigene Felder nicht geladen.'));
    return () => {
      current = false;
    };
  }, [eventId]);
  useEffect(
    () => registerUnsavedChanges(() => Object.keys(drafts).length > 0),
    [drafts],
  );
  if (!fields.length && !message) return null;
  async function store(field: EventField, value: Value | null) {
    setMessage('');
    setFailed(null);
    try {
      const response = await fetch('/api/v1/events/' + eventId + '/fields', {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ fieldId: field.id, value }),
      });
      if (!response.ok) throw new Error('save');
      const result = (await response.json()) as {
        values: Record<string, Value>;
      };
      setValues(result.values);
      setDrafts((current) => without(current, field.id));
      setMessage('„' + field.label + '“ gespeichert.');
    } catch {
      setFailed(field.id);
      setMessage(
        '„' +
          field.label +
          '“ nicht gespeichert. Eingabe prüfen und erneut versuchen.',
      );
    }
  }
  function leave(field: EventField) {
    const text = drafts[field.id];
    if (text === undefined) return;
    if (text.trim() === shown(values[field.id]).trim()) {
      setDrafts((current) => without(current, field.id));
      return;
    }
    if (field.kind === 'number') {
      const number = Number(text.replace(',', '.'));
      if (text.trim() && !Number.isFinite(number)) {
        setFailed(field.id);
        setMessage('„' + field.label + '“ braucht eine Zahl.');
        return;
      }
      void store(field, text.trim() ? number : null);
      return;
    }
    void store(field, text);
  }
  return (
    <div
      className="event-detail-section event-custom-fields"
      role="region"
      aria-labelledby="event-custom-fields"
    >
      <h4 id="event-custom-fields">Weitere Angaben</h4>
      <div className="event-custom-fields-grid">
        {fields.map((field) => {
          const id = 'event-field-' + field.id,
            value = values[field.id],
            text = drafts[field.id] ?? shown(value),
            edit = (next: string) =>
              setDrafts((current) => ({ ...current, [field.id]: next })),
            invalid = failed === field.id;
          if (field.kind === 'checkbox')
            return (
              <label key={field.id} className="event-field-check">
                <input
                  type="checkbox"
                  checked={value === true}
                  aria-invalid={invalid}
                  onChange={(event) =>
                    void store(field, event.target.checked || null)
                  }
                />
                {field.label}
              </label>
            );
          return (
            <label key={field.id} htmlFor={id}>
              {field.label}
              {field.kind === 'select' ? (
                <select
                  id={id}
                  value={typeof value === 'string' ? value : ''}
                  aria-invalid={invalid}
                  onChange={(event) =>
                    void store(field, event.target.value || null)
                  }
                >
                  <option value="">Noch offen</option>
                  {typeof value === 'string' &&
                    !field.options.includes(value) && (
                      <option value={value}>{value} (entfernt)</option>
                    )}
                  {field.options.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              ) : field.kind === 'textarea' ? (
                <textarea
                  id={id}
                  maxLength={4000}
                  value={text}
                  aria-invalid={invalid}
                  onChange={(event) => edit(event.target.value)}
                  onBlur={() => leave(field)}
                />
              ) : (
                <input
                  id={id}
                  type={field.kind === 'date' ? 'date' : 'text'}
                  inputMode={field.kind === 'number' ? 'decimal' : undefined}
                  maxLength={field.kind === 'text' ? 500 : undefined}
                  value={text}
                  aria-invalid={invalid}
                  onChange={(event) => edit(event.target.value)}
                  onBlur={() => leave(field)}
                />
              )}
            </label>
          );
        })}
      </div>
      <StatusLine message={message} />
    </div>
  );
}
