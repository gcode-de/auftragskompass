import { SaveButton } from './SaveButton.js';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { HexInput } from './HexInput.js';
import { StatusLine } from './StatusLine.js';
import { AvailabilityWidgetPreview } from './AvailabilityWidgetPreview.js';
import {
  WIDGET_LEVELS,
  type WidgetLevel,
  type WidgetSettings,
} from './availability-widget-style.js';

// C032.1: the availability widget's branding and labels (Lastenheft 6.21,
// WK-02, WK-05, WK-12, WK-13). Everything is configured here - presentation
// variant, day design, arrows, the four level labels and colours, the legend,
// the base style and the allowed embed domains - with a live preview. The
// widget identifier is a revocable, public marker, never a secret.
type WidgetMeta = {
  embedKey: string;
  embedKeyRevokedAt: string | null;
  version: number;
  /** C033.1: the Code area's deployment addresses; null stays a placeholder. */
  embed: { gatewayOrigin: string | null; scriptUrl: string | null };
};

const MODES: Array<[WidgetSettings['mode'], string]> = [
  ['month', 'Monatsansicht'],
  ['compact', 'Kompakte Datumsprüfung'],
];
// WIDGET-02: most websites have no dark mode, so light comes first.
const THEMES: Array<[WidgetSettings['theme'], string]> = [
  ['light', 'Immer hell'],
  ['dark', 'Immer dunkel'],
  ['auto', 'Wie das Gerät des Besuchers'],
];
// DESIGN-104: three clearly different looks instead of three cell heights.
const DESIGNS: Array<[WidgetSettings['design'], string]> = [
  ['tiles', 'Kacheln mit Rahmen'],
  ['solid', 'Farbige Flächen'],
  ['dots', 'Schlicht mit Farbpunkt'],
];
const ARROW_SHAPES: Array<[WidgetSettings['arrows']['shape'], string]> = [
  ['chevron', 'Winkel'],
  ['arrow', 'Pfeil'],
  ['triangle', 'Dreieck'],
];
const ARROW_FRAMES: Array<[WidgetSettings['arrows']['frame'], string]> = [
  ['none', 'Ohne Hintergrund'],
  ['box', 'Kästchen'],
  ['circle', 'Kreis'],
];
const PLACEMENTS: Array<[WidgetSettings['legend']['placement'], string]> = [
  ['below', 'Unter dem Kalender'],
  ['above', 'Über dem Kalender'],
];
const LEVEL_NAMES: Record<WidgetLevel, string> = {
  available: 'verfügbar',
  one_left: 'nur noch eine',
  on_request: 'auf Anfrage',
  booked: 'ausgebucht',
};

