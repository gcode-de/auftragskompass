import { useStatusNames } from './status-names.js';
import { useEffect, useId, useRef, useState } from 'react';
import { ModalDialog } from './ModalDialog.js';

// IMAP-03a: Bookitup's "Event zuweisen" - search an event by name, customer or
// place and place the incoming mail there. A known sender starts the search.
export type Found = {
  id: string;
  name: string;
  status: string;
  stateId?: string | null;
  eventDate: string | null;
  locationName: string | null;
  contactName: string | null;
};
const shown = 20;

export function eventChoiceText(
  event: Pick<Found, 'eventDate' | 'status' | 'stateId'>,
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
  onAssign: (event: Found | null) => void;
  onClose: () => void;
}) {
  const statusName = useStatusNames();
  const titleId = useId();
  const [query, setQuery] = useState(initialQuery);
  const [found, setFound] = useState<Found[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [total, setTotal] = useState(0);
  const sequence = useRef(0);
  useEffect(() => {
    const term = query.trim();
    const current = ++sequence.current;
    setFound(null);
    setFailed(false);
    if (term.length < 2) {
      setFound(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          '/api/v1/mail/event-choices?' + new URLSearchParams({ q: term }),
        );
        if (!response.ok) throw Error('search');
        const body = (await response.json()) as {
          events: Found[];
          total: number;
        };
        if (current === sequence.current) {
          setFailed(false);
          setFound(body.events);
          setTotal(body.total);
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
        {found && total > shown && (
          <p className="field-hint">
            {shown} von {total} Treffern. Bitte die Suche eingrenzen.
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
                onClick={() => onAssign(event)}
              >
                <strong>{event.name}</strong>
                <span>{eventChoiceText(event, statusName)}</span>
                <span>Ort: {event.locationName || 'nicht angegeben'}</span>
                <span>Kontakt: {event.contactName || 'nicht angegeben'}</span>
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

export function EventAssignSuggestions({
  query,
  suggestedId,
  busy,
  onAssign,
}: {
  query: string;
  suggestedId: string;
  busy: boolean;
  onAssign: (event: Found) => void;
}) {
  const statusName = useStatusNames();
  const [choices, setChoices] = useState<Found[]>([]);
  useEffect(() => {
    let active = true;
    setChoices([]);
    if (query.trim().length < 2)
      return () => {
        active = false;
      };
    void fetch(
      '/api/v1/mail/event-choices?' +
        new URLSearchParams({ q: query.trim(), suggestedId }),
    )
      .then(async (response) => {
        if (!response.ok) return;
        const body = (await response.json()) as { events: Found[] };
        if (active) {
          const suggested = body.events.find(
            (event) => event.id === suggestedId,
          );
          if (suggested)
            setChoices(
              [
                suggested,
                ...body.events.filter((event) => event.id !== suggestedId),
              ].slice(0, 2),
            );
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [query, suggestedId]);
  if (!choices.length) return null;
  return (
    <section className="mail-assign-suggestion" aria-label="Eventvorschläge">
      <p>Event auswählen</p>
      <ul className="event-assign-results">
        {choices.map((event) => (
          <li key={event.id}>
            <button
              type="button"
              className="event-assign-choice inline-event-choice"
              disabled={busy}
              onClick={() => onAssign(event)}
            >
              <strong>{event.name}</strong>
              <span className="event-choice-date">
                {eventChoiceText(event, statusName)}
              </span>
              <span className="event-choice-location">
                Ort: {event.locationName || 'nicht angegeben'}
              </span>
              <span>Kontakt: {event.contactName || 'nicht angegeben'}</span>
              <span className="event-choice-action">Zuweisen</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
