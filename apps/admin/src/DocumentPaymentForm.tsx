import { useRef, useState, type FormEvent } from 'react';
import { parseHundredths } from './decimal.js';
import { writePendingPayment } from './payment-pending.js';
import { PaymentCancelDialog } from './PaymentCancelDialog.js';
import { exactMinorUnits } from './FilesPanel.js';
import { plainDate } from './event-document-format.js';
import {
  paymentFailureMessage,
  paymentMethods,
  paymentMethodLabels,
  PaymentPreview,
  tenantToday,
} from './event-documents-support.js';
import type {
  DocumentRow,
  PaymentMethod,
  PaymentRow,
} from './event-documents-support.js';

// DESIGN-95 (UX-Review Nr. 47): the payment region of the document list -
// the compact payment form of exactly one finalized invoice and the two
// handlers that only this form uses. The payment state, openPayments and
// loadPayments stay with EventDocuments, because the row action and the
// parent's pending-payment restore effect also use them.
export type DocumentPaymentFormProps = {
  entry: DocumentRow;
  busy: string;
  paymentRequest: string;
  paymentDate: string;
  paymentAmount: string;
  paymentMethodValue: PaymentMethod;
  paymentNote: string;
  payments: PaymentRow[];
  paymentListState: 'idle' | 'loading' | 'ready' | 'failed';
  paymentUncertain: boolean;
  paymentReconciled: boolean;
  paymentStorageKey: string;
  csrfToken: string;
  timeZone: string;
  mutating: { current: boolean };
  setPaymentId: (id: string) => void;
  setPaymentRequest: (request: string) => void;
  setPaymentDate: (date: string) => void;
  setPaymentAmount: (amount: string) => void;
  setPaymentMethodValue: (method: PaymentMethod) => void;
  setPaymentNote: (note: string) => void;
  setPaymentUncertain: (uncertain: boolean) => void;
  setPaymentReconciled: (reconciled: boolean) => void;
  load: () => Promise<DocumentRow[]>;
  loadPayments: (id: string) => Promise<PaymentRow[] | null>;
  setMessage: (message: string) => void;
  setBusy: (busy: string) => void;
  setReloadWarning: (warning: boolean) => void;
};

