import { useEffect, useId, useState } from 'react';

type Settings = {
  greetingFormal: string;
  greetingInformal: string;
  closingFormal: string;
  closingInformal: string;
  /** SAL-02; an older answer may lack it. */
  suggestSalutation?: boolean;
  version: number;
};
type Draft = Omit<Settings, 'version'>;
const draftOf = (value: Settings): Draft => ({
  greetingFormal: value.greetingFormal,
  greetingInformal: value.greetingInformal,
  closingFormal: value.closingFormal,
  closingInformal: value.closingInformal,
  suggestSalutation: value.suggestSalutation ?? true,
});

// SAL-01: the words of {{greeting}} and {{closing}}, one pair for "Sie" and
// one for "Du". The contact decides which pair a mail uses.
export function SalutationSettingsPanel({ csrfToken }: { csrfToken: string }) {
  const id = useId();
  const [saved, setSaved] = useState<Settings | null>(null),
    [draft, setDraft] = useState<Draft | null>(null),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [alert, setAlert] = useState(false);
  useEffect(() => {
    let active = true;
    void fetch('/api/v1/settings/salutation')
      .then(async (reply) => {
        if (!reply.ok) throw new Error('load');
        const value = (await reply.json()) as Settings;
        if (!active) return;
        setSaved(value);
        setDraft(draftOf(value));
      })
      .catch(() => {
        if (!active) return;
        setAlert(true);
        setMessage('Anrede-Einstellungen konnten nicht geladen werden.');
      });
    return () => {
      active = false;
    };
  }, []);
  const change = (patch: Partial<Draft>) =>
    setDraft((current) => (current ? { ...current, ...patch } : current));
  async function save() {
    if (!saved || !draft) return;
    if (
      [
        draft.greetingFormal,
        draft.greetingInformal,
        draft.closingFormal,
        draft.closingInformal,
      ].some((value) => !value.trim())
    ) {
      setAlert(true);
      setMessage('Bitte alle vier Felder ausfüllen.');
      return;
    }
    setBusy(true);
    setAlert(false);
    setMessage('');
    try {
      const reply = await fetch('/api/v1/settings/salutation', {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ ...draft, version: saved.version }),
      });
      if (reply.status === 409) {
        setAlert(true);
        setMessage('Inzwischen geändert. Bitte die Seite neu laden.');
        return;
      }
      if (!reply.ok) throw new Error('save');
      const value = (await reply.json()) as Settings;
      setSaved(value);
      setDraft(draftOf(value));
      setMessage('Gespeichert.');
    } catch {
      setAlert(true);
      setMessage('Speichern fehlgeschlagen. Deine Eingabe bleibt erhalten.');
    } finally {
      setBusy(false);
    }
  }
  const greeting = (
    key: 'greetingFormal' | 'greetingInformal',
    label: string,
  ) =>
    draft && (
      <div>
        <label htmlFor={id + key}>{label}</label>
        <input
          id={id + key}
          maxLength={60}
          required
          aria-describedby={id + 'greeting-hint'}
          value={draft[key]}
          onChange={(event) => change({ [key]: event.target.value })}
        />
      </div>
    );
  const closing = (key: 'closingFormal' | 'closingInformal', label: string) =>
    draft && (
      <div>
        <label htmlFor={id + key}>{label}</label>
        <textarea
          id={id + key}
          maxLength={300}
          rows={2}
          required
          value={draft[key]}
          onChange={(event) => change({ [key]: event.target.value })}
        />
      </div>
    );
  return (
    <section aria-labelledby={id + 'heading'}>
      <h2 id={id + 'heading'}>Anrede und Grußformel</h2>
      <p>
        Die Platzhalter Begrüßung und Schlussformel wählen je Kontakt die
        Fassung für Sie oder Du. Frau oder Herr und die Ansprache stehen im
        Kontakt.
      </p>
      {draft && (
        <form
          className="salutation-settings"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <fieldset disabled={busy}>
            <legend className="sr-only">Anrede und Grußformel</legend>
            {greeting('greetingFormal', 'Begrüßung bei Sie')}
            {greeting('greetingInformal', 'Begrüßung bei Du')}
            <small id={id + 'greeting-hint'}>
              Mit Schrägstrich passt sich das Wort an Frau oder Herr an: aus
              „Liebe/r“ wird „Liebe Frau Beispiel“ oder „Lieber Herr Beispiel“.
            </small>
            {closing('closingFormal', 'Schlussformel bei Sie')}
            {closing('closingInformal', 'Schlussformel bei Du')}
            <label className="workflow-repeat">
              <input
                type="checkbox"
                checked={draft.suggestSalutation ?? true}
                aria-describedby={id + 'suggest-hint'}
                onChange={(event) =>
                  change({ suggestSalutation: event.target.checked })
                }
              />
              Frau oder Herr aus dem Vornamen vorschlagen
            </label>
            <small id={id + 'suggest-hint'}>
              Im Kontakt erscheint ein Vorschlag zum Übernehmen. Dafür geht nur
              der Vorname an genderize.io; ein Ergebnis wird ein Jahr lang
              gespeichert.
            </small>
            <button className="secondary-action">
              Anrede und Grußformel speichern
            </button>
          </fieldset>
        </form>
      )}
      <p role={alert ? 'alert' : 'status'}>{message}</p>
    </section>
  );
}
