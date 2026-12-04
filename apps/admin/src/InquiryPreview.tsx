import { useEffect, useId, useState } from 'react';
import {
  formStyle,
  type FormSettings,
  type LayoutItem,
} from './inquiry-form-style.js';
type Definition = {
  title: string;
  privacyNotice: string;
  privacyUrl: string;
  fields: {
    name: string;
    label: string;
    type: 'text' | 'email' | 'date' | 'tel' | 'select' | 'textarea';
    required: boolean;
    options?: { value: string; label: string }[];
  }[];
};
/** The published website order before FORM-03. */
function defaultLayout(definition: Definition): LayoutItem[] {
  return definition.fields.map((field) => ({
    kind: 'field',
    name: field.name,
    label: field.name === 'comment' ? 'Details zur Veranstaltung' : field.label,
    placeholder: '',
    required: field.required,
    width: ['package', 'comment'].includes(field.name) ? 'full' : 'half',
  }));
}
/** FORM-01: with settings it is the form's Webseitenansicht in their look. */
export function InquiryPreview({ settings }: { settings?: FormSettings }) {
  const id = useId();
  const [definition, setDefinition] = useState<Definition | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    let active = true;
    setFailed(false);
    void fetch('/api/v1/website-inquiries/form-definition')
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const value = (await response.json()) as Definition;
        if (active) setDefinition(value);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [revision]);
  return (
    <section className="inquiry-preview" aria-label="Website-Formularvorschau">
      <h3>Webseitenansicht</h3>
      <p>
        So erscheint das Formular mit den aktuellen Einstellungen. Diese Ansicht
        sendet keine Anfrage und speichert keine Eingaben.
      </p>
      {!definition ? (
        failed ? (
          <div role="alert">
            <p>
              Das Formular konnte nicht geladen werden. Bitte erneut versuchen.
            </p>
            <button onClick={() => setRevision((value) => value + 1)}>
              Erneut laden
            </button>
          </div>
        ) : (
          <p role="status">Formular wird geladen …</p>
        )
      ) : (
        <form
          className={settings ? 'inquiry-site' : undefined}
          style={settings ? formStyle(settings.style) : undefined}
          onChange={() => setChecked(false)}
          onSubmit={(event) => {
            event.preventDefault();
            setChecked(true);
          }}
        >
          <fieldset>
            <legend>{definition.title}</legend>
            <p id={id + '-required'}>
              Mit * markierte Felder sind Pflichtangaben.
            </p>
            {(settings?.layout ?? defaultLayout(definition)).map(
              (item, index) => {
                const wide = item.width === 'full' ? ' inquiry-wide' : '';
                if (item.kind === 'heading')
                  return (
                    <h4 key={index} className={'site-heading' + wide}>
                      {item.text}
                    </h4>
                  );
                if (item.kind !== 'field')
                  return (
                    <p key={index} className={'site-' + item.kind + wide}>
                      {item.text}
                    </p>
                  );
                const known = definition.fields.find(
                  (f) => f.name === item.name,
                );
                if (!known) return null;
                const field = {
                  ...known,
                  label: item.label,
                  required: item.required,
                };
                const placeholder = item.placeholder || undefined;
                return (
                  <div key={field.name} className={'inquiry-field' + wide}>
                    <label htmlFor={id + '-' + field.name}>
                      {field.label}
                      {field.required ? (
                        <>
                          {' '}
                          <span className="site-required">*</span>
                        </>
                      ) : (
                        ' (optional)'
                      )}
                    </label>
                    {field.type === 'textarea' ? (
                      <textarea
                        id={id + '-' + field.name}
                        name={field.name}
                        required={field.required}
                        placeholder={placeholder}
                        maxLength={5000}
                        rows={4}
                      />
                    ) : field.type === 'select' ? (
                      <select
                        id={id + '-' + field.name}
                        name={field.name}
                        required={field.required}
                        defaultValue=""
                      >
                        <option value="">
                          {placeholder ?? 'Noch nicht entschieden'}
                        </option>
                        {field.options!.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id={id + '-' + field.name}
                        name={field.name}
                        type={field.type}
                        required={field.required}
                        placeholder={placeholder}
                        maxLength={
                          (
                            {
                              firstName: 100,
                              lastName: 100,
                              email: 254,
                              phone: 60,
                              location: 200,
                            } as Record<string, number>
                          )[field.name]
                        }
                        pattern={
                          ['firstName', 'lastName'].includes(field.name)
                            ? '.*\\S.*'
                            : undefined
                        }
                        aria-describedby={
                          field.required ? id + '-required' : undefined
                        }
                      />
                    )}
                  </div>
                );
              },
            )}
            <p>
              {definition.privacyNotice}{' '}
              <a href={definition.privacyUrl}>Datenschutzerklärung</a>
            </p>
          </fieldset>
          <div>
            <button type="submit">
              {settings?.submitLabel ?? 'Eingaben prüfen'}
            </button>
          </div>
          {checked && (
            <p role="status">
              Die Eingaben erfüllen die Browserprüfung. Diese Vorschau hat
              nichts versendet.
            </p>
          )}
        </form>
      )}
    </section>
  );
}
