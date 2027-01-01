import { SaveButton } from './SaveButton.js';
import {
  useEffect,
  useId,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { InquiryPreview } from './InquiryPreview.js';
import { ModalDialog } from './ModalDialog.js';
import {
  InquiryLayoutBuilder,
  type DefinitionField,
} from './InquiryLayoutBuilder.js';
import {
  formStyle,
  type FormSettings,
  type Style,
} from './inquiry-form-style.js';
import { HexInput } from './HexInput.js';
import { StatusLine } from './StatusLine.js';

// FORM-01: Bookitup's settings -> Integrationen -> Kontaktformulare. A list of
// forms; a form opens with the areas Einstellungen, Formular and
// Webseitenansicht. Saved settings are a draft until they are published
// (FORM-02); the worker then delivers them to the public gateway.

type Summary = {
  id: string;
  name: string;
  createdAt: string;
  submissions: number;
  archived: boolean;
};
type Form = {
  id: string;
  publicId: string;
  archived: boolean;
  embed: { gatewayOrigin: string | null; scriptUrl: string | null };
  name: string;
  domain: string;
  settings: FormSettings;
  fields: DefinitionField[];
  version: number;
  publication: {
    revision: number;
    publishedAt: string;
    deliveredAt: string | null;
  } | null;
  changed: boolean;
};
type Colors = Pick<Style['form'], 'background' | 'labelColor'> &
  Pick<Style['form'], 'choiceColor' | 'linkColor'> & {
    field: Pick<
      Style['field'],
      | 'background'
      | 'textColor'
      | 'borderColor'
      | 'focusColor'
      | 'requiredColor'
    >;
    button: Pick<Style['button'], 'background' | 'textColor' | 'hoverColor'>;
  };

// Bookitup offers colour presets; choosing one fills the colour fields.
const presets: Record<string, [string, Colors]> = {
  light: [
    'Hell',
    {
      background: '#ffffff',
      labelColor: '#202d29',
      choiceColor: '#176b52',
      linkColor: '#176b52',
      field: {
        background: '#fafcfd',
        textColor: '#202d29',
        borderColor: '#9facbb',
        focusColor: '#137a69',
        requiredColor: '#a62c22',
      },
      button: {
        background: '#176b52',
        textColor: '#ffffff',
        hoverColor: '#0b5144',
      },
    },
  ],
  dark: [
    'Dunkel',
    {
      background: '#1b1f1d',
      labelColor: '#e4ede7',
      choiceColor: '#91d3b4',
      linkColor: '#91d3b4',
      field: {
        background: '#262d29',
        textColor: '#e4ede7',
        borderColor: '#738a7b',
        focusColor: '#a4e4c1',
        requiredColor: '#f3b2a8',
      },
      button: {
        background: '#91d3b4',
        textColor: '#11291e',
        hoverColor: '#b2e5cb',
      },
    },
  ],
  nature: [
    'Natur',
    {
      background: '#f4f1e8',
      labelColor: '#3b3a2e',
      choiceColor: '#5a7d3a',
      linkColor: '#4d6b31',
      field: {
        background: '#fffdf7',
        textColor: '#3b3a2e',
        borderColor: '#b9b29a',
        focusColor: '#5a7d3a',
        requiredColor: '#a6452c',
      },
      button: {
        background: '#5a7d3a',
        textColor: '#ffffff',
        hoverColor: '#46632c',
      },
    },
  ],
};
const fonts = ['Arial', 'Georgia', 'Helvetica', 'Lato', 'Open Sans', 'Roboto'];

export function InquiryFormsPanel({ csrfToken }: { csrfToken: string }) {
  const [forms, setForms] = useState<Summary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  // FORM-05a: new forms and archived ones.
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  async function create() {
    setBusy(true);
    setCreateError('');
    try {
      const response = await fetch('/api/v1/inquiry-forms', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ name }),
      });
      if (!response.ok) {
        setCreateError(
          response.status === 403
            ? 'Nur Administratoren können Formulare anlegen.'
            : 'Das Formular konnte nicht angelegt werden. Bitte erneut versuchen.',
        );
        return;
      }
      const created = (await response.json()) as { id: string };
      setCreating(false);
      setName('');
      setOpen(created.id);
    } catch {
      setCreateError(
        'Das Formular konnte nicht angelegt werden. Bitte erneut versuchen.',
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    let active = true;
    setFailed(false);
    void fetch('/api/v1/inquiry-forms')
      .then(async (response) => {
        if (!response.ok) throw Error('load');
        const rows = (await response.json()) as Summary[];
        if (active) setForms(rows);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [revision]);
  if (open)
    return (
      <InquiryFormRecord
        key={open}
        id={open}
        csrfToken={csrfToken}
        onOpen={setOpen}
        onClose={() => {
          setOpen(null);
          setRevision((value) => value + 1);
        }}
      />
    );
  return (
    <section className="inquiry-forms" aria-labelledby="inquiry-forms-heading">
      <div className="section-heading">
        <h2 id="inquiry-forms-heading">Kontaktformulare</h2>
        {!creating && (
          <button type="button" onClick={() => setCreating(true)}>
            Neues Kontaktformular
          </button>
        )}
      </div>
      {creating && (
        <form
          className="inquiry-forms-create"
          aria-label="Neues Kontaktformular"
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
        >
          <div className="field">
            <label htmlFor="inquiry-form-new-name">Bezeichnung *</label>
            <input
              id="inquiry-form-new-name"
              value={name}
              required
              maxLength={120}
              autoFocus
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <button type="submit" disabled={busy || !name.trim()}>
            {busy ? 'Wird angelegt …' : 'Anlegen'}
          </button>
          <button
            type="button"
            className="secondary-action"
            onClick={() => {
              setCreating(false);
              setName('');
              setCreateError('');
            }}
          >
            Abbrechen
          </button>
          {createError && <p role="alert">{createError}</p>}
        </form>
      )}
      <p className="inquiry-forms-intro">
        Gestalte das Anfrageformular Deiner Webseite: Texte, Danke-Nachricht und
        Aussehen.
      </p>
      {failed ? (
        <div role="alert">
          <p>Die Formulare konnten nicht geladen werden.</p>
          <button type="button" onClick={() => setRevision((v) => v + 1)}>
            Erneut laden
          </button>
        </div>
      ) : !forms ? (
        <p role="status">Formulare werden geladen …</p>
      ) : (
        <>
          {forms.some((form) => form.archived) && (
            <label className="inquiry-forms-archived">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(event) => setShowArchived(event.target.checked)}
              />
              <span>Archivierte Formulare anzeigen</span>
            </label>
          )}
          <table className="report-table inquiry-forms-table">
            <thead>
              <tr>
                <th scope="col">Bezeichnung</th>
                <th scope="col">Erstellungsdatum</th>
                <th scope="col">Einsendungen</th>
              </tr>
            </thead>
            <tbody>
              {forms
                .filter((form) => showArchived || !form.archived)
                .map((form) => (
                  <tr key={form.id}>
                    <th scope="row">
                      <a
                        href={'#settings-inquiry'}
                        onClick={(event) => {
                          event.preventDefault();
                          setOpen(form.id);
                        }}
                      >
                        {form.name}
                      </a>
                      {form.archived && (
                        <span className="inquiry-form-badge">Archiviert</span>
                      )}
                    </th>
                    <td>
                      {new Date(form.createdAt).toLocaleDateString('de-DE', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                      })}
                    </td>
                    <td>{form.submissions}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}

type Area = 'settings' | 'fields' | 'site' | 'code';
const areas: [Area, string][] = [
  ['settings', 'Einstellungen'],
  ['fields', 'Formular'],
  ['site', 'Webseitenansicht'],
  ['code', 'Code'],
];

function InquiryFormRecord({
  id,
  csrfToken,
  onOpen,
  onClose,
}: {
  id: string;
  csrfToken: string;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<Form | null>(null);
  const [draft, setDraft] = useState<Form | null>(null);
  const [area, setArea] = useState<Area>('settings');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState('');
  // DESIGN-66 (Nr. 31): the publish act waits for a dialog that first lists
  // what the saved draft changes against the published revision.
  const [changesOpen, setChangesOpen] = useState(false);
  const [toolError, setToolError] = useState('');
  // FORM-05a: duplicate, archive and restore from the form's header.
  async function tool(action: 'duplicate' | 'archive' | 'restore') {
    if (!form) return;
    setToolError('');
    setBusy(true);
    try {
      const response = await fetch(
        '/api/v1/inquiry-forms/' + id + '/' + action,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify(
            action === 'duplicate' ? {} : { version: form.version },
          ),
        },
      );
      if (!response.ok) {
        setToolError(
          response.status === 409
            ? 'Das Formular wurde inzwischen geändert. Bitte die Seite neu laden.'
            : response.status === 403
              ? 'Nur Administratoren können Formulare verwalten.'
              : 'Die Aktion ist fehlgeschlagen. Bitte erneut versuchen.',
        );
        return;
      }
      const next = (await response.json()) as Form;
      if (action === 'duplicate') onOpen(next.id);
      else {
        setForm(next);
        setDraft(next);
      }
    } catch {
      setToolError('Die Aktion ist fehlgeschlagen. Bitte erneut versuchen.');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    let active = true;
    void fetch('/api/v1/inquiry-forms/' + id)
      .then(async (response) => {
        if (!response.ok) throw Error('load');
        const value = (await response.json()) as Form;
        if (active) {
          setForm(value);
          setDraft(value);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [id]);
  const dirty = JSON.stringify(form) !== JSON.stringify(draft);
  const settings = draft?.settings;
  function change(next: (settings: FormSettings) => FormSettings) {
    setMessage('');
    setDraft((current) =>
      current ? { ...current, settings: next(current.settings) } : current,
    );
  }
  const style = (patch: (style: Style) => Style) =>
    change((current) => ({ ...current, style: patch(current.style) }));

  async function save() {
    if (!draft) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/v1/inquiry-forms/' + id, {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({
          name: draft.name,
          domain: draft.domain,
          settings: draft.settings,
          version: draft.version,
        }),
      });
      if (!response.ok) {
        setError(
          response.status === 409
            ? 'Das Formular wurde inzwischen geändert. Bitte die Seite neu laden.'
            : response.status === 403
              ? 'Nur Administratoren können Formulare ändern.'
              : 'Bitte die markierten Angaben prüfen. Die Domain beginnt mit https://, die Danke-Seite ebenso.',
        );
        return;
      }
      const saved = (await response.json()) as Form;
      setForm(saved);
      setDraft(saved);
      setMessage('Gespeichert.');
    } catch {
      setError('Speichern fehlgeschlagen. Bitte erneut versuchen.');
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    if (!form) return;
    setPublishing(true);
    setPublishError('');
    try {
      const response = await fetch('/api/v1/inquiry-forms/' + id + '/publish', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ version: form.version }),
      });
      if (!response.ok) {
        setPublishError(
          response.status === 409
            ? 'Das Formular wurde inzwischen geändert. Bitte die Seite neu laden.'
            : response.status === 403
              ? 'Nur Administratoren können Formulare veröffentlichen.'
              : 'Veröffentlichen fehlgeschlagen. Bitte erneut versuchen.',
        );
        return;
      }
      const published = (await response.json()) as Form;
      setForm(published);
      setDraft(published);
    } catch {
      setPublishError(
        'Veröffentlichen fehlgeschlagen. Bitte erneut versuchen.',
      );
    } finally {
      setPublishing(false);
    }
  }

  const actions = (
    <>
      <div className="inquiry-form-actions">
        <SaveButton
          busy={busy}
          saved={message === 'Gespeichert.'}
          type="submit"
          disabled={busy || !dirty}
        >
          {busy ? 'Wird gespeichert …' : 'Speichern'}
        </SaveButton>
        {dirty && (
          <button
            type="button"
            className="secondary-action"
            onClick={() => setDraft(form)}
          >
            Verwerfen
          </button>
        )}
        <StatusLine message={message} />
      </div>
      {error && <p role="alert">{error}</p>}
    </>
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save();
  };

  return (
    <section className="inquiry-form-record" aria-label="Kontaktformular">
      <nav className="contact-record-crumbs" aria-label="Brotkrume">
        <button
          type="button"
          className="tertiary-action"
          data-back="view"
          aria-label="Kontaktformulare – Formular schließen"
          onClick={onClose}
        >
          Kontaktformulare
        </button>
        <span aria-hidden="true">/</span>
        <span className="contact-record-crumb-current">
          {form?.name ?? '…'}
        </span>
      </nav>
      <h2 className="sr-only">{form?.name ?? 'Kontaktformular'}</h2>
      {form && (
        <div className="inquiry-form-tools">
          <button
            type="button"
            className="secondary-action"
            disabled={busy}
            onClick={() => void tool('duplicate')}
          >
            Duplizieren
          </button>
          {!form.archived && (
            <button
              type="button"
              className="secondary-action"
              disabled={busy || dirty}
              onClick={() => void tool('archive')}
            >
              Archivieren
            </button>
          )}
          {toolError && <p role="alert">{toolError}</p>}
        </div>
      )}
      {failed ? (
        <p role="alert">Das Formular konnte nicht geladen werden.</p>
      ) : !draft || !settings ? (
        <p role="status">Formular wird geladen …</p>
      ) : (
        <>
          <nav className="inquiry-form-areas" aria-label="Formular-Bereiche">
            {areas.map(([value, text]) => (
              <button
                key={value}
                type="button"
                aria-current={area === value ? 'page' : undefined}
                onClick={() => setArea(value)}
              >
                {text}
              </button>
            ))}
          </nav>
          {form!.archived ? (
            <div className="inquiry-publish">
              <p role="status">
                Archiviert. Das Formular ist ausgeblendet und nimmt keine
                Änderungen an; bereits eingebundene Formulare senden weiter.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void tool('restore')}
              >
                Wiederherstellen
              </button>
            </div>
          ) : (
            <PublishBar
              form={form!}
              dirty={dirty}
              busy={publishing}
              error={publishError}
              onPublish={() => setChangesOpen(true)}
            />
          )}
          {changesOpen && (
            <PublishChangesDialog
              formId={id}
              onConfirm={() => {
                setChangesOpen(false);
                void publish();
              }}
              onClose={() => setChangesOpen(false)}
            />
          )}
          {area === 'settings' && (
            <form className="inquiry-form-settings" onSubmit={submit}>
              <h3>Allgemein</h3>
              <Text
                label="Bezeichnung"
                value={draft.name}
                required
                maxLength={120}
                onChange={(name) => {
                  setMessage('');
                  setDraft({ ...draft, name });
                }}
              />
              <Text
                label="Domain"
                value={draft.domain}
                type="url"
                required
                maxLength={200}
                hint="Die Webseite, auf der das Formular eingebunden ist, z. B. https://meine-firma.de."
                onChange={(domain) => {
                  setMessage('');
                  setDraft({ ...draft, domain });
                }}
              />
              <h3>Formular absenden</h3>
              <Text
                label="Absende-Button-Beschriftung"
                value={settings.submitLabel}
                required
                maxLength={60}
                onChange={(submitLabel) =>
                  change((s) => ({ ...s, submitLabel }))
                }
              />
              <Text
                label="Dankestext"
                value={settings.thankYouText}
                multiline
                maxLength={1000}
                hint="Wird nach dem Absenden angezeigt."
                onChange={(thankYouText) =>
                  change((s) => ({ ...s, thankYouText }))
                }
              />
              <Text
                label="Optional: Link zu deiner Danke-Seite"
                value={settings.thankYouUrl}
                type="url"
                maxLength={500}
                hint="Falls du eine Danke-Seite hast, leitet das Formular nach dem Absenden dorthin weiter."
                onChange={(thankYouUrl) =>
                  change((s) => ({ ...s, thankYouUrl }))
                }
              />
              <h3>Stile</h3>
              <label className="field">
                <span>Vorlagen für oft verwendete Farben</span>
                <select
                  value=""
                  onChange={(event) => {
                    const preset = presets[event.target.value];
                    if (preset)
                      style((s) => ({
                        ...s,
                        form: {
                          ...s.form,
                          background: preset[1].background,
                          labelColor: preset[1].labelColor,
                          choiceColor: preset[1].choiceColor,
                          linkColor: preset[1].linkColor,
                        },
                        field: { ...s.field, ...preset[1].field },
                        button: { ...s.button, ...preset[1].button },
                      }));
                  }}
                >
                  <option value="">Vorlage übernehmen …</option>
                  {Object.entries(presets).map(([value, [text]]) => (
                    <option key={value} value={value}>
                      {text}
                    </option>
                  ))}
                </select>
              </label>
              <Text
                label="Schriftart"
                value={settings.style.fontFamily}
                maxLength={200}
                list={fonts}
                hint="Eine vorgegebene oder die Schrift Deiner Webseite. Mehrere Schriftarten mit Komma trennen; leer nutzt die Systemschrift."
                onChange={(fontFamily) => style((s) => ({ ...s, fontFamily }))}
              />
              <Pixels
                label="Schriftgröße"
                value={settings.style.fontSize}
                min={12}
                max={24}
                onChange={(fontSize) => style((s) => ({ ...s, fontSize }))}
              />
              <StyleGroup
                title="Formular"
                preview={
                  <div className="site-form-sample">
                    <p className="site-label">Kontaktformular</p>
                    <p>Erzähl uns kurz von deinem Anliegen.</p>
                    <label className="site-check">
                      <input type="checkbox" defaultChecked />
                      <span>
                        Ich akzeptiere die{' '}
                        <a href="#settings-inquiry">Datenschutzerklärung</a>
                      </span>
                    </label>
                  </div>
                }
                style={settings.style}
              >
                <Pixels
                  label="Rundung vom Formular"
                  value={settings.style.form.radius}
                  max={40}
                  onChange={(radius) =>
                    style((s) => ({ ...s, form: { ...s.form, radius } }))
                  }
                />
                <Pixels
                  label="Abstand vom Formularrand zu den Eingabefeldern"
                  value={settings.style.form.padding}
                  max={64}
                  onChange={(padding) =>
                    style((s) => ({ ...s, form: { ...s.form, padding } }))
                  }
                />
                <div className="color-grid">
                  {(
                    [
                      ['background', 'Hintergrundfarbe'],
                      ['labelColor', 'Textfarbe der Beschriftungen'],
                      ['choiceColor', 'Checkbox- & Dropdown-Auswahl'],
                      ['linkColor', 'Linkfarbe'],
                    ] as const
                  ).map(([key, text]) => (
                    <Color
                      key={key}
                      label={text}
                      value={settings.style.form[key]}
                      onChange={(value) =>
                        style((s) => ({
                          ...s,
                          form: { ...s.form, [key]: value },
                        }))
                      }
                    />
                  ))}
                </div>
              </StyleGroup>
              <StyleGroup
                title="Feld"
                preview={
                  <div className="site-field-sample">
                    <label className="site-label" htmlFor="site-sample-name">
                      Vor- und Nachname <span className="site-required">*</span>
                    </label>
                    <input id="site-sample-name" placeholder="Max Mustermann" />
                    <p>Klicke in das Feld, um die Fokusfarbe zu sehen.</p>
                  </div>
                }
                style={settings.style}
              >
                <label className="field">
                  <span>Schriftdicke der Feldbezeichnungen</span>
                  <select
                    value={settings.style.field.labelWeight}
                    onChange={(event) =>
                      style((s) => ({
                        ...s,
                        field: {
                          ...s.field,
                          labelWeight: event.target
                            .value as Style['field']['labelWeight'],
                        },
                      }))
                    }
                  >
                    <option value="normal">Normal</option>
                    <option value="bold">Fett</option>
                  </select>
                </label>
                <Pixels
                  label="Rundung der Eingabefelder"
                  value={settings.style.field.radius}
                  max={40}
                  onChange={(radius) =>
                    style((s) => ({ ...s, field: { ...s.field, radius } }))
                  }
                />
                <label className="field">
                  <span>Randdicke der Eingabefelder</span>
                  <select
                    value={settings.style.field.border}
                    onChange={(event) =>
                      style((s) => ({
                        ...s,
                        field: {
                          ...s.field,
                          border: event.target
                            .value as Style['field']['border'],
                        },
                      }))
                    }
                  >
                    <option value="none">Kein Rand</option>
                    <option value="thin">Dünn</option>
                    <option value="medium">Mittel</option>
                    <option value="thick">Dick</option>
                  </select>
                </label>
                <div className="color-grid">
                  {(
                    [
                      ['background', 'Hintergrundfarbe'],
                      ['textColor', 'Textfarbe der Eingaben'],
                      ['borderColor', 'Rahmenfarbe'],
                      ['focusColor', 'Rahmenfarbe bei Fokus'],
                      ['requiredColor', 'Sternchenfarbe für Pflichtfelder'],
                    ] as const
                  ).map(([key, text]) => (
                    <Color
                      key={key}
                      label={text}
                      value={settings.style.field[key]}
                      onChange={(value) =>
                        style((s) => ({
                          ...s,
                          field: { ...s.field, [key]: value },
                        }))
                      }
                    />
                  ))}
                </div>
              </StyleGroup>
              <StyleGroup
                title="Absendebutton"
                preview={
                  <div className="site-button-sample">
                    <button type="button">{settings.submitLabel}</button>
                  </div>
                }
                style={settings.style}
              >
                <label className="field">
                  <span>Ausrichtung</span>
                  <select
                    value={settings.style.button.align}
                    onChange={(event) =>
                      style((s) => ({
                        ...s,
                        button: {
                          ...s.button,
                          align: event.target.value as Style['button']['align'],
                        },
                      }))
                    }
                  >
                    <option value="left">Links</option>
                    <option value="center">Zentriert</option>
                    <option value="right">Rechts</option>
                    <option value="stretch">Volle Breite</option>
                  </select>
                </label>
                <Pixels
                  label="Rundung vom Absendebutton"
                  value={settings.style.button.radius}
                  max={40}
                  onChange={(radius) =>
                    style((s) => ({ ...s, button: { ...s.button, radius } }))
                  }
                />
                <div className="color-grid">
                  {(
                    [
                      ['background', 'Hintergrundfarbe'],
                      ['textColor', 'Textfarbe'],
                      ['hoverColor', 'Hoverfarbe'],
                    ] as const
                  ).map(([key, text]) => (
                    <Color
                      key={key}
                      label={text}
                      value={settings.style.button[key]}
                      onChange={(value) =>
                        style((s) => ({
                          ...s,
                          button: { ...s.button, [key]: value },
                        }))
                      }
                    />
                  ))}
                </div>
              </StyleGroup>
              {actions}
            </form>
          )}
          {area === 'fields' && (
            <form className="inquiry-form-settings" onSubmit={submit}>
              <InquiryLayoutBuilder
                layout={settings.layout}
                fields={draft.fields}
                onChange={(layout) => change((s) => ({ ...s, layout }))}
              />
              {actions}
            </form>
          )}
          {area === 'site' && <InquiryPreview settings={settings} />}
          {area === 'code' && <EmbedCode form={form!} />}
        </>
      )}
    </section>
  );
}

// FORM-05a: Bookitup's Code area - the form's embed code to copy into the
// website. Addresses not configured stay visible placeholders.
function EmbedCode({ form }: { form: Form }) {
  const [copied, setCopied] = useState('');
  const host = 'ak-anfrage-' + form.publicId;
  const gateway = form.embed.gatewayOrigin ?? 'https://gateway.example.invalid';
  const script =
    form.embed.scriptUrl ??
    'https://www.example.invalid/inquiry-widget/inquiry-widget.js';
  const code = [
    `<div id="${host}"></div>`,
    '<script type="module">',
    `  import { mountInquiryForm } from '${script}';`,
    `  mountInquiryForm(document.getElementById('${host}'), {`,
    `    gatewayOrigin: '${gateway}',`,
    `    formId: '${form.publicId}',`,
    '  });',
    '</script>',
  ].join('\n');
  return (
    <section className="inquiry-embed" aria-labelledby="inquiry-embed-heading">
      <h3 id="inquiry-embed-heading">Einbettcode</h3>
      <p>
        Füge diesen Code auf Deiner Webseite dort ein, wo das Formular
        erscheinen soll. Es zeigt den zuletzt veröffentlichten Stand.
      </p>
      {(!form.embed.gatewayOrigin || !form.embed.scriptUrl) && (
        <p className="inquiry-embed-note">
          Die Adressen von Gateway und Widget sind noch nicht eingerichtet
          (AK_GATEWAY_ORIGIN, AK_INQUIRY_WIDGET_URL). Ersetze die
          example.invalid-Adressen vor dem Einbinden.
        </p>
      )}
      {!form.publication && (
        <p className="inquiry-embed-note">
          Noch nicht veröffentlicht: Das Formular ist erst nach dem
          Veröffentlichen auf der Webseite erreichbar.
        </p>
      )}
      <div className="field">
        <label htmlFor="inquiry-embed-code">Code für {form.name}</label>
        <textarea
          id="inquiry-embed-code"
          readOnly
          rows={8}
          spellCheck={false}
          value={code}
          onFocus={(event) => event.currentTarget.select()}
        />
      </div>
      <PrefillParameters layout={form.settings.layout} />
      <div className="inquiry-form-actions">
        <button
          type="button"
          onClick={() => {
            const failed = () =>
              setCopied('Kopieren nicht möglich. Bitte den Code markieren.');
            if (!('clipboard' in navigator)) return failed();
            void navigator.clipboard
              .writeText(code)
              .then(() => setCopied('Code kopiert.'), failed);
          }}
        >
          Code kopieren
        </button>
        <p role="status">{copied}</p>
      </div>
    </section>
  );
}

// FORM-05c: the page address prefills fields by these parameter names.
function PrefillParameters({ layout }: { layout: FormSettings['layout'] }) {
  const rows = (layout ?? []).flatMap((item) =>
    item.kind === 'field'
      ? [[item.label, item.name]]
      : item.kind === 'custom'
        ? [[item.label, item.key]]
        : [],
  );
  if (!rows.length) return null;
  return (
    <section className="inquiry-prefill" aria-labelledby="inquiry-prefill">
      <h3 id="inquiry-prefill">Vorausfüllen über die Seitenadresse</h3>
      <p>
        Hängt die Seite mit dem Formular diese Parameter an ihre Adresse an,
        sind die Felder schon ausgefüllt, zum Beispiel{' '}
        <code>?{rows[0]![1]}=…</code>. Auswahlfelder übernehmen nur angebotene
        Möglichkeiten, Checkboxen <code>ja</code>, Datumsangaben das Format{' '}
        <code>JJJJ-MM-TT</code>; eine Mehrfachauswahl darf den Parameter
        mehrfach nennen.
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">Feld</th>
            <th scope="col">Parameter</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, name]) => (
            <tr key={name}>
              <td>{label}</td>
              <td>
                <code>{name}</code>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

// Bookitup shows "Änderungen entdeckt" with a publish button above the form.
// DESIGN-66 (Nr. 31): the readable words for the diff keys of
// GET /api/v1/inquiry-forms/:id/changes.
const changeLabels: Record<string, string> = {
  required: 'Pflicht',
  condition: 'Bedingung',
  label: 'Bezeichnung',
  placeholder: 'Platzhalter',
  options: 'Optionen',
  width: 'Breite',
  type: 'Typ',
  text: 'Text',
};

type PublishChangeRow = {
  status: 'added' | 'removed' | 'changed';
  kind: 'field' | 'custom' | 'text';
  name?: string;
  label: string;
  changes: string[];
};

/**
 * DESIGN-66 (Nr. 31): before publishing, the dialog lists what the saved
 * draft changes against the newest published revision (or the standard form).
 * The list is an aid, not a gate: a failing comparison says so and the
 * explicit confirm still publishes. Abbrechen and the backdrop keep the draft.
 */
function PublishChangesDialog({
  formId,
  onConfirm,
  onClose,
}: {
  formId: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const headingId = useId(),
    [rows, setRows] = useState<PublishChangeRow[] | null>(null),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    fetch(`/api/v1/inquiry-forms/${formId}/changes`)
      .then(async (response) => {
        if (!response.ok) throw new Error('changes');
        const body = (await response.json()) as { rows: PublishChangeRow[] };
        if (active) setRows(body.rows);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [formId]);
  return (
    <ModalDialog
      className="form-dialog"
      aria-labelledby={headingId}
      dismissOnBackdrop
      onDismiss={onClose}
    >
      <header className="form-dialog-header">
        <h3 id={headingId}>Änderungen vor der Veröffentlichung</h3>
      </header>
      {failed ? (
        <p role="alert">Die Änderungen konnten nicht geladen werden.</p>
      ) : !rows ? (
        <p>Wird geprüft …</p>
      ) : rows.length === 0 ? (
        <p>Keine Feldänderungen.</p>
      ) : (
        <ul>
          {rows.map((row, index) => (
            <li key={index}>
              {(row.status === 'added'
                ? 'Neu'
                : row.status === 'removed'
                  ? 'Entfernt'
                  : 'Geändert') +
                ': ' +
                row.label +
                (row.changes.length
                  ? ' – ' +
                    row.changes
                      .map((change) => changeLabels[change] ?? change)
                      .join(', ')
                  : '')}
            </li>
          ))}
        </ul>
      )}
      {/* DESIGN-66 (Nr. 31): the fictional example names every answer's
          target field on the way to the event takeover; it sends, reserves
          and stores nothing. */}
      <details>
        <summary>Beispiel: Weg bis zur Eventübernahme</summary>
        <p>
          Fiktives Beispiel: es wird keine Anfrage gesendet, nichts reserviert
          und nichts gespeichert.
        </p>
        <ul>
          <li>Fiktiver Vorname und Nachname → Kontakt: Name</li>
          <li>Fiktive E-Mail-Adresse → Kontakt: E-Mail</li>
          <li>Fiktive Telefonnummer → Kontakt: Telefon</li>
          <li>Fiktives Datum → Event: Veranstaltungsdatum</li>
          <li>Fiktiver Ort → Event: Veranstaltungsort</li>
          <li>Fiktives Paket → Event: Beschreibung (Paketwunsch)</li>
          <li>Fiktiver Kommentar → Event: Beschreibung</li>
          {(rows ?? [])
            .filter((row) => row.status === 'added' && row.kind === 'custom')
            .map((row) => (
              <li key={row.name ?? row.label}>
                {row.label} → Event: Beschreibung
              </li>
            ))}
          <li>
            Fiktive sehr lange Antwort → Nur im Original (vollständige Anfrage)
          </li>
        </ul>
      </details>
      <div className="form-dialog-footer">
        <button type="button" className="secondary-action" onClick={onClose}>
          Abbrechen
        </button>
        <button type="button" className="primary-action" onClick={onConfirm}>
          Veröffentlichen
        </button>
      </div>
    </ModalDialog>
  );
}

function PublishBar({
  form,
  dirty,
  busy,
  error,
  onPublish,
}: {
  form: Form;
  dirty: boolean;
  busy: boolean;
  error: string;
  onPublish: () => void;
}) {
  const { publication, changed } = form;
  const when = (iso: string) =>
    new Date(iso).toLocaleString('de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  const pending = !publication || changed;
  const text = !publication
    ? 'Noch nicht veröffentlicht. Die Webseite zeigt das Standardformular.'
    : changed
      ? 'Änderungen entdeckt. Veröffentliche sie, damit sie auf der Webseite erscheinen.'
      : publication.deliveredAt
        ? `Veröffentlicht am ${when(publication.deliveredAt)} (Stand ${publication.revision}).`
        : `Stand ${publication.revision} veröffentlicht. Er wird bei der nächsten Synchronisierung an die Webseite übertragen.`;
  return (
    <div className="inquiry-publish" data-pending={pending || undefined}>
      <p role="status">{text}</p>
      {pending && (
        <div className="inquiry-publish-action">
          <button
            type="button"
            disabled={busy || dirty}
            aria-describedby={dirty ? 'inquiry-publish-hint' : undefined}
            onClick={onPublish}
          >
            {busy ? 'Wird veröffentlicht …' : 'Veröffentlichen'}
          </button>
          {dirty && (
            <span id="inquiry-publish-hint">Bitte zuerst speichern.</span>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

function StyleGroup({
  title,
  children,
  preview,
  style,
}: {
  title: string;
  children: ReactNode;
  preview: ReactNode;
  style: Style;
}) {
  return (
    <fieldset className="inquiry-style-group">
      <legend>{title}</legend>
      <div className="inquiry-style-controls">{children}</div>
      <div
        className="inquiry-site inquiry-style-preview"
        style={formStyle(style)}
        aria-label={'Vorschau ' + title}
        role="group"
      >
        {preview}
      </div>
    </fieldset>
  );
}

function Text({
  label,
  value,
  onChange,
  hint,
  multiline,
  list,
  ...input
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  multiline?: boolean;
  list?: string[];
  required?: boolean;
  maxLength: number;
  type?: string;
}) {
  const id = useId();
  const { type, ...rest } = input;
  const props = {
    id,
    value,
    'aria-describedby': hint ? id + '-hint' : undefined,
    onChange: (event: { target: { value: string } }) =>
      onChange(event.target.value),
    ...rest,
  };
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {input.required && ' *'}
      </label>
      {multiline ? (
        <textarea rows={3} {...props} />
      ) : (
        <input {...props} type={type} list={list ? id + '-list' : undefined} />
      )}
      {list && (
        <datalist id={id + '-list'}>
          {list.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>
      )}
      {hint && (
        <small id={id + '-hint'} className="field-hint">
          {hint}
        </small>
      )}
    </div>
  );
}

function Pixels({
  label,
  value,
  onChange,
  min = 0,
  max,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max: number;
}) {
  return (
    <label className="field pixel-field">
      <span>{label}</span>
      <span className="pixel-input">
        <input
          aria-label={label + ' in Pixel'}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={1}
          value={value}
          onChange={(event) => {
            const next = Math.round(Number(event.target.value));
            if (Number.isFinite(next))
              onChange(Math.min(max, Math.max(min, next)));
          }}
        />
        <span aria-hidden="true">px</span>
      </span>
    </label>
  );
}

/** A colour, or none (Bookitup's checkered swatch). */
function Color({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="color-field" data-empty={value ? undefined : ''}>
      <input
        id={id}
        type="color"
        value={value || '#ffffff'}
        onChange={(event) => onChange(event.target.value)}
      />
      <label htmlFor={id}>{label}</label>
      <HexInput label={label} value={value} onChange={onChange} />
      <button
        type="button"
        className="tertiary-action"
        aria-label={label + ': keine Farbe'}
        aria-pressed={!value}
        onClick={() => onChange('')}
      >
        Keine
      </button>
    </div>
  );
}
