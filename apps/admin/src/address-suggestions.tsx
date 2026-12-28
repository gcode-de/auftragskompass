import { useEffect, useRef, useState } from 'react';
import type { AddressSuggestion } from './AddressNameField.js';

export type SuggestionState =
  'idle' | 'loading' | 'done' | 'failed' | 'unconfigured';

/** Asks for places while the operator types; every new query drops the old. */
export function useAddressSuggestions(csrfToken: string) {
  const [query, setQuery] = useState(''),
    [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]),
    [state, setState] = useState<SuggestionState>('idle');
  const abort = useRef<AbortController | null>(null);
  function clear() {
    abort.current?.abort();
    setQuery('');
    setSuggestions([]);
    setState('idle');
  }
  function search(text: string) {
    const next = text.trim();
    if (next === query) return;
    clear();
    setQuery(next);
    if (next.length >= 3) setState('loading');
  }
  useEffect(() => {
    if (query.length < 3) return;
    const controller = new AbortController();
    abort.current = controller;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch('/api/v1/address-suggestions', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify({ query }),
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (response.status === 503) {
          setState('unconfigured');
          return;
        }
        if (!response.ok) throw new Error('Address search unavailable');
        const result: unknown = await response.json();
        if (controller.signal.aborted) return;
        if (Array.isArray(result)) setSuggestions(result);
        setState('done');
      } catch {
        if (!controller.signal.aborted) setState('failed');
      }
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [csrfToken, query]);
  return { query, suggestions, state, search, clear };
}

/** Says why no suggestion is there; silence looked like a broken search. */
export function SuggestionNote({
  state,
  empty,
}: {
  state: SuggestionState;
  empty: boolean;
}) {
  const text =
    state === 'loading'
      ? 'Vorschläge werden gesucht …'
      : state === 'failed'
        ? 'Adressvorschläge sind gerade nicht verfügbar. Du kannst die Anschrift eingeben.'
        : state === 'unconfigured'
          ? 'Adressvorschläge sind auf dem Server nicht eingerichtet.'
          : state === 'done' && empty
            ? 'Keine Vorschläge gefunden. Oft hilft der Ortsname dahinter.'
            : '';
  return text ? (
    <p role="status" className="contact-picker-detail">
      {text}
    </p>
  ) : null;
}

export function SuggestionSource() {
  return (
    <small>
      Vorschläge von{' '}
      <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">
        Geoapify
      </a>{' '}
      ·{' '}
      <a
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noreferrer"
      >
        © OpenStreetMap-Mitwirkende
      </a>
    </small>
  );
}
