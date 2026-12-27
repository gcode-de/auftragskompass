import { useEffect, useId, useRef, useState } from 'react';
import { showFile } from './file-view.js';
import { StatusLine } from './StatusLine.js';

// AB-06..AB-09: how many events were lost, and why, in a period of event
// dates. "Nicht verfügbar" stays apart from customer cancellations.
type Row = {
  status: 'cancelled' | 'unavailable';
  reasonId: string | null;
  reasonName: string | null;
  reasonArchived: boolean;
  count: number;
};
type Option = { id: string; name: string; state: string };

const share = new Intl.NumberFormat('de-DE', {
  style: 'percent',
  maximumFractionDigits: 1,
});

export function reportLabel(row: Row) {
  if (row.status === 'unavailable') return 'Nicht verfügbar';
  if (!row.reasonName) return 'Ohne Grund';
  return row.reasonArchived ? `${row.reasonName} (archiviert)` : row.reasonName;
}

// Semicolons for German spreadsheets; a leading formula sign is neutralized
// because reason names are free text.
export function reportCsv(rows: Row[]) {
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  const cell = (value: string) =>
    '"' + value.replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""') + '"';
  return (
    '﻿' +
    [
      ['Status', 'Grund', 'Anzahl', 'Anteil'],
      ...rows.map((row) => [
        row.status === 'unavailable' ? 'Nicht verfügbar' : 'Annulliert',
        reportLabel(row),
        String(row.count),
        share.format(row.count / total),
      ]),
    ]
      .map((line) => line.map(cell).join(';'))
      .join('\r\n') +
    '\r\n'
  );
}

export function CancellationReport({
  // Local calendar day; the period defaults to its whole year.
  today = new Intl.DateTimeFormat('sv-SE').format(new Date()),
}: {
  today?: string;
}) {
  const id = useId();
  const year = today.slice(0, 4);
  const [from, setFrom] = useState(`${year}-01-01`),
    [to, setTo] = useState(`${year}-12-31`),
    [eventTypeId, setEventTypeId] = useState(''),
    [packageId, setPackageId] = useState('');
  const [types, setTypes] = useState<Option[]>([]),
    [packages, setPackages] = useState<Option[]>([]);
  const [rows, setRows] = useState<Row[] | null>(null),
    [message, setMessage] = useState('');
  const sequence = useRef(0);

  useEffect(() => {
    const load = (kind: string, set: (value: Option[]) => void) =>
      fetch('/api/v1/master-data/' + kind)
        .then(async (reply) => {
          if (reply.ok) set((await reply.json()) as Option[]);
        })
        .catch(() => undefined);
    void load('event_type', setTypes);
    void load('package', setPackages);
  }, []);

  useEffect(() => {
    const current = ++sequence.current;
    if (!from || !to || from > to) {
      setRows(null);
      setMessage('Bitte einen gültigen Zeitraum wählen.');
      return;
    }
    const query = new URLSearchParams({ from, to });
    if (eventTypeId) query.set('eventTypeId', eventTypeId);
    if (packageId) query.set('packageId', packageId);
    setMessage('Auswertung wird geladen …');
    fetch('/api/v1/reports/cancellations?' + query.toString())
      .then(async (reply) => {
        if (!reply.ok) throw new Error('load');
        const result = (await reply.json()) as Row[];
        if (current !== sequence.current) return;
        setRows(result);
        setMessage('');
      })
      .catch(() => {
        if (current !== sequence.current) return;
        setRows(null);
        setMessage('Die Auswertung konnte nicht geladen werden.');
      });
  }, [from, to, eventTypeId, packageId]);

  const total = rows?.reduce((sum, row) => sum + row.count, 0) ?? 0;
  const groups = (['cancelled', 'unavailable'] as const)
    .map((status) => ({
      status,
      rows: rows?.filter((row) => row.status === status) ?? [],
    }))
    .filter((group) => group.rows.length > 0);

  function download() {
    const name = `absagen-${from}-bis-${to}.csv`,
      blob = new Blob([reportCsv(rows!)], { type: 'text/csv;charset=utf-8' });
    if (showFile({ blob, name })) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  }

  const choice = (
    label: string,
    key: string,
    value: string,
    set: (value: string) => void,
    options: Option[],
  ) => (
    <div>
      <label htmlFor={id + key}>{label}</label>
      <select
        id={id + key}
        value={value}
        onChange={(event) => set(event.target.value)}
      >
        <option value="">Alle</option>
        {options
          .filter(
            (option) => option.state !== 'archived' || option.id === value,
          )
          .map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
      </select>
    </div>
  );

  return (
    <section aria-labelledby={id + 'heading'} className="cancellation-report">
      <h2 id={id + 'heading'}>Auswertung der Absagen</h2>
      <p>
        Gezählt werden annullierte und nicht verfügbare Events, deren Eventdatum
        im Zeitraum liegt.
      </p>
      <div className="cancellation-report-filters">
        <div>
          <label htmlFor={id + 'from'}>Von</label>
          <input
            id={id + 'from'}
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </div>
        <div>
          <label htmlFor={id + 'to'}>Bis</label>
          <input
            id={id + 'to'}
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </div>
        {choice('Eventart', 'type', eventTypeId, setEventTypeId, types)}
        {choice('Paket', 'package', packageId, setPackageId, packages)}
      </div>
      <StatusLine message={message} />
      {rows && rows.length === 0 && <p>Im Zeitraum gibt es keine Absagen.</p>}
      {rows && rows.length > 0 && (
        <>
          <table className="report-table">
            <caption className="sr-only">
              Absagen nach Grund, {total} insgesamt
            </caption>
            <thead>
              <tr>
                <th scope="col">Grund</th>
                <th scope="col">Anzahl</th>
                <th scope="col">Anteil</th>
              </tr>
            </thead>
            {groups.map((group) => (
              <tbody key={group.status}>
                {group.status === 'cancelled' && (
                  <tr>
                    <th scope="rowgroup" colSpan={3}>
                      Annulliert
                    </th>
                  </tr>
                )}
                {group.rows.map((row) => (
                  <tr key={row.status + (row.reasonId ?? '')}>
                    <td>{reportLabel(row)}</td>
                    <td>{row.count}</td>
                    <td>{share.format(row.count / total)}</td>
                  </tr>
                ))}
              </tbody>
            ))}
            <tfoot>
              <tr>
                <th scope="row">Gesamt</th>
                <td>{total}</td>
                <td>{share.format(1)}</td>
              </tr>
            </tfoot>
          </table>
          <button type="button" className="secondary-action" onClick={download}>
            Als CSV herunterladen
          </button>
        </>
      )}
    </section>
  );
}
