import { useEffect, useRef, useState } from 'react';
import { StatusLine } from './StatusLine.js';

// PORTAL-01: the event's customer link. One active link per event; a new
// link replaces the old one, a blocked link stops working at once. Finalized
// documents are released one by one and appear on the customer's page once
// the worker has published the change.
type Kind =
  'offer' | 'order_confirmation' | 'deposit_invoice' | 'invoice' | 'correction';
export type PortalView = {
  link: {
    url: string;
    createdAt: string;
    expiresAt: string;
    published: boolean;
  } | null;
  documents: {
    id: string;
    kind: Kind;
    number: string;
    issuedAt: string;
    grossMinor: number;
    released: boolean;
  }[];
  /** PORTAL-02: what the customer sent, newest first. */
  uploads?: {
    id: string;
    area: 'layout' | 'other';
    fileName: string | null;
    note: string | null;
    sizeBytes: number;
    receivedAt: string;
  }[];
  /** PORTAL-03: the online booking confirmation. */
  booking?: {
    request: {
      documentId: string;
      kind: Kind;
      number: string;
      requestedAt: string;
    } | null;
    confirmation: {
      signerName: string;
      confirmedAt: string;
      kind: Kind;
      number: string;
      proofHash: string;
      bookingState: 'booked' | 'already_booked' | 'needs_review';
      bookingProblem: string | null;
      /** PORTAL-09: the customer asked for the immediate start. */
      earlyStart?: boolean;
    } | null;
    /** PORTAL-10: the customer withdrew the contract in the portal. */
    withdrawal?: { name: string; email: string; declaredAt: string } | null;
  };
};

const bookable: Kind[] = ['offer', 'order_confirmation', 'invoice'];
const problems: Record<string, string> = {
  document_changed: 'Das angebotene Dokument wurde inzwischen geändert.',
  resource_conflict: 'Eine Ressource ist zu dieser Zeit schon belegt.',
  unit_unavailable: 'Eine Ressource ist nicht verfügbar.',
  import_review_required: 'Ein Import wartet noch auf Prüfung.',
  reservations_need_review: 'Die Reservierungen müssen geprüft werden.',
};

