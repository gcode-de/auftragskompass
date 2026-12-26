import { useEffect, useId, useState, type FormEvent } from 'react';
import { plainDate } from './event-document-format.js';
import {
  paymentMethodLabels,
  type PaymentRow,
} from './event-documents-support.js';
import { exactMinorUnits } from './FilesPanel.js';
import { ModalDialog } from './ModalDialog.js';

const refusals: Record<string, string> = {
  not_found: 'Diese Zahlung gibt es nicht mehr. Bitte die Liste neu laden.',
  invalid_note: 'Der Grund ist zu lang oder enthält unzulässige Zeichen.',
};
const money = (payment: PaymentRow) =>
  exactMinorUnits(payment.amountMinor) + ' €';

/** PAY-CANCEL-01: takes back a payment entered by mistake. The newest one is
 * chosen, because a slip is usually noticed right away. */
export function PaymentCancelDialog({
  documentId,
  name,
  csrfToken,
  paymentId = '',
  onClose,
  onDone,
}: {
  documentId: string;
  name: string;
  csrfToken: string;
  paymentId?: string;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const id = useId();
  const path = '/api/v1/documents/' + documentId + '/payments';
  const [payments, setPayments] = useState<PaymentRow[] | null>(null);
  const [chosen, setChosen] = useState(paymentId);
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void fetch(path)
      .then(async (reply) => {
        const rows: unknown = reply.ok ? await reply.json() : null;
        if (!Array.isArray(rows)) throw new Error('payments');
        if (!active) return;
        const live = (rows as PaymentRow[]).filter((row) => !row.cancelledAt);
        const latest = [...live].sort((a, b) =>
          a.recordedAt.localeCompare(b.recordedAt),
        );
        setPayments(live);
        setChosen((current) => current || (latest.at(-1)?.id ?? ''));
      })
      .catch(() => {
        if (active)
          setMessage(
            'Zahlungen konnten nicht geladen werden. Bitte erneut öffnen.',
          );
      });
    return () => {
      active = false;
    };
  }, [path]);
  const payment = payments?.find((row) => row.id === chosen);
  // Opened from one line of the list, only that line is meant.
  const shown = paymentId ? (payment ? [payment] : []) : (payments ?? []);

  async function cancel(event: FormEvent) {
    event.preventDefault();
    if (busy || !payment) return;
    setBusy(true);
    setMessage('');
    try {
      const reply = await fetch(path + '/' + payment.id + '/cancel', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify(note.trim() ? { note: note.trim() } : {}),
      });
      if (!reply.ok) {
        const body = (await reply.json().catch(() => null)) as {
          error?: string;
        } | null;
        setMessage(
          refusals[body?.error ?? ''] ??
            'Die Zahlung konnte nicht storniert werden. Bitte erneut versuchen.',
        );
        return;
      }
      onDone('Zahlung storniert: ' + name + ' · ' + money(payment));
    } catch {
      setMessage(
        'Keine Antwort vom Server. Du kannst es gefahrlos erneut versuchen.',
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
      <header className="form-dialog-header">
        <div>
          <h2 id={id}>Zahlung stornieren</h2>
          <p className="field-hint">{name}</p>
        </div>
      </header>
      <form onSubmit={(event) => void cancel(event)}>
        {!payments && !message && <p role="status">Wird geladen …</p>}
        {payments && !shown.length && <p>Es gibt keine Zahlung mehr.</p>}
        {shown.length > 0 && (
          <fieldset disabled={busy}>
            <legend className="sr-only">Zahlung</legend>
            {shown.map((row) => {
              const text =
                money(row) +
                ' vom ' +
                plainDate(row.receivedOn) +
                ' · ' +
                paymentMethodLabels[row.method];
              return shown.length === 1 ? (
                <p key={row.id} className="document-quick-result">
                  {text}
                </p>
              ) : (
                <label key={row.id} className="payment-choice">
                  <input
                    type="radio"
                    name={id + '-payment'}
                    checked={chosen === row.id}
                    onChange={() => setChosen(row.id)}
                  />
                  {text}
                </label>
              );
            })}
            <label>
              Grund (optional)
              <input
                value={note}
                maxLength={2000}
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
          </fieldset>
        )}
        {message && <p role="alert">{message}</p>}
        {payment && (
          <p className="field-hint">
            Der Betrag ist danach wieder offen. Die Zahlung bleibt als storniert
            sichtbar.
          </p>
        )}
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
            type="submit"
            className="primary-action"
            disabled={busy || !payment}
          >
            Zahlung stornieren
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
