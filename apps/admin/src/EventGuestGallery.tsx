import { useCallback, useEffect, useRef, useState } from 'react';

// PORTAL-06b: the shareable photo link of the event. It shows only the
// photos, so customers may pass it on; the operator can copy, renew or block
// it here.
type Gallery = { url: string; createdAt: string; published: boolean };

export function EventGuestGallery({
  eventId,
  csrfToken,
}: {
  eventId: string;
  csrfToken: string;
}) {
  const [gallery, setGallery] = useState<Gallery | null | undefined>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const url = '/api/v1/events/' + eventId + '/gallery';
  const load = useCallback(async () => {
    const response = await fetch(url).catch(() => null);
    if (!response?.ok) return;
    const result = (await response.json()) as { gallery?: Gallery | null };
    setGallery(result.gallery ?? null);
  }, [url]);
  useEffect(() => {
    void load();
  }, [load]);
  async function change(method: 'POST' | 'DELETE', done: string) {
    if (
      gallery &&
      !window.confirm(
        'Der bisherige Galerie-Link funktioniert danach nicht mehr. Fortfahren?',
      )
    )
      return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(url, {
        method,
        headers: { 'x-csrf-token': csrfToken },
      });
      if (!response.ok) throw new Error('gallery');
      setGallery(
        ((await response.json()) as { gallery: Gallery | null }).gallery,
      );
      setMessage(done);
    } catch {
      setMessage('Das hat nicht geklappt. Bitte erneut versuchen.');
    } finally {
      setBusy(false);
    }
  }
  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setMessage('Link kopiert.');
    } catch {
      field.current?.select();
      setMessage('Link markiert. Mit Strg+C bzw. ⌘C kopieren.');
    }
  }
  if (gallery === undefined) return null;
  return (
    <div className="event-folder-gallery">
      {/* DESIGN-61 (Nr. 26): the audience comes first and names the content. */}
      <p className="gallery-audience">
        <strong>Für Gäste</strong> · nur die Fotos aus dem Auftragsordner
      </p>
      {gallery ? (
        <>
          <label className="gallery-link">
            <span>Galerie-Link für Gäste</span>
            <input
              ref={field}
              readOnly
              value={gallery.url}
              onFocus={(event) => event.currentTarget.select()}
            />
          </label>
          <p className="gallery-state">
            {gallery.published ? 'Online' : 'Wird übertragen …'} · zeigt nur die
            Fotos, keine Dokumente
          </p>
          <div className="gallery-actions">
            {/* DESIGN-61 (Nr. 26): the preview comes before sharing, and
                copying only appears once the access is valid. */}
            <a href={gallery.url} target="_blank" rel="noopener noreferrer">
              Vorschau
            </a>
            {gallery.published && (
              <button
                type="button"
                className="secondary-action"
                onClick={() => void copy(gallery.url)}
              >
                Link kopieren
              </button>
            )}
            <button
              type="button"
              className="tertiary-action"
              disabled={busy}
              onClick={() =>
                void change('POST', 'Neuer Galerie-Link erstellt.')
              }
            >
              Neu erzeugen
            </button>
            <button
              type="button"
              className="tertiary-action"
              disabled={busy}
              onClick={() => void change('DELETE', 'Galerie-Link gesperrt.')}
            >
              Sperren
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="gallery-state">
            Kein Galerie-Link: Die Fotos sind nur im Kundenportal sichtbar.
          </p>
          <button
            type="button"
            className="tertiary-action"
            disabled={busy}
            onClick={() => void change('POST', 'Galerie-Link erstellt.')}
          >
            Galerie-Link erzeugen
          </button>
        </>
      )}
      {message && <p aria-live="polite">{message}</p>}
    </div>
  );
}
