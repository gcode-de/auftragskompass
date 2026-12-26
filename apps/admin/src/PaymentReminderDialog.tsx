import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import {
  documentSendFailureMessage,
  failureCode,
} from './DocumentMailDialogs.js';
import { dateText, exactMinorUnits, type FileRow } from './FilesPanel.js';
import { ModalDialog } from './ModalDialog.js';
import { localDay } from './Tasks.js';
import {
  plainMailHtml,
  reminderDays,
  reminderFallback,
  reminderSubject,
  reminderText,
  withoutDoubleClosing,
} from './payment-reminder.js';

type Signature = {
  id: string;
  name: string;
  bodyHtml?: string;
  isDefault: boolean;
};
async function read<T>(url: string, init?: RequestInit): Promise<T | null> {
  try {
    const reply = await fetch(url, init);
    return reply.ok ? ((await reply.json()) as T) : null;
  } catch {
    return null;
  }
}

// PAY-REMIND-01: an overdue invoice is asked for with one finished mail. The
// operator sees the exact text and sends it; nothing leaves by itself.
export function PaymentReminderDialog({
  row,
  name,
  csrfToken,
  onClose,
  onDone,
}: {
  row: FileRow;
  name: string;
  csrfToken: string;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const id = useId();
  const headers = {
    'content-type': 'application/json',
    'x-csrf-token': csrfToken,
  };
  const [to, setTo] = useState(''),
    [subject, setSubject] = useState(() => reminderSubject(row)),
    [text, setText] = useState(''),
    [signature, setSignature] = useState<Signature | null>(null),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    // An order whose answer was lost: the same request id never sends twice.
    [unanswered, setUnanswered] = useState(false),
    [message, setMessage] = useState('');
  const requestId = useRef(''),
    recipient = useRef<HTMLInputElement>(null),
    submit = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const [contact, signatures] = await Promise.all([
        row.contactId
          ? read<{ email?: string; addressForm?: string }>(
              '/api/v1/contacts/' + row.contactId,
            )
          : null,
        read<Signature[]>('/api/v1/mail-signatures'),
      ]);
      const informal = contact?.addressForm === 'informal',
        until = new Date();
      until.setDate(until.getDate() + reminderDays);
      const template = reminderText(row, informal, localDay(until));
      // The server knows the greeting of this contact; the preview stores
      // nothing and answers the finished words.
      const preview = await read<{ bodyText?: string }>(
        '/api/v1/mail/document-send/preview',
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ documentId: row.id, bodyText: template }),
        },
      );
      if (!active) return;
      const standard =
        (Array.isArray(signatures) ? signatures : []).find(
          (entry) => entry.isDefault,
        ) ?? null;
      setSignature(standard);
      setTo(contact?.email?.trim() ?? '');
      setText(
        withoutDoubleClosing(
          reminderFallback(preview?.bodyText || template, informal),
          standard?.bodyHtml ?? '',
        ),
      );
      setReady(true);
    })();
    return () => {
      active = false;
    };
  }, []);
  // With a known address the mail is ready to go; otherwise that is missing.
  useEffect(() => {
    if (ready) (to ? submit : recipient).current?.focus();
  }, [ready]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy || !ready) return;
    if (!to.trim()) return setMessage('Bitte eine Empfängeradresse eingeben.');
    if (!text.trim()) return setMessage('Bitte einen Text eingeben.');
    setBusy(true);
    setMessage('');
    requestId.current ||= crypto.randomUUID();
    try {
      const reply = await fetch('/api/v1/mail/document-send', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          documentId: row.id,
          requestId: requestId.current,
          to: to.trim(),
          subject,
          bodyHtml: plainMailHtml(text),
          attachDocument: true,
          ...(signature ? { signatureId: signature.id } : {}),
        }),
      });
      if (!reply.ok) {
        if (reply.status >= 500) throw Error('uncertain');
        setMessage(documentSendFailureMessage(await failureCode(reply)));
        setUnanswered(false);
        return;
      }
      onDone('Zahlungserinnerung wird versendet: ' + name);
    } catch {
      setUnanswered(true);
      setMessage(
        'Keine Antwort vom Server. „Erneut prüfen“ verschickt die Mail nicht doppelt.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalDialog
      className="form-dialog document-quick-dialog payment-reminder-dialog"
      aria-labelledby={id}
      busy={busy}
      onDismiss={onClose}
    >
      <header className="form-dialog-header">
        <div>
          <h2 id={id}>Zahlungserinnerung</h2>
          <p className="field-hint">
            {[
              name,
              row.contactName,
              exactMinorUnits(row.openMinor ?? 0) + ' € offen',
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {row.mailSentAt && (
            <p className="field-hint">
              Rechnung zuletzt gemailt am{' '}
              {dateText(localDay(new Date(row.mailSentAt)))}
            </p>
          )}
        </div>
      </header>
      <form onSubmit={(event) => void send(event)}>
        {!ready && <p role="status">Mail wird vorbereitet …</p>}
        <fieldset disabled={!ready || busy || unanswered}>
          <label>
            Empfänger
            <input
              ref={recipient}
              type="text"
              inputMode="email"
              autoComplete="off"
              maxLength={254}
              required
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </label>
          <label>
            Betreff
            <input
              maxLength={998}
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
            />
          </label>
          <label>
            Text
            <textarea
              rows={11}
              maxLength={20000}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </label>
        </fieldset>
        <p className="field-hint">
          Anhang: {row.number}.pdf
          {signature && ` · Signatur „${signature.name}“ folgt automatisch`}
        </p>
        {message && <p role="alert">{message}</p>}
        <div className="form-dialog-footer">
          <button
            type="button"
            className="secondary-action"
            disabled={busy}
            onClick={onClose}
          >
            Abbrechen
          </button>
          <button
            ref={submit}
            type="submit"
            className="primary-action"
            disabled={!ready || busy}
          >
            {unanswered ? 'Erneut prüfen' : 'Erinnerung senden'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
