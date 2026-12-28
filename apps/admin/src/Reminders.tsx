import { useEffect, useId, useState } from 'react';
import { useAutoRefresh } from './auto-refresh.js';
import { Snackbar } from './Snackbar.js';
import { StatusLine } from './StatusLine.js';

// ER-01..ER-03: due reminders above the event list. Each one leads to its
// event and is closed as done or dismissed; the last decision can be undone.
type Reminder = {
  kind: 'inquiry' | 'offer';
  subjectId: string;
  eventId: string;
  eventName: string;
  eventDate: string | null;
  documentNumber: string | null;
  since: string;
  dueAt: string;
};
type Decision = { reminder: Reminder; state: 'done' | 'dismissed' };

const day = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

export function reminderText(reminder: Reminder) {
  const since = day.format(new Date(reminder.since));
  return reminder.kind === 'inquiry'
    ? `Anfrage vom ${since} ist noch unbeantwortet`
    : `Angebot ${reminder.documentNumber ?? ''} vom ${since} ohne Reaktion`;
}

export function DueReminders({ csrfToken }: { csrfToken: string }) {
  const id = useId();
  const [rows, setRows] = useState<Reminder[]>([]),
    [last, setLast] = useState<Decision | null>(null),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false),
    [message, setMessage] = useState('');
  async function load() {
    try {
      const reply = await fetch('/api/v1/reminders');
      if (reply.ok) setRows((await reply.json()) as Reminder[]);
    } catch {
      // A failed read keeps the last list; the event list names its own error.
    }
  }
  useEffect(() => {
    void load();
  }, []);
  useAutoRefresh(
    () => void load(),
    () => busy,
  );

  async function decide(reminder: Reminder, state: 'open' | Decision['state']) {
    setBusy(true);
    setMessage('');
    setLast(null);
    setFailed(false);
    try {
      const reply = await fetch(
        `/api/v1/reminders/${reminder.kind}/${reminder.subjectId}`,
        {
          method: 'PUT',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify({ state }),
        },
      );
      if (!reply.ok) throw new Error('save');
      setLast(state === 'open' ? null : { reminder, state });
      setMessage(
        state === 'open'
          ? 'Erinnerung wieder geöffnet.'
          : state === 'done'
            ? 'Als erledigt markiert.'
            : 'Erinnerung verworfen.',
      );
      await load();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  if (!rows.length && !message && !failed) return null;
  return (
    <section className="due-reminders" aria-labelledby={id}>
      <h2 id={id}>
        {rows.length === 0
          ? 'Keine fälligen Erinnerungen'
          : rows.length === 1
            ? '1 fällige Erinnerung'
            : `${rows.length} fällige Erinnerungen`}
      </h2>
      {rows.length > 0 && (
        <ul>
          {rows.map((reminder) => (
            <li key={reminder.kind + reminder.subjectId}>
              <span>
                <a href={'#event-' + reminder.eventId}>{reminder.eventName}</a>
                {' · '}
                {reminderText(reminder)}
              </span>
              <span className="due-reminder-actions">
                <button
                  type="button"
                  className="secondary-action"
                  disabled={busy}
                  aria-label={`Erledigt: ${reminder.eventName}`}
                  onClick={() => void decide(reminder, 'done')}
                >
                  Erledigt
                </button>
                <button
                  type="button"
                  className="tertiary-action"
                  disabled={busy}
                  aria-label={`Verwerfen: ${reminder.eventName}`}
                  onClick={() => void decide(reminder, 'dismissed')}
                >
                  Verwerfen
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {failed && (
        <StatusLine
          message="Speichern fehlgeschlagen. Bitte erneut versuchen."
          error
        />
      )}
      <Snackbar
        message={message}
        action={
          last && {
            label: 'Rückgängig',
            disabled: busy,
            onClick: () => void decide(last.reminder, 'open'),
          }
        }
      />
    </section>
  );
}

type Settings = { inquiryDays: number; offerDays: number; version: number };

// ER-01/ER-02: the two periods are configurable by an administrator.
export function ReminderSettings({ csrfToken }: { csrfToken: string }) {
  const id = useId();
  const [saved, setSaved] = useState<Settings | null>(null),
    [draft, setDraft] = useState({ inquiryDays: 2, offerDays: 7 }),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  useEffect(() => {
    void fetch('/api/v1/reminder-settings')
      .then(async (reply) => {
        if (!reply.ok) throw new Error('load');
        const value = (await reply.json()) as Settings;
        setSaved(value);
        setDraft({
          inquiryDays: value.inquiryDays,
          offerDays: value.offerDays,
        });
      })
      .catch(() => setMessage('Fristen konnten nicht geladen werden.'));
  }, []);
  async function save() {
    if (!saved) return;
    setBusy(true);
    setMessage('');
    try {
      const reply = await fetch('/api/v1/reminder-settings', {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ ...draft, version: saved.version }),
      });
      if (reply.status === 409) {
        setMessage('Inzwischen geändert. Bitte die Seite neu laden.');
        return;
      }
      if (!reply.ok) throw new Error('save');
      setSaved((await reply.json()) as Settings);
      setMessage('Gespeichert.');
    } catch {
      setMessage('Speichern fehlgeschlagen. Deine Eingabe bleibt erhalten.');
    } finally {
      setBusy(false);
    }
  }
  const field = (
    key: 'inquiryDays' | 'offerDays',
    label: string,
    max: number,
  ) => (
    <div>
      <label htmlFor={id + key}>{label}</label>
      <input
        id={id + key}
        type="number"
        min={1}
        max={max}
        required
        value={draft[key]}
        onChange={(event) =>
          setDraft({ ...draft, [key]: Number(event.target.value) })
        }
      />
    </div>
  );
  return (
    <section aria-labelledby={id + 'heading'}>
      <h2 id={id + 'heading'}>Erinnerungen</h2>
      <p>
        Eine Erinnerung erscheint über der Eventliste, wenn eine Anfrage nach
        dieser Zahl von Tagen noch keine gesendete oder geplante Mail hat oder
        ein gesendetes Angebot weder angenommen noch zurückgezogen wurde.
      </p>
      <form
        className="reminder-settings"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={busy || !saved}>
          <legend className="sr-only">Fristen in Tagen</legend>
          {field('inquiryDays', 'Anfrage unbeantwortet nach (Tage)', 60)}
          {field('offerDays', 'Angebot ohne Reaktion nach (Tage)', 90)}
          <button className="secondary-action">Fristen speichern</button>
        </fieldset>
      </form>
      <StatusLine message={message} />
    </section>
  );
}
