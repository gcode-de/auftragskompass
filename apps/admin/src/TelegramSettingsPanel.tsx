import { SaveButton } from './SaveButton.js';
import { useEffect, useState, type FormEvent } from 'react';
import { PositionRemoveDialog } from './PositionRemoveDialog.js';
import { StatusLine } from './StatusLine.js';

type TelegramSettings = {
  configured: boolean;
  chatId: string | null;
  topicId?: string;
};

// TG-TEST-01: each refusal names the field or the step that helps.
const testProblems: Record<string, string> = {
  token_rejected:
    'Telegram kennt den Bot-Token nicht. Kopiere ihn neu aus dem Chat mit BotFather und speichere.',
  chat_not_found:
    'Telegram findet den Chat nicht. Prüfe die Chat-ID und schreibe dem Bot einmal, damit er antworten darf.',
  topic_not_found:
    'Telegram findet das Topic nicht. Prüfe die Topic-ID oder lass sie leer.',
  bot_not_allowed:
    'Der Bot darf in diesem Chat nicht schreiben. Füge ihn dem Chat hinzu oder hebe die Blockierung auf.',
  telegram_busy:
    'Telegram nimmt gerade keine weiteren Nachrichten an. Warte eine Minute und versuche es erneut.',
  telegram_unreachable:
    'Telegram ist vom Server aus nicht erreichbar. Prüfe dessen Internetverbindung und versuche es erneut.',
  not_configured:
    'Telegram ist nicht mehr eingerichtet. Lade die Einstellungen neu.',
  telegram_encryption_unavailable:
    'Der Server kann den gespeicherten Token nicht lesen. Gib den Bot-Token neu ein und speichere.',
};

