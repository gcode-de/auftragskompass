import { BackButton } from './BackButton.js';
import { EventAssignDialog } from './EventAssignDialog.js';
import { ContactDialog } from './ContactDialog.js';
import { mailChangedEvent } from './MailBell.js';
import { useEffect, useRef, useState } from 'react';
import { MailBodyEditor } from './MailBodyEditor.js';
import {
  MailboxSetupDialog,
  type MailboxAccount,
} from './MailboxSetupDialog.js';
import { Snackbar } from './Snackbar.js';
import { WebsiteInbox } from './WebsiteInbox.js';
import { mailDeliveryFailureText } from './EventMails.js';
import { useAutoRefresh } from './auto-refresh.js';
import { registerUnsavedChanges } from './unsaved-changes.js';

const folders = [
  ['Posteingang', 'folder=inbox'],
  // IMAP-04: Bookitup's "Unerledigt".
  ['Unerledigt', 'folder=inbox&open=true'],
  // IMAP-03a: Bookitup's "ohne Eventbezug".
  ['Ohne Eventbezug', 'folder=inbox&unassigned=true'],
  ['Gesendet', 'folder=sent'],
  ['Entwürfe', 'folder=drafts&stateGroup=draft'],
  ['Geplant', 'folder=drafts&stateGroup=planned'],
  ['Fehlgeschlagen', 'folder=drafts&stateGroup=failed'],
  ['Papierkorb', 'folder=trash'],
] as const;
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
  editState?: 'open' | 'done';
  contactId?: string | null;
  suggestedEventId?: string | null;
  suggestedEventName?: string | null;
};
type Detail = {
  revision: string;
  bodyText: string;
  bodyHtml: string | null;
  cc: string;
  inboundAttachments?: InboundAttachment[];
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
type Draft = {
  to: string;
  subject: string;
  bodyHtml: string;
  revision?: string;
};

function dateText(value: string) {
  return new Date(value).toLocaleString('de-DE', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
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
type MailboxStatus = {
  accountId: string;
  syncedAt: string | null;
  errorCode: string | null;
};
const mailboxFailures: Record<string, string> = {
  provider_auth_failed:
    'Abruf fehlgeschlagen: Anmeldung abgelehnt. Benutzername und Passwort prüfen.',
  provider_timeout: 'Abruf fehlgeschlagen: Der Server antwortet nicht.',
  provider_unavailable:
    'Abruf fehlgeschlagen: Server nicht erreichbar. IMAP-Host prüfen.',
  provider_tls_failed:
    'Abruf fehlgeschlagen: Die verschlüsselte Verbindung wurde abgelehnt.',
  encryption_unavailable:
    'Abruf fehlgeschlagen: Das Passwort lässt sich nicht entschlüsseln. Bitte neu speichern.',
};
// IMAP-02: one quiet line per inbox; a failure names the operator's next step.
export function mailboxStatusText(status: MailboxStatus | undefined) {
  if (status?.errorCode)
    return (
      mailboxFailures[status.errorCode] ??
      'Abruf fehlgeschlagen. Der nächste Versuch folgt automatisch.'
    );
  if (!status?.syncedAt) return 'Posteingang verbunden, erster Abruf folgt.';
  return (
    'Zuletzt abgerufen: ' +
    new Date(status.syncedAt).toLocaleString('de-DE', {
      dateStyle: 'short',
      timeStyle: 'short',
    })
  );
}

export function MailWorkspace({
  csrfToken,
  onInquiryImported,
}: {
  csrfToken: string;
  onInquiryImported: () => Promise<void>;
}) {
  const [folder, setFolder] = useState<Folder>('Posteingang');
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<Mail[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Mail | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [sendAt, setSendAt] = useState('');
  const [planning, setPlanning] = useState(false);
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
  const loadSequence = useRef(0),
    readSequence = useRef(0);
  const requestId = useRef('');
  const dirty = useRef(false),
    working = useRef(false);
  const backTo = useRef<HTMLButtonElement | null>(null);
  const reader = useRef<HTMLElement>(null);
  const restoreFocusOnClose = useRef(false);
  // IMAP-01: the mailboxes below the folders, as in Bookitup's sidebar.
  const [accounts, setAccounts] = useState<MailboxAccount[] | null>(null);
  const [setup, setSetup] = useState<MailboxAccount | 'new' | null>(null);
  const setupTrigger = useRef<HTMLButtonElement | null>(null);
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
      if (Array.isArray(list))
        setStatuses(
          Object.fromEntries(
            (list as MailboxStatus[]).map((entry) => [entry.accountId, entry]),
          ),
        );
    } catch {
      // The status is a hint; the mailbox itself stays usable without it.
    }
  }
  useEffect(() => {
    void loadAccounts();
    void loadStatuses();
  }, []);
  function closeSetup() {
    setSetup(null);
    setupTrigger.current?.focus();
  }

  useEffect(
    () => registerUnsavedChanges(() => dirty.current || working.current, true),
    [],
  );
  useEffect(() => {
    if (selected || draft) reader.current?.focus();
    else if (restoreFocusOnClose.current) {
      restoreFocusOnClose.current = false;
      backTo.current?.focus();
    }
  }, [selected?.id, Boolean(draft)]);

  async function load(target = folder) {
    const current = ++loadSequence.current;
    setLoading(true);
    try {
      const query = folders.find(([value]) => value === target)![1];
      const response = await fetch(
        '/api/v1/mail/messages?' + query + (offset ? '&offset=' + offset : ''),
      );
      if (!response.ok) throw Error('list');
      const next = (await response.json()) as Mail[];
      if (current === loadSequence.current) setRows(next);
    } catch {
      if (current === loadSequence.current)
        setError('Mails konnten nicht geladen werden.');
    } finally {
      if (current === loadSequence.current) setLoading(false);
    }
  }

  useEffect(() => {
    void load(folder);
    return () => {
      ++loadSequence.current;
    };
  }, [folder, offset]);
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
    ++readSequence.current;
    dirty.current = false;
    setSelected(null);
    setDetail(null);
    setDraft(null);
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
    setRows([]);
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
  function beginEditing(trigger: HTMLButtonElement, newMail = false) {
    if (newMail) {
      if (!closeReader(false)) return;
      backTo.current = trigger;
    }
    requestId.current = crypto.randomUUID();
    setDraft(
      !newMail && detail && selected
        ? {
            subject: selected.subject,
            to: selected.to,
            bodyHtml: detail.bodyHtml ?? plainAsHtml(detail.bodyText),
            revision: detail.revision,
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
      const body = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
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
        throw Error(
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
    try {
      await run();
    } catch (failure) {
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
    setNotice(message);
    if (to && to !== folder) {
      setRows([]);
      setOffset(0);
      setFolder(to);
    } else {
      await load();
    }
  }

  function assign(eventId: string | null) {
    if (!selected) return;
    void action(async () => {
      await request('/messages/' + selected.id + '/assign', 'POST', {
        eventId,
      });
      await finish(
        eventId ? 'Mail dem Event zugewiesen.' : 'Zuordnung gelöst.',
      );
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
    if (!draft) return;
    void action(async () => {
      const at = sendAt ? new Date(sendAt).toISOString() : undefined;
      const content = {
        to: draft.to,
        subject: draft.subject,
        bodyHtml: draft.bodyHtml,
      };
      if (send && (!draft.to.trim() || !draft.subject.trim()))
        throw Error('Bitte Empfänger und Betreff eingeben.');
      if (selected) {
        const saved = (await request('/messages/' + selected.id, 'PUT', {
          ...content,
          revision: draft.revision,
        })) as Detail;
        setDraft({ ...draft, revision: saved.revision });
        if (send)
          await request('/messages/' + selected.id + '/send', 'POST', {
            idempotencyKey: requestId.current,
            revision: saved.revision,
            sendAt: at,
          });
      } else {
        await request('/compose', 'POST', {
          ...content,
          requestId: requestId.current,
          ...(send ? { sendAt: at } : { saveAsDraft: true }),
        });
      }
      await finish(
        send ? 'Versand eingeplant.' : 'Entwurf gespeichert.',
        send ? 'Geplant' : 'Entwürfe',
      );
    });
  }

  const failureText =
    selected &&
    (selected.sendState === 'failed' || selected.sendState === 'uncertain')
      ? mailDeliveryFailureText(selected.sendErrorCode)
      : '';
  return (
    <section className="mail-workspace" aria-label="Postfach">
      <nav className="mail-workspace-folders" aria-label="Mailordner">
        <button
          type="button"
          className="primary-action"
          disabled={busy}
          onClick={(event) => beginEditing(event.currentTarget, true)}
        >
          Neue Mail
        </button>
        {folders.map(([value]) => (
          <button
            key={value}
            type="button"
            className="nav-action"
            aria-current={value === folder ? 'page' : undefined}
            disabled={busy}
            onClick={() => switchFolder(value)}
          >
            {value}
          </button>
        ))}
        {accounts && (
          <div className="mailbox-accounts">
            {accounts.map((account) => (
              <div key={account.id} className="mailbox-account">
                <h3>{account.fromAddress || account.name}</h3>
                {account.description && (
                  <p className="field-hint">{account.description}</p>
                )}
                <p className="field-hint">
                  {account.imapHost
                    ? mailboxStatusText(statuses[account.id])
                    : 'Empfange E-Mails direkt in AuftragsKompass'}
                </p>
                <button
                  type="button"
                  className="secondary-action"
                  aria-label={
                    (account.imapHost
                      ? 'Postfach bearbeiten: '
                      : 'Posteingang einrichten: ') +
                    (account.fromAddress || account.name)
                  }
                  onClick={(event) => {
                    setupTrigger.current = event.currentTarget;
                    setSetup(account);
                  }}
                >
                  {account.imapHost
                    ? 'Postfach bearbeiten'
                    : 'Posteingang einrichten'}
                </button>
              </div>
            ))}
            {accounts.length === 0 && (
              <div className="mailbox-account">
                <p className="field-hint">
                  Empfange E-Mails direkt in AuftragsKompass
                </p>
                <button
                  type="button"
                  className="secondary-action"
                  onClick={(event) => {
                    setupTrigger.current = event.currentTarget;
                    setSetup('new');
                  }}
                >
                  Posteingang einrichten
                </button>
              </div>
            )}
          </div>
        )}
      </nav>
      {setup && (
        <MailboxSetupDialog
          account={setup === 'new' ? null : setup}
          csrfToken={csrfToken}
          onClose={closeSetup}
          onSaved={() => {
            closeSetup();
            setNotice('Postfach gespeichert.');
            void loadAccounts();
          }}
        />
      )}
      <div
        className="mail-workspace-list"
        data-reading={Boolean(selected || draft)}
      >
        <h2>{folder}</h2>
        {folder === 'Posteingang' && (
          <WebsiteInbox
            mailbox
            csrfToken={csrfToken}
            onImported={onInquiryImported}
          />
        )}
        <button
          type="button"
          className="tertiary-action"
          disabled={busy || loading}
          onClick={() => void load()}
        >
          Mails aktualisieren
        </button>
        {loading && !rows.length && <p role="status">Mails werden geladen …</p>}
        {!loading && !rows.length && !error && (
          <p>Keine Mails in diesem Ordner.</p>
        )}
        {error && !selected && !draft && <p role="alert">{error}</p>}
        <ul className="document-list event-mail-list">
          {rows.map((row) => (
            <li className="event-mail" key={row.id}>
              <button
                type="button"
                className="event-mail-open"
                aria-pressed={selected?.id === row.id}
                disabled={busy}
                onClick={(event) => void open(row, event.currentTarget)}
              >
                <strong>{row.subject || '(ohne Betreff)'}</strong>
                <span className="event-mail-meta">
                  {row.direction === 'in' ? row.from : row.to} ·{' '}
                  {dateText(row.sentAt ?? row.createdAt)}
                </span>
              </button>
            </li>
          ))}
        </ul>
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
      {(selected || draft) && (
        <article
          className="event-mail-reader mail-workspace-reader"
          ref={reader}
          tabIndex={-1}
          aria-label="Gewählte Mail"
        >
          <BackButton disabled={busy} onClick={() => closeReader()} />
          {error && <p role="alert">{error}</p>}
          {draft ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                save(true);
              }}
            >
              <h2>{selected ? 'Mail bearbeiten' : 'Neue Mail'}</h2>
              <fieldset disabled={busy}>
                <label>
                  Empfänger
                  <input
                    value={draft.to}
                    maxLength={4000}
                    onChange={(event) => {
                      dirty.current = true;
                      setDraft({ ...draft, to: event.target.value });
                    }}
                  />
                </label>
                <label>
                  Betreff
                  <input
                    value={draft.subject}
                    maxLength={998}
                    onChange={(event) => {
                      dirty.current = true;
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
                    setDraft({ ...draft, bodyHtml });
                  }}
                />
                <label>
                  Senden am (optional)
                  <input
                    type="datetime-local"
                    value={sendAt}
                    onChange={(event) => setSendAt(event.target.value)}
                  />
                </label>
                <div className="form-actions">
                  <button className="primary-action" type="submit">
                    {sendAt ? 'Senden planen' : 'Senden'}
                  </button>
                  <button
                    className="secondary-action"
                    type="button"
                    onClick={() => save(false)}
                  >
                    Als Entwurf speichern
                  </button>
                  <button
                    className="tertiary-action"
                    type="button"
                    onClick={() => closeReader()}
                  >
                    Abbrechen
                  </button>
                </div>
              </fieldset>
            </form>
          ) : (
            selected && (
              <>
                <h2>{selected.subject || '(ohne Betreff)'}</h2>
                <dl className="event-mail-head">
                  <dt>{selected.direction === 'in' ? 'Von' : 'An'}</dt>
                  <dd>
                    {selected.direction === 'in'
                      ? selected.from
                      : selected.to || '–'}
                  </dd>
                  {detail?.cc && (
                    <>
                      <dt>CC</dt>
                      <dd>{detail.cc}</dd>
                    </>
                  )}
                  <dt>Datum</dt>
                  <dd>{dateText(selected.sentAt ?? selected.createdAt)}</dd>
                </dl>
                {selected.eventId && (
                  <a href={'#event-' + selected.eventId}>Zum Event</a>
                )}
                {selected.direction === 'in' &&
                  folder !== 'Papierkorb' &&
                  !selected.eventId &&
                  selected.suggestedEventId && (
                    <div className="mail-assign-suggestion">
                      <p>
                        Vorschlag:{' '}
                        <strong>{selected.suggestedEventName}</strong>
                      </p>
                      <button
                        type="button"
                        className="secondary-action"
                        disabled={busy}
                        onClick={() => assign(selected.suggestedEventId!)}
                      >
                        Vorschlag übernehmen
                      </button>
                    </div>
                  )}
                {failureText && (
                  <p className="event-mail-error">{failureText}</p>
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
                <div className="form-actions">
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
                          ? 'Überarbeiten und erneut senden'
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
                  {selected.direction === 'in' && folder !== 'Papierkorb' && (
                    <button
                      type="button"
                      className="primary-action"
                      disabled={busy}
                      onClick={() =>
                        void action(async () => {
                          const done = selected.editState !== 'done';
                          await request(
                            '/messages/' + selected.id + '/done',
                            'POST',
                            { done },
                          );
                          await finish(
                            done
                              ? 'Als erledigt markiert.'
                              : 'Wieder als unerledigt markiert.',
                          );
                        })
                      }
                    >
                      {selected.editState === 'done'
                        ? 'Als unerledigt markieren'
                        : 'Erledigt'}
                    </button>
                  )}
                  {selected.direction === 'in' &&
                    folder !== 'Papierkorb' &&
                    !selected.eventId && (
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
                    )}
                  {selected.direction === 'in' &&
                    folder !== 'Papierkorb' &&
                    !selected.contactId && (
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
                  {selected.direction === 'in' && folder !== 'Papierkorb' && (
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
                        : 'Event zuweisen'}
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
                      className="tertiary-action"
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
                        })
                      }
                    >
                      {folder === 'Papierkorb'
                        ? 'Wiederherstellen'
                        : 'In den Papierkorb'}
                    </button>
                  )}
                </div>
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
      <Snackbar message={notice} />
    </section>
  );
}