const fileSize = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(bytes / 1024 / 1024)} MB`;

const kindLabels: Record<Kind, string> = {
  offer: 'Angebot',
  order_confirmation: 'Auftragsbestätigung',
  deposit_invoice: 'Anzahlungsrechnung',
  invoice: 'Rechnung',
  correction: 'Rechnungskorrektur',
};
const money = new Intl.NumberFormat('de-DE', {
  style: 'currency',
  currency: 'EUR',
});

export function EventPortal({
  eventId,
  csrfToken,
  timeZone,
  pollMs = 15000,
}: {
  eventId: string;
  csrfToken: string;
  timeZone: string;
  pollMs?: number | undefined;
}) {
  const [view, setView] = useState<PortalView | null>(null),
    [offer, setOffer] = useState(''),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    linkField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let current = true;
    void fetch('/api/v1/events/' + eventId + '/portal')
      .then(async (response) => {
        if (!response.ok) throw new Error('load');
        const result = (await response.json()) as PortalView;
        if (current && Array.isArray(result.documents)) setView(result);
      })
      .catch(() => current && setMessage('Kundenportal nicht geladen.'));
    return () => {
      current = false;
    };
  }, [eventId]);
  // While a change is on its way to the public page, look again now and then.
  const waiting = Boolean(view?.link && !view.link.published);
  useEffect(() => {
    if (!waiting) return;
    let current = true;
    const timer = setTimeout(() => {
      void fetch('/api/v1/events/' + eventId + '/portal')
        .then(async (response) => {
          if (!response.ok) return;
          const result = (await response.json()) as PortalView;
          if (current && Array.isArray(result.documents)) setView(result);
        })
        .catch(() => {});
    }, pollMs);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [waiting, view, eventId, pollMs]);

  async function change(
    method: 'POST' | 'DELETE' | 'PUT',
    path: string,
    done: string,
    failed: string,
    body?: unknown,
  ) {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(
        '/api/v1/events/' + eventId + '/portal' + path,
        {
          method,
          headers: {
            'x-csrf-token': csrfToken,
            ...(body === undefined
              ? {}
              : { 'content-type': 'application/json' }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        },
      );
      if (!response.ok) {
        setMessage(
          response.status === 503
            ? 'Kundenlinks sind nicht eingerichtet: Die Adresse des öffentlichen Gateways fehlt.'
            : failed,
        );
        return;
      }
      setView((await response.json()) as PortalView);
      setMessage(done);
    } catch {
      setMessage(failed);
    } finally {
      setBusy(false);
    }
  }
  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setMessage('Link kopiert.');
    } catch {
      linkField.current?.select();
      setMessage('Link markiert. Mit Strg+C bzw. ⌘C kopieren.');
    }
  }

  if (!view)
    return message ? (
      <section className="event-aside-portal" aria-label="Kundenportal">
        <h4>Kundenportal</h4>
        <StatusLine message={message} />
      </section>
    ) : null;
  const { link } = view;
  const until = link
    ? new Intl.DateTimeFormat('de-DE', {
        dateStyle: 'medium',
        timeZone,
      }).format(new Date(link.expiresAt))
    : '';
  const when = (value: string) =>
    new Intl.DateTimeFormat('de-DE', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone,
    }).format(new Date(value));
  return (
    <section
      className="event-aside-portal"
      aria-labelledby="event-portal-heading"
    >
      <h4 id="event-portal-heading">Kundenportal</h4>
      {/* DESIGN-61 (Nr. 26): the audience comes first and names the content. */}
      <p className="portal-audience">
        <strong>Für Auftraggeber</strong> · Eckdaten, freigegebene Dokumente und
        Online-Buchung
      </p>
      {link ? (
        <>
          <label className="portal-link">
            <span>Kundenlink</span>
            <input
              ref={linkField}
              readOnly
              value={link.url}
              onFocus={(event) => event.currentTarget.select()}
            />
          </label>
          {/* DESIGN-61 (Nr. 26): the preview comes before sharing, and
              copying only appears once the access is valid. */}
          <div className="portal-actions">
            <a href={link.url} target="_blank" rel="noopener noreferrer">
              Vorschau
            </a>
            {link.published && (
              <button
                type="button"
                className="secondary-action"
                onClick={() => void copy(link.url)}
              >
                Link kopieren
              </button>
            )}
          </div>
          <p className="portal-state">
            {link.published ? 'Online' : 'Wird übertragen …'} · gültig bis{' '}
            {until}
          </p>
        </>
      ) : (
        <>
          <p>
            Ein persönlicher Link ohne Login, über den Kunden die Eckdaten und
            freigegebene Dokumente sehen.
          </p>
          <button
            type="button"
            className="secondary-action"
            disabled={busy}
            onClick={() =>
              void change(
                'POST',
                '',
                'Kundenlink erstellt.',
                'Kundenlink nicht erstellt. Bitte erneut versuchen.',
              )
            }
          >
            Kundenlink erstellen
          </button>
        </>
      )}
      {view.documents.length ? (
        <fieldset className="portal-documents" disabled={busy}>
          <legend>Im Portal sichtbar</legend>
          {view.documents.map((document) => (
            <label key={document.id}>
              <input
                type="checkbox"
                checked={document.released}
                onChange={(event) =>
                  void change(
                    'PUT',
                    '/documents/' + document.id,
                    event.currentTarget.checked
                      ? kindLabels[document.kind] +
                          ' ' +
                          document.number +
                          ' freigegeben.'
                      : kindLabels[document.kind] +
                          ' ' +
                          document.number +
                          ' nicht mehr sichtbar.',
                    'Freigabe nicht gespeichert. Bitte erneut versuchen.',
                    { released: event.currentTarget.checked },
                  )
                }
              />
              <span>
                {kindLabels[document.kind]} {document.number}
                <small>{money.format(document.grossMinor / 100)}</small>
              </span>
            </label>
          ))}
        </fieldset>
      ) : (
        <p className="portal-hint">
          Festgeschriebene Dokumente lassen sich hier für den Kunden freigeben.
        </p>
      )}
      {view.booking && (
        <section
          className="portal-booking"
          aria-labelledby={'portal-booking-' + eventId}
        >
          <h5 id={'portal-booking-' + eventId}>Online-Buchung</h5>
          {view.booking.withdrawal && (
            <p className="portal-review">
              Widerrufen von {view.booking.withdrawal.name} (
              {view.booking.withdrawal.email}) am{' '}
              {when(view.booking.withdrawal.declaredAt)}. Das Event bleibt
              unverändert, bis du es änderst.
            </p>
          )}
          {view.booking.confirmation ? (
            <>
              <p>
                Bestätigt von {view.booking.confirmation.signerName} am{' '}
                {when(view.booking.confirmation.confirmedAt)} (
                {kindLabels[view.booking.confirmation.kind]}{' '}
                {view.booking.confirmation.number}).
              </p>
              <p
                className={
                  view.booking.confirmation.bookingState === 'needs_review'
                    ? 'portal-review'
                    : 'portal-hint'
                }
              >
                {view.booking.confirmation.bookingState === 'booked'
                  ? 'Das Event wurde dabei auf Gebucht gesetzt.'
                  : view.booking.confirmation.bookingState === 'already_booked'
                    ? 'Das Event war bereits gebucht.'
                    : 'Nicht automatisch gebucht: ' +
                      (problems[
                        view.booking.confirmation.bookingProblem ?? ''
                      ] ?? 'Die Buchung war nicht möglich.') +
                      ' Bitte prüfen und von Hand buchen.'}
              </p>
              <p className="portal-hint">
                {view.booking.confirmation.earlyStart === false
                  ? 'Dem sofortigen Beginn hat der Kunde nicht zugestimmt.'
                  : 'Dem sofortigen Beginn hat der Kunde zugestimmt.'}
              </p>
              <p className="portal-hint">
                Nachweis (SHA-256):{' '}
                <code title={view.booking.confirmation.proofHash}>
                  {view.booking.confirmation.proofHash.slice(0, 16)}…
                </code>
              </p>
            </>
          ) : view.booking.request ? (
            <>
              <p>
                Wartet auf Bestätigung: {kindLabels[view.booking.request.kind]}{' '}
                {view.booking.request.number}
              </p>
              <button
                type="button"
                className="tertiary-action"
                disabled={busy}
                onClick={() =>
                  void change(
                    'DELETE',
                    '/booking',
                    'Bestätigung zurückgezogen.',
                    'Nicht zurückgezogen. Bitte erneut versuchen.',
                  )
                }
              >
                Zurückziehen
              </button>
            </>
          ) : view.documents.some((document) =>
              bookable.includes(document.kind),
            ) ? (
            <form
              className="portal-offer"
              onSubmit={(event) => {
                event.preventDefault();
                if (!offer) return;
                void change(
                  'PUT',
                  '/booking',
                  'Zur Bestätigung angeboten. Das Dokument ist im Portal sichtbar.',
                  'Nicht angeboten. Bitte erneut versuchen.',
                  { documentId: offer },
                );
              }}
            >
              <label>
                Zur Bestätigung anbieten
                <select
                  value={offer}
                  disabled={busy}
                  onChange={(event) => setOffer(event.target.value)}
                >
                  <option value="">Dokument wählen</option>
                  {view.documents
                    .filter((document) => bookable.includes(document.kind))
                    .map((document) => (
                      <option key={document.id} value={document.id}>
                        {kindLabels[document.kind]} {document.number}
                      </option>
                    ))}
                </select>
              </label>
              <button className="secondary-action" disabled={busy || !offer}>
                Anbieten
              </button>
            </form>
          ) : (
            <p className="portal-hint">
              Ein festgeschriebenes Angebot, eine Auftragsbestätigung oder eine
              Rechnung lässt sich hier online bestätigen.
            </p>
          )}
        </section>
      )}
      {view.uploads?.length ? (
        <section
          className="portal-uploads"
          aria-labelledby={'portal-uploads-' + eventId}
        >
          <h5 id={'portal-uploads-' + eventId}>Vom Kunden gesendet</h5>
          <ul>
            {view.uploads.map((upload) => (
              <li key={upload.id}>
                {/* Download only: customer files are not virus scanned
                    and never open inline. */}
                {upload.fileName ? (
                  <a
                    href={
                      '/api/v1/events/' +
                      eventId +
                      '/portal/uploads/' +
                      upload.id +
                      '/file'
                    }
                    download
                  >
                    {upload.fileName}
                  </a>
                ) : (
                  <span>Nachricht zum Drucklayout</span>
                )}
                <small>
                  {upload.area === 'layout' ? 'Drucklayout · ' : ''}
                  {upload.fileName ? fileSize(upload.sizeBytes) + ' · ' : ''}
                  {new Intl.DateTimeFormat('de-DE', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                    timeZone,
                  }).format(new Date(upload.receivedAt))}
                </small>
                {upload.note && <p className="portal-note">{upload.note}</p>}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {link && (
        <details className="portal-manage">
          <summary>Link erneuern oder sperren</summary>
          <p>
            Ein neuer Link ersetzt den bisherigen; der alte funktioniert dann
            nicht mehr.
          </p>
          <div className="portal-actions">
            <button
              type="button"
              className="secondary-action"
              disabled={busy}
              onClick={() =>
                void change(
                  'POST',
                  '',
                  'Neuer Kundenlink erstellt. Der alte Link ist gesperrt.',
                  'Neuer Link nicht erstellt. Bitte erneut versuchen.',
                )
              }
            >
              Neuen Link erzeugen
            </button>
            <button
              type="button"
              className="tertiary-action danger-link"
              disabled={busy}
              onClick={() =>
                void change(
                  'DELETE',
                  '',
                  'Kundenlink gesperrt.',
                  'Link nicht gesperrt. Bitte erneut versuchen.',
                )
              }
            >
              Link sperren
            </button>
          </div>
        </details>
      )}
      <p role="status" className="portal-message">
        {message}
      </p>
    </section>
  );
}
