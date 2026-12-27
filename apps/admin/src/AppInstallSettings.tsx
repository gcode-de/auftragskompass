import { isInstalled, useInstallPrompt } from './app-install.js';

export function AppInstallSettings() {
  const install = useInstallPrompt();
  return (
    <section className="app-install-settings" aria-labelledby="app-install">
      <h2 id="app-install" tabIndex={-1}>
        Als App installieren
      </h2>
      {isInstalled() ? (
        <p>Du nutzt gerade die installierte App.</p>
      ) : (
        <>
          <p>
            AuftragsKompass bekommt ein eigenes Symbol und öffnet sich ohne
            Browserleiste.
          </p>
          {install && (
            <button type="button" className="primary-action" onClick={install}>
              App installieren
            </button>
          )}
          <dl>
            <dt>iPhone und iPad</dt>
            <dd>
              In Safari auf „Teilen“ tippen, dann „Zum Home-Bildschirm“ wählen.
            </dd>
            <dt>Mac</dt>
            <dd>
              In Safari im Menü „Ablage“ den Punkt „Zum Dock hinzufügen“ wählen.
            </dd>
          </dl>
          <p>
            Die App führt eigene Einstellungen: Melde dich dort einmal an und
            wähle Farbmodus und Telefonnummern neu.
          </p>
        </>
      )}
    </section>
  );
}
