import type React from 'react';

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

export function ContactSalutationFields({
  values,
  idPrefix,
  control,
}: {
  values: SalutationValues;
  idPrefix: string;
  /** Change, blur and key handlers of one field, from the surrounding form. */
  control: (key: Key) => {
    onChange: (event: React.ChangeEvent<Control>) => void;
    onBlur?: (event: React.FocusEvent<Control>) => void;
    onKeyDown?: (event: React.KeyboardEvent<Control>) => void;
  };
}) {
  return (
    <fieldset className="contact-salutation">
      <legend>Anrede in E-Mails</legend>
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
      <small id={idPrefix + '-greeting-hint'}>
        Leer lassen für die automatische Grußzeile, zum Beispiel „Hallo Frau
        Beispiel“ oder bei Du „Hallo Alex“.
      </small>
    </fieldset>
  );
}
