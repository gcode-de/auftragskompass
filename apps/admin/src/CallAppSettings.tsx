import { useState } from 'react';
import { StatusLine } from './StatusLine.js';
import {
  customLinkProblem,
  isAndroid,
  numberSlot,
  readCallApp,
  saveCallApp,
  type CallApp,
} from './call-app.js';

const choices: readonly (readonly [CallApp['kind'], string])[] = [
  ['device', 'Telefon-App des Geräts'],
  ['satellite', 'satellite von sipgate'],
  ['custom', 'Andere App'],
];
// A number the Bundesnetzagentur keeps free for films, so nobody is rung.
const testNumber = '+493023125000';

export function CallAppSettings() {
  const [stored] = useState(readCallApp);
  const [kind, setKind] = useState<CallApp['kind']>(stored.kind);
  const [link, setLink] = useState(stored.kind === 'custom' ? stored.link : '');
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);

  function store(app: CallApp) {
    const saved = saveCallApp(app);
    setError(!saved);
    setMessage(
      saved
        ? 'Für dieses Gerät gespeichert.'
        : 'Dieser Browser erlaubt kein Speichern. Es bleibt bei der Telefon-App.',
    );
  }
  function choose(next: CallApp['kind']) {
    setKind(next);
    setMessage('');
    setError(false);
    if (next !== 'custom') store({ kind: next });
    else if (!customLinkProblem(link)) store({ kind: next, link });
  }

  return (
    <section className="call-app-settings" aria-labelledby="call-app">
      <h2 id="call-app" tabIndex={-1}>
        Anrufen mit
      </h2>
      <p>
        Gilt für jede Telefonnummer in Events, Kontakten und Aufgaben – und nur
        auf diesem Gerät.
      </p>
      <fieldset>
        <legend className="sr-only">App für Anrufe</legend>
        {choices.map(([value, label]) => (
          <label key={value} className="call-app-choice">
            <input
              type="radio"
              name="call-app"
              value={value}
              checked={kind === value}
              onChange={() => choose(value)}
            />
            {label}
          </label>
        ))}
      </fieldset>
      {kind === 'satellite' && !isAndroid() && (
        <p>
          Auf dem iPhone und am Computer legt das Gerät selbst fest, welche App
          Nummern öffnet. Stelle satellite dort einmal ein: auf dem iPhone unter
          Einstellungen → Apps → Standard-Apps → Anrufe, am Computer die sipgate
          App als Standard für Telefon-Links.
        </p>
      )}
      {kind === 'custom' && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const problem = customLinkProblem(link);
            if (problem) {
              setError(true);
              setMessage(problem);
            } else store({ kind: 'custom', link: link.trim() });
          }}
        >
          <label htmlFor="call-app-link">Link der App</label>
          <input
            id="call-app-link"
            value={link}
            placeholder={'sip:' + numberSlot}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            maxLength={300}
            aria-describedby="call-app-link-hint"
            onChange={(event) => setLink(event.target.value)}
          />
          <p id="call-app-link-hint" className="field-hint">
            {numberSlot} steht für die Telefonnummer.
          </p>
          <button type="submit" className="primary-action">
            Link speichern
          </button>
        </form>
      )}
      <StatusLine message={message} error={error} />
      <p>
        <a className="secondary-action" href={'tel:' + testNumber}>
          Mit Testnummer ausprobieren
        </a>
      </p>
    </section>
  );
}
