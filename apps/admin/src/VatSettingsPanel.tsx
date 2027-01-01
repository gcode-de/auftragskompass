import { SaveButton } from './SaveButton.js';
import { useEffect, useRef, useState } from 'react';
import { formatHundredths, parseHundredths } from './decimal.js';
import { companySavedEvent } from './CompanyPanel.js';
import { registerUnsavedChanges } from './unsaved-changes.js';
import { useSmallBusiness, vatSettingsOf } from './small-business.js';
import { StatusLine } from './StatusLine.js';

// KU-03: Bookitup's Einstellungen -> Dokumente -> Mehrwertsteuer. The rate and
// the statement are saved by their own buttons; the § 19 switch acts at once
// after a confirmation, like Bookitup's checkbox.
type VatRow = {
  vatBasisPoints: number;
  smallBusiness: boolean;
  smallBusinessNote: string;
  version: number;
};

const noteLimit = 500;
const defaultNote =
  'Aufgrund des Kleinunternehmerstatus gem. § 19 UStG erheben wir keine Umsatzsteuer und weisen diese daher auch nicht aus.';
const switchOnMessage =
  'Kleinunternehmerregelung einschalten? Die Steuersätze aller Produkte, Dokumentvorlagen und offenen Entwürfe werden auf 0 % gesetzt. Finale Dokumente bleiben unverändert.';

function percentText(basisPoints: number) {
  return formatHundredths(basisPoints).replace('.', ',');
}
function rateOf(text: string): number | null {
  const value = text.trim().replace(',', '.');
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(value)) return null;
  const parsed = parseHundredths(value);
  return parsed <= 10000 ? parsed : null;
}
function noteValid(text: string) {
  const trimmed = text.trim();
  return (
    trimmed.length > 0 &&
    trimmed.length <= noteLimit &&
    Array.from(text).every((character) => {
      const code = character.charCodeAt(0);
      return code === 0x0a || (code > 0x1f && (code < 0x7f || code > 0x9f));
    })
  );
}
function isVatRow(value: unknown): value is VatRow {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return (
    Number.isInteger(row.vatBasisPoints) &&
    (row.vatBasisPoints as number) >= 0 &&
    (row.vatBasisPoints as number) <= 10000 &&
    typeof row.smallBusiness === 'boolean' &&
    typeof row.smallBusinessNote === 'string' &&
    noteValid(row.smallBusinessNote) &&
    Number.isSafeInteger(row.version) &&
    (row.version as number) > 0
  );
}

