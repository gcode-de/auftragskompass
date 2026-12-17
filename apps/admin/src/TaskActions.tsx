import { useEffect, useState } from 'react';

// TASKS-03: the action a task or workflow step offers. It only opens a
// prefilled editor, an event area, the dialler or a link; sending and saving
// stay with the operator. `completes` closes the task once that happened.
export type ActionKind =
  'mail' | 'document' | 'area' | 'status' | 'call' | 'checklist' | 'link';
export type DocumentKind =
  | 'offer'
  | 'order_confirmation'
  | 'deposit_invoice'
  | 'invoice'
  | 'final_invoice';
export type EventArea = 'details' | 'resources' | 'files' | 'mails' | 'tasks';
export type TaskAction = {
  kind: ActionKind;
  completes: boolean;
  mailTemplateId?: string | null;
  documentKind?: DocumentKind;
  area?: EventArea;
  status?: string;
  items?: { text: string; done: boolean }[];
  url?: string;
};

export const actionKindLabels: Record<ActionKind, string> = {
  mail: 'Mail schreiben',
  document: 'Dokument erstellen',
  area: 'Event-Bereich öffnen',
  status: 'Status setzen',
  call: 'Kontakt anrufen',
  checklist: 'Checkliste',
  link: 'Link öffnen',
};
export const documentKindLabels: Record<DocumentKind, string> = {
  offer: 'Angebot',
  order_confirmation: 'Auftragsbestätigung',
  deposit_invoice: 'Anzahlungsrechnung',
  invoice: 'Rechnung',
  final_invoice: 'Schlussrechnung',
};
export const areaLabels: Record<EventArea, string> = {
  details: 'Details',
  resources: 'Ressourcen',
  files: 'Dateien',
  mails: 'E-Mails',
  tasks: 'Aufgaben',
};
const eventFreeKinds: ActionKind[] = ['checklist', 'link'];

/** The visible name of the row action; a checklist has none. */
export function actionLabel(
  action: TaskAction,
  statusLabel: (code: string) => string = (code) => code,
) {
  switch (action.kind) {
    case 'mail':
      return 'Mail schreiben';
    case 'document':
      return documentKindLabels[action.documentKind!] + ' erstellen';
    case 'area':
      return areaLabels[action.area!] + ' öffnen';
    case 'status':
      return `Status „${statusLabel(action.status!)}“ setzen`;
    case 'call':
      return 'Anrufen';
    case 'link':
      return 'Link öffnen';
    default:
      return '';
  }
}

