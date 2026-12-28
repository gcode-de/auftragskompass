import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type React from 'react';
import { AddressNameField } from './AddressNameField.js';
import {
  addressParts,
  PickNotice,
  pickName,
  suggestedStreet,
  type NamePick,
} from './address-suggestions.js';
import { ModalDialog } from './ModalDialog.js';
import { ContactSalutationFields } from './ContactSalutationFields.js';
import type { ContactRecord } from './ContactDetails.js';
import { registerUnsavedChanges } from './unsaved-changes.js';

export type Contact = ContactRecord & { version: number };
type ContactInput = Omit<Contact, 'id' | 'version' | 'addressAttribution'>;

const personFields = [
  ['firstName', 'Vorname', 200],
  ['lastName', 'Nachname', 200],
] as const;
const addressFields = [
  ['street', 'Straße und Hausnummer', 200],
  ['postalCode', 'Postleitzahl', 20],
  ['city', 'Ort', 120],
  ['country', 'Ländercode', 2],
] as const;
const reachFields = [
  ['email', 'E-Mail-Adresse', 254],
  ['phone', 'Festnetz', 60],
  ['mobile', 'Mobilnummer', 60],
] as const;

export const contactDiscardMessage =
  'Ungespeicherte Eingaben verwerfen und den Kontaktdialog schließen?';

/** The title id is shared with whoever labels the surrounding dialog box. */
export function contactDialogTitleId(idPrefix = 'contact') {
  return `${idPrefix}-contact-dialog-title`;
}

// CONTACT-EDIT-01 (Bookitup, observed 03.12.2026): the form edits one person
// (Vorname + Nachname). A private contact is that person; a company keeps its
// name in Firma and the person as its Haupt-Ansprechpartner. Switching the kind
// therefore moves the person over unchanged. The stored model stays as is:
// `name` (person or Firma), `contactPerson` (company only), `firstName`.
type ContactForm = Omit<ContactInput, 'name' | 'contactPerson'> & {
  company: string;
  lastName: string;
};

function blankContact(email = ''): ContactForm {
  return {
    kind: 'private',
    company: '',
    firstName: '',
    lastName: '',
    street: '',
    postalCode: '',
    city: '',
    country: 'DE',
    email,
    phone: '',
    mobile: '',
    state: 'active',
    salutation: '',
    addressForm: 'formal',
    greeting: '',
  };
}

// Trust boundary: a list answer may predate a field. Missing text becomes
// empty text instead of crashing the form submit; the form validation and the
// server contract stay the single judges of what is acceptable.
const text = (value: string) => (typeof value === 'string' ? value : '');

const joinName = (first: string, last: string) =>
  [first.trim(), last.trim()].filter(Boolean).join(' ');

function personOf(row: Contact) {
  return text(row.kind === 'company' ? row.contactPerson : row.name);
}

function contactForm(row: Contact): ContactForm {
  const person = personOf(row),
    firstName = text(row.firstName);
  // The full name is stored, the first name separately: the rest is the last
  // name. A full name that does not start with it stays whole as Nachname.
  const lastName =
    firstName && person.startsWith(firstName + ' ')
      ? person.slice(firstName.length + 1)
      : person === firstName
        ? ''
        : person;
  return {
    kind: row.kind,
    company: row.kind === 'company' ? text(row.name) : '',
    firstName,
    lastName,
    street: text(row.street),
    postalCode: text(row.postalCode),
    city: text(row.city),
    country: text(row.country),
    email: text(row.email),
    phone: text(row.phone),
    mobile: text(row.mobile),
    state: row.state,
    salutation: text(row.salutation ?? ''),
    addressForm: text(row.addressForm ?? '') || 'formal',
    greeting: text(row.greeting ?? ''),
  };
}

function contactInput(
  form: ContactForm,
  initial: ContactForm,
  contact: Contact | null,
): ContactInput {
  const { company, lastName, ...rest } = form;
  // An untouched person keeps its stored spelling, even when it does not
  // split cleanly into first and last name.
  const person =
    contact &&
    form.firstName === initial.firstName &&
    lastName === initial.lastName
      ? personOf(contact)
      : joinName(form.firstName, lastName);
  return form.kind === 'company'
    ? { ...rest, name: company, contactPerson: person }
    : {
        ...rest,
        name: person,
        // A private contact has no contact person; one already stored on a
        // private contact is kept, but switching the kind clears it.
        contactPerson:
          contact?.kind === 'private' ? text(contact.contactPerson) : '',
      };
}

/**
 * The one contact form of the admin: the contacts panel opens it as its own
 * dialog, the event create flow shows it inline inside the event dialog box.
 * Both share the same fields, the same single validation contract (HTML
 * `required`/`maxLength` plus the server-side `contactFields`) and the same
 * save request, so no second validator exists.
 */
