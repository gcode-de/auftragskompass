import { useEffect, useId, useState } from 'react';

// PORTAL-03: the texts of the online booking confirmation. They are drafts
// until checked by a lawyer; the proof records exactly the version the
// customer saw.
type Texts = {
  introText: string;
  termsLabel: string;
  termsUrl: string;
  consentText: string;
  withdrawalUrl: string;
  // PORTAL-07: how customers reach the business from their page.
  contactEmail: string;
  contactPhone: string;
};
type Settings = Texts & { version: number };
const textsOf = ({ version: _version, ...texts }: Settings): Texts => {
  void _version;
  return texts;
};
const urlPattern = /^(|https:\/\/\S+)$/;

export function PortalSettingsPanel({ csrfToken }: { csrfToken: string }) {
  const id = useId();
  const [saved, setSaved] = useState<Settings | null>(null),
    [draft, setDraft] = useState<Texts | null>(null),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [alert, setAlert] = useState(false);
  useEffect(() => {
    let active = true;
    void fetch('/api/v1/settings/portal')
      .then(async (reply) => {
        if (!reply.ok) throw new Error('load');
        const value = (await reply.json()) as Settings;
        if (!active) return;
        setSaved(value);
        setDraft(textsOf(value));
      })
      .catch(() => {
        if (!active) return;
        setAlert(true);
        setMessage('Texte der Online-Buchung konnten nicht geladen werden.');
      });
    return () => {
      active = false;
    };
  }, []);
  const change = (patch: Partial<Texts>) =>
    setDraft((current) => (current ? { ...current, ...patch } : current));
  async function save() {
    if (!saved || !draft) return;
    if (!draft.termsLabel.trim() || !draft.consentText.trim()) {
      setAlert(true);
      setMessage('Bitte beide Erklärungen ausfüllen.');
      return;
    }
    if (
      !urlPattern.test(draft.termsUrl) ||
      !urlPattern.test(draft.withdrawalUrl)
    ) {
      setAlert(true);
      setMessage(
        'Links bitte vollständig mit https:// angeben oder leer lassen.',
      );
      return;
    }
    if (!/^(|[^\s@]+@[^\s@]+\.[^\s@]+)$/.test(draft.contactEmail)) {
      setAlert(true);
      setMessage('Bitte eine gültige E-Mail-Adresse angeben.');
      return;
    }
    if (!/^(|[+0-9][0-9 ()/-]*)$/.test(draft.contactPhone)) {
      setAlert(true);
      setMessage(
        'Die Telefonnummer darf nur Ziffern, +, Klammern, / und - enthalten.',
      );
      return;
    }
    setBusy(true);
    setAlert(false);
    setMessage('');
    try {
      const reply = await fetch('/api/v1/settings/portal', {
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
      setDraft(textsOf(value));
      setMessage('Gespeichert. Neue Bestätigungen verwenden diese Texte.');
    } catch {
      setAlert(true);
      setMessage('Speichern fehlgeschlagen. Deine Eingabe bleibt erhalten.');
    } finally {
      setBusy(false);
    }
  }
  const text = (
    key: 'introText' | 'termsLabel' | 'consentText',
    label: string,
    max: number,
    rows: number,
  ) =>
    draft && (
      <div>
        <label htmlFor={id + key}>{label}</label>
        <textarea
          id={id + key}
          maxLength={max}
          rows={rows}
          required={key !== 'introText'}
          value={draft[key]}
          onChange={(event) => change({ [key]: event.target.value })}
        />
      </div>
    );
  const url = (key: 'termsUrl' | 'withdrawalUrl', label: string) =>
    draft && (
      <div>
        <label htmlFor={id + key}>{label}</label>
        <input
          id={id + key}
          type="url"
          inputMode="url"
          maxLength={520}
          placeholder="https://"
          value={draft[key]}
          onChange={(event) => change({ [key]: event.target.value.trim() })}
        />
      </div>
    );
  const contact = (
    key: 'contactEmail' | 'contactPhone',
    label: string,
    type: 'email' | 'tel',
    placeholder: string,
  ) =>
    draft && (
      <div>
        <label htmlFor={id + key}>{label}</label>
        <input
          id={id + key}
          type={type}
          maxLength={key === 'contactEmail' ? 254 : 40}
          placeholder={placeholder}
          value={draft[key]}
          onChange={(event) => change({ [key]: event.target.value })}
        />
      </div>
    );
  return (
    <section aria-labelledby={id + 'heading'}>
      <h2 id={id + 'heading'}>Kundenportal</h2>
      {draft && (
        <form
          className="salutation-settings"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <fieldset disabled={busy}>
            <legend className="sr-only">Online-Buchung im Kundenportal</legend>
            <h3>Kontakt für Rückfragen</h3>
            <p>
              Steht unten auf jeder Portalseite. Ohne E-Mail-Adresse gilt die
              deines Mail-Kontos.
            </p>
            {contact('contactPhone', 'Telefon', 'tel', '')}
            {contact('contactEmail', 'E-Mail', 'email', 'Wie Mail-Konto')}
            <h3>Online-Buchung</h3>
            <p>
              Diese Texte sieht der Kunde, wenn er ein angebotenes Dokument im
              Kundenportal verbindlich bestätigt. Der Nachweis hält genau die
              Fassung fest, die der Kunde gesehen hat.
            </p>
            <p className="portal-settings-draft" role="note">
              Entwurf – bitte rechtlich prüfen lassen, bevor Kunden damit
              buchen.
            </p>
            {text('introText', 'Einleitung', 2000, 3)}
            {text('termsLabel', 'Häkchen AGB', 500, 2)}
            {url('termsUrl', 'Link zu den AGB')}
            {text(
              'consentText',
              'Häkchen vorzeitiger Beginn und Terminreservierung',
              2000,
              6,
            )}
            {url('withdrawalUrl', 'Link zur Widerrufsbelehrung')}
            <button className="secondary-action">Texte speichern</button>
          </fieldset>
        </form>
      )}
      <p role={alert ? 'alert' : 'status'}>{message}</p>
    </section>
  );
}
