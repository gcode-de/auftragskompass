import { useEffect, useRef, useState } from 'react';
import { documentStanding } from './document-standing.js';
import {
  dateText,
  exactMinorUnits,
  kindLabels,
  validRows,
  type FileRow,
} from './FilesPanel.js';
import { eventTargetHref, useUrlSearch } from './url-state.js';

// SEARCH-DOC-01: the global search finds documents by number, subject or
// customer too. A few lines are enough here; the rest waits under „Dokumente“
// with the same words already filled in.
const shown = 5;

export function DocumentHits() {
  const search = useUrlSearch(),
    query = (new URLSearchParams(search).get('q') ?? '').trim().slice(0, 100);
  const sequence = useRef(0),
    [rows, setRows] = useState<FileRow[] | null>(null),
    [failed, setFailed] = useState(false);

  async function load() {
    const current = ++sequence.current;
    setFailed(false);
    setRows(null);
    if (!query) return;
    try {
      const reply = await fetch(
        '/api/v1/documents?' +
          new URLSearchParams({
            include: 'metadata',
            q: query,
            limit: String(shown + 1),
          }).toString(),
      );
      const parsed = reply.ok ? validRows(await reply.json()) : null;
      if (!parsed) throw Error('load');
      if (current === sequence.current) setRows(parsed);
    } catch {
      if (current === sequence.current) setFailed(true);
    }
  }
  useEffect(() => {
    void load();
    return () => {
      ++sequence.current;
    };
  }, [query]);

  if (!query) return null;
  const all = new URLSearchParams({ df_q: query, df_scope: 'all' });
  return (
    <section className="document-hits" aria-label="Dokumente">
      <h2>Dokumente</h2>
      {failed ? (
        <p role="alert">
          Dokumente konnten nicht durchsucht werden.{' '}
          <button
            type="button"
            className="tertiary-action"
            onClick={() => void load()}
          >
            Erneut suchen
          </button>
        </p>
      ) : !rows ? (
        <p role="status">Dokumente werden gesucht …</p>
      ) : !rows.length ? (
        <p>Keine Dokumente gefunden.</p>
      ) : (
        <>
          <ul className="list-group">
            {rows.slice(0, shown).map((row) => {
              const standing = documentStanding(row),
                only = new URLSearchParams({
                  df_q: row.number ?? query,
                  df_scope: 'all',
                });
              return (
                <li key={row.id}>
                  <a
                    href={
                      row.eventId
                        ? eventTargetHref(search, row.eventId, row.id)
                        : '/?' + only.toString() + '#documents'
                    }
                  >
                    <strong>
                      {kindLabels[row.kind]}
                      {row.number ? ' ' + row.number : ' · Entwurf'}
                    </strong>
                    <span className="document-hit-about">
                      {[
                        row.contactName,
                        row.eventName,
                        dateText(row.issuedDate),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    <span className="document-hit-money">
                      {standing && (
                        <span className="files-state" data-tone={standing.tone}>
                          {standing.label}
                        </span>
                      )}
                      {exactMinorUnits(row.grossMinor)} €
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
          {rows.length > shown && (
            <a
              className="tertiary-action"
              href={'/?' + all.toString() + '#documents'}
            >
              Alle Treffer unter Dokumente
            </a>
          )}
        </>
      )}
    </section>
  );
}
