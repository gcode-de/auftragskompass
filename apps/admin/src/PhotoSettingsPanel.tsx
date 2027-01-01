import { SaveButton } from './SaveButton.js';
import { useEffect, useId, useState } from 'react';

// PORTAL-04b: which mail template tells the customer that the photos are in
// the portal, one for "Sie" and one for "Du". {{portalLink}} names the link.
type Settings = {
  mailTemplateFormal: string | null;
  mailTemplateInformal: string | null;
  // PORTAL-05a: the default period and the two deletion warnings.
  retentionDays: number;
  warningTemplateFormal: string | null;
  warningTemplateInformal: string | null;
  finalTemplateFormal: string | null;
  finalTemplateInformal: string | null;
};
type TemplateKey = Exclude<keyof Settings, 'retentionDays'>;
type Template = { id: string; name: string; state: string };

export function PhotoSettingsPanel({ csrfToken }: { csrfToken: string }) {
  const id = useId();
  const [draft, setDraft] = useState<Settings | null>(null),
    [templates, setTemplates] = useState<Template[]>([]),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [alert, setAlert] = useState(false);
  useEffect(() => {
    let active = true;
    void Promise.all([
      fetch('/api/v1/settings/photos'),
      fetch('/api/v1/mail-templates'),
    ])
      .then(async ([settings, list]) => {
        if (!settings.ok || !list.ok) throw new Error('load');
        const value = (await settings.json()) as Settings,
          rows = (await list.json()) as Template[];
        if (!active) return;
        setDraft(value);
        setTemplates(rows.filter((row) => row.state === 'active'));
      })
      .catch(() => {
        if (!active) return;
        setAlert(true);
        setMessage('Die Foto-Mail-Einstellungen konnten nicht geladen werden.');
      });
    return () => {
      active = false;
    };
  }, []);
  async function save() {
    if (!draft) return;
    setBusy(true);
    setMessage('');
    try {
      const reply = await fetch('/api/v1/settings/photos', {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify(draft),
      });
      if (!reply.ok) throw new Error('save');
      setDraft((await reply.json()) as Settings);
      setAlert(false);
      setMessage('Vorlagen für die Foto-Mail gespeichert.');
    } catch {
      setAlert(true);
      setMessage('Die Vorlagen konnten nicht gespeichert werden.');
    } finally {
      setBusy(false);
    }
  }
  const select = (key: TemplateKey, label: string) =>
    draft && (
      <div className="company-field">
        <label htmlFor={id + key}>{label}</label>
        <select
          id={id + key}
          value={draft[key] ?? ''}
          onChange={(event) =>
            setDraft({ ...draft, [key]: event.target.value || null })
          }
        >
          <option value="">Keine Mail senden</option>
          {templates.map((template) => (
            <option key={template.id} value={template.id}>
              {template.name}
            </option>
          ))}
        </select>
      </div>
    );
  return (
    <section aria-labelledby={id + 'heading'}>
      <h2 id={id + 'heading'}>Foto-Mails und Löschfrist</h2>
      <p>
        Beim ersten Freigeben der Fotos erhält der Hauptkontakt einmal diese
        Mail, je nach Anrede die Sie- oder die Du-Vorlage. Der Platzhalter
        Kundenportal-Link führt zu Galerie und Download.
      </p>
      <p>
        Nach Ablauf der Frist kommt die Lösch-Warnung, eine Woche später die
        letzte Warnung und eine weitere Woche später verschwinden die Fotos aus
        dem Portal; der NAS-Ordner bleibt. Ohne Vorlage wird nicht gelöscht. Der
        Platzhalter Löschdatum der Fotos nennt den Tag.
      </p>
      {draft && (
        <form
          className="company-form"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <fieldset disabled={busy}>
            <legend className="sr-only">Vorlagen für die Foto-Mail</legend>
            {select('mailTemplateFormal', 'Vorlage für Sie')}
            {select('mailTemplateInformal', 'Vorlage für Du')}
            {select('warningTemplateFormal', 'Lösch-Warnung für Sie')}
            {select('warningTemplateInformal', 'Lösch-Warnung für Du')}
            {select('finalTemplateFormal', 'Letzte Warnung für Sie')}
            {select('finalTemplateInformal', 'Letzte Warnung für Du')}
            <div className="company-field">
              <label htmlFor={id + 'days'}>
                Fotos im Portal (Tage ab Freigabe)
              </label>
              <input
                id={id + 'days'}
                type="number"
                inputMode="numeric"
                min={1}
                max={365}
                required
                value={draft.retentionDays}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    retentionDays: Number(event.target.value),
                  })
                }
              />
            </div>
          </fieldset>
          <SaveButton
            busy={busy}
            saved={message === 'Vorlagen für die Foto-Mail gespeichert.'}
            className="secondary-action"
            disabled={busy}
          >
            Vorlagen speichern
          </SaveButton>
        </form>
      )}
      <p role={alert ? 'alert' : 'status'}>{message}</p>
    </section>
  );
}
