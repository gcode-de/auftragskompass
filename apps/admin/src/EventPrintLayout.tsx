import { useEffect, useState } from 'react';
import { Temporal } from '@js-temporal/polyfill';
import { EventLayoutDrafts } from './EventLayoutDrafts.js';

// PRINT-01: whether this booking includes an individual print layout, and
// why. "Automatisch" follows the newest finalized offer, order confirmation
// or invoice; "Ja" and "Nein" decide by hand.
// DESIGN-60 (Nr. 25): beside that, the release trail of the files customers
// sent through the portal. The active file shows its version, its release
// and the device state; older versions stay under "Verlauf". A release only
// ever comes from an explicit action - a new file never inherits one.
type Mode = 'auto' | 'yes' | 'no';
export type PrintLayoutState = {
  mode: Mode;
  included: boolean;
  source: {
    documentId: string;
    kind: 'offer' | 'order_confirmation' | 'invoice';
    number: string;
    products: string[];
  } | null;
};
const kindLabels = {
  offer: 'Angebot',
  order_confirmation: 'Auftragsbestätigung',
  invoice: 'Rechnung',
} as const;

export type ReleaseFile = {
  uploadId: string;
  fileName: string | null;
  note: string | null;
  receivedAt: string;
  version: number;
  approvedAt: string | null;
  approvedBy: string | null;
  deviceCheckedAt: string | null;
  deviceCheckedBy: string | null;
};

export function printLayoutReason(state: PrintLayoutState): string {
  if (state.mode === 'yes') return 'Ja, von Hand festgelegt.';
  if (state.mode === 'no') return 'Nein, von Hand festgelegt.';
  if (!state.source)
    return 'Noch offen: Es gibt kein festgeschriebenes Angebot, keine Auftragsbestätigung und keine Rechnung.';
  const document = kindLabels[state.source.kind] + ' ' + state.source.number;
  return state.included
    ? `Ja, laut ${document}: ${state.source.products.join(', ')}.`
    : `Nein, laut ${document}.`;
}

/** An instant as the tenant's wall clock: 12.07.2031, 14:00. */
function stampText(value: string, timeZone: string) {
  const local = Temporal.Instant.fromEpochMilliseconds(
    Date.parse(value),
  ).toZonedDateTimeISO(timeZone);
  const pad = (part: number) => String(part).padStart(2, '0');
  const day = local.toPlainDate().toString().split('-');
  return (
    day[2]! +
    '.' +
    day[1]! +
    '.' +
    day[0]! +
    ', ' +
    pad(local.hour) +
    ':' +
    pad(local.minute)
  );
}
function releaseLine(file: ReleaseFile, timeZone: string) {
  return file.approvedAt && file.approvedBy
    ? `Freigegeben von ${file.approvedBy} am ${stampText(file.approvedAt, timeZone)}`
    : 'Freigabe ausstehend';
}
function deviceLine(file: ReleaseFile, timeZone: string) {
  return file.deviceCheckedAt
    ? `Auf Gerät geprüft am ${stampText(file.deviceCheckedAt, timeZone)}`
    : 'Nicht auf Gerät geprüft';
}

