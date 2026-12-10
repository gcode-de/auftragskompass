import { useEffect, useRef, useState } from 'react';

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
        <p role="status">{message}</p>
      </section>
    ) : null;
  const { link } = view;
  const until = link
    ? new Intl.DateTimeFormat('de-DE', {
        dateStyle: 'medium',
        timeZone,
      }).format(new Date(link.expiresAt))
    : '';
  return (
    <section
      className="event-aside-portal"
      aria-labelledby="event-portal-heading"
    >
      <h4 id="event-portal-heading">Kundenportal</h4>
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
          <div className="portal-actions">
            <button
              type="button"
              className="secondary-action"
              onClick={() => void copy(link.url)}
            >
              Link kopieren
            </button>
            <a href={link.url} target="_blank" rel="noopener noreferrer">
              Öffnen
            </a>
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