export function VatSettingsPanel({
  csrfToken,
  active,
}: {
  csrfToken: string;
  active: boolean;
}) {
  const { set: publish } = useSmallBusiness();
  const [row, setRow] = useState<VatRow | null>(null),
    [state, setState] = useState<'idle' | 'loading' | 'missing' | 'failed'>(
      'idle',
    ),
    [rate, setRate] = useState(''),
    [note, setNote] = useState(''),
    [busy, setBusy] = useState(false),
    [stale, setStale] = useState(false),
    [message, setMessage] = useState(''),
    [error, setError] = useState('');
  const dirty = useRef(false);
  dirty.current = Boolean(
    row &&
    (rate !== percentText(row.vatBasisPoints) ||
      (row.smallBusiness && note !== row.smallBusinessNote)),
  );
  useEffect(() => registerUnsavedChanges(() => dirty.current), []);

  function accept(next: VatRow) {
    setRow(next);
    setRate(percentText(next.vatBasisPoints));
    setNote(next.smallBusinessNote);
    setStale(false);
    const settings = vatSettingsOf(next);
    if (settings) publish(settings);
  }

  async function load() {
    setState('loading');
    setError('');
    try {
      const response = await fetch('/api/v1/vat-settings');
      if (response.status === 404) {
        setRow(null);
        setState('missing');
        return;
      }
      const result: unknown = response.ok ? await response.json() : null;
      if (!isVatRow(result)) throw new Error('load');
      accept(result);
      setState('idle');
    } catch {
      setState('failed');
    }
  }
  useEffect(() => {
    if (active && !row && (state === 'idle' || state === 'missing'))
      void load();
    // Loading once per activation is enough; saves keep the row current.
  }, [active]);
  useEffect(() => {
    // COMPANY-01: the Stammdaten share the version of these settings.
    const changed = () => {
      if (dirty.current) return;
      setRow(null);
      setState('idle');
    };
    window.addEventListener(companySavedEvent, changed);
    return () => window.removeEventListener(companySavedEvent, changed);
  }, []);

  async function save(change: Partial<Omit<VatRow, 'version'>>, done: string) {
    if (!row || busy || stale) return;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const response = await fetch('/api/v1/vat-settings', {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ ...change, version: row.version }),
      });
      if (response.status === 409 || response.status === 404) {
        setStale(true);
        setError(
          'Die Einstellungen wurden inzwischen geändert. Bitte neu laden.',
        );
        return;
      }
      const result: unknown = response.ok ? await response.json() : null;
      if (!response.ok) {
        setError(
          response.status >= 500
            ? 'Der Speicherstand ist unklar. Bitte neu laden.'
            : 'Speichern abgelehnt. Eingaben und Berechtigung prüfen.',
        );
        if (response.status >= 500) setStale(true);
        return;
      }
      if (!isVatRow(result) || result.version !== row.version + 1) {
        setStale(true);
        setError(
          'Die Speicherantwort war unvollständig. Bitte neu laden, bevor du weiterarbeitest.',
        );
        return;
      }
      accept(result);
      setMessage(done);
    } catch {
      setStale(true);
      setError('Der Speicherstand ist unklar. Bitte neu laden.');
    } finally {
      setBusy(false);
    }
  }

  function saveRate() {
    if (!row) return;
    const next = rateOf(rate);
    if (next === null) {
      setError(
        'Bitte einen Satz zwischen 0 und 100 mit höchstens zwei Nachkommastellen eingeben.',
      );
      return;
    }
    if (next === row.vatBasisPoints) return;
    void save(
      { vatBasisPoints: next },
      `MwSt.-Satz ${percentText(next)} % gespeichert. Produkte und Vorlagenpositionen mit ${percentText(row.vatBasisPoints)} % wurden angepasst.`,
    );
  }

  function toggle(on: boolean) {
    if (!row) return;
    if (on && !window.confirm(switchOnMessage)) return;
    void save(
      { smallBusiness: on },
      on
        ? 'Kleinunternehmerregelung eingeschaltet. Alle Steuersätze stehen auf 0 %.'
        : `Kleinunternehmerregelung ausgeschaltet. Produkte und Vorlagenpositionen haben wieder ${percentText(row.vatBasisPoints)} %.`,
    );
  }

  function saveNote() {
    if (!noteValid(note)) {
      setError(
        'Die Zusatzerklärung braucht Text, höchstens 500 Zeichen und keine Steuerzeichen außer Zeilenumbrüchen.',
      );
      return;
    }
    void save({ smallBusinessNote: note }, 'Zusatzerklärung gespeichert.');
  }

  const locked = busy || stale;
  return (
    <section id="vat-settings" aria-label="Mehrwertsteuer" tabIndex={-1}>
      <h2>Mehrwertsteuer</h2>
      <p>
        Setze den allgemeinen MwSt.-Satz oder stelle auf die
        Kleinunternehmerregelung um. Bereits finale Dokumente bleiben
        unverändert.
      </p>
      {message && <StatusLine message={message} />}
      {error && <p role="alert">{error}</p>}
      {state === 'loading' && !row ? (
        <p role="status">Mehrwertsteuer wird geladen …</p>
      ) : state === 'missing' ? (
        <p>
          Die Mehrwertsteuer gehört zum Dokument-Layout. Bitte zuerst das{' '}
          <a href="#settings-document-layout">Dokument-Layout einrichten</a>.
        </p>
      ) : state === 'failed' && !row ? (
        <button
          type="button"
          className="secondary-action"
          onClick={() => void load()}
        >
          Mehrwertsteuer erneut laden
        </button>
      ) : row ? (
        <div className="document-layout-form vat-settings">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              saveRate();
            }}
          >
            <fieldset disabled={locked || row.smallBusiness}>
              <div className="document-layout-fields">
                <label>
                  MwSt.-Satz in Prozent
                  <input
                    inputMode="decimal"
                    maxLength={6}
                    aria-describedby="vat-rate-help"
                    value={rate}
                    onChange={(event) => {
                      setRate(event.target.value);
                      setMessage('');
                      setError('');
                    }}
                  />
                </label>
              </div>
              <p id="vat-rate-help">
                {row.smallBusiness
                  ? 'Gesperrt, solange die Kleinunternehmerregelung aktiv ist.'
                  : 'Neue Positionen und Produkte übernehmen diesen Satz. Beim Ändern bekommen alle Produkte und Vorlagenpositionen mit dem bisherigen Satz den neuen.'}
              </p>
              {!row.smallBusiness && (
                <div className="document-layout-actions">
                  <SaveButton
                    busy={busy}
                    saved={message.startsWith('MwSt.-Satz')}
                    className="primary-action"
                    disabled={rateOf(rate) === row.vatBasisPoints}
                  >
                    Satz speichern
                  </SaveButton>
                </div>
              )}
            </fieldset>
          </form>
          <fieldset disabled={locked}>
            <legend>Kleinunternehmer</legend>
            <div className="document-layout-fields">
              <label className="document-layout-check">
                <input
                  type="checkbox"
                  aria-describedby="vat-small-business-help"
                  checked={row.smallBusiness}
                  onChange={(event) => toggle(event.target.checked)}
                />
                Kleinunternehmerregelung (§ 19 UStG)
              </label>
            </div>
            <p id="vat-small-business-help">
              {row.smallBusiness
                ? 'Aktiv: Belege zeigen nur den Gesamtbetrag und die Zusatzerklärung.'
                : 'Einschalten setzt die Steuersätze aller Produkte, Vorlagen und offenen Entwürfe auf 0 %. Ausschalten gibt Produkten und Vorlagenpositionen wieder den allgemeinen Satz.'}
            </p>
          </fieldset>
          {row.smallBusiness && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                saveNote();
              }}
            >
              <fieldset disabled={locked}>
                <div className="document-layout-fields">
                  <label className="document-layout-wide">
                    Zusatzerklärung zur Mehrwertsteuer
                    <textarea
                      rows={3}
                      maxLength={noteLimit}
                      required
                      value={note}
                      onChange={(event) => {
                        setNote(event.target.value);
                        setMessage('');
                        setError('');
                      }}
                    />
                  </label>
                </div>
                <div className="document-layout-actions">
                  <SaveButton
                    busy={busy}
                    saved={message === 'Zusatzerklärung gespeichert.'}
                    className="primary-action"
                    disabled={note === row.smallBusinessNote}
                  >
                    Erklärung speichern
                  </SaveButton>
                  <button
                    type="button"
                    className="secondary-action"
                    disabled={note === defaultNote}
                    onClick={() => setNote(defaultNote)}
                  >
                    Standardtext einsetzen
                  </button>
                </div>
              </fieldset>
            </form>
          )}
          {stale && (
            <button
              type="button"
              className="secondary-action"
              onClick={() => {
                setRow(null);
                void load();
              }}
            >
              Neu laden
            </button>
          )}
        </div>
      ) : null}
    </section>
  );
}
