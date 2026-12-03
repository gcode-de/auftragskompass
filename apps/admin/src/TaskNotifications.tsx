import { useEffect, useId, useState } from 'react';

type Channel = 'email' | 'telegram';
type Settings = {
  enabled: boolean;
  channels: Channel[];
  recipients: string;
  time: string;
  weekdays: number[];
  onlyWhenDue: boolean;
  version: number;
};
type Draft = Omit<Settings, 'version'>;

const channelLabels: ReadonlyArray<readonly [Channel, string]> = [
  ['email', 'E-Mail'],
  ['telegram', 'Telegram'],
];
const weekdayLabels = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const weekdayNames = [
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
  'Sonntag',
];

function draftOf(value: Settings): Draft {
  return {
    enabled: value.enabled,
    channels: value.channels,
    recipients: value.recipients,
    time: value.time,
    weekdays: value.weekdays,
    onlyWhenDue: value.onlyWhenDue,
  };
}

function problemOf(draft: Draft): string {
  if (!draft.weekdays.length) return 'Bitte mindestens einen Wochentag wählen.';
  if (!draft.enabled) return '';
  if (!draft.channels.length) return 'Bitte mindestens einen Kanal wählen.';
  if (draft.channels.includes('email') && !draft.recipients.trim())
    return 'Bitte eine Zieladresse für die E-Mail angeben.';
  return '';
}

// TASKS-05 (TD-12, ER-04): one daily summary of due tasks and reminders, at
// a local time on chosen weekdays, by e-mail and/or Telegram.
export function TaskNotificationSettings({ csrfToken }: { csrfToken: string }) {
  const id = useId();
  const [saved, setSaved] = useState<Settings | null>(null),
    [draft, setDraft] = useState<Draft | null>(null),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [alert, setAlert] = useState(false);
  useEffect(() => {
    let active = true;
    void fetch('/api/v1/settings/task-notifications')
      .then(async (reply) => {
        if (!reply.ok) throw new Error('load');
        const value = (await reply.json()) as Settings;
        if (!active) return;
        setSaved(value);
        setDraft(draftOf(value));
      })
      .catch(() => {
        if (!active) return;
        setAlert(true);
        setMessage('Benachrichtigung konnte nicht geladen werden.');
      });
    return () => {
      active = false;
    };
  }, []);
  const change = (patch: Partial<Draft>) =>
    setDraft((current) => (current ? { ...current, ...patch } : current));
  async function save() {
    if (!saved || !draft) return;
    const problem = problemOf(draft);
    if (problem) {
      setAlert(true);
      setMessage(problem);
      return;
    }
    setBusy(true);
    setAlert(false);
    setMessage('');
    try {
      const reply = await fetch('/api/v1/settings/task-notifications', {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({
          ...draft,
          recipients: draft.recipients.trim(),
          version: saved.version,
        }),
      });
      if (reply.status === 409) {
        setAlert(true);
        setMessage('Inzwischen geändert. Bitte die Seite neu laden.');
        return;
      }
      if (reply.status === 400) {
        setAlert(true);
        setMessage('Bitte die Zieladressen prüfen.');
        return;
      }
      if (!reply.ok) throw new Error('save');
      const value = (await reply.json()) as Settings;
      setSaved(value);
      setDraft(draftOf(value));
      setMessage('Gespeichert.');
    } catch {
      setAlert(true);
      setMessage('Speichern fehlgeschlagen. Deine Eingabe bleibt erhalten.');
    } finally {
      setBusy(false);
    }
  }
  const toggle = <T,>(list: readonly T[], value: T, on: boolean, all: T[]) =>
    all.filter((item) => (item === value ? on : list.includes(item)));
  return (
    <section aria-labelledby={id + 'heading'}>
      <h2 id={id + 'heading'}>Tägliche Zusammenfassung</h2>
      <p>
        Einmal am Tag eine Nachricht mit allen offenen Aufgaben, die heute oder
        früher fällig sind, und den fälligen Erinnerungen. Die E-Mail geht über
        das hinterlegte E-Mail-Konto, Telegram über die Verbindung unter
        Integrationen.
      </p>
      {draft && (
        <form
          className="task-notification-settings"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <fieldset disabled={busy}>
            <legend className="sr-only">Zusammenfassung</legend>
            <label className="workflow-repeat">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(event) => change({ enabled: event.target.checked })}
              />
              Zusammenfassung senden
            </label>
            <fieldset className="workflow-rule-statuses">
              <legend>Kanal</legend>
              {channelLabels.map(([code, label]) => (
                <label key={code}>
                  <input
                    type="checkbox"
                    checked={draft.channels.includes(code)}
                    onChange={(event) =>
                      change({
                        channels: toggle(
                          draft.channels,
                          code,
                          event.target.checked,
                          channelLabels.map(([value]) => value),
                        ),
                      })
                    }
                  />
                  {label}
                </label>
              ))}
            </fieldset>
            {draft.channels.includes('email') && (
              <div>
                <label htmlFor={id + 'recipients'}>Zieladresse(n)</label>
                <input
                  id={id + 'recipients'}
                  type="text"
                  inputMode="email"
                  autoComplete="off"
                  maxLength={4000}
                  aria-describedby={id + 'recipients-hint'}
                  value={draft.recipients}
                  onChange={(event) =>
                    change({ recipients: event.target.value })
                  }
                />
                <small id={id + 'recipients-hint'}>
                  Mehrere Adressen durch Komma trennen.
                </small>
              </div>
            )}
            <div>
              <label htmlFor={id + 'time'}>Uhrzeit</label>
              <input
                id={id + 'time'}
                type="time"
                required
                step={60}
                value={draft.time}
                onChange={(event) => change({ time: event.target.value })}
              />
            </div>
            <fieldset className="workflow-rule-statuses">
              <legend>Wochentage</legend>
              {weekdayLabels.map((label, index) => (
                <label key={label}>
                  <input
                    type="checkbox"
                    aria-label={weekdayNames[index]}
                    checked={draft.weekdays.includes(index + 1)}
                    onChange={(event) =>
                      change({
                        weekdays: toggle(
                          draft.weekdays,
                          index + 1,
                          event.target.checked,
                          [1, 2, 3, 4, 5, 6, 7],
                        ),
                      })
                    }
                  />
                  <span aria-hidden="true">{label}</span>
                </label>
              ))}
            </fieldset>
            <label className="workflow-repeat">
              <input
                type="checkbox"
                checked={draft.onlyWhenDue}
                onChange={(event) =>
                  change({ onlyWhenDue: event.target.checked })
                }
              />
              Nur senden, wenn etwas fällig ist
            </label>
            <button className="secondary-action">
              Zusammenfassung speichern
            </button>
          </fieldset>
        </form>
      )}
      <p role={alert ? 'alert' : 'status'}>{message}</p>
    </section>
  );
}
