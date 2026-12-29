import { useEffect, useId, useState } from 'react';
import { readFileBase64 } from './LibraryFiles.js';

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
  // PORTAL-09: whether the customer agrees to a start before the withdrawal
  // period ends, and the operator's own agreement for it.
  consentMode: 'required' | 'optional' | 'off';
  // PORTAL-10: "Vertrag widerrufen" after an online booking.
  withdrawalForm: boolean;
  // PORTAL-12: below the photos.
  reviewUrl: string;
  websiteUrl: string;
};
type Agreement = {
  title: string;
  body: string;
  file: { id: string; name: string } | null;
};
type Settings = Texts & { agreement: Agreement | null; version: number };
type Draft = Texts & { agreement: Agreement };
const defaultTitle = 'Vereinbarung über den sofortigen Beginn',
  maxFileBytes = 5 * 1024 * 1024;
const draftOf = (value: Settings): Draft => ({
  introText: value.introText,
  termsLabel: value.termsLabel,
  termsUrl: value.termsUrl,
  consentText: value.consentText,
  withdrawalUrl: value.withdrawalUrl,
  contactEmail: value.contactEmail,
  contactPhone: value.contactPhone,
  consentMode: value.consentMode,
  withdrawalForm: value.withdrawalForm,
  reviewUrl: value.reviewUrl,
  websiteUrl: value.websiteUrl,
  agreement: value.agreement ?? { title: defaultTitle, body: '', file: null },
});
const urlPattern = /^(|https:\/\/\S+)$/;