export function AvailabilityWidgetPanel({ csrfToken }: { csrfToken: string }) {
  const [draft, setDraft] = useState<WidgetSettings | null>(null);
  const [domainsText, setDomainsText] = useState('');
  const [meta, setMeta] = useState<WidgetMeta>({
    embedKey: '',
    embedKeyRevokedAt: null,
    version: 0,
    embed: { gatewayOrigin: null, scriptUrl: null },
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const [copied, setCopied] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const response = await fetch('/api/v1/settings/availability-widget');
        if (!response.ok) throw new Error('load');
        const value = (await response.json()) as WidgetSettings & WidgetMeta;
        if (!active) return;
        setMeta({
          embedKey: value.embedKey,
          embedKeyRevokedAt: value.embedKeyRevokedAt,
          version: value.version,
          embed: value.embed,
        });
        setDomainsText(value.allowedDomains.join(', '));
        setDraft({
          mode: value.mode,
          theme: value.theme,
          design: value.design,
          arrows: value.arrows,
          levels: value.levels,
          legend: value.legend,
          style: value.style,
          inquiryUrl: value.inquiryUrl,
          configuratorUrl: value.configuratorUrl,
          allowedDomains: value.allowedDomains,
        });
        setLoading(false);
      } catch {
        if (!active) return;
        setLoading(false);
        setError(true);
        setMessage('Die Widget-Einstellungen konnten nicht geladen werden.');
      }
    })();
    return () => {
      active = false;
    };
  }, [reloadKey]);

  function update(patch: Partial<WidgetSettings>) {
    setDraft((current) => (current ? { ...current, ...patch } : current));
  }
  function updateLevel(
    level: WidgetLevel,
    patch: Partial<{ label: string; color: string }>,
  ) {
    setDraft((current) =>
      current
        ? {
            ...current,
            levels: {
              ...current.levels,
              [level]: { ...current.levels[level], ...patch },
            },
          }
        : current,
    );
  }
  function updateStyle(patch: Partial<WidgetSettings['style']>) {
    setDraft((current) =>
      current ? { ...current, style: { ...current.style, ...patch } } : current,
    );
  }

  // WK-05: every level needs a label; the server refuses an empty one.
  const emptyLabels = draft
    ? WIDGET_LEVELS.filter((level) => !draft.levels[level].label.trim())
    : [];

  // AVAIL-06: the server refuses anything but https.
  const badInquiryUrl = Boolean(
    draft?.inquiryUrl && !/^https:\/\/[^\s<>"']+$/.test(draft.inquiryUrl),
  );

  const badConfiguratorUrl = Boolean(
    draft?.configuratorUrl &&
    !/^(#[A-Za-z][\w-]*|https:\/\/[^\s<>"']+)$/.test(draft.configuratorUrl),
  );

  // C033.1: the Code area (FORM-05a pattern). Unconfigured deployment
  // addresses stay visible example.invalid placeholders until the operator
  // sets them; the key comes from the revocable widget identifier.
  const gateway = meta.embed.gatewayOrigin ?? 'https://gateway.example.invalid';
  const script =
    meta.embed.scriptUrl ??
    'https://www.example.invalid/availability-widget/availability-widget.js';
  const endpoint = `${gateway}/public/v1/availability`;
  const shortcode = `[ak_availability_calendar script="${script}" endpoint="${endpoint}" key="${meta.embedKey}"]`;
  const htmlBlock = [
    '<ak-availability-calendar',
    ...(meta.embedKey ? [`  data-embed-key="${meta.embedKey}"`] : []),
    `  data-endpoint="${endpoint}"></ak-availability-calendar>`,
    `<script type="module" src="${script}"></script>`,
  ].join('\n');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || emptyLabels.length > 0 || badInquiryUrl || badConfiguratorUrl)
      return;
    setBusy(true);
    setMessage('');
    setError(false);
    try {
      const reply = await fetch('/api/v1/settings/availability-widget', {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({
          ...draft,
          allowedDomains: domainsText.split(',').map(hostname).filter(Boolean),
          version: meta.version,
        }),
      });
      if (!reply.ok) throw new Error('save');
      setMeta((await reply.json()) as WidgetMeta);
      setMessage('Widget-Einstellungen gespeichert.');
    } catch {
      setError(true);
      setMessage(
        'Speichern nicht bestätigt. Einstellungen neu laden, bevor du erneut speicherst.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function keyAction(action: 'rotate' | 'revoke') {
    setBusy(true);
    setMessage('');
    setError(false);
    try {
      const reply = await fetch(
        '/api/v1/settings/availability-widget/embed-key',
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify({ action, version: meta.version }),
        },
      );
      if (!reply.ok) throw new Error('key');
      setMeta((await reply.json()) as WidgetMeta);
      setMessage(
        action === 'rotate'
          ? 'Neue Widget-Kennung erzeugt.'
          : 'Widget-Kennung widerrufen.',
      );
    } catch {
      setError(true);
      setMessage(
        'Die Kennung konnte nicht geändert werden. Lade die Einstellungen neu, bevor du es erneut versuchst.',
      );
    } finally {
      setBusy(false);
    }
  }

  function retry() {
    setMessage('');
    setError(false);
    setReloadKey((key) => key + 1);
  }

  // C033.1: copy the embed code; a missing or refusing clipboard explains
  // itself instead of failing silently (FORM-05a pattern).
  function copyCode(text: string) {
    const failed = () =>
      setCopied('Kopieren nicht möglich. Bitte den Code markieren.');
    if (!('clipboard' in navigator)) return failed();
    void navigator.clipboard
      .writeText(text)
      .then(() => setCopied('Code kopiert.'), failed);
  }

  return (
    <section
      className="availability-widget-panel"
      aria-label="Verfügbarkeits-Widget"
      aria-busy={busy}
    >
      <h2>Kalender auf der Website</h2>
      <p>
        Aussehen und Texte des öffentlichen Kalenders. Gespeicherte Änderungen
        erscheinen innerhalb weniger Minuten auf der Website, ohne den
        Einbettcode zu ändern.
      </p>
      <StatusLine message={message} error={error} />
      {loading && <p>Widget-Einstellungen werden geladen …</p>}
      {error && draft === null ? (
        <button
          className="secondary-action"
          type="button"
          disabled={busy}
          onClick={retry}
        >
          Widget-Einstellungen neu laden
        </button>
      ) : draft ? (
        <div className="availability-widget-layout">
          <form onSubmit={(event) => void submit(event)}>
            <fieldset disabled={busy}>
              <legend className="sr-only">Widget-Einstellungen</legend>

              {/* DESIGN-100: the look is set once, so it stays folded. */}
              <details className="widget-appearance">
                <summary>Aussehen</summary>
                <h3 className="widget-section">Darstellung</h3>
                <Select
                  label="Darstellungsart"
                  value={draft.mode}
                  options={MODES}
                  onChange={(mode) => update({ mode })}
                />
                <Select
                  label="Farbmodus"
                  value={draft.theme}
                  options={THEMES}
                  onChange={(theme) => update({ theme })}
                />
                {/* The date check has neither days nor arrows. */}
                {draft.mode === 'month' && (
                  <>
                    <Select
                      label="Design der Tage"
                      value={draft.design}
                      options={DESIGNS}
                      onChange={(design) => update({ design })}
                    />
                    <Select
                      label="Pfeile zum Blättern"
                      value={draft.arrows.shape}
                      options={ARROW_SHAPES}
                      onChange={(shape) =>
                        update({ arrows: { ...draft.arrows, shape } })
                      }
                    />
                    <Select
                      label="Hintergrund der Pfeile"
                      value={draft.arrows.frame}
                      options={ARROW_FRAMES}
                      onChange={(frame) =>
                        update({ arrows: { ...draft.arrows, frame } })
                      }
                    />
                  </>
                )}

                <h3 className="widget-section">Anzeigestufen</h3>
                {WIDGET_LEVELS.map((level) => (
                  <div className="widget-level-row" key={level}>
                    <TextField
                      label={'Text: ' + LEVEL_NAMES[level]}
                      value={draft.levels[level].label}
                      maxLength={60}
                      onChange={(label) => updateLevel(level, { label })}
                    />
                    <ColorField
                      label={'Farbe: ' + LEVEL_NAMES[level]}
                      value={draft.levels[level].color}
                      onChange={(color) => updateLevel(level, { color })}
                    />
                  </div>
                ))}
                {emptyLabels.length > 0 && (
                  <p className="field-hint widget-error" role="alert">
                    Jede Anzeigestufe braucht einen Text.
                  </p>
                )}

                <h3 className="widget-section">Legende</h3>
                <label className="field widget-check">
                  <input
                    type="checkbox"
                    checked={draft.legend.visible}
                    onChange={(event) =>
                      update({
                        legend: {
                          ...draft.legend,
                          visible: event.currentTarget.checked,
                        },
                      })
                    }
                  />
                  <span>Legende anzeigen</span>
                </label>
                <Select
                  label="Legenden-Position"
                  value={draft.legend.placement}
                  options={PLACEMENTS}
                  onChange={(placement) =>
                    update({ legend: { ...draft.legend, placement } })
                  }
                />

                <h3 className="widget-section">Stil</h3>
                <ColorField
                  label="Hintergrund"
                  value={draft.style.background}
                  onChange={(background) => updateStyle({ background })}
                />
                <ColorField
                  label="Text"
                  value={draft.style.ink}
                  onChange={(ink) => updateStyle({ ink })}
                />
                <ColorField
                  label="Flächen"
                  value={draft.style.surface}
                  onChange={(surface) => updateStyle({ surface })}
                />
                <ColorField
                  label="Rahmen"
                  value={draft.style.border}
                  onChange={(border) => updateStyle({ border })}
                />
                <label className="field widget-check">
                  <input
                    type="checkbox"
                    checked={draft.style.frame}
                    onChange={(event) =>
                      updateStyle({ frame: event.currentTarget.checked })
                    }
                  />
                  <span>Rahmen um den Kalender</span>
                </label>
                <TextField
                  label="Schriftart"
                  value={draft.style.fontFamily}
                  maxLength={200}
                  hint="Leer nutzt die Systemschrift."
                  onChange={(fontFamily) => updateStyle({ fontFamily })}
                />
                <Pixels
                  label="Schriftgröße"
                  value={draft.style.fontSize}
                  min={12}
                  max={24}
                  onChange={(fontSize) => updateStyle({ fontSize })}
                />
                <Pixels
                  label="Rundung"
                  value={draft.style.radius}
                  min={0}
                  max={40}
                  onChange={(radius) => updateStyle({ radius })}
                />
                <Pixels
                  label="Abstand"
                  value={draft.style.padding}
                  min={0}
                  max={64}
                  onChange={(padding) => updateStyle({ padding })}
                />

                <h3 className="widget-section">Knöpfe</h3>
                <ColorField
                  label="Anfrage-Knopf"
                  value={draft.style.accent}
                  onChange={(accent) => updateStyle({ accent })}
                />
                <ColorField
                  label="Verlauf zu (optional)"
                  value={draft.style.accentTo}
                  onChange={(accentTo) => updateStyle({ accentTo })}
                />
                <p className="field-hint">
                  Mit einer zweiten Farbe läuft der Anfrage-Knopf schräg von
                  oben rechts nach unten links in sie über.
                </p>
                <ColorField
                  label="Konfigurator-Knopf"
                  value={draft.style.secondary}
                  onChange={(secondary) => updateStyle({ secondary })}
                />
                <Pixels
                  label="Rundung der Knöpfe"
                  value={draft.style.buttonRadius}
                  min={0}
                  max={40}
                  onChange={(buttonRadius) => updateStyle({ buttonRadius })}
                />
              </details>

              <h3 className="widget-section">Einbetten</h3>
              <TextField
                label="Anfrageseite (optional)"
                value={draft.inquiryUrl}
                maxLength={500}
                hint="Steht auf derselben Seite ein Kontaktformular aus der App, springt der Kalender von selbst dorthin. Diese Adresse gilt nur für Seiten ohne Formular."
                onChange={(inquiryUrl) =>
                  update({ inquiryUrl: inquiryUrl.trim() })
                }
              />
              {badInquiryUrl && (
                <p className="field-hint widget-error" role="alert">
                  Die Adresse muss mit https:// beginnen.
                </p>
              )}
              <TextField
                label="Fotobox-Konfigurator (optional)"
                value={draft.configuratorUrl}
                maxLength={500}
                hint="Ziel des Knopfs „Fotobox konfigurieren“: ein Anker wie #konfigurator auf derselben Seite oder eine https-Adresse. Mit https://deine-website.de/#konfigurator springt er auf Seiten mit Konfigurator direkt dorthin und führt sonst zur angegebenen Seite. Leer zeigt keinen Knopf."
                onChange={(configuratorUrl) =>
                  update({ configuratorUrl: configuratorUrl.trim() })
                }
              />
              {badConfiguratorUrl && (
                <p className="field-hint widget-error" role="alert">
                  Bitte einen Anker wie #konfigurator oder eine Adresse mit
                  https:// angeben.
                </p>
              )}
              <TextField
                label="Erlaubte Domains"
                value={domainsText}
                maxLength={2000}
                hint="Kommagetrennt, mit und ohne www, zum Beispiel: fotobox-beispiel.de, www.fotobox-beispiel.de. Leer erlaubt jede Website."
                onChange={setDomainsText}
              />
              <div className="widget-key">
                <span className="field-label">Widget-Kennung</span>
                {meta.embedKey ? (
                  <p className="widget-key-value">
                    <code>{meta.embedKey}</code>
                    {meta.embedKeyRevokedAt && (
                      <span className="widget-key-revoked">widerrufen</span>
                    )}
                  </p>
                ) : (
                  <p className="muted">Noch keine Kennung erzeugt.</p>
                )}
                <p className="field-hint">
                  Ohne gültige Kennung zeigt der Kalender nichts. Ein Widerruf
                  oder eine neue Kennung stoppt bisherige Einbindungen innerhalb
                  weniger Minuten.
                </p>
                <span className="widget-key-actions">
                  <button
                    className="secondary-action"
                    type="button"
                    onClick={() => void keyAction('rotate')}
                  >
                    {meta.embedKey
                      ? 'Neue Kennung erzeugen'
                      : 'Kennung erzeugen'}
                  </button>
                  <button
                    className="secondary-action"
                    type="button"
                    disabled={!meta.embedKey || Boolean(meta.embedKeyRevokedAt)}
                    onClick={() => void keyAction('revoke')}
                  >
                    Kennung widerrufen
                  </button>
                </span>
              </div>

              <SaveButton
                busy={busy}
                saved={message === 'Widget-Einstellungen gespeichert.'}
                className="primary-action"
                type="submit"
                disabled={
                  emptyLabels.length > 0 || badInquiryUrl || badConfiguratorUrl
                }
              >
                Speichern
              </SaveButton>

              <h3 className="widget-section">Einbettcode</h3>
              <p>
                Füge einen der beiden Codes dort ein, wo der Kalender erscheinen
                soll. Der Shortcode braucht das WordPress-Plugin, der HTML-Block
                läuft überall.
              </p>
              {(!meta.embed.gatewayOrigin || !meta.embed.scriptUrl) && (
                <p className="field-hint widget-embed-note">
                  Die Adressen von Gateway und Widget sind noch nicht
                  eingerichtet (AK_GATEWAY_ORIGIN, AK_AVAILABILITY_WIDGET_URL).
                  Ersetze die example.invalid-Adressen vor dem Einbinden.
                </p>
              )}
              {!meta.embedKey && (
                <p className="field-hint widget-error">
                  Erzeuge zuerst eine Widget-Kennung, damit der Kalender
                  Verfügbarkeit laden kann.
                </p>
              )}
              {meta.embedKeyRevokedAt && (
                <p className="field-hint widget-error">
                  Die Kennung ist widerrufen. Erzeuge eine neue Kennung, bevor
                  der Kalender eingebettet wird.
                </p>
              )}
              <div className="field">
                <label htmlFor="availability-widget-shortcode">
                  WordPress-Shortcode
                </label>
                <textarea
                  id="availability-widget-shortcode"
                  className="widget-embed-code"
                  readOnly
                  rows={3}
                  spellCheck={false}
                  value={shortcode}
                  onFocus={(event) => event.currentTarget.select()}
                />
                <button
                  className="secondary-action"
                  type="button"
                  onClick={() => copyCode(shortcode)}
                >
                  Shortcode kopieren
                </button>
              </div>
              <div className="field">
                <label htmlFor="availability-widget-html">
                  HTML-/Script-Block
                </label>
                <textarea
                  id="availability-widget-html"
                  className="widget-embed-code"
                  readOnly
                  rows={5}
                  spellCheck={false}
                  value={htmlBlock}
                  onFocus={(event) => event.currentTarget.select()}
                />
                <button
                  className="secondary-action"
                  type="button"
                  onClick={() => copyCode(htmlBlock)}
                >
                  HTML-Code kopieren
                </button>
              </div>
              <p role="status">{copied}</p>
            </fieldset>
          </form>
          <AvailabilityWidgetPreview settings={draft} />
        </div>
      ) : null}
    </section>
  );
}

