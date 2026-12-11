import { useEffect, useId, useState } from 'react';

// PORTAL-04b: which mail template tells the customer that the photos are in
// the portal, one for "Sie" and one for "Du". {{portalLink}} names the link.
type Settings = {
  mailTemplateFormal: string | null;
  mailTemplateInformal: string | null;
};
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
  const select = (key: keyof Settings, label: string) =>
    draft && (
      <div>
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
      <h2 id={id + 'heading'}>Fotos verfügbar</h2>
      <p>
        Beim ersten Freigeben der Fotos erhält der Hauptkontakt einmal diese
        Mail, je nach Anrede die Sie- oder die Du-Vorlage. Der Platzhalter
        Kundenportal-Link führt zu Galerie und Download.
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
            <legend className="sr-only">Vorlagen für die Foto-Mail</legend>
            {select('mailTemplateFormal', 'Vorlage für Sie')}
            {select('mailTemplateInformal', 'Vorlage für Du')}
            <button className="secondary-action">Vorlagen speichern</button>
          </fieldset>
        </form>
      )}
      <p role={alert ? 'alert' : 'status'}>{message}</p>
    </section>
  );
}
