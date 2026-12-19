import { useEffect, useId, useRef, useState } from 'react';
import { useAutoRefresh } from './auto-refresh.js';
import {
  OriginalInquiryContents,
  type OriginalInquiry,
} from './WebsiteInquiry.js';
import { StatusLine } from './StatusLine.js';
type Item = { id: string; original: OriginalInquiry; eventId?: string | null };
type Page = { items: Item[]; total: number; offset: number; limit: number };
export function WebsiteInbox({
  csrfToken,
  timeZone,
  mailbox = false,
  revision = 0,
  onImported,
}: {
  csrfToken: string;
  timeZone?: string | undefined;
  mailbox?: boolean;
  // MAIL-UI-03: the mailbox's refresh reloads this block too.
  revision?: number;
  onImported: () => Promise<void>;
}) {
  const sequence = useRef(0);
  const readerId = useId();
  const [wide, setWide] = useState(false),
    [selectedId, setSelectedId] = useState<string | null>(null);
  const [page, setPage] = useState<Page | null>(null),
    [loading, setLoading] = useState(false),
    [failed, setFailed] = useState(false),
    [message, setMessage] = useState('');
  async function load(offset = 0) {
    const current = ++sequence.current;
    setLoading(true);
    setFailed(false);
    try {
      const response = await fetch(
        '/api/v1/website-inquiries?offset=' +
          offset +
          (mailbox ? '&view=mail' : ''),
      );
      if (!response.ok) throw new Error();
      const value = (await response.json()) as Page;
      if (current === sequence.current) {
        setPage(value);
        setSelectedId((id) =>
          value.items.some((item) => item.id === id) ? id : null,
        );
      }
    } catch {
      if (current === sequence.current) setFailed(true);
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }
  // The diagnosis section is its own settings surface and reads on mount. Later
  // returns re-read once; late answers of an older read are discarded by the
  // sequence guard below.
  useEffect(() => {
    void load();
  }, [revision]);
  useEffect(() => {
    if (!mailbox || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(min-width: 901px)');
    const update = () => setWide(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [mailbox]);
  useAutoRefresh(
    () => void load(),
    () => loading,
  );
  useEffect(() => {
    return () => {
      ++sequence.current;
    };
  }, []);
  const selectedItem = page?.items.find((item) => item.id === selectedId);
  // MAIL-UI-04: in the mailbox the inquiries are their own folder
  // "Anfragen", listed open (before: one closed line above the mails).
  if (mailbox) {
    if (failed)
      return (
        <p role="alert" className="website-inbox-mail">
          Website-Anfragen konnten nicht geladen werden.
        </p>
      );
    if (!page)
      return loading ? <p role="status">Anfragen werden geladen …</p> : null;
    if (page.total === 0) return <p>Keine Website-Anfragen.</p>;
    return (
      <div className="website-inbox-mail" data-split={wide || undefined}>
        <ul>
          {page.items.map((item) => (
            <li key={item.id}>
              <details
                className="website-inquiry"
                open={selectedId === item.id}
              >
                <summary
                  aria-controls={wide ? readerId : undefined}
                  onClick={(event) => {
                    event.preventDefault();
                    setSelectedId((current) =>
                      current === item.id ? null : item.id,
                    );
                  }}
                >
                  <strong>
                    {item.original.fields
                      .slice(0, 2)
                      .map((field) => field.value.trim())
                      .filter(Boolean)
                      .join(' ') || 'Website-Anfrage'}
                  </strong>
                  <time dateTime={item.original.receivedAt}>
                    {new Intl.DateTimeFormat('de-DE', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                      timeZone,
                    }).format(new Date(item.original.receivedAt))}
                  </time>
                </summary>
                {!wide && (
                  <OriginalInquiryContents
                    original={item.original}
                    timeZone={timeZone}
                  />
                )}
              </details>
              {item.eventId && <a href={'#event-' + item.eventId}>Zum Event</a>}
            </li>
          ))}
        </ul>
        {wide && (
          <aside
            key={selectedId}
            id={readerId}
            className="website-inbox-reader"
            aria-label="Originalanfrage"
            tabIndex={0}
          >
            <h3>Originalanfrage</h3>
            {selectedItem ? (
              <OriginalInquiryContents
                original={selectedItem.original}
                timeZone={timeZone}
              />
            ) : (
              <p>Wähle eine Anfrage aus, um die Originalangaben zu lesen.</p>
            )}
          </aside>
        )}
        {page.total > page.limit && (
          <div className="form-actions">
            <button
              type="button"
              className="tertiary-action"
              disabled={loading || page.offset === 0}
              onClick={() => void load(Math.max(0, page.offset - page.limit))}
            >
              Neuere Anfragen
            </button>
            <button
              type="button"
              className="tertiary-action"
              disabled={loading || page.offset + page.limit >= page.total}
              onClick={() => void load(page.offset + page.limit)}
            >
              Ältere Anfragen
            </button>
          </div>
        )}
      </div>
    );
  }
  return (
    <section
      id="website-inbox"
      className="website-inbox"
      aria-label="Website-Eingänge (Diagnose)"
    >
      <h2>Website-Eingänge (Diagnose)</h2>
      <p>
        Technische Diagnose: Hier stehen nur Eingänge, deren automatische
        Übernahme als Option noch aussteht – etwa nach einem vorübergehenden
        Zustell- oder Verarbeitungsfehler. Normale Eingänge werden ohne Klick
        zur Option und erscheinen in der Eventliste. Die manuelle Übernahme
        erzeugt eine Option und keine feste Buchung; ohne passenden Kontakt
        bleibt der Vorgang bewusst ohne Kontaktzuordnung. Ein Rückstand ist ein
        Betriebszustand, kein Pflichtschritt vor der Eventanlage.
      </p>
      <button
        type="button"
        className="tertiary-action"
        disabled={loading}
        onClick={() => void load()}
      >
        Website-Eingänge aktualisieren
      </button>
      {message && <StatusLine message={message} />}
      {loading && <p role="status">Website-Eingänge werden geladen …</p>}
      {failed && (
        <p role="alert">
          Website-Eingänge konnten nicht geladen werden. Bitte Anmeldung und
          Verbindung prüfen und erneut aktualisieren.
        </p>
      )}
      {page && (
        <>
          {page.total === 0 ? (
            <p>
              Keine offenen Ausnahmen. Neue Website-Eingänge werden automatisch
              als Option angelegt.
            </p>
          ) : (
            <>
              <p>
                {page.total}{' '}
                {page.total === 1
                  ? 'Eingang nicht automatisch angelegt'
                  : 'Eingänge nicht automatisch angelegt'}{' '}
                · angezeigt {page.offset + 1}–
                {Math.min(page.offset + page.items.length, page.total)}
              </p>
              <ul>
                {page.items.map((item) => (
                  <li key={item.id}>
                    {item.eventId !== undefined ? (
                      <details className="website-inquiry">
                        <summary>
                          {item.original.fields
                            .slice(0, 2)
                            .map((field) => field.value)
                            .join(' ')}
                        </summary>
                        {item.eventId && (
                          <a href={'#event-' + item.eventId}>Zum Event</a>
                        )}
                        <OriginalInquiryContents
                          original={item.original}
                          timeZone={timeZone}
                        />
                      </details>
                    ) : (
                      <InboxEntry
                        item={item}
                        csrfToken={csrfToken}
                        timeZone={timeZone}
                        onSuccess={(contactId) => {
                          setMessage(
                            contactId === null
                              ? 'Als Option übernommen. Kontakt noch offen – du kannst ihn später am Event zuordnen. Du findest den Vorgang in der Eventliste.'
                              : 'Als Option übernommen. Du findest den Vorgang in der Eventliste.',
                          );
                          setPage((current) =>
                            current
                              ? {
                                  ...current,
                                  total: current.total - 1,
                                  items: current.items.filter(
                                    (row) => row.id !== item.id,
                                  ),
                                }
                              : current,
                          );
                          void load();
                          void onImported().catch(() =>
                            setMessage(
                              contactId === null
                                ? 'Als Option übernommen. Kontakt noch offen. Die Eventliste konnte nicht neu geladen werden; sie wird bei der nächsten Rückkehr aktualisiert.'
                                : 'Als Option übernommen. Die Eventliste konnte nicht neu geladen werden; sie wird bei der nächsten Rückkehr aktualisiert.',
                            ),
                          );
                        }}
                      />
                    )}
                  </li>
                ))}
              </ul>
              <div className="form-actions">
                <button
                  type="button"
                  className="tertiary-action"
                  disabled={loading || page.offset === 0}
                  onClick={() =>
                    void load(Math.max(0, page.offset - page.limit))
                  }
                >
                  Vorherige Eingänge
                </button>
                <button
                  type="button"
                  className="tertiary-action"
                  disabled={loading || page.offset + page.limit >= page.total}
                  onClick={() => void load(page.offset + page.limit)}
                >
                  Weitere Eingänge
                </button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
function InboxEntry({
  item,
  csrfToken,
  timeZone,
  onSuccess,
}: {
  item: Item;
  csrfToken: string;
  timeZone?: string | undefined;
  onSuccess: (contactId: string | null) => void;
}) {
  // The country is the operator's decision; the inbox never guesses one. It is
  // only needed when the recovery creates a new contact.
  const id = useId(),
    [country, setCountry] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function submit() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(
        '/api/v1/website-inquiries/' + item.id + '/import',
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify(
            country.trim()
              ? { newContactCountry: country.trim().toUpperCase() }
              : {},
          ),
        },
      );
      if (!response.ok) {
        const body = (await response.json()) as { error?: string };
        setError(
          body.error === 'contact_review'
            ? 'Kontaktzuordnung bitte prüfen oder das Land für einen neuen Kontakt angeben. Es wurde nichts angelegt; der Eingang bleibt gespeichert.'
            : 'Übernahme fehlgeschlagen. Bitte Anmeldung und Verbindung prüfen und erneut versuchen.',
        );
        return;
      }
      const result = (await response.json()) as {
        status?: string;
        contactId?: string | null;
      };
      if (!['created', 'duplicate'].includes(result.status ?? ''))
        throw new Error();
      onSuccess(result.contactId ?? null);
    } catch {
      setError(
        'Übernahme fehlgeschlagen. Bitte Anmeldung und Verbindung prüfen und erneut versuchen.',
      );
    } finally {
      setBusy(false);
    }
  }
  const fields = item.original.fields;
  return (
    <details className="website-inquiry">
      <summary>
        {fields[0]!.value} {fields[1]!.value} · {fields[3]!.value}
      </summary>
      <p>
        Originalangaben beim Absenden. Noch nicht übernommen – ein bestehender
        Kontakt wird wiederverwendet und nicht überschrieben. Ohne passenden
        Kontakt bleibt die Option ohne Kontaktzuordnung und kann später am Event
        ergänzt werden.
      </p>
      <OriginalInquiryContents original={item.original} timeZone={timeZone} />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label htmlFor={id}>
          Land für einen neuen Kontakt (2-Buchstaben-Code)
        </label>
        <input
          id={id}
          value={country}
          maxLength={2}
          pattern="[A-Za-z]{2}"
          autoComplete="off"
          aria-describedby={id + '-hint'}
          disabled={busy}
          onChange={(event) => setCountry(event.target.value)}
        />
        <p id={id + '-hint'}>
          Nur für einen neu anzulegenden Kontakt. Ein bestehender Kontakt wird
          wiederverwendet, ohne das Land zu ändern.
        </p>
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="primary-action" disabled={busy}>
          {busy ? 'Wird übernommen …' : 'Als Option übernehmen'}
        </button>
      </form>
    </details>
  );
}
