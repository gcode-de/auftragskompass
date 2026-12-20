import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';

// DESIGN-89 (UX-Review Nr. 41): the tenant's feature switches. The admin
// loads them once after sign-in and hides the switched-off modules from
// navigation, event record and search; their data stays and comes back
// unchanged when switched on. Until the first load answers, every module
// stays visible: a slow or failed load must never hide something the
// business uses. The stored defaults (logistics off, the rest on) apply
// once the answer arrives.
export type FeatureFlags = {
  logistics: boolean;
  printLayoutReleases: boolean;
  galleryLink: boolean;
  websiteInquiries: boolean;
};

type ParsedFeatures = FeatureFlags & { version: number };

/** Until the settings load, every module stays visible so a failed load never
 * hides something the business uses. The stored defaults only apply after the
 * answer arrives. */
const allVisible: FeatureFlags = {
  logistics: true,
  printLayoutReleases: true,
  galleryLink: true,
  websiteInquiries: true,
};

function withoutVersion(parsed: ParsedFeatures): FeatureFlags {
  return {
    logistics: parsed.logistics,
    printLayoutReleases: parsed.printLayoutReleases,
    galleryLink: parsed.galleryLink,
    websiteInquiries: parsed.websiteInquiries,
  };
}

type FeatureSettingsValue = {
  features: FeatureFlags;
  status: 'loading' | 'ready' | 'error';
  save: (next: FeatureFlags) => Promise<boolean>;
  reload: () => void;
};

const FeatureSettingsContext = createContext<FeatureSettingsValue>({
  features: allVisible,
  status: 'loading',
  save: async () => false,
  reload: () => undefined,
});

export function featureFlagsOf(row: unknown): ParsedFeatures | null {
  if (!row || typeof row !== 'object') return null;
  const value = row as Record<string, unknown>;
  if (
    typeof value.logistics !== 'boolean' ||
    typeof value.printLayoutReleases !== 'boolean' ||
    typeof value.galleryLink !== 'boolean' ||
    typeof value.websiteInquiries !== 'boolean' ||
    typeof value.version !== 'number'
  )
    return null;
  return {
    logistics: value.logistics,
    printLayoutReleases: value.printLayoutReleases,
    galleryLink: value.galleryLink,
    websiteInquiries: value.websiteInquiries,
    version: value.version,
  };
}

export function FeatureSettingsProvider({
  csrfToken,
  children,
}: {
  csrfToken: string;
  children: ReactNode;
}) {
  const [features, setFeatures] = useState<FeatureFlags>(allVisible);
  const [version, setVersion] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setStatus('loading');
    void fetch('/api/v1/settings/features')
      .then(async (response) => {
        if (!response.ok) throw new Error('load');
        return featureFlagsOf(await response.json());
      })
      .then((parsed) => {
        if (!live) return;
        if (!parsed) throw new Error('shape');
        setFeatures(withoutVersion(parsed));
        setVersion(parsed.version);
        setStatus('ready');
      })
      .catch(() => {
        if (live) setStatus('error');
      });
    return () => {
      live = false;
    };
  }, [attempt]);

  const save = useCallback(
    async (next: FeatureFlags) => {
      try {
        const response = await fetch('/api/v1/settings/features', {
          method: 'PUT',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify({ ...next, version }),
        });
        if (!response.ok) return false;
        const parsed = featureFlagsOf(await response.json());
        if (!parsed) return false;
        setFeatures(withoutVersion(parsed));
        setVersion(parsed.version);
        return true;
      } catch {
        return false;
      }
    },
    [csrfToken, version],
  );

  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  return (
    <FeatureSettingsContext.Provider value={{ features, status, save, reload }}>
      {children}
    </FeatureSettingsContext.Provider>
  );
}

export function useFeatureSettings() {
  return useContext(FeatureSettingsContext);
}
