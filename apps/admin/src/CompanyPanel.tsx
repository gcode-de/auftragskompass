import { SaveButton } from './SaveButton.js';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { StatusLine } from './StatusLine.js';
import { registerUnsavedChanges } from './unsaved-changes.js';

// COMPANY-01: the business itself, entered once. Documents, customer portal,
// mails and signatures read it from here.
type Company = {
  name: string;
  street: string;
  postalCode: string;
  city: string;
  phone: string;
  email: string;
  websiteUrl: string;
  reviewUrl: string;
  taxNumber: string;
  bankAccount: string;
};
type CompanyRow = Company & { mailAddress: string; version: number };
const fields = [
  'name',
  'street',
  'postalCode',
  'city',
  'phone',
  'email',
  'websiteUrl',
  'reviewUrl',
  'taxNumber',
  'bankAccount',
] as const;
const draftOf = (row: CompanyRow) =>
  Object.fromEntries(fields.map((key) => [key, row[key]])) as Company;
/** The layout and tax pages share a version with this one. */
export const companySavedEvent = 'company-saved';

function problemOf(draft: Company): string {
  if (!draft.name.trim()) return 'Bitte den Namen deines Betriebs angeben.';
  if (!/^(|[+0-9][0-9 ()/-]*)$/.test(draft.phone.trim()))
    return 'Die Telefonnummer darf nur Ziffern, +, Klammern, / und - enthalten.';
  if (!/^(|[^\s@]+@[^\s@]+\.[^\s@]+)$/.test(draft.email.trim()))
    return 'Bitte eine gültige E-Mail-Adresse angeben.';
  if (
    ![draft.websiteUrl, draft.reviewUrl].every((value) =>
      /^(|https:\/\/\S+)$/.test(value),
    )
  )
    return 'Links bitte vollständig mit https:// angeben oder leer lassen.';
  const bank = draft.bankAccount.trim().split(/\r?\n/);
  if (bank.length > 4 || bank.some((line) => line.length > 48))
    return 'Die Bankverbindung erlaubt bis zu vier Zeilen mit je 48 Zeichen.';
  return '';
}

export function CompanyPanel({
  csrfToken,
  active,
}: {
  csrfToken: string;
  active: boolean;
}) {
  const id = useId();
  const [row, setRow] = useState<CompanyRow | null>(null),
    [draft, setDraft] = useState<Company | null>(null),
    [failed, setFailed] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [error, setError] = useState('');
  const dirty = useRef(false);
  dirty.current = Boolean(
    row && draft && fields.some((key) => draft[key] !== row[key]),
  );
  useEffect(() => registerUnsavedChanges(() => dirty.current), []);

  function accept(next: CompanyRow) {
    setRow(next);
    setDraft(draftOf(next));
  }
  async function load() {
    setFailed(false);
    setError('');
    try {
      const reply = await fetch('/api/v1/company');
      if (!reply.ok) throw new Error('load');
      accept((await reply.json()) as CompanyRow);
    } catch {
      setFailed(true);
      setError('Stammdaten nicht geladen.');
    }
  }
  useEffect(() => {
    // Opening the page again shows the current state, never over an entry.
    if (active && !dirty.current) void load();
  }, [active]);

  async function save() {
    if (!row || !draft || busy) return;
    setMessage('');
    const problem = problemOf(draft);
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      const reply = await fetch('/api/v1/company', {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({
          ...draft,
          phone: draft.phone.trim(),
          email: draft.email.trim(),
          bankAccount: draft.bankAccount.trim(),
          version: row.version,
        }),
      });
      if (reply.status === 409) {
        setError(
          'Die Angaben wurden inzwischen geändert, zum Beispiel im Dokument-Layout. Bitte die Seite neu laden.',
        );
        return;
      }
      if (!reply.ok) throw new Error('save');
      accept((await reply.json()) as CompanyRow);
      setMessage('Gespeichert.');
      window.dispatchEvent(new Event(companySavedEvent));
    } catch {
      setError('Nicht gespeichert. Deine Eingaben bleiben erhalten.');
    } finally {
      setBusy(false);
    }
  }
  const field = (
    key: keyof Company,
    label: string,
    input: {
      type?: string;
      maxLength: number;
      autoComplete?: string;
      placeholder?: string;
      hint?: ReactNode;
      rows?: number;
    },
  ) => {
    if (!draft) return null;
    const { hint, rows, ...rest } = input,
      common = {
        id: id + key,
        value: draft[key],
        'aria-describedby': hint ? id + key + 'hint' : undefined,
        onChange: (event: { target: { value: string } }) =>
          setDraft({ ...draft, [key]: event.target.value }),
      };
    return (
      <div className="company-field" data-field={key}>
        <label htmlFor={id + key}>{label}</label>
        {rows ? (
          <textarea {...common} rows={rows} maxLength={rest.maxLength} />
        ) : (
          <input {...common} {...rest} />
        )}
        {hint && <p id={id + key + 'hint'}>{hint}</p>}
      </div>
    );
  };
  return (
    <section aria-labelledby={id + 'heading'}>
      <h2 id={id + 'heading'}>Stammdaten</h2>
      <p>
        Diese Angaben stehen auf deinen Dokumenten, im Kundenportal und in
        Mails. Du pflegst sie nur hier.
      </p>
      {failed && (
        <button
          type="button"
          className="secondary-action"
          onClick={() => void load()}
        >
          Erneut laden
        </button>
      )}
      {draft && (
        <form
          className="company-form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <fieldset disabled={busy}>
            <legend>Betrieb</legend>
            {field('name', 'Name', {
              maxLength: 120,
              autoComplete: 'organization',
            })}
            {field('street', 'Straße', {
              maxLength: 120,
              autoComplete: 'street-address',
            })}
            {field('postalCode', 'Postleitzahl', {
              maxLength: 20,
              autoComplete: 'postal-code',
            })}
            {field('city', 'Ort', {
              maxLength: 80,
              autoComplete: 'address-level2',
            })}
          </fieldset>
          <fieldset disabled={busy}>
            <legend>Kontakt</legend>
            {field('phone', 'Telefon', {
              type: 'tel',
              maxLength: 40,
              autoComplete: 'tel',
            })}
            {field('email', 'E-Mail', {
              type: 'email',
              maxLength: 254,
              autoComplete: 'email',
              placeholder: row?.mailAddress ?? '',
              hint: 'Leer gilt die Adresse deines Mail-Kontos.',
            })}
            {field('websiteUrl', 'Webseite', {
              type: 'url',
              maxLength: 520,
              placeholder: 'https://',
            })}
            {field('reviewUrl', 'Link zur Google-Bewertung', {
              type: 'url',
              maxLength: 520,
              placeholder: 'https://',
              hint: 'Mit diesem Link bittet das Kundenportal unter den Fotos um eine Bewertung.',
            })}
          </fieldset>
          <fieldset disabled={busy}>
            <legend>Rechnungsangaben</legend>
            {field('taxNumber', 'Steuernummer / USt-IdNr', { maxLength: 100 })}
            {field('bankAccount', 'Bankverbindung', {
              maxLength: 198,
              rows: 4,
              hint: 'Bis zu vier Zeilen mit je 48 Zeichen.',
            })}
          </fieldset>
          <SaveButton
            busy={busy}
            saved={message === 'Gespeichert.'}
            className="primary-action"
            disabled={busy}
          >
            Speichern
          </SaveButton>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {message && <StatusLine message={message} />}
    </section>
  );
}
