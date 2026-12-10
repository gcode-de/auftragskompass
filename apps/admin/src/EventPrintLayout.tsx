import { useEffect, useState } from 'react';

// PRINT-01: whether this booking includes an individual print layout, and
// why. "Automatisch" follows the newest finalized offer, order confirmation
// or invoice; "Ja" and "Nein" decide by hand.
type Mode = 'auto' | 'yes' | 'no';
export type PrintLayoutState = {
  mode: Mode;
  included: boolean;
  source: {
    documentId: string;
    kind: 'offer' | 'order_confirmation' | 'invoice';
    number: string;
    products: string[];
  } | null;
};
const kindLabels = {
  offer: 'Angebot',
  order_confirmation: 'Auftragsbestätigung',
  invoice: 'Rechnung',
} as const;

export function printLayoutReason(state: PrintLayoutState): string {
  if (state.mode === 'yes') return 'Ja, von Hand festgelegt.';
  if (state.mode === 'no') return 'Nein, von Hand festgelegt.';
  if (!state.source)
    return 'Noch offen: Es gibt kein festgeschriebenes Angebot, keine Auftragsbestätigung und keine Rechnung.';
  const document = kindLabels[state.source.kind] + ' ' + state.source.number;
  return state.included
    ? `Ja, laut ${document}: ${state.source.products.join(', ')}.`
    : `Nein, laut ${document}.`;
}

export function EventPrintLayout({
  eventId,
  csrfToken,
  revision = 0,
}: {
  eventId: string;
  csrfToken: string;
  revision?: number | undefined;
}) {
  const [state, setState] = useState<PrintLayoutState | null>(null),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  useEffect(() => {
    let current = true;
    void fetch('/api/v1/events/' + eventId + '/print-layout')
      .then(async (response) => {
        if (!response.ok) throw new Error('load');
        const result = (await response.json()) as PrintLayoutState;
        if (current && typeof result.included === 'boolean') setState(result);
      })
      .catch(() => current && setMessage('Drucklayout nicht geladen.'));
    return () => {
      current = false;
    };
  }, [eventId, revision]);
  async function choose(mode: Mode) {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(
        '/api/v1/events/' + eventId + '/print-layout',
        {
          method: 'PUT',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify({ mode }),
        },
      );
      if (!response.ok) throw new Error('save');
      setState((await response.json()) as PrintLayoutState);
      setMessage('Gespeichert.');
    } catch {
      setMessage('Nicht gespeichert. Bitte erneut versuchen.');
    } finally {
      setBusy(false);
    }
  }
  if (!state && !message) return null;
  return (
    <section
      className="event-aside-print"
      aria-labelledby="event-print-heading"
    >
      <h4 id="event-print-heading">Drucklayout</h4>
      {state && (
        <>
          <p className="print-layout-reason">{printLayoutReason(state)}</p>
          <label>
            Festlegung
            <select
              value={state.mode}
              disabled={busy}
              onChange={(event) => void choose(event.target.value as Mode)}
            >
              <option value="auto">Automatisch aus Dokumenten</option>
              <option value="yes">Ja, mit Drucklayout</option>
              <option value="no">Nein, ohne Drucklayout</option>
            </select>
          </label>
        </>
      )}
      <p role="status" className="print-layout-message">
        {message}
      </p>
    </section>
  );
}
