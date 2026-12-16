import { useEffect, useState } from 'react';
import type React from 'react';
import {
  InlineSaveState,
  type InlineSaveStateValue,
} from './InlineSaveState.js';

// SAL-01: how the contact is addressed in mails. The placeholders
// {{greeting}}, {{closing}} and {{contactSalutation}} read these fields; the
// words themselves stand in the mail settings.
export type SalutationValues = {
  salutation: string;
  addressForm: string;
  greeting: string;
};
type Key = keyof SalutationValues;
type Control = HTMLInputElement | HTMLSelectElement;
type Suggestion = { salutation: 'ms' | 'mr'; probability: number };

// SAL-02: while no Anrede is chosen, the first name asks the server for a
// suggestion (genderize.io, cached there). Only a clear answer shows, and it
// changes nothing until it is taken over with one click.
function useSuggestion(firstName: string | undefined, open: boolean) {
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  // An answer from before the first name field may lack it.
  const name = (firstName ?? '').trim();
  useEffect(() => {
    setSuggestion(null);
    if (!open || !name) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void fetch(
        '/api/v1/salutation-suggestion?firstName=' + encodeURIComponent(name),
        { signal: controller.signal },
      )
        .then((reply) => (reply.ok ? reply.json() : null))
        .then(
          (value: { salutation?: unknown; probability?: unknown } | null) => {
            if (
              (value?.salutation === 'ms' || value?.salutation === 'mr') &&
              typeof value.probability === 'number'
            )
              setSuggestion({
                salutation: value.salutation,
                probability: value.probability,
              });
          },
        )
        .catch(() => undefined);
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [name, open]);
  return suggestion;
}

export function ContactSalutationFields({
  values,
  idPrefix,
  control,
  firstName,
  onPick,
  fieldState,
}: {
  fieldState?: (key: Key) => InlineSaveStateValue | undefined;
  values: SalutationValues;
  idPrefix: string;
  /** The first name the suggestion reads. */
  firstName: string | undefined;
  /** Takes a suggested Anrede over. */
  onPick: (salutation: 'ms' | 'mr') => void;
  /** Change, blur and key handlers of one field, from the surrounding form. */
  control: (key: Key) => {
    onChange: (event: React.ChangeEvent<Control>) => void;
    onBlur?: (event: React.FocusEvent<Control>) => void;
    onKeyDown?: (event: React.KeyboardEvent<Control>) => void;
  };
}) {
  const suggestion = useSuggestion(firstName, !values.salutation);
  return (
    <fieldset className="contact-salutation">
      <legend>Anrede in E-Mails</legend>
      <div className="inline-field">
        <label>
          Anrede
          <select
            name="salutation"
            value={values.salutation}
            {...control('salutation')}
          >
            <option value="">Keine</option>
            <option value="ms">Frau</option>
            <option value="mr">Herr</option>
          </select>
        </label>
        {fieldState && <InlineSaveState state={fieldState('salutation')} />}
      </div>
      {suggestion && !values.salutation && (
        <p className="salutation-suggestion">
          Vorschlag: {suggestion.salutation === 'ms' ? 'Frau' : 'Herr'}{' '}
          <small>
            (genderize.io, {Math.round(suggestion.probability * 100)} %)
          </small>{' '}
          <button
            type="button"
            className="secondary-action"
            onClick={() => onPick(suggestion.salutation)}
          >
            Übernehmen
          </button>
        </p>
      )}
      <div className="inline-field">
        <label>
          Ansprache
          <select
            name="addressForm"
            value={values.addressForm}
            {...control('addressForm')}
          >
            <option value="formal">Sie</option>
            <option value="informal">Du</option>
          </select>
        </label>
        {fieldState && <InlineSaveState state={fieldState('addressForm')} />}
      </div>
      <div className="inline-field">
        <label>
          Eigene Grußzeile
          <input
            name="greeting"
            maxLength={200}
            aria-describedby={idPrefix + '-greeting-hint'}
            value={values.greeting}
            {...control('greeting')}
          />
        </label>
        {fieldState && <InlineSaveState state={fieldState('greeting')} />}
      </div>
      <small id={idPrefix + '-greeting-hint'}>
        Leer lassen für die automatische Grußzeile, zum Beispiel „Hallo Frau
        Beispiel“ oder bei Du „Hallo Alex“.
      </small>
    </fieldset>
  );
}
