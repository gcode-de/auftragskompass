import { useEffect, useState } from 'react';
import { ModalDialog } from './ModalDialog.js';

type Version = { revision: number; createdAt: string; fullInvoice?: boolean };

export function InvoiceHistoryDialog({
  invoiceId,
  number,
  timeZone,
  onDismiss,
}: {
  invoiceId: string;
  number: string;
  timeZone: string;
  onDismiss: () => void;
}) {
  const path = '/api/v1/documents/' + invoiceId + '/amendments';
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(path, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('invoice-history');
        const list = (await response.json()) as Version[];
        if (!Array.isArray(list)) throw new Error('invoice-history');
        if (!controller.signal.aborted) setVersions(list);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [path]);

  return (
    <ModalDialog
      className="form-dialog"
      aria-labelledby="invoice-history"
      onDismiss={onDismiss}
    >
      <h3 id="invoice-history">Frühere Fassungen</h3>
      <p>Rechnung {number}</p>
      {failed ? (
        <p role="alert">Die früheren Fassungen konnten nicht geladen werden.</p>
      ) : versions === null ? (
        <p role="status">Fassungen werden geladen …</p>
      ) : versions.length ? (
        <ul>
          {versions.map(({ revision, createdAt, fullInvoice }) => (
            <li key={revision}>
              <a
                href={path + '/' + revision + '/pdf'}
                target="_blank"
                rel="noreferrer"
              >
                {fullInvoice
                  ? 'Archivierte Rechnungsfassung'
                  : 'Berichtigungs-PDF'}{' '}
                {revision} öffnen
              </a>
              {' · '}
              <time dateTime={createdAt}>
                {new Intl.DateTimeFormat('de-DE', {
                  dateStyle: 'short',
                  timeZone,
                }).format(new Date(createdAt))}
              </time>
            </li>
          ))}
        </ul>
      ) : (
        <p>Für diese Rechnung gibt es noch keine frühere Fassung.</p>
      )}
      <div className="form-dialog-footer">
        <button type="button" className="secondary-action" onClick={onDismiss}>
          Schließen
        </button>
      </div>
    </ModalDialog>
  );
}
