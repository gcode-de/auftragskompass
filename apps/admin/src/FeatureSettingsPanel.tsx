import { SaveButton } from './SaveButton.js';
import { useEffect, useState, type FormEvent } from 'react';
import { StatusLine } from './StatusLine.js';
import { useFeatureSettings, type FeatureFlags } from './feature-settings.js';

// DESIGN-89 (UX-Review Nr. 41): the feature switches. Switching a module off
// hides it from navigation, event record and search; its data stays and
// returns unchanged when switched back on.
const SWITCHES: ReadonlyArray<{ key: keyof FeatureFlags; label: string }> = [
  { key: 'logistics', label: 'Logistik' },
  { key: 'printLayoutReleases', label: 'Drucklayout-Freigaben' },
  { key: 'galleryLink', label: 'Galerie-Link für Gäste' },
  { key: 'websiteInquiries', label: 'Website-Anfragen' },
];

export function FeatureSettingsPanel() {
  const { features, status, save, reload } = useFeatureSettings();
  const [draft, setDraft] = useState<FeatureFlags | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);

  useEffect(() => {
    if (status === 'ready' && draft === null) setDraft(features);
  }, [status, features, draft]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    setBusy(true);
    setMessage('');
    setError(false);
    const ok = await save(draft);
    setBusy(false);
    if (ok) {
      setMessage('Funktionen gespeichert.');
    } else {
      setError(true);
      setMessage(
        'Speichern nicht bestätigt. Funktionen neu laden, bevor du erneut speicherst.',
      );
    }
  }

  function retry() {
    setDraft(null);
    setMessage('');
    setError(false);
    reload();
  }

  return (
    <section aria-label="Funktionen" aria-busy={busy}>
      <h2>Funktionen</h2>
      <p>
        Nicht jeder Betrieb nutzt alle Module. Was du abschaltest, erscheint in
        Navigation, Eventakte und Suche nicht – die Daten bleiben erhalten und
        kehren beim Wiedereinschalten unverändert zurück.
      </p>
      <StatusLine message={message} error={error} />
      {status === 'loading' && <p>Funktionen werden geladen …</p>}
      {status === 'error' ? (
        <button
          className="secondary-action"
          type="button"
          disabled={busy}
          onClick={retry}
        >
          Funktionen neu laden
        </button>
      ) : draft ? (
        <form onSubmit={(event) => void submit(event)}>
          <fieldset disabled={busy}>
            <legend>Module</legend>
            {SWITCHES.map(({ key, label }) => (
              <label key={key}>
                {label}
                <input
                  type="checkbox"
                  name={key}
                  checked={draft[key]}
                  onChange={(event) => {
                    // Read the control synchronously; the updater runs later,
                    // after React has cleared the event's currentTarget.
                    const checked = event.currentTarget.checked;
                    setDraft((current) =>
                      current ? { ...current, [key]: checked } : current,
                    );
                  }}
                />
              </label>
            ))}
            <SaveButton
              busy={busy}
              saved={message === 'Funktionen gespeichert.'}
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
