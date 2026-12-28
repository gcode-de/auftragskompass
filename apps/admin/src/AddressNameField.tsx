import { useRef } from 'react';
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

export function AddressNameField({
  label,
  value,
  csrfToken,
  onChange,
  onSelect,
  autoFocus,
}: {
  label: string;
  value: string;
  csrfToken: string;
  onChange: (value: string) => void;
  onSelect: (suggestion: AddressSuggestion) => void;
  autoFocus?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const {
    suggestions,
    state,
    search,
    clear: clearSearch,
  } = useAddressSuggestions(csrfToken);

  return (
    <div
      className="contact-picker"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) clearSearch();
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
        input.current?.focus();
        clearSearch();
      }}
    >
      <label>
        {label}
        <input
          ref={input}
          name="name"
          required
          maxLength={200}
          autoFocus={autoFocus}
          autoComplete="off"
          value={value}
          onChange={(event) => {
            const name = event.currentTarget.value;
            onChange(name);
            search(name);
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
          <SuggestionSource />
        </>
      )}
    </div>
  );
}
