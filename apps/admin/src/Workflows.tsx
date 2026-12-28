import { Snackbar } from './Snackbar.js';
import { useStatusNames } from './status-names.js';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  actionKindLabels,
  actionProblem,
  TaskActionFields,
  type TaskAction,
} from './TaskActions.js';

// TASKS-02: workflow templates in the settings and "apply" in the event's
// task tab. A step is due a number of hours, days, weeks or months before or
// after an anchor; the server turns applied steps into tasks.
type Unit = 'hours' | 'days' | 'weeks' | 'months';
type Direction = 'before' | 'after';
type Trigger = 'manual' | 'inquiry' | 'booked';
type State = 'active' | 'inactive' | 'archived';
export type Step = {
  id?: string;
  title: string;
  description: string;
  anchor: string;
  offsetAmount: number;
  offsetUnit: Unit;
  direction: Direction;
  dueTime: string | null;
  action: TaskAction | null;
  // TASKS-04: the step's rules.
  statuses: string[];
  untilAnchor: string | null;
  repeatDays: number | null;
  repeatMax: number | null;
};
export type Workflow = {
  id: string;
  name: string;
  trigger: Trigger;
  eventTypeId: string | null;
  packageId: string | null;
  state: State;
  version: number;
  steps: (Step & { id: string })[];
  applied?: boolean;
};
type Option = { id: string; name: string; state?: string };

export const anchorLabels: [string, string][] = [
  ['inquiry_received', 'Anfrage-Eingang'],
  ['first_reply', 'Erste Antwort'],
  ['last_mail', 'Letzte gesendete Mail'],
  ['option', 'Status Option'],
  ['booked', 'Status Gebucht'],
  ['cancelled', 'Status Annulliert'],
  ['offer_sent', 'Angebot gesendet'],
  ['offer_accepted', 'Angebot angenommen'],
  ['order_confirmation_sent', 'Auftragsbestätigung gesendet'],
  ['deposit_invoice_sent', 'Anzahlungsrechnung gesendet'],
  ['deposit_invoice_paid', 'Anzahlungsrechnung bezahlt'],
  ['invoice_sent', 'Rechnung gesendet'],
  ['invoice_paid', 'Rechnung bezahlt'],
  ['event_start', 'Event-Beginn'],
  ['event_end', 'Event-Ende'],
  ['created', 'Erstellung'],
];
const untilLabels: [string, string][] = [
  ...anchorLabels,
  ['customer_reply', 'Kundenantwort'],
];
const untilName = new Map(untilLabels);
export const statusLabels: [string, string][] = [
  ['inquiry', 'Anfrage'],
  ['option', 'Option'],
  ['booked', 'Gebucht'],
  ['unavailable', 'Nicht verfügbar'],
  ['cancelled', 'Annulliert'],
];
const statusName = new Map(statusLabels);
type Names = (status: string) => string;
const fixedNames: Names = (status) => statusName.get(status) ?? status;
// STATUS-02: the status anchors speak the tenant's names.
const statusAnchors = new Set(['option', 'booked', 'cancelled']);
function anchorText(anchor: string, names: Names) {
  return statusAnchors.has(anchor)
    ? 'Status ' + names(anchor)
    : (untilName.get(anchor) ?? anchor);
}
const units: Record<Unit, [string, string]> = {
  hours: ['Stunde', 'Stunden'],
  days: ['Tag', 'Tage'],
  weeks: ['Woche', 'Wochen'],
  months: ['Monat', 'Monate'],
};
const triggerLabels: Record<Trigger, string> = {
  manual: 'Nur von Hand',
  inquiry: 'Bei jeder neuen Anfrage',
  booked: 'Bei jeder Buchung',
};
const stateLabels: Record<State, string> = {
  active: 'Aktiv',
  inactive: 'Inaktiv',
  archived: 'Archiviert',
};

// "1 Tag vor Event-Beginn, 09:00 Uhr"; zero reads as "am Tag von".
export function ruleText(step: Step, names: Names = fixedNames) {
  const anchor = anchorText(step.anchor, names);
  const [one, many] = units[step.offsetUnit];
  const rule =
    step.offsetAmount === 0
      ? step.offsetUnit === 'hours'
        ? `Zum Zeitpunkt „${anchor}“`
        : `Am Tag „${anchor}“`
      : `${step.offsetAmount} ${step.offsetAmount === 1 ? one : many} ${
          step.direction === 'before' ? 'vor' : 'nach'
        } „${anchor}“`;
  return step.dueTime && step.offsetUnit !== 'hours'
    ? `${rule}, ${step.dueTime} Uhr`
    : rule;
}

