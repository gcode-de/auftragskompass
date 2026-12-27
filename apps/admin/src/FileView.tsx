import { useEffect, useRef, useState } from 'react';
import { fileName, type FileRequest } from './file-view.js';
import { ModalDialog } from './ModalDialog.js';

/** A file inside the installed app, with a way back and a way out. */
export function FileView({
  request,
  onClose,
}: {
  request: FileRequest;
  onClose: () => void;
}) {
  const [file, setFile] = useState<File | null>(null),
    [message, setMessage] = useState('Datei wird geöffnet …');
  const pages = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const abort = new AbortController();
    const load = async () => {
      let blob: Blob,
        disposition: string | null = null;
      if ('blob' in request) blob = request.blob;
      else {
        const response = await fetch(request.href, { signal: abort.signal });
        if (!response.ok) throw new Error('file');
        disposition = response.headers.get('content-disposition');
        blob = await response.blob();
      }
      const type = blob.type.split(';')[0]!,
        next = new File([blob], fileName(disposition, request.name, type), {
          type,
        });
      if (abort.signal.aborted) return;
      setFile(next);
      if (type === 'application/pdf') {
        try {
          const { drawPdf, maxPages } = await import('./pdf-pages.js');
          const count = await drawPdf(
            new Uint8Array(await blob.arrayBuffer()),
            pages.current!,
            abort.signal,
          );
          if (abort.signal.aborted) return;
          setMessage(
            count > maxPages
              ? `Hier stehen die ersten ${maxPages} von ${count} Seiten. Die ganze Datei bekommst du über „Teilen oder sichern“.`
              : '',
          );
        } catch {
          if (!abort.signal.aborted)
            setMessage(
              'Die Vorschau klappt gerade nicht. Die Datei selbst bekommst du über „Teilen oder sichern“.',
            );
        }
      } else if (type.startsWith('image/') && 'href' in request) setMessage('');
      else
        setMessage(
          'Für diese Datei gibt es hier keine Vorschau. Öffne sie über „Teilen oder sichern“.',
        );
    };
    load().catch(() => {
      if (!abort.signal.aborted)
        setMessage('Die Datei konnte nicht geladen werden.');
    });
    return () => abort.abort();
  }, [request]);
  const shareable = Boolean(file && navigator.canShare?.({ files: [file] }));
  return (
    <ModalDialog
      className="file-view"
      aria-labelledby="file-view-title"
      onDismiss={onClose}
    >
      <header>
        <h2 id="file-view-title">{file?.name ?? 'Datei'}</h2>
        <button type="button" className="secondary-action" onClick={onClose}>
          Schließen
        </button>
      </header>
      <div
        className="file-view-pages"
        role="region"
        aria-label="Inhalt"
        tabIndex={0}
      >
        <p role="status">{message}</p>
        {file?.type.startsWith('image/') && 'href' in request && (
          <img src={request.href} alt={file.name} />
        )}
        <div ref={pages} />
      </div>
      {shareable && (
        <footer>
          <button
            type="button"
            className="primary-action"
            onClick={() =>
              void navigator
                .share({ files: [file!] })
                .catch((error: unknown) => {
                  if ((error as Error)?.name !== 'AbortError')
                    setMessage('Teilen war nicht möglich.');
                })
            }
          >
            Teilen oder sichern
          </button>
        </footer>
      )}
    </ModalDialog>
  );
}