export function ContactDialog({
  csrfToken,
  contact = null,
  initialEmail = '',
  idPrefix = 'contact',
  inline = false,
  discardMessage = contactDiscardMessage,
  onBusyChange,
  onUseExisting,
  onClose,
  onSaved,
}: {
  csrfToken: string;
  contact?: Contact | null;
  // IMAP-03b: a new contact from a mail starts with the sender address.
  initialEmail?: string;
  // A prefix keeps every id unique when the event form is mounted beside it.
  idPrefix?: string;
  // Inline renders the same body inside a surrounding dialog box instead of
  // opening a second dialog level with its own backdrop.
  inline?: boolean;
  discardMessage?: string;
  onBusyChange?: (busy: boolean) => void;
  onUseExisting?: (row: Contact) => void;
  onClose: () => void;
  onSaved: (row: Contact) => void;
}) {
  const dialog = useRef<HTMLElement>(null);
  const saving = useRef(false);
  const errorMessage = useRef<HTMLParagraphElement>(null);
  const [values, setValues] = useState<ContactForm>(() =>
      contact ? contactForm(contact) : blankContact(initialEmail),
    ),
    [baseline] = useState<ContactForm>(() =>
      contact ? contactForm(contact) : blankContact(initialEmail),
    ),
    [formError, setFormError] = useState(''),
    [formStatus, setFormStatus] = useState(''),
    [errorFocus, setErrorFocus] = useState(0),
    [duplicates, setDuplicates] = useState<string[]>([]),
    [candidates, setCandidates] = useState<Contact[]>([]),
    [busy, setBusy] = useState(false);
  const [addressAttribution, setAddressAttribution] = useState<string>();
  // CONTACT-ADDR-01: what the last chosen company brought along.
  const [pick, setPick] = useState<NamePick | null>(null);
  function applyPick(next: NamePick) {
    const { suggestion, previous, applied } = next;
    setPick(next);
    setAddressAttribution(applied ? suggestion.attribution : undefined);
    setValues((current) => ({
      ...current,
      ...(applied ? addressParts(suggestion) : previous),
      country:
        (applied ? suggestion.country : previous.country) || current.country,
    }));
  }
  const dirty =
    Boolean(addressAttribution) ||
    JSON.stringify(values) !== JSON.stringify(baseline);
  const title = contact ? 'Kontakt bearbeiten' : 'Kontakt anlegen';
  const titleId = contactDialogTitleId(idPrefix);
  useEffect(() => registerUnsavedChanges(() => dirty), [dirty]);
  useEffect(() => {
    dialog.current
      ?.querySelector<HTMLElement>('input[name="kind"]:checked')
      ?.focus();
  }, []);
  useEffect(() => {
    if (!errorFocus) return;
    errorMessage.current?.focus({ preventScroll: true });
  }, [errorFocus]);
  function focusErrorSoon() {
    setErrorFocus((value) => value + 1);
  }
  function close() {
    if (saving.current || busy) return;
    if (dirty && !window.confirm(discardMessage)) return;
    onClose();
  }
  function update(key: keyof ContactForm, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
    // An address corrected by hand is no longer the picked one.
    if (key === 'kind' || addressFields.some(([field]) => field === key))
      setPick(null);
    setFormStatus('');
    setDuplicates([]);
    setCandidates([]);
  }
  async function submit(confirmed = false) {
    if (saving.current) return;
    saving.current = true;
    dialog.current?.focus({ preventScroll: true });
    setBusy(true);
    onBusyChange?.(true);
    setFormError('');
    setFormStatus('');
    setDuplicates([]);
    const input = Object.fromEntries(
      Object.entries(contactInput(values, baseline, contact)).map(
        ([key, value]) => [key, (value ?? '').trim()],
      ),
    ) as ContactInput;
    let checkingDuplicates = false;
    try {
      if (onUseExisting && !contact && !confirmed) {
        checkingDuplicates = true;
        setCandidates([]);
        const checks = await Promise.all([
          fetch('/api/v1/contacts/duplicates', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-csrf-token': csrfToken,
            },
            body: JSON.stringify({
              email: input.email,
              phone: input.phone,
              mobile: input.mobile,
              country: input.country,
            }),
          }),
          fetch('/api/v1/contacts?q=' + encodeURIComponent(input.name)),
        ]);
        if (checks.some((check) => !check.ok)) throw Error('duplicate check');
        const results: unknown[] = await Promise.all(
          checks.map((check) => check.json()),
        );
        if (!results.every(Array.isArray)) throw Error('duplicate check');
        const [matches, names] = results as Contact[][];
        const normalized = (name: string) =>
          name.trim().toLocaleLowerCase('de');
        const found = [
          ...matches!,
          ...names!.filter(
            (row) => normalized(row.name) === normalized(input.name),
          ),
        ].filter(
          (row, index, all) =>
            all.findIndex((other) => other.id === row.id) === index,
        );
        if (found.length) {
          setCandidates(found);
          setFormStatus('Mögliche bestehende Kontakte prüfen.');
          return;
        }
        checkingDuplicates = false;
      }
      const response = await fetch(
        contact ? '/api/v1/contacts/' + contact.id : '/api/v1/contacts',
        {
          method: contact ? 'PUT' : 'POST',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify({
            ...input,
            ...(addressAttribution && { addressAttribution }),
            ...(contact ? { version: contact.version } : {}),
          }),
        },
      );
      if (!response.ok) {
        const error = (await response.json()) as { error: string };
        setFormError(
          error.error === 'conflict'
            ? 'Inzwischen geändert. Kontakte suchen und erneut bearbeiten.'
            : 'Speichern fehlgeschlagen. Eingaben und Anmeldung prüfen.',
        );
        focusErrorSoon();
        return;
      }
      // The stored row is the only source of a new selection: the caller may
      // hand it straight to its own state instead of trusting a later list.
      onSaved((await response.json()) as Contact);
    } catch {
      setFormError(
        checkingDuplicates
          ? 'Dublettenprüfung fehlgeschlagen. Deine Eingabe bleibt erhalten.'
          : 'Verbindung fehlgeschlagen. Deine Eingabe bleibt erhalten.',
      );
      focusErrorSoon();
    } finally {
      saving.current = false;
      setBusy(false);
      onBusyChange?.(false);
    }
  }
  async function checkDuplicates() {
    if (saving.current) return;
    saving.current = true;
    dialog.current?.focus({ preventScroll: true });
    setBusy(true);
    onBusyChange?.(true);
    setFormError('');
    setFormStatus('');
    setDuplicates([]);
    try {
      const response = await fetch('/api/v1/contacts/duplicates', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({
          email: values.email.trim(),
          phone: values.phone.trim(),
          mobile: values.mobile.trim(),
          country: values.country.trim(),
          ...(contact ? { excludeId: contact.id } : {}),
        }),
      });
      if (!response.ok) {
        setFormError('Dublettenprüfung fehlgeschlagen.');
        focusErrorSoon();
        return;
      }
      const matches = (await response.json()) as Contact[];
      setDuplicates(matches.map((row) => row.name));
      setFormStatus(
        matches.length ? '' : 'Keine möglichen Dubletten gefunden.',
      );
    } catch {
      setFormError('Dublettenprüfung fehlgeschlagen.');
      focusErrorSoon();
    } finally {
      saving.current = false;
      setBusy(false);
      onBusyChange?.(false);
    }
  }
  // Inline the surrounding event dialog keeps its draft, so Escape closes only
  // the contact view and must not reach the outer handler.
  function onInlineKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }
  function inputs(
    list: readonly (readonly [
      Exclude<keyof ContactForm, 'kind' | 'state'>,
      string,
      number,
    ])[],
  ) {
    return list.map(([key, label, maxLength]) =>
      key === 'street' ? (
        <AddressNameField
          key={key}
          label={label}
          name={key}
          scope="address"
          value={values.street}
          csrfToken={csrfToken}
          input={{ required: false, maxLength }}
          onChange={(value) => update(key, value)}
          onSelect={(suggestion) => {
            update(key, suggestion.street);
            setAddressAttribution(suggestion.attribution);
            setValues((current) => ({
              ...current,
              ...suggestedStreet(suggestion, values.street),
              country: suggestion.country || current.country,
            }));
          }}
        />
      ) : (
        <label key={key}>
          {label}
          <input
            name={key}
            maxLength={maxLength}
            required={
              key === 'country' ||
              // A private contact needs a name: a first or a last name.
              (key === 'lastName' &&
                values.kind === 'private' &&
                !values.firstName.trim())
            }
            value={values[key]}
            onChange={(event) => update(key, event.target.value)}
          />
        </label>
      ),
    );
  }
  const body = (
    <>
      <header className="form-dialog-header">
        {/* The dialog title is the top heading of its own box: on the event page
            it follows the page h1 directly, so it must not skip a level. */}
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          className="tertiary-action form-dialog-close"
          aria-label={inline ? 'Kontaktanlage schließen' : 'Dialog schließen'}
          title={inline ? 'Kontaktanlage schließen' : 'Dialog schließen'}
          disabled={busy}
          onClick={close}
        >
          <span aria-hidden="true">×</span>
        </button>
      </header>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <fieldset disabled={busy}>
          <legend className="sr-only">{title}</legend>
          <fieldset className="contact-kind">
            <legend className="sr-only">Kontaktart</legend>
            {(
              [
                ['private', 'Privat'],
                ['company', 'Firma'],
              ] as const
            ).map(([kind, label]) => (
              <label key={kind}>
                <input
                  type="radio"
                  name="kind"
                  value={kind}
                  checked={values.kind === kind}
                  onChange={() => update('kind', kind)}
                />
                {label}
              </label>
            ))}
          </fieldset>
          {values.kind === 'company' && (
            <>
              <AddressNameField
                label="Firmenname"
                value={values.company}
                csrfToken={csrfToken}
                onChange={(value) => update('company', value)}
                onSelect={(suggestion) => {
                  const next = pickName(suggestion, values);
                  update('company', suggestion.name || values.company);
                  applyPick(next);
                }}
              />
              {pick && (
                <PickNotice
                  pick={pick}
                  onToggle={() =>
                    applyPick({ ...pick, applied: !pick.applied })
                  }
                />
              )}
            </>
          )}
          {values.kind === 'company' ? (
            <>
              {inputs(addressFields)}
              {/* Bookitup order: Firma, address, then the person in charge. */}
              <fieldset className="contact-person">
                <legend>Haupt-Ansprechpartner</legend>
                {inputs(personFields)}
              </fieldset>
            </>
          ) : (
            <>
              {inputs(personFields)}
              {inputs(addressFields)}
            </>
          )}
          {inputs(reachFields)}
          <ContactSalutationFields
            idPrefix={idPrefix}
            values={{
              salutation: values.salutation ?? '',
              addressForm: values.addressForm ?? 'formal',
              greeting: values.greeting ?? '',
            }}
            control={(key) => ({
              onChange: (event) => update(key, event.target.value),
            })}
            firstName={values.firstName}
            onPick={(salutation) => update('salutation', salutation)}
          />
          <label>
            Kontaktzustand
            <select
              name="state"
              value={values.state}
              onChange={(event) => update('state', event.target.value)}
            >
              <option value="active">Aktiv</option>
              <option value="archived">Archiviert</option>
            </select>
          </label>
          {formError && (
            <p
              className="field-error"
              role="alert"
              tabIndex={-1}
              ref={errorMessage}
            >
              {formError}
            </p>
          )}
          {formStatus && <p role="status">{formStatus}</p>}
          {candidates.length > 0 && onUseExisting && (
            <div>
              <p>Mögliche Dubletten</p>
              <ul>
                {candidates.map((row) => (
                  <li key={row.id}>
                    {row.name} · {row.city || 'Ort unbekannt'} ·{' '}
                    {row.email ||
                      row.phone ||
                      row.mobile ||
                      'Keine Kontaktdaten'}
                    <button
                      type="button"
                      className="secondary-action"
                      disabled={row.state !== 'active'}
                      onClick={() => onUseExisting(row)}
                    >
                      Bestehenden Kontakt verwenden
                    </button>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="secondary-action"
                onClick={() => void submit(true)}
              >
                Trotzdem neu anlegen
              </button>
            </div>
          )}
          {duplicates.length > 0 && (
            <p role="status">Mögliche Dubletten: {duplicates.join(', ')}</p>
          )}
          <p className="sr-only" role="status">
            {busy
              ? contact
                ? 'Kontakt wird gespeichert …'
                : 'Kontakt wird angelegt …'
              : ''}
          </p>
        </fieldset>
        <div className="form-dialog-footer">
          <button
            type="button"
            className="secondary-action"
            disabled={busy}
            onClick={() => void checkDuplicates()}
          >
            Dubletten prüfen
          </button>
          <button
            type="button"
            className="secondary-action"
            disabled={busy}
            onClick={close}
          >
            Abbrechen
          </button>
          <button className="primary-action" disabled={busy}>
            {busy ? 'Wird gespeichert …' : 'Kontakt speichern'}
          </button>
        </div>
      </form>
    </>
  );
  if (inline)
    return (
      <div
        className="contact-dialog-inline"
        aria-busy={busy}
        ref={dialog as React.RefObject<HTMLDivElement>}
        tabIndex={-1}
        onKeyDown={onInlineKeyDown}
      >
        {body}
      </div>
    );
  return (
    <ModalDialog
      className="form-dialog contact-dialog"
      aria-busy={busy}
      aria-labelledby={titleId}
      ref={dialog as React.RefObject<HTMLDialogElement>}
      tabIndex={-1}
      busy={busy}
      onDismiss={close}
    >
      {body}
    </ModalDialog>
  );
}