export function DocumentPaymentForm({
  entry,
  busy,
  paymentRequest,
  paymentDate,
  paymentAmount,
  paymentMethodValue,
  paymentNote,
  payments,
  paymentListState,
  paymentUncertain,
  paymentReconciled,
  paymentStorageKey,
  csrfToken,
  timeZone,
  mutating,
  setPaymentId,
  setPaymentRequest,
  setPaymentDate,
  setPaymentAmount,
  setPaymentMethodValue,
  setPaymentNote,
  setPaymentUncertain,
  setPaymentReconciled,
  load,
  loadPayments,
  setMessage,
  setBusy,
  setReloadWarning,
}: DocumentPaymentFormProps) {
  // PAY-CANCEL-01: which stored payment is about to be taken back.
  const [cancelling, setCancelling] = useState('');
  const cancelTrigger = useRef<HTMLElement | null>(null);
  async function reconcilePayment(id: string) {
    if (mutating.current) return;
    mutating.current = true;
    setBusy(id);
    try {
      const rows = await loadPayments(id);
      const documents = await load();
      if (!rows || !documents.some((row) => row.id === id)) return;
      if (rows.some((row) => row.id === paymentRequest)) {
        sessionStorage.removeItem(paymentStorageKey);
        setPaymentRequest('');
        setPaymentUncertain(false);
        setPaymentReconciled(false);
        setPaymentAmount('');
        setPaymentNote('');
        setMessage('Zahlung im neu geladenen Stand gefunden.');
      } else {
        setPaymentReconciled(true);
        setPaymentUncertain(false);
        setMessage(
          'Zahlung noch nicht gefunden. Erneutes Speichern prüft denselben Vorgang.',
        );
      }
    } catch {
      setMessage('Zahlungsstand konnte nicht neu geladen werden.');
    } finally {
      mutating.current = false;
      setBusy('');
    }
  }
  async function recordPayment(
    event: FormEvent<HTMLFormElement>,
    entry: DocumentRow,
  ) {
    event.preventDefault();
    if (mutating.current || busy !== '' || paymentUncertain) return;
    let amountMinor: number;
    try {
      amountMinor = parseHundredths(paymentAmount);
    } catch {
      setMessage('Bitte einen Betrag größer als 0 eingeben.');
      return;
    }
    if (amountMinor < 1) {
      setMessage('Bitte einen Betrag größer als 0 eingeben.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate)) {
      setMessage('Bitte ein Zahlungsdatum wählen.');
      return;
    }
    let requestId: string;
    mutating.current = true;
    setBusy(entry.id);
    try {
      requestId = paymentRequest || crypto.randomUUID();
      await writePendingPayment(paymentStorageKey, csrfToken, {
        documentId: entry.id,
        requestId,
        date: paymentDate,
        amount: paymentAmount,
        method: paymentMethodValue,
        note: paymentNote,
      });
    } catch {
      mutating.current = false;
      setBusy('');
      setMessage(
        'Zahlung wurde nicht gesendet. Bitte sichere Verbindung und Browser-Speicher prüfen.',
      );
      return;
    }
    setPaymentRequest(requestId);
    setMessage('');
    try {
      const reply = await fetch('/api/v1/documents/' + entry.id + '/payments', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({
          requestId,
          receivedOn: paymentDate,
          amountMinor,
          method: paymentMethodValue,
          ...(paymentNote.trim() ? { note: paymentNote.trim() } : {}),
        }),
      });
      if (!reply.ok) {
        if (reply.status >= 500) throw new Error('uncertain');
        const result = (await reply.json()) as { error: string };
        if (
          paymentReconciled &&
          ![
            'overpaid',
            'invalid_state',
            'not_found',
            'invalid_date',
            'invalid_amount',
            'invalid_method',
            'invalid_note',
            'invalid_kind',
          ].includes(result.error)
        )
          throw new Error('uncertain');
        sessionStorage.removeItem(paymentStorageKey);
        setPaymentRequest('');
        setPaymentReconciled(false);
        setMessage(paymentFailureMessage(result.error));
        // A stale claim is re-read, so the next attempt sees the real balance.
        if (
          result.error === 'overpaid' ||
          result.error === 'invalid_state' ||
          result.error === 'not_found'
        ) {
          await loadPayments(entry.id);
          try {
            await load();
          } catch {
            setReloadWarning(true);
          }
        }
        return;
      }
      const saved = (await reply.json()) as Partial<PaymentRow> | null;
      if (
        !saved ||
        saved.id !== requestId ||
        saved.documentId !== entry.id ||
        saved.amountMinor !== amountMinor ||
        saved.receivedOn !== paymentDate ||
        saved.method !== paymentMethodValue ||
        (saved.note ?? null) !== (paymentNote.trim() || null)
      )
        throw new Error('uncertain');
      sessionStorage.removeItem(paymentStorageKey);
      setPaymentRequest('');
      setPaymentReconciled(false);
      setPaymentAmount('');
      setPaymentNote('');
      setPaymentDate(tenantToday(timeZone));
      setPaymentMethodValue('bank_transfer');
      setMessage('Zahlung erfasst.');
      await loadPayments(entry.id);
      try {
        await load();
        setReloadWarning(false);
      } catch {
        setReloadWarning(true);
      }
    } catch {
      setPaymentUncertain(true);
      setPaymentReconciled(false);
      setMessage(
        'Antwort unklar. Zahlungsstand vor einem erneuten Versuch neu laden.',
      );
    } finally {
      mutating.current = false;
      setBusy('');
    }
  }
  return (
    <>
      <form
        className="offer-draft-editor"
        aria-label="Zahlung erfassen"
        onSubmit={(event) => void recordPayment(event, entry)}
      >
        <fieldset disabled={busy !== ''}>
          <legend>Zahlung erfassen</legend>
          <p className="document-hint">
            Gespeicherte Zahlungen werden nicht geändert. Eine falsche Zahlung
            stornierst du unten in der Liste.
          </p>
          <details>
            <summary>Hinweise zur Zahlung</summary>
            <p className="document-hint">
              „Bezahlt“ entsteht ausschließlich aus erfassten Zahlungen, nie aus
              einem Ausdruck oder einer Erzeugung. Der Eingang wird manuell
              erfasst, ohne Bank- oder Kartenschnittstelle.
            </p>
          </details>
          <fieldset disabled={!!paymentRequest}>
            <div className="offer-draft-fields">
              <label>
                Zahlungsdatum
                <input
                  type="date"
                  required
                  value={paymentDate}
                  onChange={(event) => setPaymentDate(event.target.value)}
                />
              </label>
              <label>
                Betrag in €
                <input
                  inputMode="decimal"
                  required
                  value={paymentAmount}
                  onChange={(event) => setPaymentAmount(event.target.value)}
                />
              </label>
              <label>
                Zahlweg
                <select
                  value={paymentMethodValue}
                  onChange={(event) =>
                    setPaymentMethodValue(event.target.value as PaymentMethod)
                  }
                >
                  {paymentMethods.map((method) => (
                    <option key={method} value={method}>
                      {paymentMethodLabels[method]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Notiz (optional)
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={paymentNote}
                  onChange={(event) => setPaymentNote(event.target.value)}
                />
              </label>
            </div>
          </fieldset>
          <div className="document-payment-review">
            <PaymentPreview
              entry={entry}
              amount={paymentAmount}
              date={paymentDate}
              method={paymentMethodValue}
              payments={payments}
            />
            {paymentUncertain && (
              <div role="alert">
                Antwort unklar. Bitte zuerst den Zahlungsstand neu laden.
                <button
                  type="button"
                  className="secondary-action"
                  onClick={() => void reconcilePayment(entry.id)}
                >
                  Zahlungsstand neu laden
                </button>
              </div>
            )}
            {paymentReconciled && (
              <p className="document-hint">
                Ein erneuter Versuch prüft denselben Vorgang.
              </p>
            )}
            <div className="document-actions">
              <button
                className="primary-action"
                disabled={busy !== '' || paymentUncertain}
              >
                {paymentReconciled
                  ? 'Zahlung erneut speichern'
                  : 'Zahlung speichern'}
              </button>
              <button
                type="button"
                className="tertiary-action"
                disabled={
                  busy !== '' || (!!paymentRequest && !paymentReconciled)
                }
                onClick={() => {
                  setPaymentId('');
                  setPaymentRequest('');
                  setPaymentReconciled(false);
                }}
              >
                {paymentReconciled ? 'Prüfung später fortsetzen' : 'Abbrechen'}
              </button>
            </div>
          </div>
        </fieldset>
        {paymentListState === 'loading' && (
          <p role="status">Zahlungen werden geladen …</p>
        )}
        {paymentListState === 'failed' && (
          <p role="alert">
            Zahlungen konnten nicht geladen werden. Erfasste Zahlungen bleiben
            gespeichert; bitte erneut öffnen.
          </p>
        )}
        {paymentListState === 'ready' &&
          (payments.length ? (
            <ul className="document-payments" aria-label="Erfasste Zahlungen">
              {payments.map((payment) => (
                <li
                  key={payment.id}
                  data-cancelled={payment.cancelledAt ? '' : undefined}
                >
                  <span>
                    <time dateTime={payment.receivedOn}>
                      {plainDate(payment.receivedOn)}
                    </time>
                    {' · '}
                    {exactMinorUnits(payment.amountMinor) ?? '—'} €{' · '}
                    {paymentMethodLabels[payment.method]}
                    {payment.note ? ' · ' + payment.note : ''}
                  </span>
                  {payment.cancelledAt ? (
                    <small>
                      Storniert
                      {payment.cancelNote ? ': ' + payment.cancelNote : ''}
                    </small>
                  ) : (
                    <button
                      type="button"
                      className="tertiary-action"
                      disabled={busy !== '' || !!paymentRequest}
                      aria-label={
                        'Zahlung über ' +
                        exactMinorUnits(payment.amountMinor) +
                        ' € stornieren'
                      }
                      onClick={(event) => {
                        cancelTrigger.current = event.currentTarget;
                        setCancelling(payment.id);
                      }}
                    >
                      Stornieren
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p>Noch keine Zahlung erfasst.</p>
          ))}
      </form>
      {cancelling && (
        <PaymentCancelDialog
          documentId={entry.id}
          name={entry.number ?? 'Rechnung'}
          csrfToken={csrfToken}
          paymentId={cancelling}
          onClose={() => {
            setCancelling('');
            cancelTrigger.current?.focus();
          }}
          onDone={(message) => {
            setCancelling('');
            setMessage(message);
            void loadPayments(entry.id);
            load()
              .then(() => setReloadWarning(false))
              .catch(() => setReloadWarning(true));
          }}
        />
      )}
    </>
  );
}
