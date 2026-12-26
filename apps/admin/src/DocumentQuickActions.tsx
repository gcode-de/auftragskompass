import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { parseHundredths } from './decimal.js';
import {
  acceptanceChannelLabels,
  acceptanceChannels,
  paymentFailureMessage,
  paymentMethodLabels,
  paymentMethods,
  statusChangeMessage,
  type AcceptanceChannel,
  type PaymentMethod,
} from './event-documents-support.js';
import { exactMinorUnits, type FileRow } from './FilesPanel.js';
import { ModalDialog } from './ModalDialog.js';
import { readPendingPayment, writePendingPayment } from './payment-pending.js';
import { localDay } from './Tasks.js';

// DOC-QUICK-01: the two steps that settle a document, straight from the
// overview. Both start with the usual answer - the whole open amount by bank
// transfer today, a yes by mail today - so one press is enough. They stay
// dialogs, because a stored payment cannot be taken back.
type DialogProps = {
  row: FileRow;
  name: string;
  csrfToken: string;
  onClose: () => void;
  /** Stored; the list is read again and says so. */
  onDone: (message: string) => void;
  /** The list no longer matches the server. */
  onStale: () => void;
};

/** The open amount as the operator would type it: no thousands separator. */
export function amountInput(minor: number): string {
  return Math.trunc(minor / 100) + ',' + String(minor % 100).padStart(2, '0');
}
function amountOf(input: string): number | null {
  try {
    const minor = parseHundredths(input);
    return minor > 0 ? minor : null;
  } catch {
    return null;
  }
}
// An answer that names one of these reasons means: nothing was stored.
const refusals = [
  'overpaid',
  'request_conflict',
  'invalid_state',
  'invalid_kind',
  'not_found',
  'invalid_date',
  'invalid_amount',
  'invalid_method',
  'invalid_note',
];
const post = (path: string, csrfToken: string, body: object) =>
  fetch('/api/v1/documents/' + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken },
    body: JSON.stringify(body),
  });
async function errorOf(reply: Response): Promise<string> {
  const body = (await reply.json().catch(() => null)) as {
    error?: string;
  } | null;
  return body?.error ?? '';
}

function DialogHead({
  id,
  title,
  name,
  row,
}: {
  id: string;
  title: string;
  name: string;
  row: FileRow;
}) {
  return (
    <header className="form-dialog-header">
      <div>
        <h2 id={id}>{title}</h2>
        <p className="field-hint">
          {[name, row.contactName].filter(Boolean).join(' · ')}
        </p>
      </div>
    </header>
  );
}

