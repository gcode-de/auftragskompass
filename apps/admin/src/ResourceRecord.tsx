import { useEffect, useRef, useState } from 'react';
import { emptyEventFilters, updateUrlSearch } from './url-state.js';
import { ResourceLinks, type Candidate } from './ResourceLinks.js';
import { useRecordAutosave } from './useRecordAutosave.js';

// RES-BKP-03: Bookitup's resource record (screens of 31.10.2026): the
// context column names the resource and switches between Details, Bestand
// and Planung; the content shows cards. RES-REC-01: like Bookitup the
// master data are fields of the record itself, saved on leaving a field;
// planning happens in the event and is only read here.

export type RecordResource = {
  id: string;
  version: number;
  name: string;
  code: string;
  category: string;
  kind: string;
  description: string;
  quantity: number;
  beforeDays: number;
  afterDays: number;
  position: number;
  state: string;
  blocked: boolean;
};
// RES-BKP-02: Bookitup's resource types and its explanations of them.
export const resourceKinds = [
  [
    'item',
    'Item',
    'Eine einzelne Ressource, wie eine Fotobox oder ein Lautsprecher.',
  ],
  [
    'set',
    'Set',
    'Eine logische Sammlung von Ressourcen, wie ein Hochzeitspaket.',
  ],
  [
    'case',
    'Case',
    'Ressourcen, die nur zusammen genutzt werden, wie eine Fotobox mit verbauter Kamera.',
  ],
] as const;
type Fields = {
  name: string;
  kind: string;
  category: string;
  description: string;
  code: string;
  quantity: string;
  beforeDays: string;
  afterDays: string;
  position: string;
  state: string;
  blocked: boolean;
};
type Field = keyof Fields;
const numberKeys = ['quantity', 'beforeDays', 'afterDays', 'position'] as const;
function toFields(row: RecordResource): Fields {
  return {
    name: row.name,
    kind: row.kind ?? 'item',
    category: row.category,
    description: row.description,
    code: row.code,
    quantity: String(row.quantity),
    beforeDays: String(row.beforeDays),
    afterDays: String(row.afterDays),
    position: String(row.position),
    state: row.state,
    blocked: Boolean(row.blocked),
  };
}
const saveErrors: Record<string, string> = {
  conflict: 'Inzwischen geändert. Bitte aktuellen Stand laden.',
  code_exists:
    'Der interne Code ist bereits vergeben. Bitte aktuellen Stand laden und einen anderen Code wählen.',
  resource_in_use:
    'Die Ressource ist künftig reserviert oder als Fotobox fest zugewiesen. Bestand, Kategorie und Archiv erst nach Prüfung ändern.',
};
const unconfirmed =
  'Speichern nicht bestätigt. Bitte Serverstand prüfen, bevor du erneut speicherst.';
type Plan = {
  eventId: string;
  eventName: string;
  eventDate: string | null;
  eventStatus: string;
  // STATUS-02: the tenant's name for the status, sent by the server.
  eventStatusLabel?: string | null;
  startsAt: string;
  endsAt: string;
  quantity: number;
  confirmed: boolean;
};
type Planning = {
  timeZone: string;
  units: { id: string; ordinal: number; enabled: boolean }[];
  plans: Plan[];
};

const stateNames: Record<string, string> = {
  active: 'Aktiv',
  inactive: 'Inaktiv',
  archived: 'Archiviert',
};
const statusNames: Record<string, string> = {
  inquiry: 'Anfrage',
  option: 'Option',
  booked: 'Gebucht',
  unavailable: 'Nicht verfügbar',
  cancelled: 'Annulliert',
};

function dateText(value: string) {
  const [year, month, day] = value.split('-');
  return `${day}.${month}.${year}`;
}

