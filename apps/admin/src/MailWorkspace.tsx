import { keepLastState, readLastState } from './last-state.js';
import { LoadingNote } from './LoadingNote.js';
import { BackButton } from './BackButton.js';
import {
  EventAssignDialog,
  EventAssignSuggestions,
} from './EventAssignDialog.js';
import { contactInitials } from './ContactMark.js';
import { ContactDialog } from './ContactDialog.js';
import { mailChangedEvent } from './MailBell.js';
import { useEffect, useRef, useState } from 'react';
import { MailSendSummary, mailPlaceholderNames } from './MailSendSummary.js';
import { MailBodyEditor } from './MailBodyEditor.js';
import { MailAttachmentPicker } from './MailAttachmentPicker.js';
import {
  mailboxStatusText,
  type MailboxAccount,
  type MailboxStatus,
} from './MailboxSetupDialog.js';
import { Snackbar } from './Snackbar.js';
import { WebsiteInbox } from './WebsiteInbox.js';
import { mailDeliveryFailureText } from './EventMails.js';
import { useAutoRefresh } from './auto-refresh.js';
import { registerUnsavedChanges } from './unsaved-changes.js';

// MAIL-SORT-01: the inbox folders hold customer mail like Bookitup's own
// box; newsletters, system mail and unknown senders wait in "Sonstige".
// MAIL-UI-04: the third entry names the number shown beside the folder;
// "Anfragen" lists the website inquiries instead of mails.
const folders = [
  ['Posteingang', 'folder=inbox&customer=true', null],
  // IMAP-04: Bookitup's "Unerledigt".
  ['Unerledigt', 'folder=inbox&open=true&customer=true', 'open'],
  // IMAP-03a: Bookitup's "ohne Eventbezug".
  [
    'Ohne Eventbezug',
    'folder=inbox&unassigned=true&customer=true',
    'unassigned',
  ],
  ['Anfragen', null, null],
  ['Sonstige', 'folder=inbox&other=true', 'other'],
  ['Gesendet', 'folder=sent', null],
  ['Entwürfe', 'folder=drafts&stateGroup=draft', null],
  ['Geplant', 'folder=drafts&stateGroup=planned', 'planned'],
  ['Fehlgeschlagen', 'folder=drafts&stateGroup=failed', 'failed'],
  ['Papierkorb', 'folder=trash', null],
] as const;
// DESIGN-111: the column reads as three short lists - what came in, what goes
// out, what is gone - instead of ten equal entries.
const folderGroups: { label: string; names: readonly string[] }[] = [
  {
    label: 'Eingang',
    names: [
      'Posteingang',
      'Unerledigt',
      'Ohne Eventbezug',
      'Anfragen',
      'Sonstige',
    ],
  },
  {
    label: 'Ausgang',
    names: ['Gesendet', 'Entwürfe', 'Geplant', 'Fehlgeschlagen'],
  },
  { label: 'Ablage', names: ['Papierkorb'] },
];
type FolderCount = NonNullable<(typeof folders)[number][2]>;
type Folder = (typeof folders)[number][0];
type Mail = {
  id: string;
  subject: string;
  direction: 'in' | 'out';
  sendState: 'none' | 'scheduled' | 'sending' | 'sent' | 'failed' | 'uncertain';
  from: string;
  to: string;
  sentAt: string | null;
  createdAt: string;
  scheduledFor: string | null;
  sendErrorCode: string | null;
  eventId: string | null;
  threadKey?: string | null;
  editState?: 'open' | 'done';
  contactId?: string | null;
  suggestedEventId?: string | null;
  suggestedEventName?: string | null;
  contactName?: string | null;
  eventName?: string | null;
  eventDate?: string | null;
  hasAttachments?: boolean;
  removedFromInbox?: boolean;
  preview?: string;
};
type Detail = {
  revision: string;
  bodyText: string;
  bodyHtml: string | null;
  cc: string;
  bcc?: string;
  inboundAttachments?: InboundAttachment[];
  outgoingAttachments?: Attachment[];
};
type InboundAttachment = {
  id: string;
  filename: string;
  sizeBytes: number;
  state: 'available' | 'blocked_type' | 'blocked_size' | 'unavailable';
};
// IMAP-05: why an attachment stayed at the mail provider.
const attachmentHold: Record<string, string> = {
  blocked_type: 'nicht übernommen, nur PDF, PNG und JPEG',
  blocked_size: 'nicht übernommen, größer als 10 MB',
  unavailable: 'nicht gespeichert',
};
export function fileSizeText(bytes: number) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024)
    return (
      Math.max(1, Math.round(bytes / 1024)).toLocaleString('de-DE') + ' KB'
    );
  return (
    (bytes / (1024 * 1024)).toLocaleString('de-DE', {
      maximumFractionDigits: 1,
    }) + ' MB'
  );
}
type Attachment = { kind: 'doc' | 'file'; id: string; filename: string };
type Draft = {
  to: string;
  subject: string;
  bodyHtml: string;
  revision?: string;
  attachments?: Attachment[];
  cc?: string;
  bcc?: string;
  // MAIL-REPLY-01: the incoming mail this draft answers.
  replyTo?: string;
};
class MailPlaceholderError extends Error {}
// MAIL-REPLY-01: "AW: " once, however the customer's client prefixed it.
export function replySubject(subject: string) {
  return /^\s*(aw|re|antw)\s*:/i.test(subject)
    ? subject.trim()
    : 'AW: ' + subject.trim();
}

// MAIL-THREAD-01: mails of one event, else of one conversation, form one
// group; the newest leads it. Older loaded pages are not merged in.
type Group = { key: string; rows: Mail[] };
export function mailGroups(rows: Mail[]): Group[] {
  const groups = new Map<string, Mail[]>();
  for (const row of rows) {
    const key = row.eventId
      ? 'event:' + row.eventId
      : 'thread:' + (row.threadKey ?? row.id);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups].map(([key, members]) => ({ key, rows: members }));
}
const openMail = (row: Mail) =>
  row.direction === 'in' && row.editState === 'open';
// DESIGN-111: the list is read by age, like the task list by due date.
export function mailAge(value: string, now = new Date()) {
  const start = (moment: Date) =>
    new Date(
      moment.getFullYear(),
      moment.getMonth(),
      moment.getDate(),
    ).getTime();
  const days = Math.round((start(now) - start(new Date(value))) / 86_400_000);
  if (days <= 0) return 'Heute';
  if (days === 1) return 'Gestern';
  return days < 7 ? 'Letzte 7 Tage' : 'Älter';
}

function dateText(value: string) {
  return new Date(value).toLocaleString('de-DE', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}
// MAIL-UI-01: the list's short date like a mail client - the time today,
// "gestern", the day this year, otherwise the day with a two-digit year.
export function mailListDate(value: string, now = new Date()) {
  const date = new Date(value);
  const day = (moment: Date) =>
    moment.toLocaleDateString('de-DE', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  if (day(date) === day(now))
    return date.toLocaleTimeString('de-DE', {
      hour: '2-digit',
      minute: '2-digit',
    });
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (day(date) === day(yesterday)) return 'gestern';
  return date.toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: '2-digit' }),
  });
}
function eventDateText(value: string) {
  const [year, month, day] = value.split('-');
  return `${day}.${month}.${year}`;
}
function plainAsHtml(text: string) {
  return (
    '<p>' +
    text
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replace(/\r?\n/g, '<br>') +
    '</p>'
  );
}
const discard = 'Ungespeicherte Änderungen an der Mail verwerfen?';

type MailEvent = { id: string; name: string; eventDate: string | null };
const assignedMessage = (event: MailEvent | null) =>
  event ? 'Mail dem Event zugewiesen.' : 'Zuordnung gelöst.';

