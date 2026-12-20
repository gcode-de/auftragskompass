import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type EventState = {
  id: string;
  baseStatus: string;
  name: string;
  emoji: string;
  position: number;
  version: number;
  eventCount?: number;
};
export const baseStatuses = [
  ['inquiry', 'Anfrage'],
  ['option', 'Option'],
  ['booked', 'Gebucht'],
  ['unavailable', 'Nicht verfügbar'],
  ['cancelled', 'Annulliert'],
] as const;
/** The state an event rests on: its own status, else the first of its base. */
export function activeState(
  states: EventState[],
  status: string,
  stateId?: string | null,
) {
  return (
    states.find((entry) => entry.id === stateId) ??
    states.find((entry) => entry.baseStatus === status)
  );
}
/** The label shown for an event: its own status, else the first of its base. */
export function stateLabel(
  states: EventState[],
  status: string,
  stateId?: string | null,
) {
  const state = activeState(states, status, stateId);
  if (!state) return undefined;
  return state.emoji ? state.emoji + ' ' + state.name : state.name;
}

// STATUS-02: the tenant's status names for views outside the event file -
// loaded once after sign-in like the VAT settings, refreshed when the status
// settings change. Without the list (not loaded, failed, tests without the
// provider) the five fixed names stay.
type StatusNames = { states: EventState[]; set: (next: EventState[]) => void };
const StatusNamesContext = createContext<StatusNames>({
  states: [],
  set: () => undefined,
});
const fixed = new Map<string, string>(baseStatuses);

export function StatusNamesProvider({ children }: { children: ReactNode }) {
  const [states, setStates] = useState<EventState[]>([]);
  useEffect(() => {
    let live = true;
    void fetch('/api/v1/event-states')
      .then((response) => (response.ok ? response.json() : null))
      .then((rows: unknown) => {
        if (live && Array.isArray(rows)) setStates(rows as EventState[]);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  const set = useCallback((next: EventState[]) => setStates(next), []);
  const value = useMemo(() => ({ states, set }), [states, set]);
  return (
    <StatusNamesContext.Provider value={value}>
      {children}
    </StatusNamesContext.Provider>
  );
}

/** The settings page hands its fresh list to every other view. */
export function useSetStatusNames() {
  return useContext(StatusNamesContext).set;
}

/** A base shows its first status; an event with its own status shows that. */
export function useStatusNames() {
  const { states } = useContext(StatusNamesContext);
  return useCallback(
    (status: string, stateId?: string | null) =>
      stateLabel(states, status, stateId) ?? fixed.get(status) ?? status,
    [states],
  );
}
