import { useId, useState } from 'react';

type Form = 'formal' | 'informal';
type Suggestion = {
  contactId: string;
  name: string;
  version: number;
  current: Form;
  suggested: Form;
  mails: number;
};
const label = (form: Form) => (form === 'informal' ? 'Du' : 'Sie');

// SAL-04: Du or Sie from the mails already sent, as a list to check. Nothing
// changes until a row is taken over.
export function AddressFormSuggestions({ csrfToken }: { csrfToken: string }) {
  const id = useId();
  const [rows, setRows] = useState<Suggestion[] | null>(null),
    [checked, setChecked] = useState(0),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [alert, setAlert] = useState(false);
  async function search() {
    setBusy(true);
    setAlert(false);
    setMessage('');
    try {
      const reply = await fetch('/api/v1/address-form-suggestions');
      if (!reply.ok) throw new Error('load');
      const value = (await reply.json()) as {
        checked: number;
        suggestions: Suggestion[];
      };
      setRows(value.suggestions);
      setChecked(value.checked);
    } catch {
      setAlert(true);
      setMessage('Vorschläge konnten nicht geladen werden.');
    } finally {
      setBusy(false);
    }
  }
  async function take(row: Suggestion) {
    setBusy(true);
    setAlert(false);
    setMessage('');
    try {
      const reply = await fetch(
        '/api/v1/contacts/' + row.contactId + '/address-form',
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify({
            addressForm: row.suggested,
            version: row.version,
          }),
        },
      );
      if (reply.status === 409 || reply.status === 404) {
        setAlert(true);
        setMessage(row.name + ' wurde inzwischen geändert. Bitte neu suchen.');
        return;
      }
      if (!reply.ok) throw new Error('save');
      setRows((current) =>
        (current ?? []).filter((item) => item.contactId !== row.contactId),
      );
      setMessage(row.name + ': jetzt ' + label(row.suggested) + '.');
    } catch {
      setAlert(true);
      setMessage('Übernehmen fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-labelledby={id + 'heading'}>
      <h2 id={id + 'heading'}>Du oder Sie aus gesendeten Mails</h2>
      <p>
        Prüft die Grußzeilen und Anredewörter der Mails, die du an deine
        Kontakte gesendet hast, und schlägt die passende Ansprache vor, wo sie
        vom Kontakt abweicht. Zitierte Kundentexte zählen nicht.
      </p>
      <button
        type="button"
        className="secondary-action"
        disabled={busy}
        onClick={() => void search()}
      >
        Vorschläge suchen
      </button>
      {rows && (
        <>
          <p>
            {checked === 1
              ? '1 Kontakt mit gesendeten Mails geprüft'
              : checked + ' Kontakte mit gesendeten Mails geprüft'}
            {rows.length ? '.' : ', keine Abweichung gefunden.'}
          </p>
          {rows.length > 0 && (
            <ul className="address-form-suggestions">
              {rows.map((row) => (
                <li key={row.contactId}>
                  <span>
                    <a href={'#contact-' + row.contactId}>{row.name}</a>: bisher{' '}
                    {label(row.current)}, Vorschlag{' '}
                    <strong>{label(row.suggested)}</strong> (
                    {row.mails === 1 ? '1 Mail' : row.mails + ' Mails'})
                  </span>{' '}
                  <button
                    type="button"
                    className="secondary-action"
                    disabled={busy}
                    aria-label={
                      row.name + ': ' + label(row.suggested) + ' übernehmen'
                    }
                    onClick={() => void take(row)}
                  >
                    Übernehmen
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <p role={alert ? 'alert' : 'status'}>{message}</p>
    </section>
  );
}