export function PortalSettingsPanel({ csrfToken }: { csrfToken: string }) {
  const id = useId();
  const [saved, setSaved] = useState<Settings | null>(null),
    [draft, setDraft] = useState<Draft | null>(null),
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
        setDraft(draftOf(value));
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
  const change = (patch: Partial<Draft>) =>
    setDraft((current) => (current ? { ...current, ...patch } : current));
  const changeAgreement = (patch: Partial<Agreement>) =>
    setDraft((current) =>
      current
        ? { ...current, agreement: { ...current.agreement, ...patch } }
        : current,
    );
  async function uploadAgreement(file: File) {
    if (file.type !== 'application/pdf' || file.size > maxFileBytes) {
      setAlert(true);
      setMessage('Bitte eine PDF-Datei bis 5 MB wählen.');
      return;
    }
    setBusy(true);
    setAlert(false);
    setMessage('');
    try {
      const reply = await fetch('/api/v1/library-files', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({
          displayName: file.name,
          mediaType: 'application/pdf',
          contentBase64: await readFileBase64(file),
          requestId: crypto.randomUUID(),
        }),
      });
      if (reply.status !== 201) throw new Error('upload');
      const row = (await reply.json()) as { id: string; displayName: string };
      changeAgreement({ file: { id: row.id, name: row.displayName } });
      setMessage('PDF hochgeladen. Bitte noch speichern.');
    } catch {
      setAlert(true);
      setMessage('PDF nicht hochgeladen. Bitte erneut versuchen.');
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!saved || !draft) return;
    if (!draft.termsLabel.trim() || !draft.consentText.trim()) {
      setAlert(true);
      setMessage('Bitte beide Erklärungen ausfüllen.');
      return;
    }
    if (
      ![
        draft.termsUrl,
        draft.withdrawalUrl,
        draft.reviewUrl,
        draft.websiteUrl,
      ].every((value) => urlPattern.test(value))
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
        body: JSON.stringify({
          ...draft,
          agreement:
            draft.agreement.body.trim() || draft.agreement.file
              ? {
                  title: draft.agreement.title.trim() || defaultTitle,
                  body: draft.agreement.body,
                  fileId: draft.agreement.file?.id ?? null,
                }
              : null,
          version: saved.version,
        }),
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
  const url = (
    key: 'termsUrl' | 'withdrawalUrl' | 'reviewUrl' | 'websiteUrl',
    label: string,
  ) =>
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
            <h3>Unter den Fotos</h3>
            <p>
              Der Kunde sieht die Bitte um eine Bewertung, seine Gäste einen
              kleinen Hinweis auf dich. Ohne Link erscheint nichts.
            </p>
            {url('reviewUrl', 'Link zur Google-Bewertung')}
            {url('websiteUrl', 'Deine Webseite')}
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
            {url('withdrawalUrl', 'Link zur Widerrufsbelehrung')}
            <h3>Sofortiger Beginn</h3>
            <p>
              Hier stimmt der Kunde zu, dass du vor Ablauf der Widerrufsfrist
              beginnst. Den Text formulierst du am besten ohne „Sie“ oder „du“:
              Die Seite spricht jeden Kunden so an, wie es beim Kontakt steht.
            </p>
            <div>
              <label htmlFor={id + 'mode'}>Zustimmung</label>
              <select
                id={id + 'mode'}
                value={draft.consentMode}
                onChange={(event) =>
                  change({
                    consentMode: event.target.value as Texts['consentMode'],
                  })
                }
              >
                <option value="required">Pflicht: ohne geht es nicht</option>
                <option value="optional">Freiwillig: geht auch ohne</option>
                <option value="off">Nicht abfragen</option>
              </select>
            </div>
            {draft.consentMode !== 'off' && (
              <>
                {text('consentText', 'Text am Häkchen', 2000, 6)}
                <fieldset className="portal-agreement">
                  <legend>Gesonderte Vereinbarung (optional)</legend>
                  <p>
                    Steht direkt über dem Häkchen. Du kannst den Text einfügen,
                    ein PDF hinterlegen oder beides. Der Kunde bekommt sie mit
                    der Buchungsbestätigung per E-Mail.
                  </p>
                  <div>
                    <label htmlFor={id + 'agreementTitle'}>Überschrift</label>
                    <input
                      id={id + 'agreementTitle'}
                      maxLength={120}
                      value={draft.agreement.title}
                      onChange={(event) =>
                        changeAgreement({ title: event.target.value })
                      }
                    />
                  </div>
                  <div>
                    <label htmlFor={id + 'agreementBody'}>
                      Text der Vereinbarung
                    </label>
                    <textarea
                      id={id + 'agreementBody'}
                      maxLength={20000}
                      rows={8}
                      value={draft.agreement.body}
                      onChange={(event) =>
                        changeAgreement({ body: event.target.value })
                      }
                    />
                  </div>
                  {draft.agreement.file ? (
                    <p className="portal-agreement-file">
                      <a
                        href={
                          '/api/v1/library-files/' +
                          draft.agreement.file.id +
                          '/content'
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {draft.agreement.file.name}
                      </a>
                      <button
                        type="button"
                        className="tertiary-action"
                        onClick={() => changeAgreement({ file: null })}
                      >
                        PDF entfernen
                      </button>
                    </p>
                  ) : (
                    <div>
                      <label htmlFor={id + 'agreementFile'}>
                        PDF hinterlegen
                      </label>
                      <input
                        id={id + 'agreementFile'}
                        type="file"
                        accept="application/pdf"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = '';
                          if (file) void uploadAgreement(file);
                        }}
                      />
                    </div>
                  )}
                </fieldset>
              </>
            )}
            <h3>Widerruf im Portal</h3>
            <label className="mail-confirm-online">
              <input
                type="checkbox"
                checked={draft.withdrawalForm}
                onChange={(event) =>
                  change({ withdrawalForm: event.currentTarget.checked })
                }
              />
              <span>
                „Vertrag widerrufen“ anbieten
                <small>
                  Seit Juni 2026 verlangt § 356a BGB für online geschlossene
                  Verträge mit Verbrauchern eine solche Schaltfläche. Ob das für
                  dich gilt, klärst du am besten mit deinem Anwalt.
                </small>
              </span>
            </label>
            <button className="secondary-action">Texte speichern</button>
          </fieldset>
        </form>
      )}
      <p role={alert ? 'alert' : 'status'}>{message}</p>
    </section>
  );
}
