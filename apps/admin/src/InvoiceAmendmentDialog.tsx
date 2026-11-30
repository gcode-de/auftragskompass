import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ModalDialog } from './ModalDialog.js';

type Amendment = { revision: number; createdAt: string };
type AmendmentRequest = Record<string, string>;

function isAmendment(value: Amendment) {
  return (
    Number.isInteger(value?.revision) &&
    value.revision > 0 &&
    Number.isFinite(Date.parse(value.createdAt))
  );
}

export function InvoiceAmendmentDialog({
  invoiceId,
  number,
  csrfToken,
  timeZone,
  onDismiss,
}: {
  invoiceId: string;
  number: string;
  csrfToken: string;
  timeZone: string;
  onDismiss: () => void;
}) {
  const path = '/api/v1/documents/' + invoiceId + '/amendments';
  const [history, setHistory] = useState<Amendment[]>([]);
  const [message, setMessage] = useState('');
  const [historyError, setHistoryError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState<AmendmentRequest | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const saving = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(path, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('amendment-history');
        const list = (await response.json()) as Amendment[];
        if (!Array.isArray(list) || !list.every(isAmendment))
          throw new Error('amendment-history');
        // A save can finish before the initial history request.
        if (!controller.signal.aborted)
          setHistory((current) => [
            ...current,
            ...list.filter(
              (row) =>
                !current.some((entry) => entry.revision === row.revision),
            ),
          ]);
      })
      .catch(() => {
        if (!controller.signal.aborted) setHistoryError(true);
      });
    return () => controller.abort();
  }, [path]);

  async function save(payload: AmendmentRequest) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setRetry(null);
    setMessage('');
    try {
      const response = await fetch(path, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify(payload),
      });
      if (
        response.status >= 500 ||
        response.status === 408 ||
        response.status === 429
      )
        throw new Error('amendment-unconfirmed');
      if (!response.ok) {
        setMessage(
          response.status === 422
            ? 'Bitte mindestens eine Rechnungsangabe ergänzen und das Leistungsdatum prüfen.'
            : 'Die Berichtigung konnte nicht gespeichert werden. Bitte Angaben und Anmeldung prüfen.',
        );
        return;
      }
      const amendment = (await response.json()) as Amendment;
      if (!isAmendment(amendment)) throw new Error('amendment-unconfirmed');
      setHistory((current) => [
        amendment,
        ...current.filter((entry) => entry.revision !== amendment.revision),
      ]);
      form.current?.reset();
      setMessage('Berichtigung erstellt.');
    } catch {
      setRetry(payload);
      setMessage(
        'Die Speicherung ist noch nicht bestätigt. Du kannst denselben Auftrag prüfen.',
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload: AmendmentRequest = { requestId: crypto.randomUUID() };
    new FormData(event.currentTarget).forEach((value, key) => {
      payload[key] = String(value);
    });
    void save(payload);
  }

  return (
    <ModalDialog
      className="form-dialog offer-create-dialog"
      aria-labelledby="invoice-amendment-heading"
      aria-describedby="invoice-amendment-description"
      busy={busy}
      onDismiss={onDismiss}
    >
      <h3 id="invoice-amendment-heading">Rechnungsangaben bearbeiten</h3>
      <p>Rechnung {number}</p>
      <p id="invoice-amendment-description">
        Trage die Angaben ein, die du berichtigen möchtest. Beim Speichern
        entsteht ein verknüpftes Berichtigungs-PDF. Das Original-PDF bleibt
        erhalten. Betragsänderungen sind über „Korrigieren“ möglich.
      </p>
      <form ref={form} onSubmit={submit}>
        <fieldset disabled={busy || Boolean(retry)}>
          <label>
            Rechnungsempfänger und Anschrift
            <textarea name="recipient" rows={3} maxLength={500} />
          </label>
          <label>
            Leistungsdatum
            <input name="serviceDate" type="date" />
          </label>
          <label>
            Bankverbindung
            <textarea name="bankAccount" rows={3} maxLength={198} />
          </label>
          <label>
            Betreff
            <input name="subject" maxLength={200} />
          </label>
          <label>
            Rechnungstext
            <textarea name="invoiceText" rows={3} maxLength={2000} />
          </label>
        </fieldset>
        {message && <p role="status">{message}</p>}
        {historyError && (
          <p role="alert">
            Bisherige Berichtigungen konnten nicht geladen werden.
          </p>
        )}
        {history.length > 0 && (
          <ul>
            {history.map(({ revision, createdAt }) => (
              <li key={revision}>
                <a
                  href={path + '/' + revision + '/pdf'}
                  target="_blank"
                  rel="noreferrer"
                >
                  Berichtigung {revision} als PDF öffnen
                </a>
                {' · '}
                <time dateTime={createdAt}>
                  {new Intl.DateTimeFormat('de-DE', {
                    dateStyle: 'short',
                    timeZone,
                  }).format(new Date(createdAt))}
                </time>
              </li>
            ))}
          </ul>
        )}
        <div className="form-dialog-footer">
          <button
            type="button"
            className="secondary-action"
            onClick={onDismiss}
            disabled={busy}
          >
            {history.length ? 'Schließen' : 'Abbrechen'}
          </button>
          {retry ? (
            <button
              type="button"
              className="primary-action"
              onClick={() => void save(retry)}
            >
              Speicherung prüfen
            </button>
          ) : (
            <button type="submit" className="primary-action" disabled={busy}>
              Berichtigung erstellen
            </button>
          )}
        </div>
      </form>
    </ModalDialog>
  );
}
