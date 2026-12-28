import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { InlineSaveState } from './InlineSaveState.js';
import { useRecordAutosave } from './useRecordAutosave.js';
import type { Contact } from './ContactDialog.js';
import { AddressNameField } from './AddressNameField.js';
import {
  addressParts,
  PickNotice,
  pickName,
  suggestedStreet,
  type AddressParts,
  type NamePick,
} from './address-suggestions.js';
import { ContactSalutationFields } from './ContactSalutationFields.js';

type Input = Required<Omit<Contact, 'id' | 'version' | 'addressAttribution'>>;
const fields = [
  ['name', 'Name / Firma', 200],
  ['firstName', 'Vorname', 200],
  ['contactPerson', 'Ansprechpartner', 200],
  ['street', 'Straße und Hausnummer', 200],
  ['postalCode', 'Postleitzahl', 20],
  ['city', 'Ort', 120],
  ['country', 'Ländercode', 2],
  ['email', 'E-Mail-Adresse', 254],
  ['phone', 'Festnetz', 60],
  ['mobile', 'Mobilnummer', 60],
] as const;
const addressKeys = ['street', 'postalCode', 'city', 'country'] as const;
const salutationKeys = ['salutation', 'addressForm', 'greeting'] as const;
const keys: (keyof Input)[] = [
  'kind',
  ...fields.map(([key]) => key),
  ...salutationKeys,
  'state',
];
const salutationLabels = {
  salutation: 'Anrede',
  addressForm: 'Ansprache',
  greeting: 'Eigene Grußzeile',
};
function toInput(row: Contact): Input {
  return {
    ...(Object.fromEntries(keys.map((key) => [key, row[key]])) as Input),
    // SAL-01: an answer from before the salutation fields reads as defaults.
    salutation: row.salutation ?? '',
    addressForm: row.addressForm ?? 'formal',
    greeting: row.greeting ?? '',
  };
}
function validContact(value: unknown, id: string): value is Contact {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<Contact>;
  return (
    row.id === id &&
    Number.isSafeInteger(row.version) &&
    (row.version ?? 0) >= 1 &&
    (row.kind === 'private' || row.kind === 'company') &&
    (row.state === 'active' || row.state === 'archived') &&
    fields.every(
      ([key, , max]) => typeof row[key] === 'string' && row[key]!.length <= max,
    ) &&
    !!row.name?.trim() &&
    /^[A-Z]{2}$/.test(row.country ?? '') &&
    /^\s*$|^\s*[^\s@]+@[^\s@]+\.[^\s@]+\s*$/.test(row.email ?? '') &&
    /^[+0-9() ./-]*$/.test(row.phone ?? '') &&
    /^[+0-9() ./-]*$/.test(row.mobile ?? '')
  );
}
export function ContactInlineEditor({
  contact,
  csrfToken,
  onConfirmed,
  onDirtyChange,
  onDialog,
  children,
}: {
  contact: Contact;
  csrfToken: string;
  onConfirmed: (row: Contact) => void;
  onDirtyChange?: (dirty: boolean) => void;
  // DESIGN-108: address lookup and duplicate check live in the full dialog.
  onDialog?: () => void;
  // The stored values as read; they step aside while the fields are open.
  children?: ReactNode;
}) {
  const suppressed = useRef<keyof Input | null>(null);
  const dirtyCallback = useRef(onDirtyChange);
  dirtyCallback.current = onDirtyChange;
  const [invalid, setInvalid] = useState<Partial<Record<keyof Input, boolean>>>(
    {},
  );
  const source = useRef<{ address: string; attribution: string | null } | null>(
    null,
  );
  const earlierSource = useRef<string | null>(null);
  const [pick, setPick] = useState<NamePick | null>(null);
  const [expanded, setExpanded] = useState(false);
  function clearInvalid(key: keyof Input) {
    setInvalid((current) => ({ ...current, [key]: false }));
  }
  async function read(): Promise<Contact> {
    const response = await fetch('/api/v1/contacts/' + contact.id);
    if (!response.ok)
      throw Error('Der aktuelle Kontaktstand konnte nicht geladen werden.');
    const result: unknown = await response.json();
    if (!validContact(result, contact.id))
      throw Error('Der aktuelle Kontaktstand konnte nicht gelesen werden.');
    return result;
  }
  async function write(input: Input, version: number): Promise<Contact> {
    const cleaned = Object.fromEntries(
      Object.entries(input).map(([key, value]) => [key, value.trim()]),
    ) as Input;
    let response: Response;
    try {
      response = await fetch('/api/v1/contacts/' + contact.id, {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({
          ...cleaned,
          version,
          // The source goes along with the address it belongs to.
          ...(source.current?.address ===
            JSON.stringify(addressParts(cleaned)) && {
            addressAttribution: source.current.attribution,
          }),
        }),
      });
    } catch {
      throw Error(
        'Speichern nicht bestätigt. Bitte Serverstand prüfen, bevor du erneut speicherst.',
      );
    }
    if (!response.ok)
      throw Error(
        response.status === 409
          ? 'Kontakt wurde inzwischen geändert. Bitte Serverstand prüfen.'
          : 'Speichern nicht bestätigt. Bitte Serverstand prüfen, bevor du erneut speicherst.',
      );
    const result: unknown = await response.json().catch(() => null);
    if (!validContact(result, contact.id) || result.version !== version + 1)
      throw Error(
        'Speichern nicht bestätigt. Bitte Serverstand prüfen, bevor du erneut speicherst.',
      );
    return result;
  }
  const save = useRecordAutosave<Input, Contact>({
    initial: contact,
    toInput,
    write,
    read,
    onConfirmed,
  });
  const protectedContent =
    save.dirty ||
    Object.values(invalid).some(Boolean) ||
    save.status === 'review' ||
    save.status === 'paused';
  const isExpanded = expanded || protectedContent;
  useLayoutEffect(() => {
    onDirtyChange?.(save.dirty);
  });
  useEffect(() => () => dirtyCallback.current?.(false), []);
  function takeAddress(
    next: AddressParts,
    attribution: string | null,
    more: (keyof Input)[] = [],
  ) {
    const address = {
      ...addressParts(next),
      country: next.country || save.values.country,
    };
    source.current = { address: JSON.stringify(address), attribution };
    for (const key of addressKeys) {
      save.setField(key, address[key]);
      clearInvalid(key);
    }
    save.commitFields([...more, ...addressKeys]);
  }
  function applyPick(next: NamePick) {
    setPick(next);
    if (next.applied)
      takeAddress(next.suggestion, next.suggestion.attribution ?? null, [
        'name',
      ]);
    else if (pick?.applied) takeAddress(next.previous, earlierSource.current);
    else save.commitFields(['name']);
  }
  function leave(
    key: keyof Input,
    field: HTMLInputElement | HTMLSelectElement,
  ) {
    if (suppressed.current === key) {
      suppressed.current = null;
      return;
    }
    const value = field.value;
    if (
      !field.checkValidity() ||
      (key === 'name' && !value.trim()) ||
      (key === 'country' && !/^[A-Z]{2}$/.test(value)) ||
      (key === 'email' &&
        !/^\s*$|^\s*[^\s@]+@[^\s@]+\.[^\s@]+\s*$/.test(value)) ||
      ((key === 'phone' || key === 'mobile') && !/^[+0-9() ./-]*$/.test(value))
    ) {
      setInvalid((current) => ({ ...current, [key]: true }));
      return;
    }
    clearInvalid(key);
    save.commitFields([key]);
  }
  function change(key: keyof Input, value: string) {
    save.setField(key, value);
    onDirtyChange?.(true);
    clearInvalid(key);
    if (key === 'kind' || addressKeys.some((field) => field === key))
      setPick(null);
  }
  function handlers(key: keyof Input) {
    return {
      onChange: (
        event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
      ) => {
        change(key, event.currentTarget.value);
      },
      onBlur: (event: React.FocusEvent<HTMLInputElement | HTMLSelectElement>) =>
        leave(key, event.currentTarget),
      onKeyDown: (
        event: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>,
      ) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        suppressed.current = key;
        clearInvalid(key);
        save.cancelFields([key]);
        event.currentTarget.blur();
      },
    };
  }
  return (
    <section aria-label="Kontaktdaten direkt bearbeiten">
      <h3>Kontaktdaten</h3>
      <button
        type="button"
        className="contact-inline-toggle secondary-action"
        aria-expanded={isExpanded}
        disabled={protectedContent}
        onClick={() => setExpanded((current) => !current)}
      >
        Kontaktdaten bearbeiten
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d={isExpanded ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} />
        </svg>
      </button>
      {!isExpanded && children}
      <div className="contact-inline-body" hidden={!isExpanded}>
        <p className="field-hint">
          Änderungen werden beim Verlassen eines Feldes gespeichert. Escape
          verwirft die aktuelle Eingabe.
        </p>
        <div className="contact-inline-fields">
          <div className="inline-field">
            <label>
              Kontaktart{' '}
              <select value={save.values.kind} {...handlers('kind')}>
                <option value="private">Privatperson</option>
                <option value="company">Firma</option>
              </select>
            </label>
            <InlineSaveState state={save.fieldStatus(['kind'])} />
          </div>
          {fields.map(([key, label, max]) => (
            <div className="inline-field" key={key}>
              {key === 'street' ||
              (key === 'name' && save.values.kind === 'company') ? (
                <AddressNameField
                  label={label}
                  name={key}
                  scope={key === 'street' ? 'address' : undefined}
                  value={save.values[key]}
                  csrfToken={csrfToken}
                  input={{
                    required: key === 'name',
                    maxLength: max,
                    'aria-invalid': Boolean(invalid[key]),
                    'aria-describedby': invalid[key]
                      ? 'contact-inline-invalid'
                      : undefined,
                    onKeyDown: handlers(key).onKeyDown,
                  }}
                  onChange={(value) => change(key, value)}
                  onLeave={(input) => leave(key, input)}
                  onSelect={(suggestion) => {
                    if (key === 'street') {
                      setPick(null);
                      takeAddress(
                        suggestedStreet(suggestion, save.values.street),
                        suggestion.attribution ?? null,
                      );
                      return;
                    }
                    const next = pickName(suggestion, save.values);
                    earlierSource.current =
                      save.confirmed.addressAttribution ?? null;
                    if (suggestion.name) change('name', suggestion.name);
                    applyPick(next);
                  }}
                />
              ) : (
                <label>
                  {label}
                  <input
                    value={save.values[key]}
                    maxLength={max}
                    required={key === 'name' || key === 'country'}
                    aria-invalid={Boolean(invalid[key])}
                    aria-describedby={
                      invalid[key] ? 'contact-inline-invalid' : undefined
                    }
                    {...handlers(key)}
                  />
                </label>
              )}
              {key === 'name' && pick && (
                <PickNotice
                  pick={pick}
                  disabled={save.status !== 'idle'}
                  onToggle={() =>
                    applyPick({ ...pick, applied: !pick.applied })
                  }
                />
              )}
              <InlineSaveState state={save.fieldStatus([key])} />
            </div>
          ))}
          <div className="inline-field">
            <label>
              Kontaktzustand{' '}
              <select value={save.values.state} {...handlers('state')}>
                <option value="active">Aktiv</option>
                <option value="archived">Archiviert</option>
              </select>
            </label>
            <InlineSaveState state={save.fieldStatus(['state'])} />
          </div>
        </div>
        <ContactSalutationFields
          idPrefix={'contact-inline-' + contact.id}
          values={save.values}
          control={handlers}
          firstName={save.values.firstName}
          fieldState={(key) => save.fieldStatus([key])}
          onPick={(salutation) => {
            save.setField('salutation', salutation);
            save.commitFields(['salutation']);
          }}
        />
        {Object.values(invalid).some(Boolean) && (
          <p id="contact-inline-invalid" role="alert">
            Bitte die markierten Felder prüfen.
          </p>
        )}
        <p role="status">
          {save.status === 'saving'
            ? 'Wird gespeichert …'
            : save.status === 'checking'
              ? 'Aktueller Stand wird geladen …'
              : save.status === 'idle'
                ? save.dirty
                  ? 'Eingaben noch nicht gespeichert.'
                  : 'Alle Änderungen gespeichert.'
                : ''}
        </p>
        {save.status === 'paused' && (
          <div role="alert">
            <p>
              {save.error ||
                'Die Änderung konnte nicht bestätigt werden. Eingaben bleiben erhalten.'}
            </p>
            <button
              type="button"
              className="secondary-action"
              onClick={() => void save.reconcile()}
            >
              Aktuellen Stand laden
            </button>
          </div>
        )}
        {save.status === 'review' && save.remote && (
          <div className="contact-inline-conflicts">
            <p>
              Der aktuelle Stand unterscheidet sich von deiner Eingabe. Bitte
              auswählen:
            </p>
            <dl>
              {keys
                .filter((key) => save.values[key] !== save.remote![key])
                .map((key) => (
                  <div key={key}>
                    <dt>
                      {fields.find(([field]) => field === key)?.[1] ??
                        (key in salutationLabels
                          ? salutationLabels[
                              key as keyof typeof salutationLabels
                            ]
                          : key === 'kind'
                            ? 'Kontaktart'
                            : 'Kontaktzustand')}
                    </dt>
                    <dd>
                      Deine Eingabe: {save.values[key] || 'Leer'}; Serverstand:{' '}
                      {save.remote![key] || 'Leer'}
                    </dd>
                  </div>
                ))}
            </dl>
            <button
              type="button"
              className="secondary-action"
              onClick={() => {
                if (
                  window.confirm('Deine ungespeicherten Änderungen verwerfen?')
                ) {
                  setInvalid({});
                  save.useRemote();
                }
              }}
            >
              Serverstand übernehmen
            </button>
            <button
              type="button"
              className="secondary-action"
              onClick={save.reapply}
            >
              Meine abgeschlossenen Änderungen anwenden
            </button>
          </div>
        )}
        {onDialog && (
          <button
            type="button"
            className="tertiary-action"
            disabled={protectedContent}
            onClick={onDialog}
          >
            Dubletten prüfen
          </button>
        )}
      </div>
    </section>
  );
}