export function TelegramSettingsPanel({ csrfToken }: { csrfToken: string }) {
  const [settings, setSettings] = useState<TelegramSettings | null>(null);
  const [chatId, setChatId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [botToken, setBotToken] = useState('');
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  // DESIGN-78: disabling ends the notifications immediately, so the trigger
  // only opens the established confirmation dialog (like DESIGN-69a/b).
  const [confirmDisable, setConfirmDisable] = useState(false);

  async function load() {
    const response = await fetch('/api/v1/settings/telegram');
    if (!response.ok) throw Error('load');
    const result = (await response.json()) as TelegramSettings;
    setSettings(result);
    setChatId(result.chatId ?? '');
    setTopicId(result.topicId ?? '');
  }

  useEffect(() => {
    let active = true;
    void fetch('/api/v1/settings/telegram')
      .then(async (response) => {
        if (!response.ok) throw Error('load');
        return (await response.json()) as TelegramSettings;
      })
      .then((result) => {
        if (!active) return;
        setSettings(result);
        setChatId(result.chatId ?? '');
        setTopicId(result.topicId ?? '');
      })
      .catch(() => {
        if (active) {
          setError(true);
          setMessage('Telegram-Einstellungen konnten nicht geladen werden.');
        }
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setError(false);
    try {
      const response = await fetch('/api/v1/settings/telegram', {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({
          botToken,
          chatId: chatId.trim(),
          topicId: topicId.trim(),
        }),
      });
      if (!response.ok) throw Error('save');
      setBotToken('');
      await load();
      setMessage('Telegram-Einstellungen gespeichert.');
    } catch {
      setError(true);
      setMessage(
        'Speichern nicht bestätigt. Einstellungen neu laden und Zustand prüfen, bevor du erneut speicherst.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setMessage('');
    setError(false);
    try {
      const response = await fetch('/api/v1/settings/telegram', {
        method: 'DELETE',
        headers: { 'x-csrf-token': csrfToken },
      });
      if (!response.ok) throw Error('disable');
      setBotToken('');
      await load();
      setMessage('Telegram-Benachrichtigungen deaktiviert.');
    } catch {
      setError(true);
      setMessage(
        'Deaktivierung nicht bestätigt. Einstellungen neu laden und Zustand prüfen, bevor du es erneut versuchst.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    setBusy(true);
    setMessage('');
    setError(false);
    try {
      const response = await fetch('/api/v1/settings/telegram/test', {
        method: 'POST',
        headers: { 'x-csrf-token': csrfToken },
      });
      if (response.ok) {
        setMessage('Testnachricht gesendet. Sieh in Telegram nach.');
        return;
      }
      const { error: code } = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      setError(true);
      setMessage(
        testProblems[code ?? ''] ??
          'Telegram hat die Testnachricht abgelehnt. Prüfe Bot-Token und Chat-ID.',
      );
    } catch {
      setError(true);
      setMessage(
        'Keine Antwort vom Server. Sieh in Telegram nach, bevor du es erneut versuchst.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function reload() {
    setBusy(true);
    setMessage('');
    setError(false);
    try {
      await load();
    } catch {
      setError(true);
      setMessage('Telegram-Einstellungen konnten nicht geladen werden.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Telegram-Benachrichtigungen" aria-busy={busy}>
      <h2>Telegram-Benachrichtigungen</h2>
      <p>
        Optionaler Bot für Benachrichtigungen. Der Bot-Token wird gespeichert,
        aber aus Sicherheitsgründen nie wieder angezeigt. Ob alles stimmt, zeigt
        nach dem Speichern die Testnachricht. Anfragedaten werden an Telegram
        und den angegebenen Chat gesendet.
      </p>
      <StatusLine message={message} error={error} />
      {settings === null ? (
        <>
          {busy && <p>Lade Telegram-Einstellungen …</p>}
          {error && (
            <button
              className="secondary-action"
              type="button"
              disabled={busy}
              onClick={() => void reload()}
            >
              Einstellungen neu laden
            </button>
          )}
        </>
      ) : (
        <>
          <p>
            Status:{' '}
            {settings.configured ? 'Eingerichtet' : 'Nicht eingerichtet'}
          </p>
          {settings.configured && (
            <button
              className="secondary-action"
              type="button"
              disabled={busy}
              onClick={() => void sendTest()}
            >
              Testnachricht senden
            </button>
          )}
          <form onSubmit={(event) => void save(event)}>
            <fieldset disabled={busy}>
              <legend>
                {settings.configured ? 'Bot aktualisieren' : 'Bot einrichten'}
              </legend>
              <label>
                Bot-Token
                <input
                  type="password"
                  name="botToken"
                  autoComplete="new-password"
                  required
                  value={botToken}
                  onChange={(event) => setBotToken(event.target.value)}
                />
              </label>
              <label>
                Chat-ID
                <input
                  name="chatId"
                  autoComplete="off"
                  required
                  value={chatId}
                  onChange={(event) => setChatId(event.target.value)}
                />
              </label>
              <label>
                Topic-ID (optional)
                <input
                  name="topicId"
                  inputMode="numeric"
                  pattern="[1-9][0-9]{0,14}"
                  value={topicId}
                  onChange={(event) => setTopicId(event.target.value)}
                />
              </label>
              <p>Leer lassen für den allgemeinen Chat.</p>
              <SaveButton
                busy={busy}
                saved={message === 'Telegram-Einstellungen gespeichert.'}
                className="primary-action"
                type="submit"
              >
                {settings.configured
                  ? 'Einstellungen aktualisieren'
                  : 'Speichern'}
              </SaveButton>
            </fieldset>
          </form>
          {error && (
            <button
              className="secondary-action"
              type="button"
              disabled={busy}
              onClick={() => void reload()}
            >
              Einstellungen neu laden
            </button>
          )}
          {settings.configured && (
            <button
              className="secondary-action"
              type="button"
              disabled={busy}
              onClick={() => setConfirmDisable(true)}
            >
              Telegram deaktivieren
            </button>
          )}
          {confirmDisable && settings.configured && (
            <PositionRemoveDialog
              position="Telegram"
              heading="Telegram deaktivieren?"
              confirmLabel="Deaktivieren"
              busy={busy}
              message="Die Benachrichtigungen über Telegram enden sofort. Du richtest den Bot jederzeit wieder ein: Bot-Token neu eingeben und speichern."
              onConfirm={() => {
                setConfirmDisable(false);
                void disable();
              }}
              onCancel={() => setConfirmDisable(false)}
            />
          )}
        </>
      )}
    </section>
  );
}
