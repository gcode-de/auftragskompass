import { useState } from 'react';

/** COLOR-01: „DC1200“, „#dc1200“ or „#d10“ as the full lowercase value. */
export function hexColor(text: string): string | null {
  const digits = text.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{6}$/.test(digits)) return '#' + digits;
  if (/^[0-9a-f]{3}$/.test(digits))
    return '#' + [...digits].map((digit) => digit + digit).join('');
  return null;
}

/**
 * The exact value beside a colour picker, for typing and pasting. Only a whole
 * colour reaches the form; leaving a half-typed one restores the last value.
 */
export function HexInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="text"
      className="hex-input"
      aria-label={label + ': Hex-Wert'}
      aria-invalid={Boolean(draft?.trim()) && hexColor(draft!) === null}
      placeholder="#rrggbb"
      autoComplete="off"
      spellCheck={false}
      maxLength={9}
      value={draft ?? value}
      onChange={(event) => {
        const text = event.target.value;
        setDraft(text);
        // Three digits may be the start of six: they count on leaving.
        const color = text.trim().replace('#', '').length === 6;
        const next = color ? hexColor(text) : null;
        if (next) onChange(next);
      }}
      onBlur={() => {
        const next = draft === null ? null : hexColor(draft);
        if (next && next !== value) onChange(next);
        setDraft(null);
      }}
    />
  );
}
