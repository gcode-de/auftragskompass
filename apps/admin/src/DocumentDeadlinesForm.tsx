import { SaveButton } from './SaveButton.js';
import { useEffect, useRef, useState } from 'react';
import { registerUnsavedChanges } from './unsaved-changes.js';
import { StatusLine } from './StatusLine.js';

// FR-01: Bookitup's "Fristen" below the document templates - one offer
// validity and one invoice payment term for every new document, instead of a
// validity per template. A single draft can still deviate in its editor.
type Deadlines = {
  offerValidityDays: number;
  invoicePaymentTermDays: number | null;
  version: number;
};

function isDays(value: unknown) {
  return (
    Number.isInteger(value) &&
    (value as number) >= 0 &&
    (value as number) <= 365
  );
}
function isDeadlines(value: unknown): value is Deadlines {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return (
    isDays(row.offerValidityDays) &&
    (row.invoicePaymentTermDays === null ||
      isDays(row.invoicePaymentTermDays)) &&
    Number.isSafeInteger(row.version) &&
    (row.version as number) >= 0
  );
}
function daysOf(text: string): number | null {
  const value = text.trim();
  return /^\d{1,3}$/.test(value) && Number(value) <= 365 ? Number(value) : null;
}

export function DocumentDeadlinesForm({ csrfToken }: { csrfToken: string }) {
  const [row, setRow] = useState<Deadlines | null>(null),
    [failed, setFailed] = useState(false),
    [validity, setValidity] = useState(''),
    [paymentTerm, setPaymentTerm] = useState(''),
    [busy, setBusy] = useState(false),
    [stale, setStale] = useState(false),
    [message, setMessage] = useState(''),
    [error, setError] = useState('');
  const dirty = useRef(false);
  dirty.current = Boolean(
    row &&
    (validity !== String(row.offerValidityDays) ||
      paymentTerm !== String(row.invoicePaymentTermDays ?? '')),
  );
  useEffect(() => registerUnsavedChanges(() => dirty.current), []);

  function accept(next: Deadlines) {
    setRow(next);
    setValidity(String(next.offerValidityDays));
    setPaymentTerm(String(next.invoicePaymentTermDays ?? ''));
    setStale(false);
  }
  async function load() {
    setFailed(false);
    setError('');
    try {
      const response = await fetch('/api/v1/document-deadlines');
      const result: unknown = response.ok ? await response.json() : null;
      if (!isDeadlines(result)) throw new Error('load');
      accept(result);
    } catch {
      setRow(null);
      setFailed(true);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function save() {
    if (!row || busy || stale) return;
    const offerValidityDays = daysOf(validity),
      invoicePaymentTermDays =
        paymentTerm.trim() === '' ? null : daysOf(paymentTerm);
    if (
      offerValidityDays === null ||
      (paymentTerm.trim() !== '' && invoicePaymentTermDays === null)
    ) {
      setError('Bitte ganze Tage zwischen 0 und 365 eingeben.');
      return;
    }
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const response = await fetch('/api/v1/document-deadlines', {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({
          offerValidityDays,
          invoicePaymentTermDays,
          version: row.version,
        }),
      });
      if (response.status === 409) {
        setStale(true);
        setError('Die Fristen wurden inzwischen geändert. Bitte neu laden.');
        return;
      }
      const result: unknown = response.ok ? await response.json() : null;
      if (!response.ok) {
        if (response.status >= 500) setStale(true);
        setError(
          response.status >= 500
            ? 'Der Speicherstand ist unklar. Bitte neu laden.'
            : 'Speichern abgelehnt. Eingaben und Berechtigung prüfen.',
        );
        return;
      }
      if (!isDeadlines(result) || result.version !== row.version + 1) {
        setStale(true);
        setError('Die Speicherantwort war unvollständig. Bitte neu laden.');
        return;
      }
      accept(result);
      setMessage(
        'Fristen gespeichert. Sie gelten für neue Angebote und Rechnungen.',
      );
    } catch {
      setStale(true);
      setError('Der Speicherstand ist unklar. Bitte neu laden.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      id="document-deadlines"
      aria-labelledby="document-deadlines-title"
      className="document-deadlines"
    >
      <h3 id="document-deadlines-title" tabIndex={-1}>
        Fristen
      </h3>
      {message && <StatusLine message={message} />}
      {error && <p role="alert">{error}</p>}
      {failed ? (
        <button
          type="button"
          className="secondary-action"
          onClick={() => void load()}
        >
          Fristen erneut laden
        </button>
      ) : !row ? (
        <p role="status">Fristen werden geladen …</p>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <fieldset disabled={busy || stale}>
            <label>
              Gültigkeit eines Angebots (in Tagen)
              <input
                inputMode="numeric"
                maxLength={3}
                required
                aria-describedby="document-deadlines-validity-hint"
                value={validity}
                onChange={(event) => {
                  setValidity(event.target.value);
                  setMessage('');
                  setError('');
                }}
              />
            </label>
            <small
              id="document-deadlines-validity-hint"
              className="document-hint hint-focus"
            >
              0 = ohne Gültigkeit; neue Angebote nennen dann kein „Gültig bis“.
            </small>
            <label>
              Fälligkeit einer Rechnung (in Tagen)
              <input
                inputMode="numeric"
                maxLength={3}
                aria-describedby="document-deadlines-term-hint"
                value={paymentTerm}
                onChange={(event) => {
                  setPaymentTerm(event.target.value);
                  setMessage('');
                  setError('');
                }}
              />
            </label>
            <small
              id="document-deadlines-term-hint"
              className="document-hint hint-focus"
            >
              Leer = ohne Zahlungsziel. Gilt für neue Rechnungen und
              Anzahlungsrechnungen; bestehende Belege bleiben unverändert.
            </small>
            <div className="document-layout-actions">
              <SaveButton
                busy={busy}
                saved={message.startsWith('Fristen gespeichert.')}
                className="primary-action"
                disabled={!dirty.current}
              >
                Fristen speichern
              </SaveButton>
            </div>
          </fieldset>
        </form>
      )}
      {stale && (
        <button
          type="button"
          className="secondary-action"
          onClick={() => {
            setRow(null);
            void load();
          }}
        >
          Neu laden
        </button>
      )}
    </section>
  );
}
