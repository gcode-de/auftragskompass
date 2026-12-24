import { useEffect, useState } from 'react';
import { exactMinorUnits, validRows, type FileRow } from './FilesPanel.js';
import { isOpenClaim } from './ReceivablesWork.js';
import { plainDate } from './event-document-format.js';
import { eventOpenPoints, type OpenPoint } from './event-next-action.js';
import type { Detail } from './event-record-types.js';

// DESIGN-98: what still needs a hand - the next step and the money still owed.
// Two flat boxes above the facts on wide frames; on a phone one slim line below
// them, because date, package and contact come first there.
export function EventAttention({
  data,
  wide,
  active,
  revision,
  openPoint,
  openFiles,
}: {
  data: Detail;
  wide: boolean;
  /** Only the visible details area asks; coming back asks again. */
  active: boolean;
  revision: number;
  openPoint: (point: OpenPoint) => void;
  openFiles: () => void;
}) {
  const [priority, setPriority] = useState<string | null>(null);
  const claims = useOpenClaims(data, active, revision);
  const points = eventOpenPoints(data.event, data.openTasks);
  // Conflicts remain first even when a different point is preferred.
  const first =
    points[0]?.key === 'conflict'
      ? points[0]
      : (points.find((point) => point.key === priority) ?? points[0]);
  const conflictOnly = !first && data.event.resources?.conflict;
  if (!first && !claims.length && !conflictOnly) return null;
  return (
    <div className="event-attention" data-wide={wide}>
      {conflictOnly && (
        <p role="status">
          Ressourcenkonflikt erfasst. Bitte Ressourcen prüfen.
        </p>
      )}
      {first && (
        <div className="event-attention-item event-next-primary">
          {wide && (
            <span className="event-attention-label">Nächster Schritt</span>
          )}
          <span>
            <button
              type="button"
              className="tertiary-action event-attention-link"
              onClick={() => openPoint(first)}
            >
              {first.label}
            </button>
            <small className={wide ? undefined : 'sr-only'}>
              <span aria-hidden="true"> · </span>
              {first.reason}
            </small>
          </span>
        </div>
      )}
      {claims.length > 0 && (
        <OpenAmount claims={claims} wide={wide} openFiles={openFiles} />
      )}
      {points.length > 1 && (
        <details className="event-attention-more">
          <summary>Offene Punkte ({points.length})</summary>
          <ul>
            {points.map((point) => (
              <li key={point.key}>
                <button
                  type="button"
                  className="tertiary-action"
                  onClick={() => openPoint(point)}
                >
                  {point.label}
                </button>
                <small>{point.reason}</small>
                {point.key !== 'conflict' && point.key !== priority && (
                  <button
                    type="button"
                    className="tertiary-action"
                    onClick={() => setPriority(point.key)}
                  >
                    Priorisieren
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function OpenAmount({
  claims,
  wide,
  openFiles,
}: {
  claims: FileRow[];
  wide: boolean;
  openFiles: () => void;
}) {
  const amount =
    exactMinorUnits(
      claims.reduce((sum, claim) => sum + (claim.openMinor ?? 0), 0),
    ) + ' €';
  const single = claims.length === 1 ? claims[0]! : null;
  const overdue = claims.some((claim) => claim.overdue);
  const label = wide
    ? (single?.number ?? claims.length + ' Rechnungen')
    : amount + ' offen';
  return (
    <div className="event-attention-item">
      {wide && <span className="event-attention-label">Offener Betrag</span>}
      <span>
        {wide && (
          <>
            <strong>{amount}</strong>
            {' · '}
          </>
        )}
        {single?.pdfAvailable ? (
          <a
            className="tertiary-action event-attention-link"
            href={'/api/v1/documents/' + single.id + '/pdf'}
            target="_blank"
            rel="noreferrer"
          >
            {label}
          </a>
        ) : (
          <button
            type="button"
            className="tertiary-action event-attention-link"
            onClick={openFiles}
          >
            {label}
          </button>
        )}
        {wide && single?.dueDate ? (
          <small data-tone={overdue ? 'late' : undefined}>
            {(overdue ? ' · überfällig seit ' : ' · fällig ') +
              plainDate(single.dueDate)}
          </small>
        ) : (
          overdue && <small data-tone="late"> · überfällig</small>
        )}
      </span>
    </div>
  );
}

// The amount is an extra: without a proper answer the overview stays silent
// instead of naming a wrong sum.
function useOpenClaims(data: Detail, active: boolean, revision: number) {
  const id = data.event.id;
  const [claims, setClaims] = useState<{ id: string; rows: FileRow[] }>({
    id,
    rows: [],
  });
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    void (async () => {
      try {
        const reply = await fetch(
          '/api/v1/documents?include=metadata&payment=open&eventId=' +
            encodeURIComponent(id),
        );
        const rows = reply.ok ? validRows(await reply.json()) : null;
        if (!cancelled)
          setClaims({
            id,
            rows: (rows ?? []).filter(
              (row) => row.eventId === id && isOpenClaim(row),
            ),
          });
      } catch {
        if (!cancelled) setClaims({ id, rows: [] });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, data, active, revision]);
  return claims.id === id ? claims.rows : [];
}
