import { useEffect, useState } from 'react';
import { EventPhotoRelease } from './EventPhotoRelease.js';

// NAS-01: where this booking's folder lies on the NAS, below the shared
// "Aufträge" folder. Shown once the worker has created it.
export function EventOrderFolder({
  eventId,
  csrfToken,
}: {
  eventId: string;
  csrfToken: string;
}) {
  const [path, setPath] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    void fetch('/api/v1/events/' + eventId + '/order-folder')
      .then(async (response) => {
        if (!response.ok) return;
        const result = (await response.json()) as { path: unknown };
        if (current && typeof result.path === 'string') setPath(result.path);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [eventId]);
  if (!path) return null;
  return (
    <section
      className="event-aside-folder"
      aria-labelledby="event-folder-heading"
    >
      <h4 id="event-folder-heading">Auftragsordner</h4>
      <p>
        <code>Aufträge/{path}</code>
      </p>
      <p className="event-folder-hint">
        Mit Uploads, Drucklayout, Dokumenten und Fotos auf dem NAS.
      </p>
      <EventPhotoRelease eventId={eventId} csrfToken={csrfToken} />
    </section>
  );
}