export function EventPrintLayout({
  eventId,
  csrfToken,
  revision = 0,
  timeZone,
}: {
  eventId: string;
  csrfToken: string;
  revision?: number | undefined;
  timeZone: string;
}) {
  const [state, setState] = useState<PrintLayoutState | null>(null),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [files, setFiles] = useState<ReleaseFile[] | null>(null),
    [fileBusy, setFileBusy] = useState(false),
    [fileMessage, setFileMessage] = useState('');
  useEffect(() => {
    let current = true;
    void fetch('/api/v1/events/' + eventId + '/print-layout')
      .then(async (response) => {
        if (!response.ok) throw new Error('load');
        const result = (await response.json()) as PrintLayoutState;
        if (current && typeof result.included === 'boolean') setState(result);
      })
      .catch(() => current && setMessage('Drucklayout nicht geladen.'));
    return () => {
      current = false;
    };
  }, [eventId, revision]);
  useEffect(() => {
    let current = true;
    void fetch('/api/v1/events/' + eventId + '/print-layout-files')
      .then(async (response) => {
        if (!response.ok) throw new Error('load');
        const result = (await response.json()) as ReleaseFile[];
        if (current) setFiles(result);
      })
      .catch(
        () => current && setFileMessage('Drucklayout-Dateien nicht geladen.'),
      );
    return () => {
      current = false;
    };
  }, [eventId, revision]);
  async function choose(mode: Mode) {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(
        '/api/v1/events/' + eventId + '/print-layout',
        {
          method: 'PUT',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify({ mode }),
        },
      );
      if (!response.ok) throw new Error('save');
      setState((await response.json()) as PrintLayoutState);
      setMessage('Gespeichert.');
    } catch {
      setMessage('Nicht gespeichert. Bitte erneut versuchen.');
    } finally {
      setBusy(false);
    }
  }
  async function act(file: ReleaseFile, action: 'approval' | 'device-check') {
    if (fileBusy) return;
    setFileBusy(true);
    setFileMessage('');
    try {
      const response = await fetch(
        '/api/v1/events/' +
          eventId +
          '/print-layout-files/' +
          file.uploadId +
          '/' +
          action,
        {
          method: 'PUT',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify(
            action === 'device-check' ? { checked: !file.deviceCheckedAt } : {},
          ),
        },
      );
      if (!response.ok) throw new Error('save');
      const saved = (await response.json()) as ReleaseFile;
      setFiles((current) =>
        (current ?? []).map((other) =>
          other.uploadId === saved.uploadId ? saved : other,
        ),
      );
    } catch {
      setFileMessage('Aktualisierung fehlgeschlagen. Bitte erneut versuchen.');
    } finally {
      setFileBusy(false);
    }
  }
  const actions = (file: ReleaseFile) => (
    <p className="print-layout-file-actions">
      {!file.approvedAt && (
        <button
          type="button"
          className="tertiary-action"
          disabled={fileBusy}
          onClick={() => void act(file, 'approval')}
        >
          Freigeben
        </button>
      )}
      <button
        type="button"
        className="tertiary-action"
        disabled={fileBusy}
        onClick={() => void act(file, 'device-check')}
      >
        {file.deviceCheckedAt ? 'Gerätestand zurücknehmen' : 'Auf Gerät prüfen'}
      </button>
    </p>
  );
  if (!state && !message) return null;
  return (
    <section
      className="event-aside-print"
      aria-labelledby="event-print-heading"
    >
      <h4 id="event-print-heading">Drucklayout</h4>
      {state && (
        <>
          <p className="print-layout-reason">{printLayoutReason(state)}</p>
          <label>
            Festlegung
            <select
              value={state.mode}
              disabled={busy}
              onChange={(event) =>
                void choose(event.currentTarget.value as Mode)
              }
            >
              <option value="auto">Automatisch aus Dokumenten</option>
              <option value="yes">Ja, mit Drucklayout</option>
              <option value="no">Nein, ohne Drucklayout</option>
            </select>
          </label>
        </>
      )}
      <EventLayoutDrafts
        eventId={eventId}
        csrfToken={csrfToken}
        timeZone={timeZone}
      />
      {files != null && files.length > 0 && (
        <div className="print-layout-releases">
          <h5>Material vom Kunden</h5>
          <p role="status" className="print-layout-file-message">
            {fileMessage}
          </p>
          <div className="print-layout-active-entry">
            <p>
              <strong>{files[0]!.fileName ?? 'Datei ohne Name'}</strong> ·
              Version {files[0]!.version}
            </p>
            <p>{releaseLine(files[0]!, timeZone)}</p>
            <p>{deviceLine(files[0]!, timeZone)}</p>
            {actions(files[0]!)}
          </div>
          {files.length > 1 && (
            <details className="print-layout-history">
              <summary>Verlauf ({files.length - 1})</summary>
              {files.slice(1).map((file) => (
                <div key={file.uploadId} className="print-layout-history-entry">
                  <p>
                    <strong>{file.fileName ?? 'Datei ohne Name'}</strong> ·
                    Version {file.version}
                  </p>
                  <p>{releaseLine(file, timeZone)}</p>
                  <p>{deviceLine(file, timeZone)}</p>
                  {actions(file)}
                </div>
              ))}
            </details>
          )}
        </div>
      )}
      <p role="status" className="print-layout-message">
        {message}
      </p>
    </section>
  );
}
