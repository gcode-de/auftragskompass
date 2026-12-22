import { useEffect, useId, useState, type FormEvent } from 'react';
import { StatusLine } from './StatusLine.js';

// C029.1: the public availability calendar rules (Lastenheft 6.21, WK-03 and
// WK-04): which statuses reduce the availability, which resource categories
// count as photo boxes and how many days ahead the calendar reaches. The
// calendar only ever shows counts - never customer data (WK-06).
const RULES: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'inquiry', label: 'Anfrage' },
  { key: 'option', label: 'Option' },
  { key: 'booked', label: 'Gebucht' },
  { key: 'unavailable', label: 'Nicht verfügbar' },
  { key: 'cancelled', label: 'Annullierung' },
  { key: 'blocked', label: 'Blockierung' },
];
type Draft = {
  reducingStatuses: string[];
  boxCategoriesText: string;
  horizonDays: number;
};

export function AvailabilitySettingsPanel({
  csrfToken,
}: {
  csrfToken: string;
}) {
  const id = useId();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    void fetch('/api/v1/settings/availability')
      .then(async (reply) => {
        if (!reply.ok) throw new Error('load');
        const value = (await reply.json()) as {
          reducingStatuses: string[];
          boxCategories: string[];
          horizonDays: number;
          version: number;
        };
        if (!active) return;
        setVersion(value.version);
        setDraft({
          reducingStatuses: value.reducingStatuses,
          boxCategoriesText: value.boxCategories.join(', '),
          horizonDays: value.horizonDays,
        });
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
        setError(true);
        setMessage(
          'Die Verfügbarkeits-Einstellungen konnten nicht geladen werden.',
        );
      });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    setBusy(true);
    setMessage('');
    setError(false);
    try {
      const reply = await fetch('/api/v1/settings/availability', {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({
          reducingStatuses: draft.reducingStatuses,
          boxCategories: draft.boxCategoriesText
            .split(',')
            .map((value) => value.trim())
            .filter(Boolean),
          horizonDays: draft.horizonDays,
          version,
        }),
      });
      if (!reply.ok) throw new Error('save');
      const value = (await reply.json()) as { version: number };
      setVersion(value.version);
      setMessage('Verfügbarkeit gespeichert.');
    } catch {
      setError(true);
      setMessage(
        'Speichern nicht bestätigt. Verfügbarkeit neu laden, bevor du erneut speicherst.',
      );
    } finally {
      setBusy(false);
    }
  }

  function retry() {
    setMessage('');
    setError(false);
    setReloadKey((key) => key + 1);
  }

  return (
    <section aria-label="Verfügbarkeit" aria-busy={busy}>
      <h2>Verfügbarkeit</h2>
      <p>
        Der öffentliche Kalender zählt die freien Fotoboxen pro Tag. Lege fest,
        welche Status die Verfügbarkeit mindern, welche Ressourcengruppen
        (kommagetrennt, zum Beispiel „Fotobox") als Fotoboxen zählen und wie
        viele Tage in die Zukunft er reicht. Der Kalender veröffentlicht nur
        Zahlen – keine Kundendaten, Orte oder Buchungsdetails.
      </p>
      <StatusLine message={message} error={error} />
      {loading && <p>Verfügbarkeit wird geladen …</p>}
      {error && draft === null ? (
        <button
          className="secondary-action"
          type="button"
          disabled={busy}
          onClick={retry}
        >
          Verfügbarkeit neu laden
        </button>
      ) : draft ? (
        <form onSubmit={(event) => void submit(event)}>
          <fieldset disabled={busy}>
            <legend>Mindernde Status</legend>
            {RULES.map(({ key, label }) => (
              <label key={key}>
                {label}
                <input
                  type="checkbox"
                  name={key}
                  checked={draft.reducingStatuses.includes(key)}
                  onChange={(event) => {
                    // Read the control synchronously; the updater runs later.
                    const checked = event.currentTarget.checked;
                    setDraft((current) =>
                      current
                        ? {
                            ...current,
                            reducingStatuses: checked
                              ? [...current.reducingStatuses, key]
                              : current.reducingStatuses.filter(
                                  (value) => value !== key,
                                ),
                          }
                        : current,
                    );
                  }}
                />
              </label>
            ))}
            <label htmlFor={id + 'horizon'}>Zeitraum in Tagen</label>
            <input
              id={id + 'horizon'}
              type="number"
              min={1}
              max={365}
              value={draft.horizonDays}
              onChange={(event) =>
                setDraft((current) =>
                  current
                    ? { ...current, horizonDays: Number(event.target.value) }
                    : current,
                )
              }
            />
            <label htmlFor={id + 'categories'}>Fotoboxen-Kategorien</label>
            <input
              id={id + 'categories'}
              type="text"
              value={draft.boxCategoriesText}
              onChange={(event) =>
                setDraft((current) =>
                  current
                    ? { ...current, boxCategoriesText: event.target.value }
                    : current,
                )
              }
            />
            <button className="primary-action" type="submit">
              Speichern
            </button>
          </fieldset>
        </form>
      ) : null}
    </section>
  );
}
