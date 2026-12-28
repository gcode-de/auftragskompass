import { useEffect, useRef, useState } from 'react';
import type { AddressSuggestion } from './AddressNameField.js';
import {
  SuggestionNote,
  SuggestionSource,
  useAddressSuggestions,
} from './address-suggestions.js';
import type { VenueChoice } from './venue.js';

const plain = (value: string) => value.trim().toLowerCase();
const town = (place: { postalCode?: string; city?: string }) =>
  [place.postalCode, place.city].filter(Boolean).join(' ');
const addressLine = (place: {
  street?: string;
  postalCode?: string;
  city?: string;
}) => [place.street, town(place)].filter(Boolean).join(', ');

/**
 * EDIT-PLACE-02: one field for the event's place. It finds saved places and
 * real ones from the address service, and takes any other text as the name of
 * a new place without an address.
 */
export function EventPlacePicker({
  csrfToken,
  locations,
  selected,
  onChoose,
  onCreated,
  onClose,
}: {
  csrfToken: string;
  locations: VenueChoice[];
  selected: string | null;
  onChoose: (id: string | null) => void;
  onCreated: (location: VenueChoice) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null),
    root = useRef<HTMLDivElement>(null),
    creating = useRef(false);
  const { suggestions, state, search } = useAddressSuggestions(csrfToken);
  useEffect(() => input.current?.focus(), []);

  const name = text.trim(),
    wanted = plain(text).split(/\s+/).filter(Boolean),
    active = locations.filter((place) => place.state === 'active'),
    saved = active.filter((place) => {
      const all = plain(place.name + ' ' + addressLine(place));
      return wanted.every((word) => all.includes(word));
    }),
    // While typing the found places need the room.
    shown = name ? saved.slice(0, 4) : saved,
    known = active.find((place) => plain(place.name) === plain(name)),
    fresh = suggestions.filter(
      (item) =>
        !active.some(
          (place) =>
            plain(place.name) === plain(item.name || item.formatted) &&
            plain(place.postalCode ?? '') === plain(item.postalCode),
        ),
    );

  async function create(place: {
    name: string;
    suggestion?: AddressSuggestion;
  }) {
    if (creating.current) return;
    creating.current = true;
    setBusy(true);
    setError('');
    const { suggestion } = place;
    try {
      const response = await fetch('/api/v1/locations', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({
          name: place.name.slice(0, 200),
          street: suggestion?.street ?? '',
          postalCode: suggestion?.postalCode ?? '',
          city: suggestion?.city ?? '',
          country: suggestion?.country || 'DE',
          state: 'active',
          ...(suggestion?.attribution && {
            addressAttribution: suggestion.attribution,
          }),
        }),
      });
      if (!response.ok) {
        setError(
          response.status === 403
            ? 'Du hast keine Berechtigung, Orte anzulegen.'
            : 'Der Ort konnte nicht angelegt werden. Bitte versuche es erneut.',
        );
        return;
      }
      const location: VenueChoice = await response.json();
      if (!location.id) throw Error('Location response is missing the ID');
      onCreated(location);
    } catch {
      setError(
        'Anlage nicht bestätigt. Bitte prüfe vor einem neuen Versuch, ob der Ort bereits in der Liste steht.',
      );
    } finally {
      creating.current = false;
      setBusy(false);
    }
  }
  function takeText() {
    if (!name) return;
    if (known) onChoose(known.id);
    else void create({ name });
  }
  function move(step: number) {
    const stops: HTMLElement[] = [
      input.current!,
      ...Array.from(
        root.current!.querySelectorAll<HTMLElement>('.contact-picker-hit'),
      ),
    ];
    const at = stops.indexOf(document.activeElement as HTMLElement);
    stops[Math.min(Math.max(at + step, 0), stops.length - 1)]?.focus();
  }

  return (
    <div
      ref={root}
      className="contact-picker event-in-place event-place-picker"
      role="group"
      aria-label="Ort ändern"
      aria-busy={busy}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          if (!busy) onClose();
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          move(event.key === 'ArrowDown' ? 1 : -1);
        } else if (event.key === 'Enter' && event.target === input.current) {
          event.preventDefault();
          takeText();
        }
      }}
    >
      <label>
        Ort suchen oder neu eingeben
        <input
          ref={input}
          type="text"
          maxLength={200}
          autoComplete="off"
          disabled={busy}
          value={text}
          onChange={(event) => {
            setText(event.currentTarget.value);
            setError('');
            search(event.currentTarget.value);
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {shown.length > 0 && (
        <>
          <p className="event-place-group">Gespeicherte Orte</p>
          <ul className="contact-picker-hits" aria-label="Gespeicherte Orte">
            {shown.map((place) => (
              <li key={place.id}>
                <button
                  type="button"
                  className="contact-picker-hit"
                  aria-pressed={place.id === selected}
                  disabled={busy}
                  onClick={() => onChoose(place.id)}
                >
                  <span>{place.name}</span>
                  {addressLine(place) && (
                    <small className="contact-picker-detail">
                      {addressLine(place)}
                    </small>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <SuggestionNote state={state} empty={!suggestions.length} />
      {fresh.length > 0 && (
        <>
          <p className="event-place-group">Gefunden</p>
          <ul className="contact-picker-hits" aria-label="Adressvorschläge">
            {fresh.map((item) => (
              <li key={item.formatted}>
                <button
                  type="button"
                  className="contact-picker-hit"
                  disabled={busy}
                  onClick={() =>
                    void create({
                      // A plain address has no name of its own.
                      name: item.name || item.street || item.formatted,
                      suggestion: item,
                    })
                  }
                >
                  <span>{item.name || item.street || item.formatted}</span>
                  <small className="contact-picker-detail">
                    {addressLine(item) || item.formatted}
                  </small>
                </button>
              </li>
            ))}
          </ul>
          <SuggestionSource />
        </>
      )}
      {name && !known && (
        <button
          type="button"
          className="contact-picker-hit"
          disabled={busy}
          onClick={takeText}
        >
          <span>„{name}“ als neuen Ort übernehmen</span>
          <small className="contact-picker-detail">
            Ohne Anschrift, sie lässt sich später ergänzen
          </small>
        </button>
      )}
      <div className="event-in-place-actions">
        {selected && (
          <button
            type="button"
            className="tertiary-action"
            disabled={busy}
            onClick={() => onChoose(null)}
          >
            Ort entfernen
          </button>
        )}
        <button
          type="button"
          className="secondary-action"
          disabled={busy}
          onClick={onClose}
        >
          Abbrechen
        </button>
      </div>
    </div>
  );
}
