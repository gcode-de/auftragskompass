import { useEffect, useRef, useState } from 'react';
import {
  maxBytes,
  mediaTypeOf,
  readFileBase64,
  uploadError,
} from './LibraryFiles.js';
import {
  discardForFilesMessage,
  confirmNavigation,
} from './unsaved-changes.js';
import { StatusLine } from './StatusLine.js';

type Row = {
  id: string;
  displayName: string;
  mediaType: string;
  sizeBytes: number;
  state: 'available' | 'archived';
  scanState: 'not_scanned';
  uploadedAt: string;
  uploadedDate: string;
  archivedAt: string | null;
  eventId?: string;
};

type Upload = {
  id: string;
  file: File;
  status: 'pending' | 'uploading' | 'done' | 'failed';
  detail: string;
  retryable?: boolean;
};

function validRow(value: unknown): value is Row {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<Row>;
  return (
    typeof row.id === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      row.id,
    ) &&
    typeof row.displayName === 'string' &&
    !!row.displayName &&
    (row.state === 'available' || row.state === 'archived') &&
    row.scanState === 'not_scanned'
  );
}

export function EventLibraryFiles({
  eventId,
  csrfToken,
  active,
}: {
  eventId: string;
  csrfToken: string;
  active: boolean;
}) {
  const sequence = useRef(0),
    mutating = useRef(false),
    generation = useRef(0);
  const [linked, setLinked] = useState<Row[]>([]),
    [library, setLibrary] = useState<Row[]>([]),
    [selected, setSelected] = useState(''),
    [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false),
    [message, setMessage] = useState(''),
    [uploads, setUploads] = useState<Upload[]>([]),
    [dragging, setDragging] = useState(false);
  const url = '/api/v1/events/' + eventId + '/library-files';
  async function load() {
    const current = ++sequence.current;
    setLoading(true);
    try {
      const replies = await Promise.all([
        fetch(url),
        fetch('/api/v1/library-files'),
      ]);
      if (replies.some((reply) => !reply.ok)) throw Error('load');
      const [nextLinked, nextLibrary] = (await Promise.all(
        replies.map((reply) => reply.json()),
      )) as [Row[], Row[]];
      if (
        !Array.isArray(nextLinked) ||
        !nextLinked.every(validRow) ||
        !Array.isArray(nextLibrary) ||
        !nextLibrary.every(validRow)
      )
        throw Error('shape');
      if (current !== sequence.current) return;
      setLinked(nextLinked);
      setLibrary(nextLibrary);
      setFailed(false);
    } catch {
      if (current === sequence.current) setFailed(true);
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }
  useEffect(() => {
    setUploads([]);
    setLinked([]);
    setLibrary([]);
    setMessage('');
    return () => {
      ++generation.current;
    };
  }, [eventId]);
  useEffect(() => {
    if (active) void load();
    return () => {
      ++sequence.current;
    };
  }, [active, eventId]);
  function updateUpload(
    id: string,
    status: Upload['status'],
    detail: string,
    retryable = false,
  ) {
    setUploads((current) =>
      current.map((item) =>
        item.id === id ? { ...item, status, detail, retryable } : item,
      ),
    );
  }
  async function upload(items: Upload[]) {
    if (mutating.current || !items.length) return;
    mutating.current = true;
    const current = generation.current;
    ++sequence.current;
    setLoading(false);
    setBusy(true);
    try {
      for (const item of items) {
        if (current !== generation.current) return;
        const mediaType = mediaTypeOf(item.file);
        const invalid = !mediaType
          ? 'Dateityp wird nicht unterstützt.'
          : item.file.size > maxBytes
            ? 'Datei ist größer als 10 MiB.'
            : item.file.size === 0
              ? 'Datei ist leer.'
              : '';
        if (invalid || !mediaType) {
          updateUpload(item.id, 'failed', invalid);
          continue;
        }
        updateUpload(item.id, 'uploading', 'Wird hochgeladen …');
        try {
          const contentBase64 = await readFileBase64(item.file);
          if (current !== generation.current) return;
          const reply = await fetch('/api/v1/library-files', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-csrf-token': csrfToken,
            },
            body: JSON.stringify({
              eventId,
              displayName: item.file.name,
              mediaType,
              contentBase64,
              requestId: item.id,
            }),
          });
          if (current !== generation.current) return;
          if (reply.status !== 201) {
            const detail = await uploadError(reply);
            if (current === generation.current)
              updateUpload(
                item.id,
                'failed',
                detail,
                reply.status >= 500 || reply.status === 429,
              );
            continue;
          }
          const row: unknown = await reply.json();
          if (current !== generation.current) return;
          if (!validRow(row) || row.eventId !== eventId) throw Error('shape');
          setLinked((previous) => [
            ...previous.filter((entry) => entry.id !== row.id),
            row,
          ]);
          updateUpload(item.id, 'done', 'Hochgeladen · ungeprüft');
        } catch {
          if (current === generation.current)
            updateUpload(
              item.id,
              'failed',
              'Uploadstand unklar. Erneut versuchen gleicht dieselbe Übertragung ab.',
              true,
            );
        }
      }
      if (current === generation.current) await load();
    } finally {
      mutating.current = false;
      setBusy(false);
    }
  }
  function addFiles(files: FileList | File[]) {
    if (mutating.current) return;
    const items: Upload[] = Array.from(files, (file) => ({
      id: crypto.randomUUID(),
      file,
      status: 'pending',
      detail: 'Wartet',
    }));
    setUploads((previous) => [
      ...previous.filter((item) => item.status !== 'done'),
      ...items,
    ]);
    void upload(items);
  }
  async function change(id: string, link: boolean) {
    if (mutating.current) return;
    mutating.current = true;
    setBusy(true);
    setLoading(false);
    setMessage('');
    ++sequence.current;
    try {
      const reply = await fetch(url + '/' + id, {
        method: link ? 'PUT' : 'DELETE',
        headers: { 'x-csrf-token': csrfToken },
      });
      if (!reply.ok) throw Error('write');
      if (link) {
        const row: unknown = await reply.json();
        if (!validRow(row) || row.id !== id) throw Error('shape');
        setLinked((current) => [
          ...current.filter((entry) => entry.id !== row.id),
          row,
        ]);
        setSelected('');
      } else setLinked((current) => current.filter((entry) => entry.id !== id));
      setMessage(link ? 'Datei zugeordnet.' : 'Zuordnung entfernt.');
      await load();
    } catch {
      setMessage(
        'Zuordnung nicht bestätigt. Bitte Liste aktualisieren und erneut prüfen.',
      );
      setFailed(true);
    } finally {
      mutating.current = false;
      setBusy(false);
    }
  }
  const choices = library.filter(
    (row) =>
      row.state === 'available' && !linked.some((entry) => entry.id === row.id),
  );
  return (
    <section className="document-card" aria-label="Eventdateien">
      <h4>Eventdateien</h4>
      <div
        data-testid="event-file-drop"
        className={'event-file-drop' + (dragging ? ' is-dragging' : '')}
        onDragOver={(event) => {
          event.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null))
            setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (event.dataTransfer.files.length)
            addFiles(event.dataTransfer.files);
        }}
      >
        <label className="event-file-picker">
          <span>
            Hier ablegen oder <strong>Dateien wählen</strong>
          </span>
          <input
            type="file"
            aria-label="Dateien wählen"
            multiple
            accept=".pdf,.png,.jpg,.jpeg,.zip,application/pdf,image/png,image/jpeg,application/zip"
            disabled={busy}
            onChange={(event) => {
              if (event.target.files) addFiles(event.target.files);
              event.target.value = '';
            }}
          />
        </label>
        <small>PDF, PNG, JPEG oder ZIP · maximal 10 MiB je Datei</small>
        <small>Dateien werden nicht auf Schadsoftware geprüft.</small>
      </div>
      {uploads.length > 0 && (
        <ul aria-label="Uploadstatus" aria-live="polite">
          {uploads.map((item) => (
            <li key={item.id} className="event-file-status">
              {item.file.name} · {item.detail}{' '}
              {item.status === 'failed' && item.retryable && (
                <button
                  type="button"
                  className="tertiary-action"
                  disabled={busy}
                  onClick={() => void upload([item])}
                >
                  Erneut versuchen: {item.file.name}
                </button>
              )}
              {item.status === 'failed' && (
                <button
                  type="button"
                  className="tertiary-action"
                  disabled={busy}
                  onClick={() =>
                    setUploads((previous) =>
                      previous.filter((entry) => entry.id !== item.id),
                    )
                  }
                >
                  Entfernen: {item.file.name}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <details>
        <summary>Datei aus der Bibliothek zuordnen</summary>
        <p>
          Dateien werden nicht auf Schadsoftware geprüft.{' '}
          <a
            href="#settings-files"
            onClick={(event) => {
              if (
                !event.metaKey &&
                !event.ctrlKey &&
                !event.shiftKey &&
                !event.altKey &&
                event.button === 0 &&
                !confirmNavigation(discardForFilesMessage, '#files')
              )
                event.preventDefault();
            }}
          >
            Dateibibliothek öffnen
          </a>
        </p>
        <label>
          Datei aus der Bibliothek{' '}
          <select
            value={selected}
            onChange={(event) => setSelected(event.target.value)}
            disabled={busy || loading}
          >
            <option value="">Datei auswählen</option>
            {choices.map((row) => (
              <option key={row.id} value={row.id}>
                {row.displayName}
              </option>
            ))}
          </select>
        </label>{' '}
        <button
          type="button"
          className="secondary-action"
          disabled={!selected || busy || loading}
          onClick={() => void change(selected, true)}
        >
          Datei zuordnen
        </button>
      </details>
      {loading && <p role="status">Dateien werden geladen …</p>}
      {message && <StatusLine message={message} />}
      {failed && (
        <div className="reload-warning">
          <p role="alert">
            Dateiliste konnte nicht aktualisiert werden. Der letzte Stand bleibt
            sichtbar.
          </p>
          <button
            type="button"
            className="tertiary-action"
            disabled={loading || busy}
            onClick={() => void load()}
          >
            Dateien aktualisieren
          </button>
        </div>
      )}
      {!loading && !failed && !linked.length && (
        <p>Keine Dateien zugeordnet.</p>
      )}
      {linked.length > 0 && (
        <ul>
          {linked.map((row) => (
            <li key={row.id}>
              {row.state === 'available' ? (
                <a
                  href={
                    (row.eventId ? url : '/api/v1/library-files') +
                    '/' +
                    row.id +
                    '/content'
                  }
                  download
                  aria-label={'Herunterladen: ' + row.displayName}
                >
                  {row.displayName}
                </a>
              ) : (
                row.displayName
              )}
              {' · '}
              {row.state === 'available' ? 'Verfügbar' : 'Archiviert'} ·
              Ungeprüft{' '}
              {row.eventId ? (
                ' · Eventdatei'
              ) : (
                <button
                  type="button"
                  className="tertiary-action"
                  disabled={busy || loading}
                  onClick={() => void change(row.id, false)}
                >
                  Zuordnung entfernen: {row.displayName}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
