import { useCallback, useEffect, useRef, useState } from 'react';
import { EventPhotoRelease } from './EventPhotoRelease.js';

// NAS-01: where this booking's folder lies on the NAS, below the shared
// "Aufträge" folder. DESIGN-62 (Nr. 27): exactly one state row fits the
// current state - the copyable path, "being prepared", or "unknown" with a
// re-check. The folder is the operator's working copy on the NAS, separate
// from the library and from the customer release below it.
type FolderView =
  | { kind: 'loading' }
  | { kind: 'ready'; path: string }
  | { kind: 'pending' }
  | { kind: 'none' }
  | { kind: 'unknown' };

export function EventOrderFolder({
  eventId,
  csrfToken,
}: {
  eventId: string;
  csrfToken: string;
}) {
  const [view, setView] = useState<FolderView>({ kind: 'loading' });
  const [message, setMessage] = useState('');
  const code = useRef<HTMLElement>(null);

  const load = useCallback(() => {
    void fetch('/api/v1/events/' + eventId + '/order-folder')
      .then(async (response) => {
        if (!response.ok) throw new Error('folder_status_unavailable');
        const result = (await response.json()) as {
          path: unknown;
          state: unknown;
        };
        if (typeof result.path === 'string' && result.state === 'ready')
          setView({ kind: 'ready', path: result.path });
        else if (result.state === 'pending') setView({ kind: 'pending' });
        else setView({ kind: 'none' });
      })
      .catch(() => setView({ kind: 'unknown' }));
  }, [eventId]);

  useEffect(() => {
    load();
  }, [load]);

  async function copy() {
    if (view.kind !== 'ready') return;
    try {
      await navigator.clipboard.writeText('Aufträge/' + view.path);
      setMessage('Pfad kopiert.');
    } catch {
      // The clipboard refused: mark the path for a manual copy instead.
      const node = code.current;
      if (node) {
        const range = document.createRange();
        range.selectNodeContents(node);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
      setMessage('Pfad markiert. Mit Strg+C bzw. ⌘C kopieren.');
    }
  }

  if (view.kind === 'loading' || view.kind === 'none') return null;
  return (
    <section
      className="event-aside-folder"
      aria-labelledby="event-folder-heading"
    >
      <h4 id="event-folder-heading">Auftragsordner</h4>
      {view.kind === 'ready' && (
        <>
          <p>
            <code ref={code}>Aufträge/{view.path}</code>
          </p>
          <p>
            {/* DESIGN-76: copy names the quiet tier like the calendar copy,
                the re-check the retry tier like the rest of the admin. */}
            <button
              type="button"
              className="secondary-action"
              onClick={() => void copy()}
            >
              Pfad kopieren
            </button>
          </p>
          {message && (
            <p role="status" className="event-folder-hint">
              {message}
            </p>
          )}
          <p className="event-folder-hint">
            Mit Uploads, Drucklayout, Dokumenten und Fotos auf dem NAS.
            Arbeitskopie der Verwaltung – getrennt von Bibliothek und
            Kundenfreigabe.
          </p>
          <EventPhotoRelease eventId={eventId} csrfToken={csrfToken} />
        </>
      )}
      {view.kind === 'pending' && (
        <p>
          Wird vorbereitet – der Ordner entsteht auf dem NAS beim nächsten
          Durchlauf, höchstens eine Minute.
        </p>
      )}
      {view.kind === 'unknown' && (
        <>
          <p>
            Status unbekannt. Der Ordner-Status konnte nicht geladen werden.
          </p>
          <button type="button" className="tertiary-action" onClick={load}>
            Erneut prüfen
          </button>
        </>
      )}
    </section>
  );
}
