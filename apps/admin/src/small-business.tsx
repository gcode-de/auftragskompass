import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

// KU-02: the editors follow the § 19 switch of the document layout. Anything
// but a clearly loaded "on" counts as "off", so a failed load only ever shows
// the full tax fields - never hides a rate that still applies.
type SmallBusiness = { on: boolean; set: (on: boolean) => void };

const SmallBusinessContext = createContext<SmallBusiness>({
  on: false,
  set: () => undefined,
});

export function SmallBusinessProvider({ children }: { children: ReactNode }) {
  const [on, set] = useState(false);
  useEffect(() => {
    let live = true;
    void fetch('/api/v1/document-layout')
      .then((response) => (response.ok ? response.json() : null))
      .then((row: unknown) => {
        if (live && row && typeof row === 'object')
          set((row as { smallBusiness?: unknown }).smallBusiness === true);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  const value = useMemo(() => ({ on, set }), [on]);
  return (
    <SmallBusinessContext.Provider value={value}>
      {children}
    </SmallBusinessContext.Provider>
  );
}

export function useSmallBusiness() {
  return useContext(SmallBusinessContext);
}

/** KU-02: a typed rate that is zero in any spelling ("0", "0,00", "0.0"). */
export function zeroRate(text: string) {
  return /^0*(?:[.,]0*)?$/.test(text.trim()) && /0/.test(text);
}