export function MailWorkspace({
  csrfToken,
  onInquiryImported,
}: {
  csrfToken: string;
  onInquiryImported: () => Promise<void>;
}) {
  const [folder, setFolder] = useState<Folder>('Posteingang');
  const [offset, setOffset] = useState(0);
  // DESIGN-111: what is typed, and what the list was last asked for.
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  // UNDO-01: the last step on a mail, kept as data; the way back always runs
  // against the folder that is shown when it is pressed.
  const [undo, setUndo] = useState<
    | { id: string; kind: 'done'; done: boolean }
    | { id: string; kind: 'trash'; restored: boolean }
    | { id: string; kind: 'assign'; before: MailEvent | null }
    | null
  >(null);
  // LASTSTATE-01: each folder opens with its last first page on this device.
  const lastFolder = (value: Folder) =>
    readLastState<Mail[]>('mail:' + value, Array.isArray);
  const [last] = useState(() => lastFolder(folder));
  const [since, setSince] = useState(last?.at ?? null);
  const [rows, setRows] = useState<Mail[]>(last?.value ?? []);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Mail | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [choices, setChoices] = useState<Attachment[]>([]);
  const [pickerFailed, setPickerFailed] = useState(false);
  const [pickerLoading, setPickerLoading] = useState(false);
  useEffect(() => {
    let cancelled = false;
    let lastHash = window.location.hash;
    async function openDeliveryLink() {
      ++readSequence.current;
      const hash = window.location.hash;
      if (!hash.startsWith('#postfach?')) return;
      const params = new URLSearchParams(hash.slice('#postfach?'.length));
      if (params.get('folder') === 'sent') {
        if (closeReader(false)) setFolder('Gesendet');
        return;
      }
      // DESIGN-58 (Nr. 23): a task links back to its assigned message.
      const sourceId = params.get('tasksource');
      if (sourceId) {
        if (!closeReader(false)) return;
        const current = readSequence.current;
        try {
          const response = await fetch(
            '/api/v1/mail/messages/' + encodeURIComponent(sourceId),
          );
          if (!response.ok) throw Error('load');
          const result = (await response.json()) as Mail & Detail;
          if (cancelled || current !== readSequence.current) return;
          setFolder('Posteingang');
          setSelected(result);
          setDetail(result);
        } catch {
          if (!cancelled && current === readSequence.current)
            setError('Die Quelle ist nicht mehr verfügbar.');
        }
        return;
      }
      const id = params.get('message');
      if (!id || !closeReader(false)) return;
      const current = readSequence.current;
      try {
        const response = await fetch(
          '/api/v1/mail/messages/' + encodeURIComponent(id),
        );
        if (!response.ok) throw Error('load');
        const result = (await response.json()) as Mail & Detail;
        if (cancelled || current !== readSequence.current) return;
        if (result.sendState !== 'failed') {
          setError(
            'Der Versandstatus hat sich geändert. Bitte die Mail erneut öffnen.',
          );
          return;
        }
        if (dirty.current || working.current) return;
        setFolder('Fehlgeschlagen');
        setSelected(result);
        setDetail(result);
        beginEditing(null, false, { row: result, detail: result });
      } catch {
        if (!cancelled && current === readSequence.current)
          setError(
            'Die Mail konnte nicht geladen werden. Bitte das Postfach prüfen.',
          );
      }
    }
    void openDeliveryLink();
    const onHashChange = () => {
      if (lastHash === window.location.hash) return;
      lastHash = window.location.hash;
      void openDeliveryLink();
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      cancelled = true;
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);
  const attachmentEvent = draft ? (selected?.eventId ?? null) : null;
  useEffect(() => {
    if (!pickerOpen) return;
    let active = true;
    setChoices([]);
    setPickerFailed(false);
    setPickerLoading(true);
    const urls = [
      '/api/v1/library-files',
      ...(attachmentEvent
        ? [
            '/api/v1/events/' +
              encodeURIComponent(attachmentEvent) +
              '/library-files',
            '/api/v1/documents?eventId=' +
              encodeURIComponent(attachmentEvent) +
              '&include=offer',
          ]
        : []),
    ];
    void Promise.all(
      urls
        .map(async (url): Promise<Attachment[]> => {
          const response = await fetch(url);
          if (!response.ok) throw Error('load');
          const rows = (await response.json()) as {
            id: string;
            state: string;
            displayName?: string;
            number?: string;
            eventId?: string | null;
          }[];
          if (!Array.isArray(rows)) throw Error('load');
          return rows.flatMap((row): Attachment[] => {
            if (url.startsWith('/api/v1/documents'))
              return row.state === 'final' &&
                row.number &&
                row.eventId === attachmentEvent
                ? [{ kind: 'doc', id: row.id, filename: row.number }]
                : [];
            return row.state === 'available' && row.displayName
              ? [{ kind: 'file', id: row.id, filename: row.displayName }]
              : [];
          });
        })
        .map((promise) =>
          promise.catch(() => {
            if (active) setPickerFailed(true);
            return [];
          }),
        ),
    ).then((lists) => {
      if (!active) return;
      const unique = new Map(
        lists.flat().map((item) => [item.kind + ':' + item.id, item]),
      );
      setChoices([...unique.values()]);
      setPickerLoading(false);
    });
    return () => {
      active = false;
    };
  }, [pickerOpen, attachmentEvent]);
  const [sendAt, setSendAt] = useState('');
  const [sendUncertain, setSendUncertain] = useState(false);
  const [placeholderIssue, setPlaceholderIssue] = useState(false);
  const [planning, setPlanning] = useState(false);
  const planningTrigger = useRef<HTMLButtonElement | null>(null);
  const scheduleInput = useRef<HTMLInputElement | null>(null);
  const restorePlanningFocus = useRef(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [assigning, setAssigning] = useState(false);
  // IMAP-03b: the contact dialog for an unknown sender; 'event' goes on to
  // create the event once the contact exists.
  const [creatingContact, setCreatingContact] = useState<
    'contact' | 'event' | null
  >(null);
  const assignTrigger = useRef<HTMLButtonElement | null>(null);
  const pinned = useRef<{ row: Mail; index: number } | null>(null);
  const loadSequence = useRef(0),
    readSequence = useRef(0);
  const requestId = useRef('');
  const dirty = useRef(false),
    working = useRef(false);
  const backTo = useRef<HTMLButtonElement | null>(null);
  const reader = useRef<HTMLElement>(null);
  const restoreFocusOnClose = useRef(false);
  // MAIL-SET-01: the mailboxes are set up under Einstellungen → E-Mail; below
  // the folders only a failed fetch shows, with the way to its setting.
  const [accounts, setAccounts] = useState<MailboxAccount[] | null>(null);
  async function loadAccounts() {
    try {
      const response = await fetch('/api/v1/mail/accounts');
      const list: unknown = response.ok ? await response.json() : null;
      // A broken answer shows no mailbox rather than an invented one.
      setAccounts(Array.isArray(list) ? (list as MailboxAccount[]) : null);
    } catch {
      setAccounts(null);
    }
  }
  // IMAP-02: when each inbox was last read, or why the last read failed.
  const [statuses, setStatuses] = useState<Record<string, MailboxStatus>>({});
  async function loadStatuses() {
    try {
      const response = await fetch('/api/v1/mail/mailbox-status');
      const list: unknown = response.ok ? await response.json() : null;
      if (!Array.isArray(list)) return null;
      const next = Object.fromEntries(
        (list as MailboxStatus[]).map((entry) => [entry.accountId, entry]),
      );
      setStatuses(next);
      return next;
    } catch {
      // The status is a hint; the mailbox itself stays usable without it.
      return null;
    }
  }
  // IMAP-06: "Jetzt abrufen" asks the worker for a pass and waits until every
  // inbox reports a newer fetch or failure (at most about 20 seconds), then
  // reloads the list. Without an inbox it only reloads the list.
  const inboxes = (accounts ?? []).filter((account) => account.imapHost);
  const [fetching, setFetching] = useState(false);
  // MAIL-UI-03: the refresh also re-reads the website inquiries above.
  const [fetchRevision, setFetchRevision] = useState(0);
  async function fetchNow() {
    if (!inboxes.length) {
      setFetchRevision((value) => value + 1);
      return void load();
    }
    setFetching(true);
    try {
      const stamp = (status: MailboxStatus | undefined) =>
        (status?.syncedAt ?? '') + '|' + (status?.failedAt ?? '');
      const before = Object.fromEntries(
        inboxes.map((account) => [account.id, stamp(statuses[account.id])]),
      );
      const response = await fetch('/api/v1/mail/fetch-now', {
        method: 'POST',
        headers: { 'x-csrf-token': csrfToken },
      });
      if (response.ok)
        for (let attempt = 0; attempt < 13; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 1500));
          const next = await loadStatuses();
          if (
            next &&
            inboxes.every(
              (account) => stamp(next[account.id]) !== before[account.id],
            )
          )
            break;
        }
    } catch {
      // The list below still reloads; the status line names the last fetch.
    } finally {
      setFetching(false);
      setFetchRevision((value) => value + 1);
      await load();
    }
  }
  const lastFetch = inboxes
    .map((account) => statuses[account.id]?.syncedAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);
  useEffect(() => {
    void loadAccounts();
    void loadStatuses();
  }, []);

  useEffect(
    () => registerUnsavedChanges(() => dirty.current || working.current, true),
    [],
  );
  useEffect(() => {
    if (planning) {
      scheduleInput.current?.focus();
    } else if (restorePlanningFocus.current) {
      restorePlanningFocus.current = false;
      planningTrigger.current?.focus();
    }
  }, [planning]);
  useEffect(() => {
    if (selected || draft) reader.current?.focus();
    else if (restoreFocusOnClose.current) {
      restoreFocusOnClose.current = false;
      backTo.current?.focus();
    }
  }, [selected?.id, Boolean(draft)]);

  const recipientInput = useRef<HTMLInputElement>(null);
  const pickerRegion = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (
      pickerOpen &&
      selected?.sendState === 'failed' &&
      selected.sendErrorCode === 'attachment_unavailable'
    )
      pickerRegion.current
        ?.querySelector<HTMLInputElement>('input[type="search"]')
        ?.focus();
  }, [pickerOpen, selected?.id]);
  useEffect(() => {
    if (
      draft &&
      selected?.sendState === 'failed' &&
      selected.sendErrorCode === 'provider_recipient_rejected'
    )
      recipientInput.current?.focus();
  }, [Boolean(draft), selected?.id]);

  // MAIL-UI-04: the folder numbers; a broken answer shows none.
  const [counts, setCounts] = useState<Partial<Record<FolderCount, number>>>(
    {},
  );
  async function loadCounts() {
    try {
      const response = await fetch('/api/v1/mail/folder-counts');
      const value: unknown = response.ok ? await response.json() : null;
      setCounts(
        value && typeof value === 'object' && !Array.isArray(value)
          ? (value as Partial<Record<FolderCount, number>>)
          : {},
      );
    } catch {
      setCounts({});
    }
  }
  async function load(target = folder) {
    void loadCounts();
    const query = folders.find(([value]) => value === target)![1];
    if (query === null) {
      setRows([]);
      setLoading(false);
      return;
    }
    const current = ++loadSequence.current;
    setLoading(true);
    try {
      const response = await fetch(
        '/api/v1/mail/messages?' +
          query +
          (offset ? '&offset=' + offset : '') +
          (search ? '&q=' + encodeURIComponent(search) : ''),
      );
      if (!response.ok) throw Error('list');
      const next = (await response.json()) as Mail[];
      if (current === loadSequence.current) {
        if (!offset && !search) keepLastState('mail:' + target, next);
        setSince(null);
        const keep = pinned.current;
        if (keep && !next.some((row) => row.id === keep.row.id))
          next.splice(Math.min(keep.index, next.length), 0, keep.row);
        setRows(next);
      }
    } catch {
      if (current === loadSequence.current)
        setError('Mails konnten nicht geladen werden.');
    } finally {
      if (current === loadSequence.current) setLoading(false);
    }
  }

  useEffect(() => {
    pinned.current = null;
    void load(folder);
    return () => {
      ++loadSequence.current;
    };
  }, [folder, offset, search]);
  useEffect(() => {
    if (searchText.trim() === search) return;
    const timer = window.setTimeout(() => {
      setOffset(0);
      setSearch(searchText.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchText, search]);
  useAutoRefresh(
    () => {
      void load();
      void loadStatuses();
    },
    () => working.current || dirty.current,
  );

  function closeReader(restoreFocus = true) {
    if (working.current || (dirty.current && !window.confirm(discard)))
      return false;
    if (pinned.current) {
      pinned.current = null;
      void load();
    }
    ++readSequence.current;
    dirty.current = false;
    setSelected(null);
    setDetail(null);
    setDraft(null);
    setPickerOpen(false);
    setPlanning(false);
    setAssigning(false);
    setCreatingContact(null);
    setSendAt('');
    setError('');
    restoreFocusOnClose.current = restoreFocus;
    return true;
  }
  function switchFolder(value: Folder) {
    if (value === folder || !closeReader(false)) return;
    // „Anfragen“ is a list of its own.
    const before = value === 'Anfragen' || search ? null : lastFolder(value);
    setRows(before?.value ?? []);
    setSince(before?.at ?? null);
    setOffset(0);
    setFolder(value);
  }
  async function open(row: Mail, trigger: HTMLButtonElement) {
    if (!closeReader(false)) return;
    backTo.current = trigger;
    const current = ++readSequence.current;
    setSelected(row);
    try {
      const result = (await request('/messages/' + row.id)) as Detail;
      if (current === readSequence.current) setDetail(result);
    } catch {
      if (current === readSequence.current)
        setError('Der Mailtext konnte nicht geladen werden.');
    }
  }
  // MAIL-REPLY-01: Bookitup's "Antworten" - a new mail to the sender with the
  // quoted text below an empty first line; the server threads it.
  function beginReply() {
    if (!selected || !detail) return;
    requestId.current = crypto.randomUUID();
    setSendUncertain(false);
    const quoted = plainAsHtml(detail.bodyText).replace(/^<p>|<\/p>$/g, '');
    setDraft({
      to: selected.from,
      subject: replySubject(selected.subject),
      bodyHtml:
        '<p></p><p>Am ' +
        dateText(selected.sentAt ?? selected.createdAt) +
        ' schrieb ' +
        plainAsHtml(selected.from).replace(/^<p>|<\/p>$/g, '') +
        ':</p><blockquote><p>' +
        quoted +
        '</p></blockquote>',
      replyTo: selected.id,
    });
  }

  // Leaving a reply returns to the mail it answers, not to the list.
  function closeDraft() {
    if (!draft?.replyTo) return void closeReader();
    if (working.current || (dirty.current && !window.confirm(discard))) return;
    dirty.current = false;
    setDraft(null);
    setPickerOpen(false);
    setPlanning(false);
    setSendAt('');
  }

  function beginEditing(
    trigger: HTMLButtonElement | null,
    newMail = false,
    loaded?: { row: Mail; detail: Detail },
  ) {
    if (newMail) {
      if (!closeReader(false)) return;
      backTo.current = trigger;
    }
    const row = loaded?.row ?? selected;
    const content = loaded?.detail ?? detail;
    requestId.current = crypto.randomUUID();
    setSendUncertain(false);
    setPickerOpen(
      !newMail &&
        row?.sendState === 'failed' &&
        row.sendErrorCode === 'attachment_unavailable',
    );
    setDraft(
      !newMail && content && row
        ? {
            subject: row.subject,
            to: row.to,
            bodyHtml: content.bodyHtml ?? plainAsHtml(content.bodyText),
            revision: content.revision,
            attachments: content.outgoingAttachments ?? [],
            cc: content.cc,
            bcc: content.bcc ?? '',
          }
        : { subject: '', to: '', bodyHtml: '' },
    );
  }

  async function request(path: string, method = 'GET', payload?: object) {
    const response = await fetch('/api/v1/mail' + path, {
      method,
      ...(method !== 'GET'
        ? {
            headers: {
              'x-csrf-token': csrfToken,
              ...(payload ? { 'content-type': 'application/json' } : {}),
            },
          }
        : {}),
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    if (!response.ok) {
      if (method === 'POST' && response.status >= 500)
        throw new TypeError('uncertain');
      const body = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (body?.error === 'attachment_unavailable')
        throw Error(
          'Ein Anhang ist nicht mehr verfügbar, gehört zu einem anderen Event oder überschreitet das Dateilimit von 10 MiB. Bitte Anhänge prüfen.',
        );
      if (body?.error === 'invalid_send_at')
        throw Error('Bitte eine Uhrzeit in der Zukunft wählen.');
      if (body?.error === 'not_scheduled' || body?.error === 'not_sendable')
        throw Error(
          'Der Versandstatus hat sich geändert. Bitte die Mail erneut öffnen.',
        );
      if (body?.error === 'invalid_recipients')
        throw Error('Bitte eine gültige Empfängeradresse eingeben.');
      if (body?.error === 'already_exists')
        throw Error(
          'Die Mail gehört inzwischen zu einem Event. Bitte die Liste aktualisieren.',
        );
      if (body?.error === 'contact_required')
        throw Error('Bitte zuerst einen Kontakt für den Absender anlegen.');
      if (body?.error === 'invalid_subject')
        throw Error('Bitte einen Betreff eingeben.');
      if (body?.error === 'invalid_account')
        throw Error(
          'Unter Einstellungen → E-Mail bitte ein aktives Versandkonto einrichten.',
        );
      if (body?.error === 'missing_placeholder')
        throw new MailPlaceholderError(
          'Bitte fehlende Platzhalterwerte in Betreff und Nachricht ergänzen.',
        );
      throw Error(
        'Die Mailaktion konnte nicht abgeschlossen werden. Bitte den aktuellen Stand prüfen.',
      );
    }
    return response.status === 204 ? null : await response.json();
  }

  async function action(run: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    setPlaceholderIssue(false);
    try {
      await run();
    } catch (failure) {
      setPlaceholderIssue(failure instanceof MailPlaceholderError);
      setError(
        failure instanceof Error
          ? failure.message
          : 'Mailaktion fehlgeschlagen.',
      );
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  async function finish(message: string, to?: Folder) {
    window.dispatchEvent(new Event(mailChangedEvent));
    dirty.current = false;
    working.current = false;
    closeReader();
    setUndo(null);
    setNotice(message);
    if (to && to !== folder) {
      setRows([]);
      setSearchText('');
      setSearch('');
      setOffset(0);
      setFolder(to);
    } else {
      await load();
    }
  }

  function toggleDone(mail: Mail) {
    void action(async () => {
      const done = mail.editState !== 'done';
      await request('/messages/' + mail.id + '/done', 'POST', { done });
      await finish(
        done ? 'Als erledigt markiert.' : 'Wieder als unerledigt markiert.',
      );
      setUndo({ id: mail.id, kind: 'done', done });
    });
  }
  function revert() {
    if (!undo) return;
    if (undo.kind === 'done') return tick(undo, !undo.done, false);
    if (undo.kind === 'assign' && selected?.id === undo.id)
      return assign(undo.before, false);
    void action(async () => {
      if (undo.kind === 'trash')
        await request('/messages/' + undo.id + '/trash', 'POST', {
          restore: !undo.restored,
        });
      else
        await request('/messages/' + undo.id + '/assign', 'POST', {
          eventId: undo.before?.id ?? null,
        });
      // An open mail or draft stays open; only the list is read again.
      setUndo(null);
      setNotice(
        undo.kind === 'assign'
          ? assignedMessage(undo.before)
          : undo.restored
            ? 'Mail wieder im Papierkorb.'
            : 'Mail wiederhergestellt.',
      );
      window.dispatchEvent(new Event(mailChangedEvent));
      await load();
    });
  }

  // DESIGN-111: the tick in the row. The reader stays on its mail unless the
  // ticked one is open there; one step leads back.
  function tick(mail: { id: string }, done: boolean, undoable = true) {
    void action(async () => {
      await request('/messages/' + mail.id + '/done', 'POST', { done });
      const message = done
        ? 'Als erledigt markiert.'
        : 'Wieder als unerledigt markiert.';
      if (selected?.id === mail.id) await finish(message);
      else {
        window.dispatchEvent(new Event(mailChangedEvent));
        setNotice(message);
        await load();
      }
      setUndo(undoable ? { id: mail.id, kind: 'done', done } : null);
    });
  }

  // MAIL-UI-04: J and K open the next and previous mail, E marks the open
  // incoming mail erledigt - only while no field, dialog or draft has focus.
  const groups = mailGroups(rows);
  const ages: { age: string; groups: Group[] }[] = [];
  for (const group of groups) {
    const age = mailAge(group.rows[0]!.sentAt ?? group.rows[0]!.createdAt);
    const last = ages.find((entry) => entry.age === age);
    if (last) last.groups.push(group);
    else ages.push({ age, groups: [group] });
  }
  const visible = ages
    .flatMap((entry) => entry.groups)
    .flatMap(({ key, rows: members }) =>
      expanded.has(key) ? members : members.slice(0, 1),
    );
  const selectedIndex = visible.findIndex((row) => row.id === selected?.id);
  function navigateRelative(delta: number) {
    if (busy || assigning || creatingContact || draft) return false;
    const next = visible[selectedIndex < 0 ? 0 : selectedIndex + delta];
    if (!next) return false;
    const button = document.querySelector<HTMLButtonElement>(
      `[data-mail-id="${CSS.escape(next.id)}"]`,
    );
    if (!button) return false;
    void open(next, button);
    return true;
  }
  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined);
  keys.current = (event) => {
    if (
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    const target = event.target instanceof Element ? event.target : null;
    if (
      target?.closest(
        'input, textarea, select, [contenteditable="true"], dialog, [popover]',
      ) ||
      draft ||
      busy ||
      assigning ||
      creatingContact
    )
      return;
    const key = event.key.toLowerCase();
    if (key === 'j' || key === 'k') {
      const delta = key === 'j' ? 1 : -1;
      if (navigateRelative(delta)) event.preventDefault();
    } else if (
      key === 'e' &&
      selected?.direction === 'in' &&
      folder !== 'Papierkorb'
    ) {
      event.preventDefault();
      toggleDone(selected);
    }
  };
  useEffect(() => {
    const listener = (event: KeyboardEvent) => keys.current(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  // MAIL-UI-02: Bookitup's "alle gelesen" - every open incoming mail of the
  // shown page is marked done, one by one, so a failure stops honestly.
  function allDone() {
    if (!closeReader(false)) return;
    const open = rows.filter(
      (row) => row.direction === 'in' && row.editState === 'open',
    );
    setUndo(null);
    void action(async () => {
      let marked = 0;
      try {
        for (const row of open) {
          await request('/messages/' + row.id + '/done', 'POST', {
            done: true,
          });
          marked += 1;
        }
      } finally {
        if (marked) window.dispatchEvent(new Event(mailChangedEvent));
        await load();
      }
      setNotice(
        marked === 1
          ? '1 Mail als erledigt markiert.'
          : marked + ' Mails als erledigt markiert.',
      );
    });
  }

  function assign(event: MailEvent | null, undoable = true) {
    if (!selected) return;
    const before: MailEvent | null = selected.eventId
      ? {
          id: selected.eventId,
          name: selected.eventName ?? '',
          eventDate: selected.eventDate ?? null,
        }
      : null;
    void action(async () => {
      await request('/messages/' + selected.id + '/assign', 'POST', {
        eventId: event?.id ?? null,
      });
      const updated = {
        ...selected,
        eventId: event?.id ?? null,
        eventName: event?.name ?? null,
        eventDate: event?.eventDate ?? null,
        suggestedEventId: null,
        suggestedEventName: null,
      };
      pinned.current = {
        row: updated,
        index: Math.max(
          0,
          rows.findIndex((row) => row.id === updated.id),
        ),
      };
      setSelected(updated);
      setRows((current) =>
        current.map((row) => (row.id === updated.id ? updated : row)),
      );
      setAssigning(false);
      reader.current?.focus();
      setNotice(assignedMessage(event));
      setUndo(undoable ? { id: selected.id, kind: 'assign', before } : null);
      window.dispatchEvent(new Event(mailChangedEvent));
      void loadCounts();
    });
  }

  async function createEvent(messageId: string) {
    const { eventId } = (await request(
      '/messages/' + messageId + '/create-event',
      'POST',
    )) as { eventId: string };
    dirty.current = false;
    working.current = false;
    closeReader(false);
    window.location.hash = '#event-' + eventId;
  }
  function contactSaved(contactId: string) {
    if (!selected) return;
    const next = creatingContact;
    setCreatingContact(null);
    void action(async () => {
      await request('/messages/' + selected.id + '/contact', 'POST', {
        contactId,
      });
      if (next === 'event') await createEvent(selected.id);
      else await finish('Kontakt angelegt und der Mail zugeordnet.');
    });
  }

  function save(send: boolean) {
    if (!draft || sendUncertain) return;
    void action(async () => {
      let sending = false;
      try {
        const at = sendAt ? new Date(sendAt).toISOString() : undefined;
        const attachments = draft.attachments ?? [];
        const attachmentPayload = {
          documentIds: attachments
            .filter((item) => item.kind === 'doc')
            .map((item) => item.id),
          fileIds: attachments
            .filter((item) => item.kind === 'file')
            .map((item) => item.id),
        };
        const content = {
          to: draft.to,
          subject: draft.subject,
          bodyHtml: draft.bodyHtml,
          ...attachmentPayload,
        };
        if (send && (!draft.to.trim() || !draft.subject.trim()))
          throw Error('Bitte Empfänger und Betreff eingeben.');
        if (selected && !draft.replyTo) {
          const saved = (await request('/messages/' + selected.id, 'PUT', {
            ...content,
            revision: draft.revision,
          })) as Detail;
          setDraft({ ...draft, revision: saved.revision });
          if (send) {
            sending = true;
            await request('/messages/' + selected.id + '/send', 'POST', {
              idempotencyKey: requestId.current,
              revision: saved.revision,
              sendAt: at,
            });
          }
        } else {
          sending = send;
          await request('/compose', 'POST', {
            ...content,
            requestId: requestId.current,
            ...(draft.replyTo ? { replyToMessageId: draft.replyTo } : {}),
            ...(send ? { sendAt: at } : { saveAsDraft: true }),
          });
        }
        if (draft.replyTo) {
          dirty.current = false;
          setDraft(null);
          setPickerOpen(false);
          setPlanning(false);
          setSendAt('');
          setNotice(send ? 'Versand eingeplant.' : 'Entwurf gespeichert.');
          window.dispatchEvent(new Event(mailChangedEvent));
          await load();
        } else {
          await finish(
            send ? 'Versand eingeplant.' : 'Entwurf gespeichert.',
            send ? 'Geplant' : 'Entwürfe',
          );
        }
      } catch (failure) {
        if (
          sending &&
          (failure instanceof TypeError || failure instanceof SyntaxError)
        ) {
          setSendUncertain(true);
          throw new Error(
            'Der Versand ist unklar. Bitte zuerst im Postausgang prüfen. Es wird kein weiterer Versand ausgelöst.',
            { cause: failure },
          );
        }
        if (
          !sending &&
          (failure instanceof TypeError || failure instanceof SyntaxError)
        )
          throw new Error(
            'Der Entwurfsstand konnte nicht bestätigt werden. Es wurde kein Versand ausgelöst. Bitte erneut prüfen.',
            { cause: failure },
          );
        throw failure;
      }
    });
  }

  const failureText =
    selected &&
    (selected.sendState === 'failed' || selected.sendState === 'uncertain')
      ? mailDeliveryFailureText(selected.sendErrorCode)
      : '';
  const readerAddress =
    (selected?.direction === 'in' ? selected.from : selected?.to) || '–';
  const readerName = selected?.contactName || readerAddress;
  const failedMailboxes = (accounts ?? []).filter(
    (account) => account.imapHost && statuses[account.id]?.errorCode,
  );
  return (
    <section
      className="mail-workspace"
      aria-label="Postfach"
      data-frame=""
      data-folder={folder}
      data-reading={Boolean(selected || draft)}
    >
      <nav
        className="mail-workspace-folders"
        aria-label="Mailordner"
        hidden={Boolean(draft)}
      >
        <span className="context-title" aria-hidden="true">
          Mails
        </span>
        <button
          type="button"
          className="primary-action mail-new"
          disabled={busy}
          onClick={(event) => beginEditing(event.currentTarget, true)}
        >
          Neue Mail
        </button>
        <select
          className="mail-folder-select"
          aria-label="Mailordner auswählen"
          value={folder}
          disabled={busy}
          onChange={(event) => switchFolder(event.target.value as Folder)}
        >
          {folders.map(([value, , countKey]) => {
            const count = countKey ? counts[countKey] : undefined;
            return (
              <option key={value} value={value}>
                {value}
                {typeof count === 'number' && count > 0 ? ` (${count})` : ''}
              </option>
            );
          })}
        </select>
        {folder !== 'Anfragen' && (
          <div className="mail-search">
            <label htmlFor="mail-search" className="sr-only">
              Mails durchsuchen
            </label>
            <input
              id="mail-search"
              type="search"
              placeholder={'In ' + folder + ' suchen'}
              value={searchText}
              maxLength={200}
              disabled={busy}
              onChange={(event) => setSearchText(event.target.value)}
            />
          </div>
        )}
        {folderGroups.map(({ label, names }) => (
          <div
            key={label}
            className="mail-folder-group"
            role="group"
            aria-label={label}
          >
            {folders
              .filter(([value]) => names.includes(value))
              .map(([value, , countKey]) => {
                const count = countKey ? counts[countKey] : undefined;
                return (
                  <button
                    key={value}
                    type="button"
                    className="frame-view"
                    data-tone={value === 'Fehlgeschlagen' ? 'late' : undefined}
                    aria-current={value === folder ? 'page' : undefined}
                    disabled={busy}
                    onClick={() => switchFolder(value)}
                  >
                    {value}
                    {typeof count === 'number' && count > 0 && (
                      <>
                        {' '}
                        <span className="frame-count">{count}</span>
                      </>
                    )}
                  </button>
                );
              })}
          </div>
        ))}
        {failedMailboxes.length > 0 && (
          <div className="mailbox-accounts" role="alert">
            {failedMailboxes.map((account) => (
              <div key={account.id} className="mailbox-account">
                <h3>{account.fromAddress || account.name}</h3>
                <p className="field-hint">
                  {mailboxStatusText(statuses[account.id])}
                </p>
              </div>
            ))}
            <a href="#settings-mail">Postfach in den Einstellungen prüfen</a>
          </div>
        )}
      </nav>
      <div
        className="mail-workspace-list"
        data-reading={Boolean(selected || draft)}
        hidden={Boolean(draft)}
      >
        {/* MAIL-UI-02: folder, "Alle erledigt" and refresh in one row. */}
        <div className="mail-list-toolbar">
          <h2>{folder}</h2>
          {rows.some(
            (row) => row.direction === 'in' && row.editState === 'open',
          ) && (
            <button
              type="button"
              className="tertiary-action"
              disabled={busy || loading}
              onClick={allDone}
            >
              Alle erledigt
            </button>
          )}
          <button
            type="button"
            className="icon-action tier-quiet-icon"
            aria-label={
              inboxes.length ? 'Jetzt abrufen' : 'Mails aktualisieren'
            }
            title={inboxes.length ? 'Jetzt abrufen' : 'Mails aktualisieren'}
            aria-busy={fetching || undefined}
            disabled={busy || loading || fetching}
            onClick={() => void fetchNow()}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
            </svg>
          </button>
        </div>
        {inboxes.length > 0 && (
          <p className="mail-list-fetched" role="status">
            {fetching
              ? 'Mails werden abgerufen …'
              : lastFetch
                ? 'Zuletzt abgerufen: ' + mailListDate(lastFetch)
                : ''}
          </p>
        )}
        {folder === 'Anfragen' && (
          <WebsiteInbox
            mailbox
            revision={fetchRevision}
            csrfToken={csrfToken}
            onImported={onInquiryImported}
          />
        )}
        <LoadingNote loading={loading} empty={!rows.length} since={since}>
          Mails werden geladen …
        </LoadingNote>
        {!loading && !rows.length && !error && folder !== 'Anfragen' && (
          <div className="empty-state">
            <p>
              {search
                ? `Keine Mail zu „${search}“ in ${folder}.`
                : 'Keine Mails in diesem Ordner.'}
            </p>
            {search && (
              <button
                type="button"
                className="secondary-action"
                onClick={() => setSearchText('')}
              >
                Suche zurücksetzen
              </button>
            )}
          </div>
        )}
        {error && !selected && !draft && <p role="alert">{error}</p>}
        {ages.map(({ age, groups: aged }) => (
          <section key={age} className="mail-age" aria-label={age}>
            <h3>{age}</h3>
            <ul className="document-list event-mail-list">
              {aged.map(({ key, rows: members }) => {
                const [head, ...older] = members as [Mail, ...Mail[]];
                const isOpen = expanded.has(key),
                  unread = members.filter(openMail).length;
                const item = (row: Mail, groupOpen?: boolean) => (
                  <div
                    className="mail-line"
                    data-selected={selected?.id === row.id || undefined}
                  >
                    {row.direction === 'in' && folder !== 'Papierkorb' && (
                      <button
                        type="button"
                        className="mail-tick"
                        data-done={row.editState === 'done' || undefined}
                        aria-label={
                          openMail(row) ? 'Mail abhaken' : 'Haken entfernen'
                        }
                        aria-describedby={'mail-subject-' + row.id}
                        title={
                          openMail(row)
                            ? 'Als erledigt markieren'
                            : 'Wieder als unerledigt markieren'
                        }
                        disabled={busy}
                        onClick={() => tick(row, row.editState !== 'done')}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="m5 12.5 4.5 4.5L19 7.5" />
                        </svg>
                      </button>
                    )}
                    <button
                      type="button"
                      className="event-mail-open mail-row"
                      data-mail-id={row.id}
                      aria-pressed={selected?.id === row.id}
                      disabled={busy}
                      onClick={(event) => void open(row, event.currentTarget)}
                    >
                      <MailRow row={row} groupOpen={groupOpen} />
                    </button>
                  </div>
                );
                return (
                  <li className="event-mail" key={key}>
                    {item(head, unread > 0)}
                    {older.length > 0 && (
                      <button
                        type="button"
                        className="mail-thread-toggle"
                        aria-expanded={isOpen}
                        aria-controls={'mail-thread-' + head.id}
                        onClick={() =>
                          setExpanded((current) => {
                            const next = new Set(current);
                            if (!next.delete(key)) next.add(key);
                            return next;
                          })
                        }
                      >
                        {members.length} Mails
                        {unread > 0 && ' · ' + unread + ' unerledigt'}
                      </button>
                    )}
                    {older.length > 0 && isOpen && (
                      <ul className="mail-thread" id={'mail-thread-' + head.id}>
                        {older.map((row) => (
                          <li key={row.id}>{item(row)}</li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {(offset > 0 || rows.length === 100) && (
          <div className="form-actions">
            <button
              className="tertiary-action"
              type="button"
              disabled={loading || busy || offset === 0}
              onClick={() => {
                if (closeReader(false)) setOffset(offset - 100);
              }}
            >
              Neuere Mails
            </button>
            <button
              className="tertiary-action"
              type="button"
              disabled={loading || busy || rows.length < 100}
              onClick={() => {
                if (closeReader(false)) setOffset(offset + 100);
              }}
            >
              Ältere Mails
            </button>
          </div>
        )}
      </div>
      {/* MAIL-UI-04: the empty reader says what to do and how by keyboard. */}
      {!selected && !draft && folder !== 'Anfragen' && rows.length > 0 && (
        <div className="mail-workspace-reader mail-reader-empty">
          <p>Wähle links eine Mail aus.</p>
          <p className="field-hint">
            Tastatur: <kbd>J</kbd> nächste, <kbd>K</kbd> vorige Mail,{' '}
            <kbd>E</kbd> erledigt.
          </p>
        </div>
      )}
      {(selected || draft) && (
        <article
          className="event-mail-reader mail-workspace-reader"
          ref={reader}
          tabIndex={-1}
          aria-label="Gewählte Mail"
        >
          {error && <p role="alert">{error}</p>}
          {draft ? (
            <form
              className="mail-composer"
              aria-label="Mail verfassen"
              onSubmit={(event) => {
                event.preventDefault();
                save(true);
              }}
            >
              <BackButton view disabled={busy} onClick={closeDraft} />
              <h2 className="mail-composer-title">
                {draft.replyTo
                  ? 'Antworten'
                  : selected
                    ? 'Mail bearbeiten'
                    : 'Neue Mail'}
              </h2>
              {selected?.sendState === 'failed' && (
                <p className="event-mail-error">
                  {mailDeliveryFailureText(selected.sendErrorCode)}
                </p>
              )}
              <fieldset disabled={busy}>
                <label className="mail-composer-line">
                  Empfänger
                  <input
                    ref={recipientInput}
                    value={draft.to}
                    maxLength={4000}
                    onChange={(event) => {
                      dirty.current = true;
                      setDraft({ ...draft, to: event.target.value });
                    }}
                  />
                </label>
                <label className="mail-composer-line">
                  Betreff
                  <input
                    data-mail-subject
                    value={draft.subject}
                    maxLength={998}
                    onChange={(event) => {
                      dirty.current = true;
                      setError('');
                      setPlaceholderIssue(false);
                      setDraft({ ...draft, subject: event.target.value });
                    }}
                  />
                </label>
                <MailBodyEditor
                  label="Nachricht"
                  value={draft.bodyHtml}
                  replaceKey={0}
                  disabled={busy}
                  withPlaceholderPicker={false}
                  onChange={(bodyHtml) => {
                    dirty.current = true;
                    setError('');
                    setPlaceholderIssue(false);
                    setDraft({ ...draft, bodyHtml });
                  }}
                />
                <div className="mail-attachments-field">
                  <div className="mail-attachments-head">
                    <span>Anhänge</span>
                    <button
                      type="button"
                      className="secondary-action"
                      aria-expanded={pickerOpen}
                      onClick={() => setPickerOpen(!pickerOpen)}
                    >
                      Anhang hinzufügen
                    </button>
                  </div>
                  {(draft.attachments ?? []).map((item) => (
                    <div className="mail-picker-row" key={item.kind + item.id}>
                      <span>{item.filename}</span>
                      <button
                        type="button"
                        className="secondary-action"
                        aria-label={item.filename + ' entfernen'}
                        onClick={() => {
                          dirty.current = true;
                          setDraft({
                            ...draft,
                            attachments: (draft.attachments ?? []).filter(
                              (entry) =>
                                entry.kind !== item.kind ||
                                entry.id !== item.id,
                            ),
                          });
                        }}
                      >
                        Entfernen
                      </button>
                    </div>
                  ))}
                  {pickerOpen && (
                    <div ref={pickerRegion}>
                      {pickerLoading && (
                        <p role="status">Dateien werden geladen …</p>
                      )}
                      {pickerFailed && (
                        <p role="status">
                          Einige Dateien konnten nicht geladen werden.
                        </p>
                      )}
                      <MailAttachmentPicker
                        groups={[
                          ...(attachmentEvent
                            ? [
                                {
                                  label: 'Dieses Event',
                                  items: choices
                                    .filter(
                                      (item) =>
                                        item.kind === 'doc' &&
                                        !(draft.attachments ?? []).some(
                                          (a) =>
                                            a.kind === item.kind &&
                                            a.id === item.id,
                                        ),
                                    )
                                    .map((item) => ({
                                      id: item.kind + ':' + item.id,
                                      label: item.filename,
                                      detail: 'Dokument',
                                    })),
                                },
                              ]
                            : []),
                          {
                            label: 'Dateien',
                            items: choices
                              .filter(
                                (item) =>
                                  item.kind === 'file' &&
                                  !(draft.attachments ?? []).some(
                                    (a) =>
                                      a.kind === item.kind && a.id === item.id,
                                  ),
                              )
                              .map((item) => ({
                                id: item.kind + ':' + item.id,
                                label: item.filename,
                                detail: 'Bibliothek',
                              })),
                          },
                        ]}
                        onCancel={() => setPickerOpen(false)}
                        onAdd={(ids) => {
                          dirty.current = true;
                          setDraft({
                            ...draft,
                            attachments: [
                              ...(draft.attachments ?? []),
                              ...choices.filter((item) =>
                                ids.includes(item.kind + ':' + item.id),
                              ),
                            ],
                          });
                          setPickerOpen(false);
                        }}
                      />
                    </div>
                  )}
                </div>
                {planning ? (
                  <div className="mail-schedule-row">
                    <label>
                      Versandzeit
                      <input
                        ref={scheduleInput}
                        type="datetime-local"
                        required
                        value={sendAt}
                        onChange={(event) => {
                          setSendAt(event.target.value);
                          dirty.current = true;
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="tertiary-action"
                      onClick={() => {
                        setSendAt('');
                        restorePlanningFocus.current = true;
                        setPlanning(false);
                      }}
                    >
                      Planung entfernen
                    </button>
                  </div>
                ) : null}
                <div className="mail-composer-delivery">
                  <MailSendSummary
                    to={draft.to}
                    copies={[
                      ...(draft.cc?.trim() ? ['Cc: ' + draft.cc] : []),
                      ...(draft.bcc?.trim() ? ['Bcc: ' + draft.bcc] : []),
                    ]}
                    time={
                      sendAt
                        ? new Date(sendAt).toLocaleString('de-DE')
                        : 'Sofort'
                    }
                    files={(draft.attachments ?? []).map(
                      (item) => item.filename,
                    )}
                    missing={
                      placeholderIssue
                        ? mailPlaceholderNames(draft.subject, draft.bodyHtml)
                        : []
                    }
                  />
                  <div className="form-actions">
                    {!planning && (
                      <button
                        ref={planningTrigger}
                        className="secondary-action"
                        type="button"
                        disabled={busy}
                        onClick={() => setPlanning(true)}
                      >
                        Versand planen
                      </button>
                    )}
                    <button
                      className="primary-action"
                      type="submit"
                      disabled={busy || sendUncertain || (planning && !sendAt)}
                    >
                      {planning ? 'Senden planen' : 'Senden'}
                    </button>
                    <button
                      className="secondary-action"
                      type="button"
                      disabled={sendUncertain}
                      onClick={() => save(false)}
                    >
                      Als Entwurf speichern
                    </button>
                    <button
                      className="tertiary-action"
                      type="button"
                      onClick={closeDraft}
                    >
                      Abbrechen
                    </button>
                  </div>
                </div>
              </fieldset>
            </form>
          ) : (
            selected && (
              <>
                <div className="mail-reader-top">
                  {folder !== 'Entwürfe' &&
                  selectedIndex >= 0 &&
                  visible.length > 1 ? (
                    <div className="mail-reader-navigation">
                      <BackButton
                        view
                        disabled={busy}
                        onClick={() => closeReader()}
                      />
                      <div className="mail-reader-steps">
                        <span aria-live="polite" aria-atomic="true">
                          {selectedIndex + 1} von {visible.length}
                        </span>
                        {[
                          {
                            delta: -1,
                            label: 'Vorherige Mail',
                            path: 'M15 18l-6-6 6-6',
                          },
                          {
                            delta: 1,
                            label: 'Nächste Mail',
                            path: 'M9 18l6-6-6-6',
                          },
                        ].map(({ delta, label, path }) => (
                          <button
                            key={delta}
                            type="button"
                            className="mail-reader-step"
                            aria-label={label}
                            title={label}
                            disabled={
                              busy ||
                              assigning ||
                              !!creatingContact ||
                              !visible[selectedIndex + delta]
                            }
                            onClick={() => navigateRelative(delta)}
                          >
                            <svg
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <path d={path} />
                            </svg>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <BackButton
                      view
                      disabled={busy}
                      onClick={() => closeReader()}
                    />
                  )}
                </div>
                <h2>{selected.subject || '(ohne Betreff)'}</h2>
                <div className="mail-reader-who">
                  <span className="contact-avatar" aria-hidden="true">
                    {contactInitials({ name: readerName })}
                  </span>
                  <dl className="event-mail-head">
                    <dt>{selected.direction === 'in' ? 'Von' : 'An'}</dt>
                    <dd>
                      {selected.contactName && (
                        <strong>{selected.contactName}</strong>
                      )}
                      <span>{readerAddress}</span>
                    </dd>
                    {detail?.cc && (
                      <>
                        <dt>CC</dt>
                        <dd>{detail.cc}</dd>
                      </>
                    )}
                    <dt className="sr-only">Datum</dt>
                    <dd className="mail-reader-date">
                      {dateText(selected.sentAt ?? selected.createdAt)}
                    </dd>
                  </dl>
                </div>
                {/* MAIL-SYNC-01: why a mail became erledigt by itself. */}
                {selected.removedFromInbox && (
                  <p className="mail-reader-note">
                    Im Mailprogramm aus dem Posteingang genommen
                    {selected.editState === 'done' ? ' – daher erledigt.' : '.'}
                  </p>
                )}
                {selected.eventId && (
                  <p className="mail-reader-event">
                    <a href={'#event-' + selected.eventId}>
                      {selected.eventName
                        ? 'Event: ' +
                          selected.eventName +
                          (selected.eventDate
                            ? ' · ' + eventDateText(selected.eventDate)
                            : '')
                        : 'Zum Event'}
                    </a>
                  </p>
                )}
                {failureText && (
                  <div className="event-mail-error">
                    <p>{failureText}</p>
                    {selected.sendState === 'uncertain' && (
                      <p>
                        Vergleiche Empfänger, Betreff und Zeitpunkt im
                        Gesendet-Ordner deines Mailprogramms. Ein fehlender
                        Eintrag hier bestätigt keinen fehlgeschlagenen Versand.
                      </p>
                    )}
                    {selected.sendState === 'uncertain' && (
                      <button
                        type="button"
                        className="tertiary-action"
                        onClick={() => {
                          if (closeReader(false)) setFolder('Gesendet');
                        }}
                      >
                        In Gesendet prüfen
                      </button>
                    )}
                  </div>
                )}
                {detail && (
                  <div className="event-mail-body">
                    {detail.bodyText || '(ohne Text)'}
                  </div>
                )}
                {detail?.inboundAttachments?.length ? (
                  <section className="mail-attachments" aria-label="Anhänge">
                    <h3>Anhänge</h3>
                    <ul>
                      {detail.inboundAttachments.map((item) => (
                        <li key={item.id}>
                          {item.state === 'available' ? (
                            <a
                              href={
                                '/api/v1/mail/messages/' +
                                selected.id +
                                '/attachments/' +
                                item.id
                              }
                              download
                            >
                              {item.filename}
                            </a>
                          ) : (
                            <span>{item.filename}</span>
                          )}
                          <small>
                            {fileSizeText(item.sizeBytes)}
                            {item.state !== 'available' &&
                              ' · ' + attachmentHold[item.state]}
                          </small>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}
                {selected.scheduledFor && (
                  <p>Geplant für {dateText(selected.scheduledFor)}</p>
                )}
                {selected.direction === 'in' && folder !== 'Papierkorb' && (
                  <section
                    className="mail-reader-link"
                    aria-label="Eventbezug"
                    data-open={!selected.eventId || undefined}
                  >
                    {!selected.eventId && (
                      <p>Diese Mail gehört noch zu keinem Event.</p>
                    )}
                    {!selected.eventId && selected.suggestedEventId && (
                      <EventAssignSuggestions
                        key={selected.id}
                        query={selected.from}
                        suggestedId={selected.suggestedEventId}
                        busy={busy}
                        onAssign={assign}
                      />
                    )}
                    <div className="mail-reader-link-actions">
                      {/* DESIGN-58 (Nr. 23): an assigned message hands event,
                      title and source to the record's task form; the due
                      date stays empty for a deliberate choice. */}
                      {selected.eventId && (
                        <a
                          className="tertiary-action"
                          href={
                            '?ta_taskmail=' +
                            encodeURIComponent(selected.id) +
                            '#event-' +
                            selected.eventId
                          }
                          aria-label={
                            'Als Aufgabe: ' +
                            (selected.subject || '(ohne Betreff)')
                          }
                        >
                          Als Aufgabe
                        </a>
                      )}
                      <button
                        type="button"
                        className="secondary-action"
                        disabled={busy}
                        onClick={(event) => {
                          assignTrigger.current = event.currentTarget;
                          setError('');
                          setAssigning(true);
                        }}
                      >
                        {selected.eventId
                          ? 'Anderes Event zuweisen'
                          : selected.suggestedEventId
                            ? 'Anderes Event suchen'
                            : 'Event zuweisen'}
                      </button>
                      {!selected.eventId && (
                        <>
                          <button
                            type="button"
                            className="secondary-action"
                            disabled={busy}
                            onClick={(event) => {
                              assignTrigger.current = event.currentTarget;
                              setError('');
                              if (selected.contactId)
                                void action(() => createEvent(selected.id));
                              else setCreatingContact('event');
                            }}
                          >
                            Event daraus erstellen
                          </button>
                          {!selected.contactId && (
                            <button
                              type="button"
                              className="tertiary-action"
                              disabled={busy}
                              onClick={(event) => {
                                assignTrigger.current = event.currentTarget;
                                setError('');
                                setCreatingContact('contact');
                              }}
                            >
                              Kontakt anlegen
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </section>
                )}
                {planning && (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      void action(async () => {
                        await request(
                          '/messages/' + selected.id + '/reschedule',
                          'POST',
                          { sendAt: new Date(sendAt).toISOString() },
                        );
                        await finish('Versandzeit geändert.');
                      });
                    }}
                  >
                    <label>
                      Neue Versandzeit
                      <input
                        type="datetime-local"
                        value={sendAt}
                        required
                        onChange={(event) => setSendAt(event.target.value)}
                      />
                    </label>
                    <button
                      type="submit"
                      className="primary-action"
                      disabled={busy}
                    >
                      Zeit speichern
                    </button>
                  </form>
                )}
                <div className="mail-reader-actions">
                  {detail &&
                    (folder === 'Entwürfe' ||
                      (selected.sendState === 'failed' &&
                        folder === 'Fehlgeschlagen')) && (
                      <button
                        type="button"
                        className="primary-action"
                        disabled={busy}
                        onClick={(event) => beginEditing(event.currentTarget)}
                      >
                        {selected.sendState === 'failed'
                          ? selected.sendErrorCode ===
                            'provider_recipient_rejected'
                            ? 'Adresse korrigieren'
                            : selected.sendErrorCode ===
                                'attachment_unavailable'
                              ? 'Anhang ersetzen'
                              : 'Überarbeiten und erneut senden'
                          : 'Entwurf bearbeiten'}
                      </button>
                    )}
                  {selected.scheduledFor && folder === 'Geplant' && (
                    <>
                      <button
                        type="button"
                        className="secondary-action"
                        disabled={busy}
                        onClick={() => setPlanning(true)}
                      >
                        Planung ändern
                      </button>
                      <button
                        type="button"
                        className="tertiary-action"
                        disabled={busy}
                        onClick={() =>
                          void action(async () => {
                            await request(
                              '/messages/' + selected.id + '/unschedule',
                              'POST',
                            );
                            await finish(
                              'Planung aufgehoben. Die Mail liegt in den Entwürfen.',
                              'Entwürfe',
                            );
                          })
                        }
                      >
                        Planung aufheben
                      </button>
                    </>
                  )}
                  {selected.direction === 'in' &&
                    folder !== 'Papierkorb' &&
                    detail && (
                      <button
                        type="button"
                        className="primary-action"
                        disabled={busy}
                        onClick={beginReply}
                      >
                        Antworten
                      </button>
                    )}
                  {selected.direction === 'in' && folder !== 'Papierkorb' && (
                    <button
                      type="button"
                      className="secondary-action"
                      disabled={busy}
                      aria-keyshortcuts="E"
                      onClick={() => toggleDone(selected)}
                    >
                      {selected.editState === 'done'
                        ? 'Als unerledigt markieren'
                        : 'Erledigt'}
                    </button>
                  )}
                  {[
                    'Posteingang',
                    'Unerledigt',
                    'Ohne Eventbezug',
                    'Gesendet',
                    'Entwürfe',
                    'Papierkorb',
                  ].includes(folder) && (
                    <button
                      type="button"
                      className="tertiary-action mail-trash"
                      disabled={busy}
                      onClick={() =>
                        void action(async () => {
                          await request(
                            '/messages/' + selected.id + '/trash',
                            'POST',
                            { restore: folder === 'Papierkorb' },
                          );
                          await finish(
                            folder === 'Papierkorb'
                              ? 'Mail wiederhergestellt.'
                              : 'Mail in den Papierkorb verschoben.',
                          );
                          setUndo({
                            id: selected.id,
                            kind: 'trash',
                            restored: folder === 'Papierkorb',
                          });
                        })
                      }
                    >
                      {folder === 'Papierkorb' ? (
                        'Wiederherstellen'
                      ) : (
                        <>
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.6"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
                          </svg>
                          <span>In den Papierkorb</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </>
            )
          )}
        </article>
      )}
      {assigning && selected && (
        <EventAssignDialog
          initialQuery={selected.contactId ? selected.from : ''}
          assigned={Boolean(selected.eventId)}
          busy={busy}
          error={error}
          onAssign={assign}
          onClose={() => {
            setAssigning(false);
            assignTrigger.current?.focus();
          }}
        />
      )}
      {creatingContact && selected && (
        <ContactDialog
          csrfToken={csrfToken}
          initialEmail={selected.from}
          idPrefix="mail-contact"
          onClose={() => {
            setCreatingContact(null);
            assignTrigger.current?.focus();
          }}
          onSaved={(row) => contactSaved(row.id)}
        />
      )}
      <Snackbar
        message={notice}
        action={
          undo && {
            label: 'Rückgängig',
            disabled: busy,
            onClick: revert,
          }
        }
      />
    </section>
  );
}

// MAIL-UI-01: one list row like Bookitup's - who, short date, subject with a
// paperclip, and the event the mail belongs to. A dot marks an incoming mail
// that is still open; screen readers hear it as words.
function MailRow({
  row,
  groupOpen,
}: {
  row: Mail;
  groupOpen?: boolean | undefined;
}) {
  // A group head shows the dot while any of its mails is open.
  const open = groupOpen ?? openMail(row);
  const address = row.direction === 'in' ? row.from : row.to;
  const who = row.contactName || address || '(ohne Adresse)';
  const when = row.sentAt ?? row.createdAt;
  return (
    <>
      <span className="mail-row-top">
        {open && <span className="sr-only">Unerledigt: </span>}
        <span className="mail-row-who">
          {row.direction === 'out' && 'An '}
          {who}
        </span>
        <time className="mail-row-date" dateTime={when} title={dateText(when)}>
          {mailListDate(when)}
        </time>
      </span>
      <span
        className="mail-row-subject"
        id={'mail-subject-' + row.id}
        data-open={open || undefined}
      >
        {row.subject || '(ohne Betreff)'}
        {row.hasAttachments && (
          <>
            <svg
              className="mail-row-clip"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m21 11-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4L15.5 7" />
            </svg>
            <span className="sr-only"> (mit Anhang)</span>
          </>
        )}
      </span>
      {row.preview && <span className="mail-row-preview">{row.preview}</span>}
      {row.scheduledFor && (
        <span className="mail-row-event">
          Geht raus am {dateText(row.scheduledFor)}
        </span>
      )}
      {row.eventName && (
        <span className="mail-row-event">
          {row.eventName}
          {row.eventDate && ' · ' + eventDateText(row.eventDate)}
        </span>
      )}
    </>
  );
}