/** AVAIL-05: a pasted website address counts as its domain. */
function hostname(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/[/?#:].*$/, '');
}

function Select<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<[T, string]>;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
      >
        {options.map(([option, text]) => (
          <option key={option} value={option}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}

function TextField({
  label,
  value,
  maxLength,
  hint,
  onChange,
}: {
  label: string;
  value: string;
  maxLength: number;
  hint?: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        value={value}
        maxLength={maxLength}
        aria-describedby={hint ? id + '-hint' : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {hint && (
        <small id={id + '-hint'} className="field-hint">
          {hint}
        </small>
      )}
    </div>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div
      className="field widget-color-field"
      data-empty={value ? undefined : ''}
    >
      <label htmlFor={id}>{label}</label>
      <span className="widget-color-input">
        <input
          id={id}
          type="color"
          value={value || '#ffffff'}
          onChange={(event) => onChange(event.target.value)}
        />
        <HexInput label={label} value={value} onChange={onChange} />
        <button
          type="button"
          className="tertiary-action"
          aria-pressed={!value}
          onClick={() => onChange('')}
        >
          Keine
        </button>
      </span>
    </div>
  );
}

function Pixels({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <span className="widget-pixels">
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={1}
          value={value}
          onChange={(event) => {
            const next = Math.round(Number(event.target.value));
            if (Number.isFinite(next))
              onChange(Math.min(max, Math.max(min, next)));
          }}
        />
        <span aria-hidden="true">px</span>
      </span>
    </div>
  );
}