// TASKS-04: "nur bei Gebucht · entfällt bei „Rechnung bezahlt“ · alle 7
// Tage, höchstens 3-mal"; empty without rules.
export function conditionText(step: Step, names: Names = fixedNames) {
  return [
    step.statuses.length
      ? 'nur bei ' + step.statuses.map(names).join(', ')
      : '',
    step.untilAnchor
      ? `entfällt bei „${anchorText(step.untilAnchor, names)}“`
      : '',
    step.repeatDays && step.repeatMax
      ? `${step.repeatDays === 1 ? 'täglich' : `alle ${step.repeatDays} Tage`}, höchstens ${step.repeatMax}-mal`
      : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

const blankStep = (): Step => ({
  title: '',
  description: '',
  anchor: 'event_start',
  offsetAmount: 1,
  offsetUnit: 'days',
  direction: 'before',
  dueTime: null,
  action: null,
  statuses: [],
  untilAnchor: null,
  repeatDays: null,
  repeatMax: null,
});
type Draft = Omit<Workflow, 'id' | 'version' | 'steps'> & { steps: Step[] };
const blankDraft = (): Draft => ({
  name: '',
  trigger: 'manual',
  eventTypeId: null,
  packageId: null,
  state: 'inactive',
  steps: [blankStep()],
});
// TD-10 and the operator's examples of 02.12.2026, as a starting point.
const standardDraft = (): Draft => {
  const at = (
    title: string,
    anchor: string,
    offsetAmount: number,
    offsetUnit: Unit,
    direction: Direction,
    description = '',
    action: TaskAction | null = null,
    rules: Partial<Step> = { statuses: ['booked'] },
  ): Step => ({
    title,
    description,
    anchor,
    offsetAmount,
    offsetUnit,
    direction,
    dueTime: null,
    action,
    statuses: [],
    untilAnchor: null,
    repeatDays: null,
    repeatMax: null,
    ...rules,
  });
  return {
    name: 'Standardablauf',
    // TASKS-04: it starts with each inquiry; ER-01 and ER-02 are its first
    // steps, the preparation waits for the booking.
    trigger: 'inquiry',
    eventTypeId: null,
    packageId: null,
    state: 'inactive',
    steps: [
      at(
        'Auf Anfrage antworten',
        'inquiry_received',
        2,
        'days',
        'after',
        '',
        { kind: 'mail', completes: true, mailTemplateId: null },
        { statuses: ['inquiry'], untilAnchor: 'first_reply' },
      ),
      at(
        'Angebot nachfassen',
        'offer_sent',
        7,
        'days',
        'after',
        '',
        { kind: 'mail', completes: true, mailTemplateId: null },
        {
          statuses: ['inquiry', 'option'],
          untilAnchor: 'customer_reply',
          repeatDays: 7,
          repeatMax: 3,
        },
      ),
      at('Drucklayout anfordern', 'event_start', 3, 'weeks', 'before', '', {
        kind: 'mail',
        completes: true,
        mailTemplateId: null,
      }),
      at('Kundendaten prüfen', 'event_start', 2, 'weeks', 'before'),
      at(
        'Letzte Absprachen',
        'event_start',
        1,
        'weeks',
        'before',
        'Liefer- und Abholtermin, Drucklayout',
      ),
      at(
        'Fotobox und Accessoires vorbereiten',
        'event_start',
        1,
        'days',
        'before',
        '',
        {
          kind: 'checklist',
          completes: true,
          items: [
            { text: 'Fotobox testen', done: false },
            { text: 'Zubehör packen', done: false },
            { text: 'Aufbau vorbereiten', done: false },
          ],
        },
      ),
      at('Bilder übermitteln', 'event_end', 1, 'days', 'after'),
      at('Rücknahme prüfen', 'event_end', 1, 'days', 'after'),
      at('Rechnung nachbereiten', 'event_end', 3, 'days', 'after', '', {
        kind: 'document',
        completes: true,
        documentKind: 'invoice',
      }),
    ],
  };
};

async function send(
  csrfToken: string,
  method: 'POST' | 'PUT',
  url: string,
  body?: unknown,
) {
  return fetch(url, {
    method,
    headers: {
      'content-type': 'application/json',
      'x-csrf-token': csrfToken,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
const payload = (workflow: Draft) => ({
  name: workflow.name.trim(),
  trigger: workflow.trigger,
  eventTypeId: workflow.eventTypeId,
  packageId: workflow.packageId,
  state: workflow.state,
  steps: workflow.steps.map((step) => ({
    ...(step.id ? { id: step.id } : {}),
    title: step.title.trim(),
    description: step.description,
    anchor: step.anchor,
    offsetAmount: step.offsetAmount,
    offsetUnit: step.offsetUnit,
    direction: step.direction,
    dueTime: step.offsetUnit === 'hours' ? null : step.dueTime,
    action: step.action,
    statuses: step.statuses,
    untilAnchor: step.untilAnchor,
    repeatDays: step.repeatDays,
    repeatMax: step.repeatMax,
  })),
});

export function WorkflowSettings({ csrfToken }: { csrfToken: string }) {
  const id = useId();
  const names = useStatusNames();
  const [workflows, setWorkflows] = useState<Workflow[] | null>(null),
    [types, setTypes] = useState<Option[]>([]),
    [packages, setPackages] = useState<Option[]>([]),
    [editing, setEditing] = useState<Workflow | 'new' | null>(null),
    [draft, setDraft] = useState<Draft>(blankDraft),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [notice, setNotice] = useState(''),
    [undo, setUndo] = useState<{ workflow: Workflow; state: State } | null>(
      null,
    ),
    [formError, setFormError] = useState(''),
    [loadError, setLoadError] = useState(false);
  const [activeStep, setActiveStep] = useState<number | null>(null);
  const [preview, setPreview] = useState<
    | { count: number; examples: { title: string; change: string }[] }
    | 'loading'
    | 'error'
    | null
  >(null);
  const previewRequest = useRef(0);
  useEffect(() => {
    previewRequest.current++;
    setPreview(null);
  }, [draft]);
  const nameField = useRef<HTMLInputElement>(null),
    addButton = useRef<HTMLButtonElement>(null),
    focusNext = useRef<string | null>(null);
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    const element =
      target === 'name'
        ? nameField.current
        : target === 'add'
          ? addButton.current
          : document.getElementById(target);
    if (!element) return;
    // A control still disabled by a running save gets focus next render.
    element.focus();
    if (document.activeElement === element) focusNext.current = null;
  });

  async function load() {
    try {
      const [list, typeReply, packageReply] = await Promise.all([
        fetch('/api/v1/workflows'),
        fetch('/api/v1/master-data/event_type'),
        fetch('/api/v1/master-data/package'),
      ]);
      if (!list.ok) throw new Error('load');
      setWorkflows((await list.json()) as Workflow[]);
      // Names only label the filter; without them "Alle" still works.
      if (typeReply.ok) setTypes((await typeReply.json()) as Option[]);
      if (packageReply.ok) setPackages((await packageReply.json()) as Option[]);
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  function open(workflow: Workflow | 'new', start: Draft = blankDraft()) {
    setActiveStep(workflow === 'new' && start.steps.length === 1 ? 0 : null);
    setEditing(workflow);
    setFormError('');
    setMessage('');
    setNotice('');
    setDraft(
      workflow === 'new'
        ? start
        : {
            name: workflow.name,
            trigger: workflow.trigger,
            eventTypeId: workflow.eventTypeId,
            packageId: workflow.packageId,
            state: workflow.state,
            steps: workflow.steps,
          },
    );
    focusNext.current = 'name';
  }
  function close() {
    const was = editing;
    setEditing(null);
    setFormError('');
    focusNext.current =
      was === 'new' || was === null ? 'add' : id + 'edit-' + was.id;
  }
  function changeStep(index: number, change: Partial<Step>) {
    setDraft({
      ...draft,
      steps: draft.steps.map((step, at) =>
        at === index ? { ...step, ...change } : step,
      ),
    });
  }
  function moveStep(index: number, by: -1 | 1) {
    const steps = [...draft.steps];
    [steps[index], steps[index + by]] = [steps[index + by]!, steps[index]!];
    setDraft({ ...draft, steps });
    // Follow the step; at an end the other move button is the one left.
    const to = index + by;
    setActiveStep(to);
    const direction =
      to === 0
        ? 'down'
        : to === steps.length - 1
          ? 'up'
          : by < 0
            ? 'up'
            : 'down';
    focusNext.current = `${id}step-${to}-${direction}`;
  }
  function removeStep(index: number) {
    setActiveStep(null);
    setDraft({ ...draft, steps: draft.steps.filter((_, at) => at !== index) });
    focusNext.current = id + 'add-step';
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.name.trim()) {
      setFormError('Gib dem Ablauf einen Namen.');
      nameField.current?.focus();
      return;
    }
    const untitled = draft.steps.findIndex((step) => !step.title.trim());
    if (draft.steps.length === 0 || untitled >= 0) {
      setFormError(
        draft.steps.length === 0
          ? 'Füge mindestens einen Schritt hinzu.'
          : `Gib Schritt ${untitled + 1} einen Titel.`,
      );
      setActiveStep(untitled >= 0 ? untitled : null);
      focusNext.current =
        untitled >= 0 ? `${id}step-${untitled}-title` : id + 'add-step';
      return;
    }
    const unfinished = draft.steps.findIndex((step) =>
      actionProblem(step.action),
    );
    if (unfinished >= 0) {
      setFormError(
        `Schritt ${unfinished + 1}: ${actionProblem(draft.steps[unfinished]!.action)}`,
      );
      setActiveStep(unfinished);
      focusNext.current = `${id}step-${unfinished}-action-kind`;
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      const reply =
        editing === 'new'
          ? await send(csrfToken, 'POST', '/api/v1/workflows', payload(draft))
          : await send(csrfToken, 'PUT', '/api/v1/workflows/' + editing!.id, {
              ...payload(draft),
              version: editing!.version,
            });
      if (reply.status === 409) {
        setFormError(
          'Der Ablauf wurde inzwischen geändert. Schließe das Formular und öffne ihn erneut.',
        );
        await load();
        return;
      }
      if (!reply.ok) throw new Error('save');
      const saved = (await reply.json()) as Workflow;
      setNotice(`Ablauf „${saved.name}“ gespeichert.`);
      setUndo(null);
      await load();
      setEditing(null);
      focusNext.current = id + 'edit-' + saved.id;
    } catch {
      setFormError('Speichern fehlgeschlagen. Deine Eingabe bleibt erhalten.');
    } finally {
      setBusy(false);
    }
  }
  async function act(
    workflow: Workflow,
    request: () => Promise<Response>,
    done: string,
    back?: State,
  ) {
    setBusy(true);
    setMessage('');
    setNotice('');
    setUndo(null);
    try {
      const reply = await request();
      if (reply.status === 409)
        setMessage('Inzwischen geändert. Die Liste ist neu geladen.');
      else if (!reply.ok) throw new Error('save');
      else {
        setNotice(done);
        // UNDO-01: the stored version moved with the change.
        if (back)
          setUndo({ workflow: (await reply.json()) as Workflow, state: back });
      }
      await load();
      focusNext.current = id + 'edit-' + workflow.id;
    } catch {
      setMessage('Speichern fehlgeschlagen. Bitte erneut versuchen.');
    } finally {
      setBusy(false);
    }
  }
  const setState = (
    workflow: Workflow,
    state: State,
    done: string,
    undoable = true,
  ) =>
    act(
      workflow,
      () =>
        send(csrfToken, 'PUT', '/api/v1/workflows/' + workflow.id, {
          ...payload(workflow),
          state,
          version: workflow.version,
        }),
      done,
      undoable ? workflow.state : undefined,
    );

  const optionName = (options: Option[], value: string | null) =>
    options.find((option) => option.id === value)?.name ?? 'Unbekannt';
  const current = (workflows ?? []).filter((w) => w.state !== 'archived');
  const archived = (workflows ?? []).filter((w) => w.state === 'archived');
  const row = (workflow: Workflow) => {
    const scope = [
      triggerLabels[workflow.trigger],
      workflow.eventTypeId
        ? 'Eventart ' + optionName(types, workflow.eventTypeId)
        : null,
      workflow.packageId
        ? 'Paket ' + optionName(packages, workflow.packageId)
        : null,
    ].filter(Boolean);
    return (
      <li key={workflow.id} className="workflow-row">
        <div className="workflow-head">
          <h3>{workflow.name}</h3>
          <span className={'workflow-state workflow-' + workflow.state}>
            {stateLabels[workflow.state]}
          </span>
        </div>
        <p className="workflow-meta">{scope.join(' · ')}</p>
        <ol className="workflow-steps">
          {workflow.steps.map((step) => (
            <li key={step.id}>
              <span>{step.title}</span>
              <span className="workflow-rule">{ruleText(step, names)}</span>
              {step.action && (
                <span className="workflow-rule">
                  {actionKindLabels[step.action.kind]}
                </span>
              )}
              {conditionText(step, names) && (
                <span className="workflow-rule">
                  {conditionText(step, names)}
                </span>
              )}
            </li>
          ))}
        </ol>
        <div className="workflow-actions">
          {workflow.state !== 'archived' && (
            <button
              id={id + 'edit-' + workflow.id}
              type="button"
              className="tertiary-action"
              aria-label={`Bearbeiten: ${workflow.name}`}
              disabled={busy || editing !== null}
              onClick={() => open(workflow)}
            >
              Bearbeiten
            </button>
          )}
          <button
            id={
              workflow.state === 'archived'
                ? id + 'edit-' + workflow.id
                : undefined
            }
            type="button"
            className="tertiary-action"
            aria-label={`Duplizieren: ${workflow.name}`}
            disabled={busy || editing !== null}
            onClick={() =>
              void act(
                workflow,
                () =>
                  send(
                    csrfToken,
                    'POST',
                    `/api/v1/workflows/${workflow.id}/duplicate`,
                  ),
                `Kopie von „${workflow.name}“ angelegt (inaktiv).`,
              )
            }
          >
            Duplizieren
          </button>
          {workflow.state === 'archived' ? (
            <button
              type="button"
              className="tertiary-action"
              aria-label={`Wiederherstellen: ${workflow.name}`}
              disabled={busy || editing !== null}
              onClick={() =>
                void setState(
                  workflow,
                  'inactive',
                  `„${workflow.name}“ wiederhergestellt (inaktiv).`,
                )
              }
            >
              Wiederherstellen
            </button>
          ) : (
            <>
              <button
                type="button"
                className="tertiary-action"
                aria-label={`${
                  workflow.state === 'active' ? 'Deaktivieren' : 'Aktivieren'
                }: ${workflow.name}`}
                disabled={busy || editing !== null}
                onClick={() =>
                  void setState(
                    workflow,
                    workflow.state === 'active' ? 'inactive' : 'active',
                    workflow.state === 'active'
                      ? `„${workflow.name}“ deaktiviert.`
                      : `„${workflow.name}“ aktiviert.`,
                  )
                }
              >
                {workflow.state === 'active' ? 'Deaktivieren' : 'Aktivieren'}
              </button>
              <button
                type="button"
                className="tertiary-action"
                aria-label={`Archivieren: ${workflow.name}`}
                disabled={busy || editing !== null}
                onClick={() =>
                  void setState(
                    workflow,
                    'archived',
                    `„${workflow.name}“ archiviert.`,
                  )
                }
              >
                Archivieren
              </button>
            </>
          )}
        </div>
      </li>
    );
  };

  const field = (
    key: string,
    label: string,
    control: ReactNode,
    className?: string,
  ) => (
    <div className={className}>
      <label htmlFor={id + key}>{label}</label>
      {control}
    </div>
  );
  // TASKS-04: the rules stay folded until needed; the summary names them.
  const rulesFields = (step: Step, index: number, key: string) => (
    <details className="workflow-rules">
      <summary>
        Regeln
        {conditionText(step, names) ? `: ${conditionText(step, names)}` : ''}
      </summary>
      <fieldset className="workflow-rule-statuses">
        <legend>Nur bei Status (leer: immer)</legend>
        {statusLabels.map(([code]) => (
          <label key={code}>
            <input
              type="checkbox"
              checked={step.statuses.includes(code)}
              onChange={(event) =>
                changeStep(index, {
                  statuses: event.target.checked
                    ? statusLabels
                        .map(([value]) => value)
                        .filter(
                          (value) =>
                            value === code || step.statuses.includes(value),
                        )
                    : step.statuses.filter((value) => value !== code),
                })
              }
            />
            {names(code)}
          </label>
        ))}
      </fieldset>
      {field(
        key + 'until',
        'Entfällt, sobald eintritt',
        <select
          id={id + key + 'until'}
          value={step.untilAnchor ?? ''}
          onChange={(event) =>
            changeStep(index, { untilAnchor: event.target.value || null })
          }
        >
          <option value="">Nie</option>
          {untilLabels.map(([value]) => (
            <option key={value} value={value}>
              {anchorText(value, names)}
            </option>
          ))}
        </select>,
      )}
      <label className="workflow-repeat">
        <input
          type="checkbox"
          checked={step.repeatDays !== null}
          onChange={(event) =>
            changeStep(
              index,
              event.target.checked
                ? { repeatDays: 7, repeatMax: 3 }
                : { repeatDays: null, repeatMax: null },
            )
          }
        />
        Nach dem Erledigen wiederholen
      </label>
      {step.repeatDays !== null && (
        <>
          {field(
            key + 'repeat-days',
            'Abstand in Tagen',
            <input
              id={id + key + 'repeat-days'}
              type="number"
              inputMode="numeric"
              min={1}
              max={90}
              value={step.repeatDays}
              onChange={(event) =>
                changeStep(index, {
                  repeatDays: Math.min(
                    90,
                    Math.max(1, Number(event.target.value) || 1),
                  ),
                })
              }
            />,
          )}
          {field(
            key + 'repeat-max',
            'Höchstens, insgesamt',
            <input
              id={id + key + 'repeat-max'}
              type="number"
              inputMode="numeric"
              min={2}
              max={10}
              value={step.repeatMax ?? 2}
              onChange={(event) =>
                changeStep(index, {
                  repeatMax: Math.min(
                    10,
                    Math.max(2, Number(event.target.value) || 2),
                  ),
                })
              }
            />,
          )}
        </>
      )}
    </details>
  );
  const form = (
    <form
      className="task-form workflow-form"
      onSubmit={(event) => void submit(event)}
      noValidate
    >
      <fieldset disabled={busy}>
        <legend>
          {editing === 'new' ? 'Neuer Ablauf' : 'Ablauf bearbeiten'}
        </legend>
        {field(
          'name',
          'Name',
          <input
            ref={nameField}
            id={id + 'name'}
            required
            maxLength={120}
            aria-invalid={
              formError === 'Gib dem Ablauf einen Namen.' || undefined
            }
            value={draft.name}
            onChange={(event) =>
              setDraft({ ...draft, name: event.target.value })
            }
          />,
          'task-form-title',
        )}
        {field(
          'trigger',
          'Anwenden',
          <select
            id={id + 'trigger'}
            value={draft.trigger}
            onChange={(event) =>
              setDraft({ ...draft, trigger: event.target.value as Trigger })
            }
          >
            {Object.entries(triggerLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>,
        )}
        {field(
          'type',
          'Nur für Eventart',
          <select
            id={id + 'type'}
            value={draft.eventTypeId ?? ''}
            onChange={(event) =>
              setDraft({ ...draft, eventTypeId: event.target.value || null })
            }
          >
            <option value="">Alle Eventarten</option>
            {types.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </select>,
        )}
        {field(
          'package',
          'Nur für Paket',
          <select
            id={id + 'package'}
            value={draft.packageId ?? ''}
            onChange={(event) =>
              setDraft({ ...draft, packageId: event.target.value || null })
            }
          >
            <option value="">Alle Pakete</option>
            {packages.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>,
        )}
        {draft.state !== 'archived' && (
          <label className="switch-row workflow-switch">
            <span>
              <span>Aktiv</span>
              <span className="muted">
                {draft.trigger === 'manual'
                  ? 'Von Hand anwendbar ist ein Ablauf auch inaktiv.'
                  : 'Gilt für Anfragen beziehungsweise Buchungen ab jetzt, nicht rückwirkend.'}
              </span>
            </span>
            <input
              type="checkbox"
              role="switch"
              className="switch"
              checked={draft.state === 'active'}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  state: event.target.checked ? 'active' : 'inactive',
                })
              }
            />
          </label>
        )}
        <ol className="workflow-step-list">
          {draft.steps.map((step, index) => {
            const key = `step-${index}-`;
            const label = step.title.trim() || `Schritt ${index + 1}`;
            return (
              <li key={step.id ?? index}>
                <button
                  type="button"
                  className="workflow-step-toggle"
                  aria-expanded={activeStep === index}
                  aria-controls={id + key + 'editor'}
                  onClick={() =>
                    setActiveStep(activeStep === index ? null : index)
                  }
                >
                  <span className="workflow-step-heading">
                    <span>
                      Schritt {index + 1}: {step.title.trim() || 'Ohne Titel'}
                    </span>
                    <svg
                      aria-hidden="true"
                      width="16"
                      height="16"
                      viewBox="0 0 16 16"
                      fill="none"
                    >
                      <path
                        d="m4 6 4 4 4-4"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                  <span className="workflow-rule">{ruleText(step, names)}</span>
                </button>
                <div id={id + key + 'editor'} hidden={activeStep !== index}>
                  {activeStep === index && (
                    <fieldset className="workflow-step">
                      <legend>Schritt {index + 1}</legend>
                      {field(
                        key + 'title',
                        'Titel',
                        <input
                          id={id + key + 'title'}
                          required
                          maxLength={200}
                          value={step.title}
                          onChange={(event) =>
                            changeStep(index, { title: event.target.value })
                          }
                        />,
                        'task-form-title',
                      )}
                      {field(
                        key + 'description',
                        'Beschreibung (optional)',
                        <textarea
                          id={id + key + 'description'}
                          rows={2}
                          maxLength={4000}
                          value={step.description}
                          onChange={(event) =>
                            changeStep(index, {
                              description: event.target.value,
                            })
                          }
                        />,
                        'task-form-description',
                      )}
                      {field(
                        key + 'amount',
                        'Abstand',
                        <input
                          id={id + key + 'amount'}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={999}
                          value={step.offsetAmount}
                          onChange={(event) =>
                            changeStep(index, {
                              offsetAmount: Math.min(
                                999,
                                Math.max(
                                  0,
                                  Math.trunc(Number(event.target.value)),
                                ),
                              ),
                            })
                          }
                        />,
                      )}
                      {field(
                        key + 'unit',
                        'Einheit',
                        <select
                          id={id + key + 'unit'}
                          value={step.offsetUnit}
                          onChange={(event) =>
                            changeStep(index, {
                              offsetUnit: event.target.value as Unit,
                            })
                          }
                        >
                          {Object.entries(units).map(([value, [, many]]) => (
                            <option key={value} value={value}>
                              {many}
                            </option>
                          ))}
                        </select>,
                      )}
                      {field(
                        key + 'direction',
                        'Richtung',
                        <select
                          id={id + key + 'direction'}
                          value={step.direction}
                          onChange={(event) =>
                            changeStep(index, {
                              direction: event.target.value as Direction,
                            })
                          }
                        >
                          <option value="before">vor</option>
                          <option value="after">nach</option>
                        </select>,
                      )}
                      {field(
                        key + 'anchor',
                        'Bezugspunkt',
                        <select
                          id={id + key + 'anchor'}
                          value={step.anchor}
                          onChange={(event) =>
                            changeStep(index, { anchor: event.target.value })
                          }
                        >
                          {anchorLabels.map(([value]) => (
                            <option key={value} value={value}>
                              {anchorText(value, names)}
                            </option>
                          ))}
                        </select>,
                      )}
                      {step.offsetUnit !== 'hours' &&
                        field(
                          key + 'time',
                          'Uhrzeit (optional)',
                          <input
                            id={id + key + 'time'}
                            type="time"
                            value={step.dueTime ?? ''}
                            onChange={(event) =>
                              changeStep(index, {
                                dueTime: event.target.value || null,
                              })
                            }
                          />,
                        )}
                      <p className="workflow-rule task-form-hint">
                        Fällig: {ruleText(step, names)}
                      </p>
                      <TaskActionFields
                        id={id + key + 'action-'}
                        value={step.action}
                        onChange={(action) => changeStep(index, { action })}
                        eventBound
                      />
                      {rulesFields(step, index, key)}
                      <div className="task-form-actions">
                        {index > 0 && (
                          <button
                            id={id + key + 'up'}
                            type="button"
                            className="tertiary-action"
                            aria-label={`Nach oben: ${label}`}
                            onClick={() => moveStep(index, -1)}
                          >
                            Nach oben
                          </button>
                        )}
                        {index < draft.steps.length - 1 && (
                          <button
                            id={id + key + 'down'}
                            type="button"
                            className="tertiary-action"
                            aria-label={`Nach unten: ${label}`}
                            onClick={() => moveStep(index, 1)}
                          >
                            Nach unten
                          </button>
                        )}
                        <button
                          type="button"
                          className="tertiary-action danger-link"
                          aria-label={`Entfernen: ${label}`}
                          onClick={() => removeStep(index)}
                        >
                          Entfernen
                        </button>
                      </div>
                    </fieldset>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        <div className="task-form-actions">
          <button
            id={id + 'add-step'}
            type="button"
            className="secondary-action"
            disabled={draft.steps.length >= 50}
            onClick={() => {
              setActiveStep(draft.steps.length);
              setDraft({ ...draft, steps: [...draft.steps, blankStep()] });
              focusNext.current = `${id}step-${draft.steps.length}-title`;
            }}
          >
            Schritt hinzufügen
          </button>
        </div>
        {editing !== 'new' && editing !== null && (
          <div className="workflow-impact">
            <button
              type="button"
              className="secondary-action"
              disabled={preview === 'loading'}
              onClick={() => {
                const request = ++previewRequest.current;
                setPreview('loading');
                void send(
                  csrfToken,
                  'POST',
                  '/api/v1/workflows/' + editing.id + '/preview',
                  {
                    ...payload(draft),
                    version: editing.version,
                  },
                )
                  .then(async (reply) => {
                    if (!reply.ok) throw new Error('preview');
                    const result = (await reply.json()) as {
                      count: number;
                      examples: { title: string; change: string }[];
                    };
                    if (request === previewRequest.current) setPreview(result);
                  })
                  .catch(() => {
                    if (request === previewRequest.current) setPreview('error');
                  });
              }}
            >
              Auswirkungen prüfen
            </button>
            <div role="status">
              {preview === 'loading'
                ? 'Auswirkungen werden geprüft …'
                : preview === 'error'
                  ? 'Vorschau nicht verfügbar. Änderungen wurden nicht gespeichert. Bitte erneut prüfen.'
                  : preview && (
                      <>
                        <p>
                          {preview.count === 1
                            ? '1 bestehende offene Aufgabe betroffen.'
                            : `${preview.count} bestehende offene Aufgaben betroffen.`}
                        </p>
                        <ul>
                          {preview.examples.map((example, index) => (
                            <li key={index}>
                              {example.title} · {example.change}
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
            </div>
          </div>
        )}
        {editing !== 'new' && (
          <p className="task-form-hint">
            Geänderte Abstände verschieben die offenen Aufgaben, die schon aus
            diesem Ablauf entstanden sind; ein entfernter Schritt lässt seine
            Aufgaben stehen.
          </p>
        )}
        <p className="task-form-error" role="alert">
          {formError}
        </p>
        <div className="task-form-actions">
          <button className="primary-action">
            {editing === 'new' ? 'Ablauf anlegen' : 'Speichern'}
          </button>
          <button type="button" className="tertiary-action" onClick={close}>
            Abbrechen
          </button>
        </div>
      </fieldset>
    </form>
  );

  return (
    <section aria-labelledby={id + 'heading'} className="workflow-settings">
      <h2 id={id + 'heading'}>Abläufe</h2>
      <p className="muted">
        Ein Ablauf legt Aufgaben an, die relativ zu einem Bezugspunkt des Events
        fällig werden, zum Beispiel „1 Tag vor Event-Beginn“. Aktive Abläufe
        wenden sich bei neuen Anfragen oder Buchungen selbst an; von Hand
        wendest du jeden Ablauf im Event unter „Aufgaben“ an. Verschiebt sich
        der Bezugspunkt, wandern offene Aufgaben mit, außer du hast ihr Datum
        selbst geändert.
      </p>
      {editing === null && (
        <div className="task-form-actions">
          <button
            ref={addButton}
            type="button"
            className="secondary-action"
            disabled={busy || !workflows}
            onClick={() => open('new')}
          >
            Ablauf anlegen
          </button>
          {workflows && workflows.length === 0 && (
            <button
              type="button"
              className="tertiary-action"
              onClick={() => open('new', standardDraft())}
            >
              Mit Standardablauf beginnen
            </button>
          )}
        </div>
      )}
      {editing !== null && form}
      <p role="status" className="task-status">
        {message}
      </p>
      <Snackbar
        message={notice}
        action={
          undo && {
            label: 'Rückgängig',
            disabled: busy || editing !== null,
            onClick: () =>
              void setState(
                undo.workflow,
                undo.state,
                `„${undo.workflow.name}“ ist wieder ${stateLabels[undo.state].toLowerCase()}.`,
                false,
              ),
          }
        }
      />
      {loadError && (
        <p className="task-load-error" role="alert">
          Abläufe konnten nicht geladen werden.{' '}
          <button
            type="button"
            className="tertiary-action"
            onClick={() => void load()}
          >
            Erneut laden
          </button>
        </p>
      )}
      {workflows && current.length === 0 && (
        <p className="task-empty">Noch keine Abläufe.</p>
      )}
      {current.length > 0 && (
        <ul className="workflow-list" aria-label="Abläufe">
          {current.map(row)}
        </ul>
      )}
      {archived.length > 0 && (
        <details className="workflow-archive">
          <summary>Archiviert ({archived.length})</summary>
          <ul className="workflow-list" aria-label="Archivierte Abläufe">
            {archived.map(row)}
          </ul>
        </details>
      )}
    </section>
  );
}

// The event's task tab: apply a workflow that is not yet applied here.
export function WorkflowApply({
  csrfToken,
  eventId,
  active,
  onApplied,
}: {
  csrfToken: string;
  eventId: string;
  active: boolean;
  onApplied: (message: string) => Promise<void>;
}) {
  const id = useId();
  const [workflows, setWorkflows] = useState<Workflow[]>([]),
    [choice, setChoice] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function load() {
    const reply = await fetch('/api/v1/workflows?eventId=' + eventId);
    if (reply.ok) setWorkflows((await reply.json()) as Workflow[]);
  }
  useEffect(() => {
    if (active) void load().catch(() => undefined);
  }, [active, eventId]);
  const open = workflows.filter((workflow) => !workflow.applied);
  const applied = workflows.filter((workflow) => workflow.applied);
  const selected = open.some((workflow) => workflow.id === choice)
    ? choice
    : (open[0]?.id ?? '');
  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const workflow = open.find((item) => item.id === selected);
    if (!workflow) return;
    setBusy(true);
    setError('');
    try {
      const reply = await send(
        csrfToken,
        'POST',
        `/api/v1/events/${eventId}/workflows`,
        { workflowId: workflow.id },
      );
      if (!reply.ok) throw new Error('apply');
      await load();
      await onApplied(`Ablauf „${workflow.name}“ angewendet.`);
    } catch {
      setError('Anwenden fehlgeschlagen. Bitte erneut versuchen.');
    } finally {
      setBusy(false);
    }
  }
  if (workflows.length === 0) return null;
  return (
    <form className="workflow-apply" onSubmit={(event) => void apply(event)}>
      {open.length > 0 && (
        <>
          <div>
            <label htmlFor={id + 'workflow'}>Ablauf</label>
            <select
              id={id + 'workflow'}
              value={selected}
              disabled={busy}
              onChange={(event) => setChoice(event.target.value)}
            >
              {open.map((workflow) => (
                <option key={workflow.id} value={workflow.id}>
                  {workflow.name}
                </option>
              ))}
            </select>
          </div>
          <button className="secondary-action" disabled={busy}>
            Ablauf anwenden
          </button>
        </>
      )}
      {applied.length > 0 && (
        <p className="workflow-applied">
          Angewendet: {applied.map((workflow) => workflow.name).join(', ')}
        </p>
      )}
      <p className="task-form-error" role="alert">
        {error}
      </p>
    </form>
  );
}