export function ResourceRecord({
  resource,
  candidates,
  categories,
  csrfToken,
  onSaved,
  onClose,
}: {
  resource: RecordResource;
  candidates: readonly Candidate[];
  categories: readonly string[];
  csrfToken: string;
  onSaved: (row: RecordResource) => void;
  onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const suppressed = useRef<Field | null>(null);
  const [invalid, setInvalid] = useState<Partial<Record<Field, boolean>>>({});
  async function read(): Promise<RecordResource> {
    const response = await fetch('/api/v1/resources');
    if (!response.ok) throw Error('load');
    const rows = (await response.json()) as RecordResource[];
    const row = rows.find((entry) => entry.id === resource.id);
    if (!row) throw Error('load');
    return row;
  }
  async function write(
    input: Fields,
    version: number,
  ): Promise<RecordResource> {
    let response: Response;
    try {
      response = await fetch('/api/v1/resources/' + resource.id, {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({
          ...input,
          name: input.name.trim(),
          code: input.code.trim(),
          category: input.category.trim(),
          ...Object.fromEntries(
            numberKeys.map((key) => [key, Number(input[key])]),
          ),
          version,
        }),
      });
    } catch {
      throw Error(unconfirmed);
    }
    if (!response.ok) {
      const result = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      throw Error(saveErrors[result?.error ?? ''] ?? unconfirmed);
    }
    const row = (await response
      .json()
      .catch(() => null)) as RecordResource | null;
    if (row?.id !== resource.id || row.version !== version + 1)
      throw Error(unconfirmed);
    return row;
  }
  const save = useRecordAutosave<Fields, RecordResource>({
    initial: resource,
    toInput: toFields,
    write,
    read,
    onConfirmed: onSaved,
  });
  type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  function clearInvalid(key: Field) {
    setInvalid((current) => ({ ...current, [key]: false }));
  }
  /** Text and numbers save on leaving the field; Escape discards the edit. */
  function field(key: Exclude<Field, 'blocked'>) {
    return {
      name: key,
      value: save.values[key],
      'aria-invalid': Boolean(invalid[key]),
      onChange: (event: React.ChangeEvent<Control>) => {
        save.setField(key, event.currentTarget.value);
        clearInvalid(key);
        // A choice is complete at once.
        if (event.currentTarget instanceof HTMLSelectElement)
          save.commitFields([key]);
      },
      onBlur: (event: React.FocusEvent<Control>) => {
        if (suppressed.current === key) {
          suppressed.current = null;
          return;
        }
        const control = event.currentTarget;
        if (
          !control.checkValidity() ||
          (control.required && !control.value.trim())
        ) {
          setInvalid((current) => ({ ...current, [key]: true }));
          return;
        }
        clearInvalid(key);
        save.commitFields([key]);
      },
      onKeyDown: (event: React.KeyboardEvent<Control>) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        suppressed.current = key;
        clearInvalid(key);
        save.cancelFields([key]);
        event.currentTarget.blur();
      },
    };
  }
  const number = (key: (typeof numberKeys)[number], max: number) => ({
    ...field(key),
    type: 'number',
    inputMode: 'numeric' as const,
    min: 0,
    max,
    step: 1,
    required: true,
  });
  const saveState = (
    <>
      <p className="record-save-status" role="status">
        {save.status === 'saving'
          ? 'Wird gespeichert …'
          : save.status === 'checking'
            ? 'Aktueller Stand wird geladen …'
            : ''}
      </p>
      {Object.values(invalid).some(Boolean) && (
        <p className="field-error" role="alert">
          Bitte die markierten Felder prüfen.
        </p>
      )}
      {save.status === 'paused' && (
        <div className="reload-warning" role="alert">
          <p>{save.error || unconfirmed}</p>
          <button
            type="button"
            className="tertiary-action"
            onClick={() => void save.reconcile()}
          >
            Aktuellen Stand laden
          </button>
        </div>
      )}
      {save.status === 'review' && save.remote && (
        <div className="reload-warning" role="alert">
          <p>Der aktuelle Stand unterscheidet sich von deiner Eingabe.</p>
          <button
            type="button"
            className="tertiary-action"
            onClick={() => {
              setInvalid({});
              save.useRemote();
            }}
          >
            Serverstand übernehmen
          </button>
          <button
            type="button"
            className="tertiary-action"
            onClick={save.reapply}
          >
            Meine Änderungen anwenden
          </button>
        </div>
      )}
    </>
  );
  const [planning, setPlanning] = useState<Planning | null>(null),
    [failed, setFailed] = useState(false),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [resource.id]);
  useEffect(() => {
    let current = true;
    setFailed(false);
    void (async () => {
      try {
        const response = await fetch(
          `/api/v1/resources/${resource.id}/planning`,
        );
        if (!response.ok) throw Error('load');
        const value = (await response.json()) as Planning;
        if (!Array.isArray(value.plans) || !Array.isArray(value.units))
          throw Error('shape');
        if (current) setPlanning(value);
      } catch {
        if (current) setFailed(true);
      }
    })();
    return () => {
      current = false;
    };
    // A saved resource (new version) may have changed its units.
  }, [resource.id, resource.version, attempt]);

  const time = (iso: string) =>
    new Intl.DateTimeFormat('de-DE', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: planning?.timeZone ?? 'Europe/Berlin',
    }).format(new Date(iso));
  const loading = !planning && !failed;
  // What is running or ahead leads; the past waits folded, newest first.
  const now = Date.now(),
    plans = planning?.plans ?? [],
    upcoming = plans.filter((plan) => Date.parse(plan.endsAt) > now),
    past = plans.filter((plan) => Date.parse(plan.endsAt) <= now).reverse();
  const moreInvalid = (
    ['beforeDays', 'afterDays', 'code', 'position'] as const
  ).some((key) => invalid[key]);
  const planTable = (plans: Plan[]) => (
    <table className="record-planning">
      <thead>
        <tr>
          <th scope="col">
            <span className="sr-only">Bestätigt</span>
          </th>
          <th scope="col">Zeitraum</th>
          <th scope="col">Menge</th>
          <th scope="col">Ereignis</th>
        </tr>
      </thead>
      <tbody>
        {plans.map((plan) => (
          <tr key={plan.eventId + plan.startsAt}>
            <td>
              <span
                className="plan-state"
                data-confirmed={plan.confirmed ? '' : undefined}
                role="img"
                aria-label={plan.confirmed ? 'Bestätigt' : 'Vorgemerkt'}
              />
            </td>
            <td>
              {time(plan.startsAt)} – {time(plan.endsAt)}
            </td>
            <td>{plan.quantity}</td>
            <td>
              <a
                className="plan-event"
                data-status={plan.eventStatus}
                href={'#event-' + plan.eventId}
                onClick={() => updateUrlSearch(emptyEventFilters)}
              >
                <span>{plan.eventName}</span>
                <span className="muted">
                  {plan.eventStatusLabel ??
                    statusNames[plan.eventStatus] ??
                    plan.eventStatus}
                  {plan.eventDate ? ` · am ${dateText(plan.eventDate)}` : ''}
                </span>
              </a>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  const retry = (
    <div className="reload-warning">
      <p role="alert">Planung und Bestand konnten nicht geladen werden.</p>
      <button
        type="button"
        className="tertiary-action"
        onClick={() => setAttempt((value) => value + 1)}
      >
        Erneut laden
      </button>
    </div>
  );
  return (
    <section
      className="resource-record"
      aria-label="Ressourcen-Akte"
      aria-busy={loading}
    >
      <nav className="record-crumbs" aria-label="Brotkrume">
        <button
          type="button"
          className="tertiary-action"
          data-back="record"
          aria-label="Ressourcen – Akte schließen"
          onClick={onClose}
        >
          Ressourcen
        </button>
        <span aria-hidden="true">/</span>
        <span className="record-crumb-current">{resource.name}</span>
      </nav>
      <h2 ref={heading} tabIndex={-1} className="record-title">
        {resource.name}
      </h2>
      <div className="record-body">
        <div className="record-main">
          {/* DESIGN-110: one page instead of three tabs - when it is out,
              then what it is. */}
          <section className="record-card" aria-labelledby="resource-planning">
            <h3 id="resource-planning">Einsätze</h3>
            {loading && <p role="status">Planung wird geladen …</p>}
            {failed && retry}
            {planning && !upcoming.length && (
              <p className="muted">Nichts eingeplant.</p>
            )}
            {upcoming.length > 0 && planTable(upcoming)}
            {past.length > 0 && (
              <details className="record-past">
                <summary>Vergangene Einsätze ({past.length})</summary>
                {planTable(past)}
              </details>
            )}
          </section>
          <section className="record-card" aria-labelledby="resource-master">
            <h3 id="resource-master">Stammdaten</h3>
            <p className="muted record-fields-hint">
              Speichert beim Verlassen eines Feldes.
            </p>
            <div className="record-fields">
              <label>
                Name
                <input
                  {...field('name')}
                  required
                  maxLength={120}
                  autoComplete="off"
                />
              </label>
              <div className="record-field">
                <label>
                  Typ
                  <select
                    {...field('kind')}
                    aria-describedby="resource-kind-hint"
                  >
                    {resourceKinds.map(([value, text]) => (
                      <option key={value} value={value}>
                        {text}
                      </option>
                    ))}
                  </select>
                </label>
                <p id="resource-kind-hint" className="field-hint">
                  {
                    resourceKinds.find(
                      ([value]) => value === save.values.kind,
                    )?.[2]
                  }
                </p>
              </div>
              <label>
                Kategorie
                <input
                  {...field('category')}
                  required
                  maxLength={120}
                  list="record-category-options"
                  autoComplete="off"
                />
                <datalist id="record-category-options">
                  {categories.map((entry) => (
                    <option key={entry} value={entry} />
                  ))}
                </datalist>
              </label>
              <label>
                Bestand (Stück)
                <input {...number('quantity', 10000)} />
              </label>
              <label>
                Zustand
                <select {...field('state')}>
                  <option value="active">Aktiv</option>
                  <option value="inactive">Inaktiv</option>
                  <option value="archived">Archiviert</option>
                </select>
              </label>
              <label className="record-field-check">
                <input
                  type="checkbox"
                  name="blocked"
                  checked={save.values.blocked}
                  onChange={(event) => {
                    save.setField('blocked', event.currentTarget.checked);
                    save.commitFields(['blocked']);
                  }}
                />
                Gesperrt
              </label>
              <label className="record-field-wide">
                Beschreibung
                <textarea {...field('description')} maxLength={2000} rows={2} />
              </label>
            </div>
            {saveState}
            {resource.state !== 'active' && (
              <p className="muted">
                {stateNames[resource.state] ?? resource.state}, nicht planbar.
              </p>
            )}
            {/* Single units matter once there is more than one or one of
                  them is out of service. */}
            {planning &&
              (planning.units.length > 1 ||
                planning.units.some((unit) => !unit.enabled)) && (
                <ul className="record-units" aria-label="Einheiten">
                  {planning.units.map((unit) => (
                    <li key={unit.id}>
                      Einheit {unit.ordinal}
                      <span className="muted">
                        {unit.enabled ? ' – planbar' : ' – stillgelegt'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            <details className="record-more" open={moreInvalid || undefined}>
              <summary>Puffer, Code und Sortierung</summary>
              <div className="record-fields">
                <label>
                  Puffer vorher (Tage)
                  <input {...number('beforeDays', 365)} />
                </label>
                <label>
                  Puffer nachher (Tage)
                  <input {...number('afterDays', 365)} />
                </label>
                <label>
                  Interner Code
                  <input
                    {...field('code')}
                    required
                    maxLength={40}
                    autoComplete="off"
                  />
                </label>
                <label>
                  Sortierung
                  <input {...number('position', 9999)} />
                </label>
              </div>
            </details>
          </section>
        </div>
        {/* RES-BKP-04: Bookitup's right-hand cards of the record. */}
        <ResourceLinks
          resource={resource}
          candidates={candidates}
          csrfToken={csrfToken}
        />
      </div>
    </section>
  );
}
