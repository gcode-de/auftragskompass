import { useState } from 'react';
import { savePhoneTap, useCopiesPhone, type PhoneTap } from './phone-tap.js';
import { StatusLine } from './StatusLine.js';

const choices: readonly (readonly [PhoneTap, string, string])[] = [
  ['call', 'Anrufen', 'Öffnet die Telefon-App des Geräts.'],
  [
    'copy',
    'Nummer kopieren',
    'Legt die Nummer in die Zwischenablage, zum Einfügen in einer anderen Telefon-App.',
  ],
];

export function PhoneTapSettings() {
  const current: PhoneTap = useCopiesPhone() ? 'copy' : 'call';
  const [message, setMessage] = useState(''),
    [error, setError] = useState(false);
  return (
    <section className="phone-tap-settings" aria-labelledby="phone-tap">
      <h2 id="phone-tap" tabIndex={-1}>
        Telefonnummern
      </h2>
      <p>
        Das passiert beim Antippen einer Nummer in Events, Kontakten und
        Aufgaben. Die Auswahl gilt nur für dieses Gerät.
      </p>
      <fieldset>
        <legend className="sr-only">Beim Antippen einer Telefonnummer</legend>
        {choices.map(([value, label, hint]) => (
          <label key={value} className="phone-tap-choice">
            <input
              type="radio"
              name="phone-tap"
              value={value}
              checked={current === value}
              onChange={() => {
                const saved = savePhoneTap(value);
                setError(!saved);
                setMessage(
                  saved
                    ? 'Für dieses Gerät gespeichert.'
                    : 'Dieser Browser erlaubt kein Speichern. Es bleibt beim Anrufen.',
                );
              }}
            />
            <span>
              {label}
              <small>{hint}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <StatusLine message={message} error={error} />
    </section>
  );
}
