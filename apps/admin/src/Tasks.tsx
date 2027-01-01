import { keepLastState, readLastState } from './last-state.js';
import { LoadingNote } from './LoadingNote.js';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useAutoRefresh } from './auto-refresh.js';
import { telHref } from './contact-links.js';
import { useCopiesPhone } from './phone-tap.js';
import { reminderText } from './Reminders.js';
import {
  actionLabel,
  actionProblem,
  actionSearch,
  readActionRequest,
  TaskActionFields,
  useStatusLabel,
  type ActionRequest,
  type TaskAction,
} from './TaskActions.js';
import { updateUrlSearch } from './url-state.js';
import { Snackbar } from './Snackbar.js';
import { WorkflowApply } from './Workflows.js';
import {
  menuPanelProps,
  menuRendered,
  menuToggleProps,
  rowMenuState,
} from './popover-menu.js';

// TASKS-01: one list for the operator's own tasks and the due reminders
// (ER-01..ER-03), which appear as automatic tasks. The main menu shows all of
// them with search, filters and sorting; the event record shows its own.
type Status = 'open' | 'done' | 'dismissed';
// DESIGN-58 (Nr. 23): where a task came from - a note or an assigned message.
// The pointer stays fixed and links the task back to its source.
export type TaskSource = { kind: 'note' | 'mail'; id: string };
export type TaskCreateRequest = {
  id: number;
  title: string;
  source: TaskSource;
  sourceLabel: string;
};
export type Task = {
  id: string;
  eventId: string | null;
  eventName: string | null;
  eventDate: string | null;
  eventTypeName: string | null;
  workflowName: string | null;
  pinned: boolean;
  contactPhone: string | null;
  action: TaskAction | null;
  occurrence: number;
  repeatMax: number | null;
  lapsed: boolean;
  title: string;
  description: string;
  dueDate: string;
  dueTime: string | null;
  status: Status;
  resolvedAt: string | null;
  version: number;
  source: TaskSource | null;
};
export type Reminder = {
  kind: 'inquiry' | 'offer';
  subjectId: string;
  eventId: string;
  eventName: string;
  eventDate: string | null;
  documentNumber: string | null;
  since: string;
  dueAt: string;
  state: Status;
};
export type TaskItem = {
  key: string;
  title: string;
  description: string;
  eventId: string | null;
  eventName: string | null;
  eventDate: string | null;
  eventTypeName: string | null;
  dueDate: string;
  dueTime: string | null;
  status: Status;
  automatic: boolean;
  workflowName?: string | null;
  task?: Task;
  reminder?: Reminder;
};
type StatusFilter = Status | 'all';
type DueFilter = 'all' | 'overdue' | 'today' | 'week';
type Sort = 'due' | 'event' | 'title';
// DESIGN-107: one choice instead of two selects - what is open, by when it is
// due, and the two closed piles.
type View = 'open' | 'overdue' | 'today' | 'week' | 'done' | 'dismissed';
const views: readonly [View, string][] = [
  ['open', 'Alle offenen'],
  ['overdue', 'Überfällig'],
  ['today', 'Heute'],
  ['week', 'Nächste 7 Tage'],
  ['done', 'Erledigt'],
  ['dismissed', 'Verworfen'],
];

export function localDay(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
function zonedDay(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type: string) =>
    parts.find((entry) => entry.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
export function nextTaskDay(today: string, working: boolean) {
  const date = new Date(today + 'T00:00:00Z');
  do {
    date.setUTCDate(date.getUTCDate() + 1);
  } while (working && (date.getUTCDay() === 0 || date.getUTCDay() === 6));
  return date.toISOString().slice(0, 10);
}
function weekLater(today: string) {
  const date = new Date(today + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + 7);
  return date.toISOString().slice(0, 10);
}
// The dates an operator means most often, for the form and for moving a task.
function quickDays(today: string): [string, string][] {
  return [
    ['Heute', today],
    ['Morgen', nextTaskDay(today, false)],
    ['Nächster Werktag', nextTaskDay(today, true)],
    ['In einer Woche', weekLater(today)],
  ];
}
function fullTaskDay(date: string) {
  return new Intl.DateTimeFormat('de-DE', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(date + 'T00:00:00Z'));
}
function dayDifference(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}
const longDay = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'UTC',
});
export function dueLabel(
  item: Pick<TaskItem, 'dueDate' | 'dueTime'>,
  today: string,
) {
  const days = dayDifference(today, item.dueDate);
  const day =
    days === 0
      ? 'Heute'
      : days === 1
        ? 'Morgen'
        : days === -1
          ? 'Seit gestern fällig'
          : days < 0
            ? `Seit ${-days} Tagen fällig`
            : longDay.format(new Date(item.dueDate + 'T00:00:00Z'));
  return item.dueTime ? `${day}, ${item.dueTime} Uhr` : day;
}
export function fromReminder(reminder: Reminder): TaskItem {
  return {
    key: `reminder:${reminder.kind}:${reminder.subjectId}`,
    title:
      reminder.kind === 'inquiry'
        ? 'Auf Anfrage antworten'
        : `Angebot ${reminder.documentNumber ?? ''} nachhaken`.replace(
            '  ',
            ' ',
          ),
    description: reminderText(reminder),
    eventId: reminder.eventId,
    eventName: reminder.eventName,
    eventDate: reminder.eventDate,
    eventTypeName: null,
    dueDate: localDay(new Date(reminder.dueAt)),
    dueTime: null,
    status: reminder.state,
    automatic: true,
    reminder,
  };
}
export function fromTask(task: Task): TaskItem {
  return { ...task, key: 'task:' + task.id, automatic: false, task };
}
export function arrange(
  items: TaskItem[],
  today: string,
  filter: { q: string; due: DueFilter; origin: string; type: string },
  sort: Sort,
) {
  const q = filter.q.trim().toLocaleLowerCase('de');
  const kept = items.filter((item) => {
    return (
      (!q ||
        [item.title, item.description, item.eventName ?? '']
          .join(' ')
          .toLocaleLowerCase('de')
          .includes(q)) &&
      inDue(item, filter.due, today) &&
      (filter.origin === 'all' ||
        (filter.origin === 'automatic' && item.automatic) ||
        (filter.origin === 'workflow' && !!item.workflowName) ||
        (filter.origin === 'manual' &&
          !item.automatic &&
          !item.workflowName)) &&
      (!filter.type || item.eventTypeName === filter.type)
    );
  });
  const due = (item: TaskItem) => item.dueDate + (item.dueTime ?? '');
  return kept.sort((a, b) => {
    const order =
      sort === 'title'
        ? a.title.localeCompare(b.title, 'de')
        : sort === 'event'
          ? (a.eventDate ?? '9999').localeCompare(b.eventDate ?? '9999')
          : 0;
    return order || due(a).localeCompare(due(b)) || a.key.localeCompare(b.key);
  });
}
function inDue(item: TaskItem, due: DueFilter, today: string) {
  const days = dayDifference(today, item.dueDate);
  return (
    due === 'all' ||
    (due === 'overdue' && days < 0) ||
    (due === 'today' && days === 0) ||
    (due === 'week' && days >= 0 && days <= 7)
  );
}
function groupOf(item: TaskItem, today: string) {
  const days = dayDifference(today, item.dueDate);
  return days < 0
    ? 'Überfällig'
    : days === 0
      ? 'Heute'
      : days <= 7
        ? 'Nächste 7 Tage'
        : 'Später';
}

