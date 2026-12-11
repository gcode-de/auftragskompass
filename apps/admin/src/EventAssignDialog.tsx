import { useStatusNames } from './status-names.js';
import { useEffect, useId, useRef, useState } from 'react';
import { ModalDialog } from './ModalDialog.js';

// IMAP-03a: Bookitup's "Event zuweisen" - search an event by name, customer or
// place and place the incoming mail there. A known sender starts the search.
type Found = {
  id: string;
  name: string;
  status: string;
  stateId?: string | null;
  eventDate: string | null;
};
const shown = 20;

export function eventChoiceText(
  event: Found,
  statusName: (status: string, stateId?: string | null) => string,
) {
  const date = event.eventDate
    ? new Date(event.eventDate + 'T12:00:00Z').toLocaleDateString('de-DE', {
        dateStyle: 'medium',
        timeZone: 'UTC',
      })
    : 'ohne Datum';
  return `${date} · ${statusName(event.status, event.stateId)}`;
}

export function EventAssignDialog({
  initialQuery,
  assigned,
  busy,
  error,
  onAssign,
  onClose,
}: {
  initialQuery: string;
  assigned: boolean;
  busy: boolean;
  error: string;
  onAssign: (eventId: string | null) => void;
  onClose: () => void;
}) {
  const statusName = useStatusNames();
  const titleId = useId();
  const [query, setQuery] = useState(initialQuery);
  const [found, setFound] = useState<Found[] | null>(null);
  const [failed, setFailed] = useState(false);
  const sequence = useRef(0);
  useEffect(() => {
    const term = query.trim();
    const current = ++sequence.current;
    if (term.length < 2) {
      setFound(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          '/api/v1/events?' + new URLSearchParams({ q: term }),
        );
        if (!response.ok) throw Error('search');
        const body = (await response.json()) as { events: Found[] };
        if (current === sequence.current) {
          setFailed(false);
          setFound(body.events);
        }
      } catch {
        if (current === sequence.current) setFailed(true);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  return (
    <ModalDialog
      className="form-dialog event-assign-dialog"
      aria-labelledby={titleId}
      aria-busy={busy}
      busy={busy}
      dismissOnBackdrop
      onDismiss={onClose}
    >
      <header className="form-dialog-header">
        <h2 id={titleId}>Event zuweisen</h2>
        <button
          type="button"
          className="tertiary-action form-dialog-close"
          aria-label="Dialog schließen"
          title="Dialog schließen"
          disabled={busy}
          onClick={onClose}
        >
          <span aria-hidden="true">×</span>
        </button>
      </header>
      <label>
        Event suchen
        <input
          type="search"
          value={query}
          maxLength={200}
          disabled={busy}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <p className="field-hint">Name, Kunde, E-Mail-Adresse oder Ort.</p>
      {error && <p role="alert">{error}</p>}
      {failed && (
        <p role="alert">
          Die Suche ist gerade nicht möglich. Bitte erneut versuchen.
        </p>
      )}
      <div aria-live="polite">
        {found && !found.length && <p>Kein passendes Event gefunden.</p>}
        {found && found.length > shown && (
          <p className="field-hint">
            {shown} von {found.length} Treffern. Bitte die Suche eingrenzen.
          </p>
        )}
      </div>
      {found && found.length > 0 && (
        <ul className="event-assign-results">
          {found.slice(0, shown).map((event) => (
            <li key={event.id}>
              <button
                type="button"
                className="event-assign-choice"
                disabled={busy}
                onClick={() => onAssign(event.id)}
              >
                <strong>{event.name}</strong>
                <span>{eventChoiceText(event, statusName)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {assigned && (
        <div className="form-actions">
          <button
            type="button"
            className="tertiary-action"
            disabled={busy}
            onClick={() => onAssign(null)}
          >
            Zuordnung lösen
          </button>
        </div>
      )}
    </ModalDialog>
  );
}
