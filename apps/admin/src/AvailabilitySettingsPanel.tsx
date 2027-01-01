import { SaveButton } from './SaveButton.js';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { StatusLine } from './StatusLine.js';
import { type ResourceCategory } from './ResourceSettingsPanel.js';

// C029.1/C029.2: the public availability calendar rules (Lastenheft 6.21, WK-03
// and WK-04): which statuses reduce the availability, which resource categories
// count as photo boxes and how many days ahead the calendar reaches. The box
// categories are picked from the managed resource categories (C029.2) instead
// of free text. The calendar only ever shows counts - never customer data
// (WK-06).
const RULES: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'inquiry', label: 'Anfrage' },
  { key: 'option', label: 'Option' },
  { key: 'booked', label: 'Gebucht' },
  { key: 'blocked', label: 'Gesperrte Fotobox' },
];
// DESIGN-100: "Nicht verfügbar" and "Annulliert" release their photo box
// (RE-10), so a choice for them would promise an effect that does not exist.
// Stored values stay untouched.
type Draft = {
  reducingStatuses: string[];
  boxCategories: string[];
  horizonDays: number;
};

export function AvailabilitySettingsPanel({
  csrfToken,
}: {
  csrfToken: string;
}) {
  const id = useId();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [categories, setCategories] = useState<ResourceCategory[]>([]);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        // The category list is best-effort: if it fails the stored selection
        // still shows as removable chips.
        const [settings, categoryList] = await Promise.all([
          fetch('/api/v1/settings/availability'),
          fetch('/api/v1/resource-categories').catch(() => null),
        ]);
        if (!settings.ok) throw new Error('load');
        const value = (await settings.json()) as {
          reducingStatuses: string[];
          boxCategories: string[];
          horizonDays: number;
          version: number;
        };
        let managed: ResourceCategory[] = [];
        if (categoryList && categoryList.ok)
          managed = (await categoryList.json()) as ResourceCategory[];
        if (!active) return;
        setVersion(value.version);
        setCategories(managed);
        setDraft({
          reducingStatuses: value.reducingStatuses,
          boxCategories: value.boxCategories,
          horizonDays: value.horizonDays,
        });
        setLoading(false);
      } catch {
        if (!active) return;
        setLoading(false);
        setError(true);
        setMessage(
          'Die Verfügbarkeits-Einstellungen konnten nicht geladen werden.',
        );
      }
    })();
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
          boxCategories: draft.boxCategories,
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

  function toggleCategory(name: string) {
    setDraft((current) => {
      if (!current) return current;
      const on = current.boxCategories.includes(name);
      return {
        ...current,
        boxCategories: on
          ? current.boxCategories.filter((value) => value !== name)
          : [...current.boxCategories, name],
      };
    });
  }

  function retry() {
    setMessage('');
    setError(false);
    setReloadKey((key) => key + 1);
  }

  // Managed categories first, then any stored name the list no longer offers,
  // so a former free-text choice stays visible and removable (C029.2).
  const selected = new Set(draft?.boxCategories ?? []);
  const managed = categories.map((category) => category.name);
  const choices = [
    ...managed,
    ...(draft?.boxCategories ?? []).filter((name) => !managed.includes(name)),
  ];

  return (
    <section aria-label="Verfügbarkeit" aria-busy={busy}>
      <h2>Regeln</h2>
      <p>
        Der öffentliche Kalender zählt die freien Fotoboxen pro Tag. Er
        veröffentlicht nur, ob keine, eine oder mehrere frei sind, keine
        Kundendaten, Orte oder Buchungsdetails.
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
            <legend>Was eine Fotobox belegt</legend>
            {RULES.map(({ key, label }) => (
              <label key={key} className="settings-check">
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
                <span>{label}</span>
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
            <div
              className="availability-categories-group"
              role="group"
              aria-labelledby={id + 'categories'}
            >
              <span className="field-label" id={id + 'categories'}>
                Fotoboxen-Kategorien
              </span>
              {choices.length === 0 ? (
                <p className="muted">
                  Noch keine Kategorien ausgewählt. Lege Kategorien in den
                  Ressourcen an, um sie hier als Fotoboxen zu wählen.
                </p>
              ) : (
                <div className="availability-categories">
                  {choices.map((name) => (
                    <button
                      key={name}
                      type="button"
                      className="availability-category"
                      aria-pressed={selected.has(name)}
                      onClick={() => toggleCategory(name)}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <SaveButton
              busy={busy}
              saved={message === 'Verfügbarkeit gespeichert.'}
              className="primary-action"
              type="submit"
            >
              Speichern
            </SaveButton>
          </fieldset>
        </form>
      ) : null}
    </section>
  );
}