type Draft = {
  title: string;
  description: string;
  dueDate: string;
  dueTime: string;
  action: TaskAction | null;
  source: TaskSource | null;
  sourceLabel: string;
};

const jsonPut = (path: string, csrfToken: string, body: object) =>
  fetch(path, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken },
    body: JSON.stringify(body),
  });
function saveTask(csrfToken: string, task: Task, change: Partial<Task>) {
  const body = { ...task, ...change };
  return jsonPut('/api/v1/tasks/' + task.id, csrfToken, {
    title: body.title,
    description: body.description,
    eventId: body.eventId,
    dueDate: body.dueDate,
    dueTime: body.dueTime,
    action: body.action,
    status: body.status,
    version: body.version,
  });
}
/** Shared by the board and the start page: one decision, one request. */
export function saveItemStatus(
  csrfToken: string,
  item: TaskItem,
  status: Status,
) {
  return item.reminder
    ? jsonPut(
        `/api/v1/reminders/${item.reminder.kind}/${item.reminder.subjectId}`,
        csrfToken,
        { state: status },
      )
    : saveTask(csrfToken, item.task!, { status });
}

export function TaskBoard({
  csrfToken,
  eventId,
  active = true,
  today: suppliedToday,
  onAction,
  focusTask,
  onMutation,
  createFrom,
  onCreated,
  onOpenSource,
}: {
  csrfToken: string;
  focusTask?: { id: string; request: number } | null;
  onMutation?: () => void;
  eventId?: string;
  active?: boolean;
  today?: string;
  // TASKS-03: inside the event record the action opens its area directly.
  onAction?: (request: ActionRequest) => void;
  // DESIGN-58 (Nr. 23): a note or message hands a prefilled request; the
  // due date stays empty until the operator chooses it deliberately.
  createFrom?: TaskCreateRequest | null;
  onCreated?: (item: TaskItem) => void;
  onOpenSource?: (source: TaskSource) => void;
}) {
  const copiesPhone = useCopiesPhone();
  const id = useId();
  const [timeZone, setTimeZone] = useState<string | null>(null);
  const today =
    suppliedToday ??
    (timeZone ? zonedDay(new Date(), timeZone) : localDay(new Date()));
  const [moving, setMoving] = useState<{ item: TaskItem; date: string } | null>(
    null,
  );
  // Nr. 45: one row menu open at a time; the row keeps its Erledigt check
  // and the menu carries the rest of its actions.
  const [openMenu, setOpenMenu] = useState<TaskItem | null>(null);
  const [dateUndo, setDateUndo] = useState<{ task: Task; date: string } | null>(
    null,
  );
  // The last read open tasks: they count the views, whichever is shown.
  // LASTSTATE-01: the open tasks of the whole business, not those of one event.
  const [last] = useState(() =>
    eventId
      ? null
      : readLastState<{ items: TaskItem[]; timeZone: string | null }>(
          'tasks',
          (value) => Array.isArray(value?.items),
        ),
  );
  const [since, setSince] = useState(last?.at ?? null),
    [loading, setLoading] = useState(false);
  const [openItems, setOpenItems] = useState<TaskItem[]>(
    last?.value.items ?? [],
  );
  const [items, setItems] = useState<TaskItem[] | null>(
      last?.value.items ?? null,
    ),
    [status, setStatus] = useState<StatusFilter>('open'),
    [q, setQ] = useState(''),
    [filtersExpanded, setFiltersExpanded] = useState(false),
    [due, setDue] = useState<DueFilter>('all'),
    [origin, setOrigin] = useState('all'),
    [type, setType] = useState(''),
    [sort, setSort] = useState<Sort>('due'),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [loadError, setLoadError] = useState(false),
    [undo, setUndo] = useState<TaskItem | null>(null),
    [editing, setEditing] = useState<TaskItem | 'new' | null>(null),
    [draft, setDraft] = useState<Draft>({
      title: '',
      description: '',
      dueDate: today,
      dueTime: '',
      action: null,
      source: null,
      sourceLabel: '',
    }),
    [formError, setFormError] = useState(''),
    [moreOpen, setMoreOpen] = useState(false);
  const sequence = useRef(0),
    addButton = useRef<HTMLButtonElement>(null),
    titleField = useRef<HTMLInputElement>(null),
    focusNext = useRef<string | null>(null),
    submitting = useRef(false);
  // Focus moves once the target is rendered: the title when a form opens,
  // the control that opened it when it closes.
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    const element =
      target === 'title'
        ? titleField.current
        : target === 'add'
          ? addButton.current
          : document.getElementById(id + target);
    if (!element) return;
    focusNext.current = null;
    element.focus();
  });

  const focusedTask = useRef<number | null>(null);
  useEffect(() => {
    if (!active || !focusTask || focusedTask.current === focusTask.request)
      return;
    setStatus('open');
    setQ('');
    setDue('all');
    setOrigin('all');
    setType('');
  }, [active, focusTask]);
  useEffect(() => {
    if (
      !active ||
      !focusTask ||
      focusedTask.current === focusTask.request ||
      !items ||
      status !== 'open' ||
      q ||
      due !== 'all' ||
      origin !== 'all' ||
      type
    )
      return;
    const element = document.getElementById(id + 'edit-task:' + focusTask.id);
    if (!element) return;
    focusedTask.current = focusTask.request;
    element.focus();
  }, [active, focusTask, items, id, status, q, due, origin, type]);

  // DESIGN-58: a prefilled request from a note or message opens the new-task
  // form once, with the due date left empty for a deliberate choice.
  const handledCreate = useRef(0);
  useEffect(() => {
    if (!active || !createFrom || handledCreate.current === createFrom.id)
      return;
    handledCreate.current = createFrom.id;
    openForm('new', createFrom);
  }, [active, createFrom]);

  async function load(nextStatus = status) {
    const current = ++sequence.current;
    setLoading(true);
    const states: Status[] =
      nextStatus === 'all' ? ['open', 'done', 'dismissed'] : [nextStatus];
    const query = new URLSearchParams({ status: nextStatus });
    if (eventId) query.set('eventId', eventId);
    try {
      const replies = await Promise.all([
        fetch('/api/v1/tasks?' + query.toString()),
        ...states.map((state) => fetch('/api/v1/reminders?state=' + state)),
      ]);
      if (replies.some((reply) => !reply.ok)) throw new Error('load');
      const [tasks, ...reminders] = (await Promise.all(
        replies.map((reply) => reply.json()),
      )) as [Task[], ...Reminder[][]];
      if (current !== sequence.current) return;
      const zone = replies[0]!.headers.get('x-tenant-time-zone');
      if (zone) setTimeZone(zone);
      const next = [
        ...tasks.map(fromTask),
        ...reminders
          .flat()
          .filter((reminder) => !eventId || reminder.eventId === eventId)
          .map(fromReminder),
      ];
      setItems(next);
      setSince(null);
      if (!eventId && nextStatus === 'open')
        keepLastState('tasks', { items: next, timeZone: zone ?? timeZone });
      if (states.includes('open'))
        setOpenItems(next.filter((item) => item.status === 'open'));
      setLoadError(false);
    } catch {
      if (current === sequence.current) setLoadError(true);
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }
  useEffect(() => {
    if (active) void load();
    // A new filter or a returning tab reads again; drafts stay untouched.
  }, [active, status, eventId, focusTask]);
  useAutoRefresh(
    () => {
      if (active) void load();
    },
    () => busy || editing !== null || moving !== null,
  );

  async function setItemStatus(item: TaskItem, next: Status, undoable = true) {
    setBusy(true);
    setDateUndo(null);
    setMessage('');
    try {
      const reply = await saveItemStatus(csrfToken, item, next);
      if (reply.status === 409) {
        setMessage('Inzwischen geändert. Die Liste ist neu geladen.');
        setUndo(null);
      } else if (!reply.ok) throw new Error('save');
      else {
        // The stored version moved with the decision; undo the saved copy.
        const saved = item.task ? ((await reply.json()) as Task) : undefined;
        setUndo(
          undoable && next !== 'open'
            ? saved
              ? { ...item, task: saved }
              : item
            : null,
        );
        setMessage(
          next === 'done'
            ? `Erledigt: ${item.title}.`
            : next === 'dismissed'
              ? `Verworfen: ${item.title}.`
              : `Wieder offen: ${item.title}.`,
        );
      }
      onMutation?.();
      await load();
    } catch {
      setMessage('Speichern fehlgeschlagen. Bitte erneut versuchen.');
    } finally {
      setBusy(false);
    }
  }
  const save = (task: Task, change: Partial<Task>) =>
    saveTask(csrfToken, task, change);
  // TASKS-03: an action that only opens something closes its task right away
  // when asked to; the editors close theirs once saved or sent.
  function runAction(item: TaskItem, action: TaskAction) {
    const task = item.task!;
    if (action.kind === 'call' || action.kind === 'link') {
      if (action.completes) void setItemStatus(item, 'done');
      return;
    }
    if (action.kind === 'area' && action.completes)
      void setItemStatus(item, 'done');
    const params = actionSearch(action, task.id);
    if (onAction) onAction({ ...readActionRequest(params)!, taskId: task.id });
    else updateUrlSearch(Object.fromEntries(params), 'event-' + task.eventId);
  }
  async function tick(item: TaskItem, index: number) {
    setDateUndo(null);
    const task = item.task!,
      action = task.action!,
      items = action.items!.map((entry, position) =>
        position === index ? { ...entry, done: !entry.done } : entry,
      ),
      finished = action.completes && items.every((entry) => entry.done);
    setBusy(true);
    setMessage('');
    try {
      const reply = await save(task, {
        action: { ...action, items },
        ...(finished ? { status: 'done' } : {}),
      });
      if (reply.status === 409)
        setMessage('Inzwischen geändert. Die Liste ist neu geladen.');
      else if (!reply.ok) throw new Error('save');
      else if (finished) {
        setUndo({ ...item, task: (await reply.json()) as Task });
        setMessage(`Erledigt: ${item.title}.`);
      }
      if (reply.ok) onMutation?.();
      await load();
    } catch {
      setMessage('Speichern fehlgeschlagen. Bitte erneut versuchen.');
    } finally {
      setBusy(false);
    }
  }
  async function revert() {
    if (dateUndo) {
      await changeDate(dateUndo.task, dateUndo.date, false);
      return;
    }
    if (undo) await setItemStatus(undo, 'open', false);
  }

  async function changeDate(task: Task, date: string, remember = true) {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date ||
      date === task.dueDate
    )
      return;
    setBusy(true);
    setUndo(null);
    setDateUndo(null);
    try {
      const reply = await save(task, { dueDate: date });
      if (reply.status === 409) {
        setMessage('Inzwischen geändert. Die Liste ist neu geladen.');
      } else {
        if (!reply.ok) throw new Error('save');
        const saved = (await reply.json()) as Task;
        if (remember) setDateUndo({ task: saved, date: task.dueDate });
        setMessage(`Fälligkeit geändert: ${task.title}.`);
        onMutation?.();
      }
      setMoving(null);
      await load();
      focusNext.current = 'date-task:' + task.id;
    } catch {
      setMessage(
        'Speichern fehlgeschlagen. Bitte die Liste neu laden und prüfen.',
      );
      await load();
    } finally {
      setBusy(false);
    }
  }

  function openForm(item: TaskItem | 'new', prefill?: TaskCreateRequest) {
    setMoving(null);
    setEditing(item);
    setFormError('');
    setMoreOpen(
      item !== 'new' &&
        !!(item.description || item.dueTime || item.task?.action),
    );
    setDraft(
      item === 'new'
        ? prefill
          ? {
              title: prefill.title,
              description: '',
              // DESIGN-58: the due date is chosen, never assumed from a note.
              dueDate: '',
              dueTime: '',
              action: null,
              source: prefill.source,
              sourceLabel: prefill.sourceLabel,
            }
          : {
              title: '',
              description: '',
              dueDate: today,
              dueTime: '',
              action: null,
              source: null,
              sourceLabel: '',
            }
        : {
            title: item.title,
            description: item.description,
            dueDate: item.dueDate,
            dueTime: item.dueTime ?? '',
            action: item.task?.action ?? null,
            source: item.task?.source ?? null,
            sourceLabel: '',
          },
    );
    focusNext.current = 'title';
  }
  function closeForm() {
    const item = editing;
    setEditing(null);
    setFormError('');
    focusNext.current =
      item === 'new' || item === null ? 'add' : 'edit-' + item.key;
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // DESIGN-58: a second click while the first save runs changes nothing.
    if (submitting.current) return;
    if (!draft.title.trim()) {
      setFormError('Gib einen Titel ein.');
      titleField.current?.focus();
      return;
    }
    if (!draft.dueDate) {
      setFormError('Wähle ein Fälligkeitsdatum.');
      return;
    }
    const problem = actionProblem(draft.action);
    if (problem) {
      setMoreOpen(true);
      setFormError(problem);
      return;
    }
    submitting.current = true;
    setBusy(true);
    setFormError('');
    const values = {
      title: draft.title.trim(),
      description: draft.description,
      dueDate: draft.dueDate,
      dueTime: draft.dueTime || null,
      action: draft.action,
    };
    try {
      const reply =
        editing === 'new'
          ? await fetch('/api/v1/tasks', {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'x-csrf-token': csrfToken,
              },
              body: JSON.stringify({
                ...values,
                eventId: eventId ?? null,
                // DESIGN-58: only a sourced task names its source.
                ...(draft.source ? { source: draft.source } : {}),
              }),
            })
          : await save(editing!.task!, values);
      if (reply.status === 409) {
        setFormError(
          'Die Aufgabe wurde inzwischen geändert. Schließe das Formular und öffne sie erneut.',
        );
        await load();
        return;
      }
      if (!reply.ok) throw new Error('save');
      // DESIGN-58: the record links a task created from its note back.
      if (editing === 'new')
        onCreated?.(fromTask((await reply.json()) as Task));
      setMessage(
        editing === 'new' ? 'Aufgabe angelegt.' : 'Aufgabe gespeichert.',
      );
      setUndo(null);
      setDateUndo(null);
      onMutation?.();
      await load();
      closeForm();
    } catch {
      setFormError('Speichern fehlgeschlagen. Deine Eingabe bleibt erhalten.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  const types = [
    ...new Set(
      (items ?? []).flatMap((item) =>
        item.eventTypeName ? [item.eventTypeName] : [],
      ),
    ),
  ].sort((a, b) => a.localeCompare(b, 'de'));
  const activeFilterCount =
    Number(origin !== 'all') + Number(type !== '') + Number(sort !== 'due');
  const shown = items
    ? arrange(items, today, { q, due, origin, type }, eventId ? 'due' : sort)
    : [];
  // What was closed last is looked for first.
  if (!eventId && status !== 'open' && sort === 'due') shown.reverse();
  const view: View =
    status === 'open' ? (due === 'all' ? 'open' : due) : (status as View);
  function show(next: View) {
    setStatus(next === 'done' || next === 'dismissed' ? next : 'open');
    setDue(
      next === 'overdue' || next === 'today' || next === 'week' ? next : 'all',
    );
  }
  function viewCount(value: View) {
    return value === 'done' || value === 'dismissed'
      ? 0
      : openItems.filter((item) =>
          inDue(item, value === 'open' ? 'all' : value, today),
        ).length;
  }
  // The next row takes the focus when a closed one leaves the list.
  function toggleDone(item: TaskItem) {
    const next =
      shown[shown.indexOf(item) + 1] ?? shown[shown.indexOf(item) - 1];
    void setItemStatus(item, item.status === 'done' ? 'open' : 'done').then(
      () =>
        requestAnimationFrame(() => {
          if (document.activeElement !== document.body) return;
          document.getElementById(id + 'check-' + (next?.key ?? ''))?.focus();
        }),
    );
  }
  const grouped = status === 'open' && (eventId || sort === 'due');
  const statusLabel = useStatusLabel(
    shown.some((item) => item.task?.action?.kind === 'status'),
  );
  // Below the page title on the main page, below „Aufgaben“ in the event.
  const GroupHeading = eventId ? 'h4' : 'h2';
  const groups: { label: string; items: TaskItem[] }[] = [];
  for (const item of shown) {
    const label = grouped ? groupOf(item, today) : '';
    const last = groups.at(-1);
    if (last && last.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  const select = (
    key: string,
    label: string,
    value: string,
    change: (value: string) => void,
    options: [string, string][],
  ) => (
    <div className="task-filter-select">
      <label htmlFor={id + key}>{label}</label>
      <select
        id={id + key}
        value={value}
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

  function actionControl(item: TaskItem, action: TaskAction) {
    const label = actionLabel(action, statusLabel);
    if (!label) return null;
    const named = `${label}: ${item.title}`;
    if (action.kind === 'call') {
      const shown = copiesPhone ? 'Nummer kopieren' : label;
      const href = telHref(item.task!.contactPhone ?? '');
      return href ? (
        <a
          className="secondary-action"
          href={href}
          aria-label={`${shown}: ${item.title}`}
          onClick={() => runAction(item, action)}
        >
          {shown}
        </a>
      ) : (
        <span className="task-action-missing">Keine Telefonnummer</span>
      );
    }
    if (action.kind === 'link')
      return (
        <a
          className="secondary-action"
          href={action.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${named} (neues Fenster)`}
          onClick={() => runAction(item, action)}
        >
          {label}
        </a>
      );
    const params = actionSearch(action, item.task!.id);
    return (
      <a
        className="secondary-action"
        href={`?${params.toString()}#event-${item.eventId}`}
        aria-label={named}
        onClick={(event) => {
          event.preventDefault();
          if (!busy) runAction(item, action);
        }}
      >
        {label}
      </a>
    );
  }

  const editingAbove =
    editing === 'new' ||
    (editing !== null && !shown.some((item) => item.key === editing.key));
  const form = editing !== null && (
    <form
      className="task-form"
      onSubmit={(event) => void submit(event)}
      noValidate
    >
      <fieldset disabled={busy}>
        <legend>
          {editing === 'new' ? 'Neue Aufgabe' : 'Aufgabe bearbeiten'}
        </legend>
        <div className="task-form-title">
          <label htmlFor={id + 'title'}>Titel</label>
          <input
            ref={titleField}
            id={id + 'title'}
            required
            maxLength={200}
            aria-invalid={formError === 'Gib einen Titel ein.' || undefined}
            value={draft.title}
            onChange={(event) =>
              setDraft({ ...draft, title: event.target.value })
            }
          />
        </div>
        {draft.source && (
          // DESIGN-58: the form names where the task came from; the text
          // of the note or message itself is never copied in.
          <p className="task-form-hint">
            Quelle:{' '}
            {draft.sourceLabel ||
              (draft.source.kind === 'note'
                ? 'Notiz dieser Akte'
                : 'Nachricht im Postfach')}
          </p>
        )}
        <div>
          <label htmlFor={id + 'date'}>Fällig am</label>
          <input
            id={id + 'date'}
            type="date"
            required
            value={draft.dueDate}
            onChange={(event) =>
              setDraft({ ...draft, dueDate: event.target.value })
            }
          />
        </div>
        <div
          className="task-quick-days"
          role="group"
          aria-label="Fälligkeit schnell wählen"
        >
          {quickDays(today).map(([label, value]) => (
            <button
              key={label}
              type="button"
              className="frame-chip"
              aria-pressed={draft.dueDate === value}
              onClick={() => setDraft({ ...draft, dueDate: value })}
            >
              {label}
            </button>
          ))}
        </div>
        <details
          className="task-form-more"
          open={moreOpen}
          onToggle={(event) => setMoreOpen(event.currentTarget.open)}
        >
          <summary>Beschreibung, Uhrzeit und Aktion</summary>
          <div className="task-form-more-fields">
            <div className="task-form-description">
              <label htmlFor={id + 'description'}>
                Beschreibung (optional)
              </label>
              <textarea
                id={id + 'description'}
                rows={2}
                maxLength={4000}
                value={draft.description}
                onChange={(event) =>
                  setDraft({ ...draft, description: event.target.value })
                }
              />
            </div>
            <div>
              <label htmlFor={id + 'time'}>Uhrzeit (optional)</label>
              <input
                id={id + 'time'}
                type="time"
                value={draft.dueTime}
                onChange={(event) =>
                  setDraft({ ...draft, dueTime: event.target.value })
                }
              />
            </div>
            <TaskActionFields
              id={id + 'action-'}
              value={draft.action}
              onChange={(action) => setDraft({ ...draft, action })}
              eventBound={
                !!eventId || (editing !== 'new' && !!editing?.eventId)
              }
              invalid={formError !== '' && !!actionProblem(draft.action)}
            />
          </div>
        </details>
        {editing !== 'new' &&
          editing?.task?.workflowName &&
          !editing.task.pinned && (
            <p className="task-form-hint">
              Ein geändertes Datum bleibt fest und wandert nicht mehr mit dem
              Event.
            </p>
          )}
        {!eventId && editing === 'new' && (
          <p className="task-form-hint">
            Aufgaben zu einem Event legst du im Event unter „Aufgaben“ an. Dort
            stehen auch Mail, Dokument, Status und Anruf als Aktion bereit.
          </p>
        )}
        <p className="task-form-error" role="alert">
          {formError}
        </p>
        <div className="task-form-actions">
          <button className="primary-action">
            {editing === 'new' ? 'Aufgabe anlegen' : 'Speichern'}
          </button>
          <button type="button" className="tertiary-action" onClick={closeForm}>
            Abbrechen
          </button>
        </div>
      </fieldset>
    </form>
  );

  return (
    <div className="task-board" data-frame={eventId ? undefined : ''}>
      <div className="task-board-head">
        {!eventId && (
          <span className="context-title" aria-hidden="true">
            Aufgaben
          </span>
        )}
        {eventId ? (
          <label className="task-show-closed">
            <input
              type="checkbox"
              checked={status === 'all'}
              onChange={(event) =>
                setStatus(event.target.checked ? 'all' : 'open')
              }
            />
            Erledigte und verworfene zeigen
          </label>
        ) : (
          <div
            className="task-filters"
            role="group"
            aria-label="Aufgaben filtern"
          >
            <div className="task-search">
              <label htmlFor={id + 'q'}>Suche</label>
              <input
                id={id + 'q'}
                type="search"
                value={q}
                placeholder="Titel oder Event"
                onChange={(event) => setQ(event.target.value)}
              />
            </div>
            <button
              type="button"
              className="secondary-action task-filter-toggle"
              aria-expanded={filtersExpanded}
              title="Filter und Sortierung"
              onClick={() => setFiltersExpanded((expanded) => !expanded)}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M4 5h16l-6.5 7.5v5L10.5 20v-7.5z" />
              </svg>
              Filter{activeFilterCount > 0 ? ` ${activeFilterCount}` : ''}
            </button>
            {select('origin', 'Herkunft', origin, setOrigin, [
              ['all', 'Alle'],
              ['manual', 'Von Hand'],
              ['workflow', 'Aus Ablauf'],
              ['automatic', 'Erinnerung'],
            ])}
            {select('type', 'Eventart', type, setType, [
              ['', 'Alle'],
              ...types.map((name): [string, string] => [name, name]),
            ])}
            {select(
              'sort',
              'Sortieren nach',
              sort,
              (value) => setSort(value as Sort),
              [
                ['due', 'Fälligkeit'],
                ['event', 'Eventdatum'],
                ['title', 'Titel'],
              ],
            )}
          </div>
        )}
        {eventId && (
          <WorkflowApply
            csrfToken={csrfToken}
            eventId={eventId}
            active={active}
            onApplied={async (text) => {
              setMessage(text);
              setUndo(null);
              setDateUndo(null);
              await load();
            }}
          />
        )}
        {!eventId && (
          <div className="frame-views" role="group" aria-label="Ansicht">
            {views.map(([value, label]) => {
              const count = viewCount(value);
              return (
                <button
                  key={value}
                  type="button"
                  className="frame-view"
                  data-tone={value === 'overdue' && count ? 'late' : undefined}
                  aria-pressed={view === value}
                  onClick={() => show(value)}
                >
                  {label}
                  {count > 0 && (
                    <>
                      {' '}
                      <span className="frame-count">{count}</span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        )}
        {(!eventId || editing !== 'new') && (
          <button
            ref={addButton}
            type="button"
            className={
              eventId
                ? 'secondary-action'
                : 'icon-action tier-primary-icon task-add'
            }
            aria-label={eventId ? undefined : 'Aufgabe hinzufügen'}
            title={eventId ? undefined : 'Aufgabe hinzufügen'}
            disabled={busy || editing !== null}
            onClick={() => openForm('new')}
          >
            {eventId ? (
              'Aufgabe hinzufügen'
            ) : (
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
            )}
          </button>
        )}
      </div>
      <div className="task-board-body">
        {editingAbove && form}
        <Snackbar
          message={message}
          action={
            undo || dateUndo
              ? {
                  label: 'Rückgängig',
                  disabled: busy,
                  onClick: () => void revert(),
                }
              : null
          }
        />
        <LoadingNote loading={loading} empty={!items} since={since}>
          Aufgaben werden geladen …
        </LoadingNote>
        {loadError && (
          <p className="task-load-error" role="alert">
            Aufgaben konnten nicht geladen werden.{' '}
            <button
              type="button"
              className="tertiary-action"
              onClick={() => void load()}
            >
              Erneut laden
            </button>
          </p>
        )}
        {items && shown.length === 0 && (
          <p className="task-empty empty-state">
            {items.length === 0 && status === 'open'
              ? 'Keine offenen Aufgaben.'
              : 'Keine Aufgaben für diese Auswahl.'}
          </p>
        )}
        {groups.map((group, index) => (
          <section
            key={group.label || 'all'}
            className="task-group list-group"
            aria-labelledby={group.label ? id + 'group' + index : undefined}
            aria-label={group.label ? undefined : 'Aufgaben'}
          >
            {group.label && (
              <GroupHeading
                id={id + 'group' + index}
                className={
                  group.label === 'Überfällig'
                    ? 'task-group-overdue'
                    : undefined
                }
              >
                {group.label}{' '}
                <span className="frame-count">{group.items.length}</span>
              </GroupHeading>
            )}
            <ul className="task-list">
              {group.items.map((item) => {
                const overdue =
                    item.status === 'open' &&
                    dayDifference(today, item.dueDate) < 0,
                  action = item.task?.action ?? null,
                  open = item.status === 'open';
                if (editing !== 'new' && editing?.key === item.key)
                  return (
                    <li key={item.key} className="task-row-editing">
                      {form}
                    </li>
                  );
                return (
                  <li key={item.key} className={'task-row task-' + item.status}>
                    <input
                      id={id + 'check-' + item.key}
                      type="checkbox"
                      className="task-check"
                      aria-label={`Erledigt: ${item.title}`}
                      checked={item.status === 'done'}
                      disabled={busy}
                      onChange={() => toggleDone(item)}
                    />
                    <div className="task-body">
                      <div className="task-text">
                        <p className="task-title">
                          {/* Nr. 45: the title itself opens editing; the event
                          stays reachable once, through the meta link. */}
                          {item.task && open ? (
                            <button
                              id={id + 'edit-' + item.key}
                              type="button"
                              className="task-title-trigger"
                              aria-label={`Bearbeiten: ${item.title}`}
                              disabled={busy || editing !== null}
                              onClick={() => openForm(item)}
                            >
                              {item.title}
                            </button>
                          ) : (
                            item.title
                          )}
                        </p>
                        {item.description && (
                          <p className="task-description">{item.description}</p>
                        )}
                      </div>
                      <p className="task-meta">
                        {open &&
                        item.task &&
                        !item.workflowName &&
                        item.task.repeatMax === null ? (
                          <button
                            id={id + 'date-' + item.key}
                            type="button"
                            className={
                              'task-due task-date-trigger' +
                              (overdue ? ' task-overdue' : '')
                            }
                            aria-label={`${dueLabel(item, today)} · Fälligkeit ändern: ${item.title}`}
                            aria-expanded={moving?.item.key === item.key}
                            disabled={busy || editing !== null}
                            onClick={() =>
                              setMoving(
                                moving?.item.key === item.key
                                  ? null
                                  : { item, date: item.dueDate },
                              )
                            }
                          >
                            {dueLabel(item, today)}{' '}
                            <span aria-hidden="true">▾</span>
                          </button>
                        ) : (
                          <span
                            className={
                              'task-due' + (overdue ? ' task-overdue' : '')
                            }
                          >
                            {dueLabel(item, today)}
                          </span>
                        )}
                        {/* Nr. 45: without an event is the normal case and
                          stays unsaid; only an actual event is named. */}
                        {!eventId && item.eventId && (
                          <a href={'#event-' + item.eventId}>
                            {item.eventName}
                          </a>
                        )}
                        {item.automatic && (
                          <span className="task-origin">Erinnerung</span>
                        )}
                        {item.workflowName && (
                          <span className="task-origin">
                            Ablauf: {item.workflowName}
                          </span>
                        )}
                        {item.task?.pinned && <span>Datum fest</span>}
                        {action?.kind === 'checklist' && (
                          <span>
                            {action.items!.filter((entry) => entry.done).length}{' '}
                            von {action.items!.length} abgehakt
                          </span>
                        )}
                        {item.task?.repeatMax && (
                          <span>
                            Runde {item.task.occurrence + 1} von{' '}
                            {item.task.repeatMax}
                          </span>
                        )}
                        {item.status === 'dismissed' && (
                          <span>
                            {item.task?.lapsed ? 'Entfallen' : 'Verworfen'}
                          </span>
                        )}
                      </p>
                      {moving?.item.key === item.key && (
                        <div
                          className="task-date-editor"
                          aria-label={`Fälligkeit für ${item.title}`}
                        >
                          <div className="task-date-options">
                            {/* DESIGN-107: a named day moves the task at once;
                              the message offers the way back. */}
                            {quickDays(today).map(([label, value]) => (
                              <button
                                key={label}
                                type="button"
                                className="frame-chip"
                                disabled={busy || value === item.dueDate}
                                onClick={() =>
                                  void changeDate(item.task!, value)
                                }
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                          <div className="task-date-options">
                            <label>
                              Datum
                              <input
                                type="date"
                                value={moving.date}
                                onChange={(event) =>
                                  setMoving({
                                    ...moving,
                                    date: event.target.value,
                                  })
                                }
                              />
                            </label>
                            {moving.date &&
                              /^\d{4}-\d{2}-\d{2}$/.test(moving.date) &&
                              Number.isFinite(Date.parse(moving.date)) && (
                                <p>{fullTaskDay(moving.date)}</p>
                              )}
                            <button
                              type="button"
                              className="primary-action"
                              disabled={
                                busy ||
                                !moving.date ||
                                moving.date === item.dueDate
                              }
                              onClick={() =>
                                void changeDate(item.task!, moving.date)
                              }
                            >
                              Datum übernehmen
                            </button>
                            <button
                              type="button"
                              className="tertiary-action"
                              onClick={() => {
                                setMoving(null);
                                focusNext.current = 'date-' + item.key;
                              }}
                            >
                              Abbrechen
                            </button>
                          </div>
                        </div>
                      )}
                      {action?.kind === 'checklist' && (
                        <ul
                          className="task-checklist"
                          aria-label={`Checkliste: ${item.title}`}
                        >
                          {action.items!.map((entry, index) => (
                            <li key={index}>
                              <label>
                                <input
                                  type="checkbox"
                                  checked={entry.done}
                                  disabled={busy || !open}
                                  onChange={() => void tick(item, index)}
                                />
                                {entry.text}
                              </label>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <span className="task-actions">
                      {action && open && actionControl(item, action)}
                      {/* Nr. 45: the row keeps the Erledigt check and one menu;
                        Verwerfen and the source link live inside it. */}
                      <span className="task-cell-menu">
                        <button
                          type="button"
                          className="icon-action tier-quiet-icon row-menu-toggle"
                          disabled={busy}
                          title="Weitere Aktionen"
                          aria-label={`Weitere Aktionen: ${item.title}`}
                          aria-haspopup="true"
                          {...menuToggleProps(
                            'task-menu-' + item.key,
                            openMenu === item,
                            (open) =>
                              setOpenMenu(rowMenuState(item, open, null)),
                          )}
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
                        {menuRendered(openMenu === item) && (
                          <span
                            className="popover-menu"
                            role="group"
                            aria-label={`Aktionen für ${item.title}`}
                            onKeyDown={(event) => {
                              if (event.key !== 'Escape') return;
                              event.preventDefault();
                              setOpenMenu(null);
                              event.currentTarget.parentElement
                                ?.querySelector<HTMLElement>('.row-menu-toggle')
                                ?.focus();
                            }}
                            {...menuPanelProps(
                              'task-menu-' + item.key,
                              openMenu === item,
                              (open) =>
                                setOpenMenu(rowMenuState(item, open, null)),
                            )}
                          >
                            {/* Only the open menu renders its actions. */}
                            {openMenu === item && (
                              <>
                                <button
                                  type="button"
                                  className="tertiary-action"
                                  disabled={busy}
                                  aria-label={
                                    item.status === 'dismissed'
                                      ? `Wieder öffnen: ${item.title}`
                                      : `Verwerfen: ${item.title}`
                                  }
                                  onClick={(event) => {
                                    // The toggle, not the closing menu, gets
                                    // the focus back.
                                    event.currentTarget.parentElement?.parentElement
                                      ?.querySelector<HTMLElement>(
                                        '.row-menu-toggle',
                                      )
                                      ?.focus();
                                    setOpenMenu(null);
                                    void setItemStatus(
                                      item,
                                      item.status === 'dismissed'
                                        ? 'open'
                                        : 'dismissed',
                                    );
                                  }}
                                >
                                  {item.status === 'dismissed'
                                    ? 'Wieder öffnen'
                                    : 'Verwerfen'}
                                </button>
                                {/* DESIGN-58: a sourced task links back to its
                                  note or message; outside the record the link
                                  opens the event. */}
                                {item.task?.source &&
                                  (onOpenSource ? (
                                    <button
                                      type="button"
                                      className="tertiary-action"
                                      aria-label={`Zur Quelle: ${item.title}`}
                                      disabled={busy}
                                      onClick={(event) => {
                                        event.currentTarget.parentElement?.parentElement
                                          ?.querySelector<HTMLElement>(
                                            '.row-menu-toggle',
                                          )
                                          ?.focus();
                                        setOpenMenu(null);
                                        onOpenSource(item.task!.source!);
                                      }}
                                    >
                                      Zur Quelle
                                    </button>
                                  ) : item.eventId ? (
                                    <a
                                      className="tertiary-action"
                                      href={'#event-' + item.eventId}
                                      aria-label={`Zur Quelle: ${item.title}`}
                                    >
                                      Zur Quelle
                                    </a>
                                  ) : null)}
                              </>
                            )}
                          </span>
                        )}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
