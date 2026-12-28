import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AddressNameField } from './AddressNameField.js';
import { ModalDialog } from './ModalDialog.js';
import { registerUnsavedChanges } from './unsaved-changes.js';
import type { VenueChoice } from './venue.js';

const addressFields = [
  ['street', 'Straße und Hausnummer', 200],
  ['postalCode', 'PLZ', 20],
  ['city', 'Ort', 120],
] as const;

export function EventLocationDialog({
  csrfToken,
  location: edited,
  onClose,
  onCreated,
}: {
  csrfToken: string;
  /** A saved place whose address is added or corrected. */
  location?: VenueChoice & { version: number };
  onClose: () => void;
  onCreated: (location: VenueChoice) => void;
}) {
  const [address, setAddress] = useState({
    name: edited?.name ?? '',
    street: edited?.street ?? '',
    postalCode: edited?.postalCode ?? '',
    city: edited?.city ?? '',
    country: edited?.country || 'DE',
  });
  const [addressAttribution, setAddressAttribution] = useState(
    edited?.addressAttribution ?? undefined,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const changed = useRef(false);
  const busyRef = useRef(false);
  useEffect(
    () =>
      registerUnsavedChanges(() => changed.current || busyRef.current, true),
    [],
  );

  function dismiss() {
    if (busyRef.current) return;
    if (changed.current && !window.confirm('Location-Entwurf verwerfen?'))
      return;
    onClose();
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current) return;
    const fields = new FormData(event.currentTarget);
    const name = (fields.get('name') as string).trim();
    if (!name) {
      setError('Bitte einen Namen für die Location eingeben.');
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(
        '/api/v1/locations' + (edited ? '/' + edited.id : ''),
        {
          method: edited ? 'PUT' : 'POST',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify({
            name,
            ...Object.fromEntries(
              addressFields.map(([key]) => [
                key,
                (fields.get(key) as string).trim(),
              ]),
            ),
            country: (fields.get('country') as string).toUpperCase(),
            state: edited?.state ?? 'active',
            ...(edited && { version: edited.version }),
            ...(addressAttribution && { addressAttribution }),
          }),
        },
      );
      if (!response.ok) {
        setError(
          response.status === 403
            ? 'Du hast keine Berechtigung, Locations anzulegen.'
            : edited
              ? response.status === 409
                ? 'Der Ort wurde inzwischen geändert. Bitte schließe das Fenster und öffne ihn erneut.'
                : 'Die Anschrift konnte nicht gespeichert werden. Bitte versuche es erneut.'
              : 'Location konnte nicht angelegt werden. Bitte versuche es erneut.',
        );
        return;
      }
      const location: VenueChoice = await response.json();
      if (!location.id) throw Error('Location response is missing the ID');
      changed.current = false;
      onCreated(location);
    } catch {
      setError(
        edited
          ? 'Speichern nicht bestätigt. Bitte öffne das Event neu und prüfe die Anschrift.'
          : 'Anlage nicht bestätigt. Bitte prüfe vor einem neuen Versuch, ob die Location bereits gespeichert wurde.',
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <ModalDialog
      className="form-dialog event-location-dialog"
      aria-labelledby="event-location-dialog-title"
      busy={busy}
      onDismiss={dismiss}
    >
      <header className="form-dialog-header">
        <h2 id="event-location-dialog-title">
          {edited ? 'Anschrift ergänzen' : 'Location anlegen'}
        </h2>
      </header>
      <form
        onChange={() => {
          changed.current = true;
        }}
        onSubmit={(event) => void create(event)}
        aria-busy={busy}
      >
        <fieldset disabled={busy} aria-label="Location-Daten">
          <AddressNameField
            label="Name"
            csrfToken={csrfToken}
            value={address.name}
            autoFocus
            onChange={(name) => setAddress((current) => ({ ...current, name }))}
            onSelect={({
              name,
              street,
              postalCode,
              city,
              country,
              attribution,
            }) => {
              setAddressAttribution(attribution);
              changed.current = true;
              setAddress((current) => ({
                name: name || current.name,
                street,
                postalCode,
                city,
                country: country || current.country,
              }));
            }}
          />
          {addressFields.map(([key, label, maxLength]) => (
            <label key={key}>
              {label}
              <input
                name={key}
                maxLength={maxLength}
                value={address[key]}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setAddress((current) => ({ ...current, [key]: value }));
                }}
              />
            </label>
          ))}
          <label>
            Land (Ländercode)
            <input
              name="country"
              required
              value={address.country}
              onChange={(event) => {
                const country = event.currentTarget.value;
                setAddress((current) => ({ ...current, country }));
              }}
              maxLength={2}
              pattern="[A-Za-z]{2}"
            />
          </label>
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <div className="form-dialog-footer">
          <button
            type="button"
            className="secondary-action"
            disabled={busy}
            onClick={dismiss}
          >
            Abbrechen
          </button>
          <button type="submit" className="primary-action" disabled={busy}>
            {edited
              ? busy
                ? 'Wird gespeichert …'
                : 'Anschrift speichern'
              : busy
                ? 'Wird angelegt …'
                : 'Anlegen und zuordnen'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