export function QuickPaymentDialog({
  row,
  name,
  csrfToken,
  onClose,
  onDone,
  onStale,
}: DialogProps) {
  const id = useId();
  const open = row.openMinor ?? 0;
  // The same place the event's payment form uses, so an unanswered payment is
  // picked up there as well.
  const storageKey = 'ak:pending-payment:' + (row.eventId ?? row.id);
  const [amount, setAmount] = useState(() => amountInput(open));
  const [date, setDate] = useState(() => localDay(new Date()));
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(true);
  const [blocked, setBlocked] = useState(false);
  // Set once an answer was lost: the very same payment is then asked for again,
  // and the server stores one request only once.
  const [unanswered, setUnanswered] = useState('');
  const submit = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let active = true;
    void readPendingPayment(storageKey, csrfToken)
      .then((pending) => {
        if (!active || !pending) return;
        if (pending.documentId !== row.id) {
          setBlocked(true);
          setMessage(
            'Eine andere Zahlung in diesem Event ist noch ungeklärt. Bitte zuerst dort prüfen.',
          );
          return;
        }
        setAmount(pending.amount);
        setDate(pending.date);
        setMethod(pending.method);
        setNote(pending.note);
        setUnanswered(pending.requestId);
        setMessage(
          'Diese Zahlung wurde schon gesendet, aber nicht bestätigt. „Erneut prüfen“ bucht sie nicht doppelt.',
        );
      })
      .catch(() => {
        if (!active) return;
        setBlocked(true);
        setMessage(
          'Offene Zahlungsprüfung konnte nicht geladen werden. Bitte im Event prüfen.',
        );
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);
  // Enter stores at once; on a phone no keyboard covers the dialog.
  useEffect(() => {
    if (!busy) submit.current?.focus();
  }, [busy]);

  const minor = amountOf(amount);
  const rest = minor === null ? null : open - minor;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || blocked) return;
    if (minor === null)
      return setMessage('Bitte einen Betrag größer als 0 eingeben.');
    if (!unanswered && minor > open)
      return setMessage(paymentFailureMessage('overpaid'));
    setBusy(true);
    setMessage('');
    const requestId = unanswered || crypto.randomUUID();
    try {
      await writePendingPayment(storageKey, csrfToken, {
        documentId: row.id,
        requestId,
        date,
        amount,
        method,
        note,
      });
    } catch {
      setBusy(false);
      return setMessage(
        'Zahlung wurde nicht gesendet. Bitte sichere Verbindung und Browser-Speicher prüfen.',
      );
    }
    try {
      const reply = await post(row.id + '/payments', csrfToken, {
        requestId,
        receivedOn: date,
        amountMinor: minor,
        method,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      if (!reply.ok) {
        const reason = await errorOf(reply);
        if (reply.status >= 500 || (unanswered && !refusals.includes(reason)))
          throw new Error('uncertain');
        sessionStorage.removeItem(storageKey);
        setUnanswered('');
        setMessage(paymentFailureMessage(reason));
        if (['overpaid', 'invalid_state', 'not_found'].includes(reason))
          onStale();
        return;
      }
      const saved = (await reply.json()) as { id?: string } | null;
      if (saved?.id !== requestId) throw new Error('uncertain');
      sessionStorage.removeItem(storageKey);
      onDone(
        (rest === 0 ? 'Als bezahlt markiert: ' : 'Teilzahlung erfasst: ') +
          name +
          ' · ' +
          exactMinorUnits(minor) +
          ' €',
      );
    } catch {
      setUnanswered(requestId);
      setMessage(
        'Keine Antwort vom Server. „Erneut prüfen“ bucht die Zahlung nicht doppelt.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalDialog
      className="form-dialog document-quick-dialog"
      aria-labelledby={id}
      busy={busy}
      onDismiss={onClose}
    >
      <DialogHead id={id} title="Zahlung erfassen" name={name} row={row} />
      <form onSubmit={(event) => void save(event)}>
        <fieldset disabled={busy || blocked || Boolean(unanswered)}>
          <label>
            Betrag in €
            <input
              inputMode="decimal"
              required
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </label>
          <label>
            Eingegangen am
            <input
              type="date"
              required
              max={localDay(new Date())}
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>
          <label>
            Zahlweg
            <select
              value={method}
              onChange={(event) =>
                setMethod(event.target.value as PaymentMethod)
              }
            >
              {paymentMethods.map((value) => (
                <option key={value} value={value}>
                  {paymentMethodLabels[value]}
                </option>
              ))}
            </select>
          </label>
        </fieldset>
        {!unanswered && !blocked && (
          <p className="document-quick-result" data-settled={rest === 0}>
            {rest === null
              ? 'Offen: ' + exactMinorUnits(open) + ' €'
              : rest === 0
                ? 'Damit ist die Rechnung vollständig bezahlt.'
                : rest > 0
                  ? 'Danach bleiben ' + exactMinorUnits(rest) + ' € offen.'
                  : 'Das ist mehr als die offenen ' +
                    exactMinorUnits(open) +
                    ' €.'}
          </p>
        )}
        {message && <p role="alert">{message}</p>}
        <p className="field-hint">
          Eine gespeicherte Zahlung lässt sich nicht mehr ändern oder löschen.
        </p>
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
            disabled={busy || blocked}
          >
            {unanswered
              ? 'Erneut prüfen'
              : rest === 0
                ? 'Als bezahlt speichern'
                : 'Zahlung speichern'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}

export function QuickAcceptanceDialog({
  row,
  name,
  csrfToken,
  onClose,
  onDone,
  onStale,
}: DialogProps) {
  const id = useId();
  const [today] = useState(() => localDay(new Date()));
  const [channel, setChannel] = useState<AcceptanceChannel>('email');
  const [date, setDate] = useState(today);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = useRef<HTMLButtonElement>(null);
  useEffect(() => submit.current?.focus(), []);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      let version = row.version!;
      // Only a sent offer can be accepted. Whoever said yes has received it.
      if (!row.offerStatus) {
        const sent = await post(row.id + '/offer-status', csrfToken, {
          status: 'sent',
          version,
        });
        if (!sent.ok) {
          setMessage(statusChangeMessage(await errorOf(sent)));
          return onStale();
        }
        version = ((await sent.json()) as { version: number }).version;
      }
      const reply = await post(row.id + '/offer-status', csrfToken, {
        status: 'accepted',
        version,
        channel,
        // Without a time the server takes its own clock; an earlier day names
        // noon in the zone of the business.
        ...(date === today ? {} : { acceptedAt: date + 'T12:00' }),
      });
      if (!reply.ok) {
        setMessage(statusChangeMessage(await errorOf(reply)));
        return onStale();
      }
      onDone('Als angenommen markiert: ' + name);
    } catch {
      setMessage(
        'Keine Antwort vom Server. Bitte den Stand in der Liste prüfen.',
      );
      onStale();
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalDialog
      className="form-dialog document-quick-dialog"
      aria-labelledby={id}
      busy={busy}
      onDismiss={onClose}
    >
      <DialogHead id={id} title="Angebot angenommen" name={name} row={row} />
      <form onSubmit={(event) => void save(event)}>
        <fieldset disabled={busy}>
          <label>
            Zugesagt per
            <select
              value={channel}
              onChange={(event) =>
                setChannel(event.target.value as AcceptanceChannel)
              }
            >
              {acceptanceChannels.map((value) => (
                <option key={value} value={value}>
                  {acceptanceChannelLabels[value]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Zugesagt am
            <input
              type="date"
              required
              max={today}
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>
        </fieldset>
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
            disabled={busy}
          >
            Als angenommen speichern
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