// The event record reads these once on opening and then drops them, so a
// reload never repeats the action. `mail=new` is the older composer link.
const requestKeys = [
  'ta_area',
  'ta_template',
  'ta_task',
  'ta_create',
  'ta_status',
  'ta_taskmail',
];
export type ActionRequest = {
  area: EventArea;
  taskId: string | null;
  mail?: { templateId: string | null };
  create?: DocumentKind;
  status?: string;
  // DESIGN-58 (Nr. 23): a mailbox message that prefills a new task's source.
  taskSource?: string | null;
};
export function actionSearch(action: TaskAction, taskId: string) {
  const params = new URLSearchParams({ ta_task: taskId });
  if (action.kind === 'mail') {
    params.set('mail', 'new');
    if (action.mailTemplateId) params.set('ta_template', action.mailTemplateId);
  } else if (action.kind === 'document')
    params.set('ta_create', action.documentKind!);
  else if (action.kind === 'area') params.set('ta_area', action.area!);
  else if (action.kind === 'status') params.set('ta_status', action.status!);
  return params;
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function readActionRequest(
  params: URLSearchParams,
): ActionRequest | null {
  const value = (key: string) => params.get(key) ?? '',
    task = value('ta_task'),
    taskId = uuid.test(task) ? task : null;
  if (value('mail') === 'new') {
    const template = value('ta_template');
    return {
      area: 'mails',
      taskId,
      mail: { templateId: uuid.test(template) ? template : null },
    };
  }
  const create = value('ta_create');
  if (create in documentKindLabels)
    return { area: 'files', taskId, create: create as DocumentKind };
  const status = value('ta_status');
  if (/^[a-z_]{1,40}$/.test(status)) return { area: 'details', taskId, status };
  // DESIGN-58: the mailbox hands a message to the record's task form.
  const taskmail = value('ta_taskmail');
  if (uuid.test(taskmail))
    return { area: 'tasks', taskId, taskSource: taskmail };
  const area = value('ta_area');
  if (area in areaLabels) return { area: area as EventArea, taskId };
  return null;
}
/** Drops the one-off action keys from the address without a new entry. */
export function clearActionSearch() {
  const url = new URL(window.location.href);
  for (const key of requestKeys) url.searchParams.delete(key);
  window.history.replaceState(window.history.state, '', url);
}

/** The editor a task opened was saved or sent. A failure only leaves the task
 * open; the operator can still tick it. */
export async function completeTaskAction(
  taskId: string | null | undefined,
  csrfToken: string,
) {
  if (!taskId) return;
  try {
    await fetch(`/api/v1/tasks/${taskId}/action-done`, {
      method: 'POST',
      headers: { 'x-csrf-token': csrfToken },
    });
  } catch {
    // Best effort, see above.
  }
}

type Choice = { id: string; label: string };
// The event statuses are fixed on the server; one read serves every list.
let statusRequest: Promise<Choice[]> | null = null;
export function loadStatuses() {
  statusRequest ??= fetch('/api/v1/statuses')
    .then(async (reply) => {
      if (!reply.ok) throw Error('load');
      return ((await reply.json()) as { code: string; label: string }[]).map(
        (row) => ({ id: row.code, label: row.label }),
      );
    })
    .catch(() => {
      statusRequest = null;
      return [];
    });
  return statusRequest;
}
export function useStatusLabel(needed: boolean) {
  const [statuses, setStatuses] = useState<Choice[]>([]);
  useEffect(() => {
    if (needed) void loadStatuses().then(setStatuses);
  }, [needed]);
  return (code: string) =>
    statuses.find((status) => status.id === code)?.label ?? code;
}

function checklistText(action: TaskAction | null) {
  return (action?.items ?? []).map((item) => item.text).join('\n');
}
function parseLines(text: string, previous: TaskAction | null = null) {
  const done = new Map(
    (previous?.items ?? []).map((item) => [item.text, item.done]),
  );
  return {
    kind: 'checklist',
    completes: false,
    items: text
      .split('\n')
      .map((line) => line.trim().slice(0, 200))
      .filter(Boolean)
      .slice(0, 30)
      .map((line) => ({ text: line, done: done.get(line) ?? false })),
  } satisfies TaskAction;
}
export function emptyAction(kind: ActionKind): TaskAction {
  switch (kind) {
    case 'mail':
      return { kind, completes: true, mailTemplateId: null };
    case 'document':
      return { kind, completes: true, documentKind: 'offer' };
    case 'area':
      return { kind, completes: false, area: 'details' };
    case 'status':
      return { kind, completes: true, status: 'booked' };
    case 'checklist':
      return { kind, completes: true, items: [] };
    case 'link':
      return { kind, completes: false, url: '' };
    default:
      return { kind, completes: false };
  }
}
/** A message for an incomplete action, or an empty string. */
export function actionProblem(action: TaskAction | null) {
  if (action?.kind === 'checklist' && !action.items?.length)
    return 'Gib mindestens einen Punkt für die Checkliste ein.';
  if (
    action?.kind === 'link' &&
    !/^https?:\/\/\S+$/i.test(action.url?.trim() ?? '')
  )
    return 'Gib eine Adresse ein, die mit https:// beginnt.';
  return '';
}

export function TaskActionFields({
  id,
  value,
  onChange,
  eventBound,
  invalid = false,
}: {
  id: string;
  value: TaskAction | null;
  onChange: (action: TaskAction | null) => void;
  eventBound: boolean;
  invalid?: boolean;
}) {
  const [templates, setTemplates] = useState<Choice[] | null>(null),
    [statuses, setStatuses] = useState<Choice[]>([]),
    // The checklist is typed line by line; its ticks survive an edit.
    [lines, setLines] = useState(() => checklistText(value));
  const kind = value?.kind ?? '',
    stored = checklistText(value);
  // A moved or replaced step brings other items; blank lines in progress stay.
  if (kind === 'checklist' && stored !== checklistText(parseLines(lines)))
    setLines(stored);
  useEffect(() => {
    if (kind === 'mail' && templates === null)
      void fetch('/api/v1/mail-templates')
        .then(async (reply) => {
          if (!reply.ok) throw Error('load');
          const rows = (await reply.json()) as {
            id: string;
            name: string;
            state: string;
          }[];
          setTemplates(
            rows
              .filter(
                (row) =>
                  row.state === 'active' || row.id === value?.mailTemplateId,
              )
              .map((row) => ({ id: row.id, label: row.name })),
          );
        })
        .catch(() => setTemplates([]));
    if (kind === 'status') void loadStatuses().then(setStatuses);
  }, [kind]);
  const kinds = (Object.keys(actionKindLabels) as ActionKind[]).filter(
    (option) =>
      eventBound || eventFreeKinds.includes(option) || option === kind,
  );
  const select = (
    key: string,
    label: string,
    current: string,
    options: [string, string][],
    change: (value: string) => void,
  ) => (
    <div>
      <label htmlFor={id + key}>{label}</label>
      <select
        id={id + key}
        value={current}
        onChange={(event) => change(event.target.value)}
      >
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>
            {optionLabel}
          </option>
        ))}
      </select>
    </div>
  );
  const set = (change: Partial<TaskAction>) =>
    onChange({ ...value!, ...change });
  return (
    <div className="task-action-fields">
      {select(
        'kind',
        'Aktion',
        kind,
        [
          ['', 'Keine'],
          ...kinds.map((option): [string, string] => [
            option,
            actionKindLabels[option],
          ]),
        ],
        (next) => {
          setLines('');
          onChange(next ? emptyAction(next as ActionKind) : null);
        },
      )}
      {value?.kind === 'mail' &&
        select(
          'template',
          'Mail-Vorlage',
          value.mailTemplateId ?? '',
          [
            [
              '',
              templates === null ? 'Vorlagen werden geladen …' : 'Ohne Vorlage',
            ],
            ...(templates ?? []).map((row): [string, string] => [
              row.id,
              row.label,
            ]),
          ],
          (next) => set({ mailTemplateId: next || null }),
        )}
      {value?.kind === 'document' &&
        select(
          'document',
          'Dokumentart',
          value.documentKind!,
          Object.entries(documentKindLabels),
          (next) => set({ documentKind: next as DocumentKind }),
        )}
      {value?.kind === 'area' &&
        select(
          'area',
          'Bereich',
          value.area!,
          Object.entries(areaLabels),
          (next) => set({ area: next as EventArea }),
        )}
      {value?.kind === 'status' &&
        select(
          'status',
          'Neuer Status',
          value.status!,
          statuses.length
            ? statuses.map((row): [string, string] => [row.id, row.label])
            : [[value.status!, value.status!]],
          (next) => set({ status: next }),
        )}
      {value?.kind === 'checklist' && (
        <div className="task-action-wide">
          <label htmlFor={id + 'items'}>Punkte, einer pro Zeile</label>
          <textarea
            id={id + 'items'}
            rows={3}
            aria-invalid={invalid || undefined}
            value={lines}
            onChange={(event) => {
              const text = event.target.value;
              setLines(text);
              set({ items: parseLines(text, value).items });
            }}
          />
        </div>
      )}
      {value?.kind === 'link' && (
        <div className="task-action-wide">
          <label htmlFor={id + 'url'}>Adresse</label>
          <input
            id={id + 'url'}
            type="url"
            inputMode="url"
            maxLength={2000}
            placeholder="https://"
            aria-invalid={invalid || undefined}
            value={value.url ?? ''}
            onChange={(event) => set({ url: event.target.value })}
          />
        </div>
      )}
      {value && (
        <label className="task-action-completes">
          <input
            type="checkbox"
            checked={value.completes}
            onChange={(event) => set({ completes: event.target.checked })}
          />
          {value.kind === 'checklist'
            ? 'Erledigt, sobald alle Punkte abgehakt sind'
            : value.kind === 'call' ||
                value.kind === 'link' ||
                value.kind === 'area'
              ? 'Erledigt, sobald die Aktion geöffnet wurde'
              : value.kind === 'mail'
                ? 'Erledigt, sobald die Mail gesendet ist'
                : value.kind === 'document'
                  ? 'Erledigt, sobald das Dokument angelegt ist'
                  : 'Erledigt, sobald der Status gespeichert ist'}
        </label>
      )}
    </div>
  );
}
