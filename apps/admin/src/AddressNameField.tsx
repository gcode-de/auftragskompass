import { useRef, useState } from 'react';
import type React from 'react';
import {
  SuggestionNote,
  SuggestionSource,
  useAddressSuggestions,
} from './address-suggestions.js';

export type AddressSuggestion = {
  formatted: string;
  attribution?: string;
  name: string;
  street: string;
  postalCode: string;
  city: string;
  country: string;
};

/**
 * A text field with address suggestions. Typing never touches another field;
 * only a chosen suggestion does, and what it changes is up to `onSelect`.
 */
export function AddressNameField({
  label,
  value,
  csrfToken,
  onChange,
  onSelect,
  onLeave,
  name = 'name',
  scope,
  input: inputProps,
  autoFocus,
}: {
  label: string;
  value: string;
  csrfToken: string;
  onChange: (value: string) => void;
  onSelect: (suggestion: AddressSuggestion) => void;
  /** The focus left the field together with its suggestions. */
  onLeave?: (input: HTMLInputElement) => void;
  name?: string;
  /** Looks for streets only, instead of places by their name. */
  scope?: 'address' | undefined;
  input?: Omit<
    React.ComponentProps<'input'>,
    'value' | 'onChange' | 'onBlur' | 'ref' | 'name'
  >;
  autoFocus?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [ignored, setIgnored] = useState(false);
  const {
    suggestions,
    state,
    search,
    clear: clearSearch,
  } = useAddressSuggestions(csrfToken, scope);
  function dismiss() {
    input.current?.focus();
    clearSearch();
  }

  return (
    <div
      className="contact-picker"
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        clearSearch();
        setIgnored(false);
        onLeave?.(input.current!);
      }}
      onKeyDown={(event) => {
        if (!suggestions.length) return;
        if (event.key === 'ArrowDown' && event.target === input.current) {
          event.preventDefault();
          event.currentTarget
            .querySelector<HTMLButtonElement>('li button')
            ?.focus();
          return;
        }
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        dismiss();
      }}
    >
      <label>
        {label}
        <input
          name={name}
          required
          maxLength={200}
          {...inputProps}
          ref={input}
          autoFocus={autoFocus}
          autoComplete="off"
          value={value}
          onKeyDown={(event) => {
            // Escape closes the suggestions first, then acts on the field.
            if (event.key === 'Escape' && suggestions.length) return;
            inputProps?.onKeyDown?.(event);
          }}
          onChange={(event) => {
            const text = event.currentTarget.value;
            onChange(text);
            if (!ignored) search(text);
          }}
        />
      </label>
      <SuggestionNote state={state} empty={!suggestions.length} />
      {suggestions.length > 0 && (
        <>
          <ul className="contact-picker-hits" aria-label="Adressvorschläge">
            {suggestions.map((suggestion, index) => (
              <li key={index}>
                <button
                  type="button"
                  className="contact-picker-hit"
                  // WebKit may focus the dialog between a tap and its click.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    onSelect(suggestion);
                    input.current?.focus();
                    clearSearch();
                  }}
                >
                  <span>{suggestion.formatted}</span>
                  {suggestion.attribution && (
                    <small className="contact-picker-detail">
                      {suggestion.attribution}
                    </small>
                  )}
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="secondary-action address-ignore"
            onMouseDown={(event) => event.preventDefault()}
            // Quiet until the field is left, so the name can be finished.
            onClick={() => {
              dismiss();
              setIgnored(true);
            }}
          >
            Vorschläge ignorieren
          </button>
          <SuggestionSource />
        </>
      )}
    </div>
  );
}
