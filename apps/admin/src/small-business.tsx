import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

// KU-02/KU-03: the editors follow the Mehrwertsteuer settings - the § 19
// switch and the general rate new positions start with. Anything but a clearly
// loaded "on" counts as "off", so a failed load only ever shows the full tax
// fields and the former 19 % default - never hides a rate that still applies.
export type VatSettings = { on: boolean; rate: number };
type SmallBusiness = VatSettings & { set: (next: VatSettings) => void };

const fallback: VatSettings = { on: false, rate: 1900 };
const SmallBusinessContext = createContext<SmallBusiness>({
  ...fallback,
  set: () => undefined,
});

export function vatSettingsOf(row: unknown): VatSettings | null {
  if (!row || typeof row !== 'object') return null;
  const value = row as { smallBusiness?: unknown; vatBasisPoints?: unknown };
  return {
    on: value.smallBusiness === true,
    rate:
      Number.isInteger(value.vatBasisPoints) &&
      (value.vatBasisPoints as number) >= 0 &&
      (value.vatBasisPoints as number) <= 10000
        ? (value.vatBasisPoints as number)
        : 1900,
  };
}

export function SmallBusinessProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState(fallback);
  useEffect(() => {
    let live = true;
    void fetch('/api/v1/vat-settings')
      .then((response) => (response.ok ? response.json() : null))
      .then((row: unknown) => {
        const next = vatSettingsOf(row);
        if (live && next) setSettings(next);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  const set = useCallback((next: VatSettings) => setSettings(next), []);
  const value = useMemo(() => ({ ...settings, set }), [settings, set]);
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
