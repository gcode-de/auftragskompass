import { BrandMark } from './BrandMark.js';
import {
  useEffect,
  useRef,
  useState,
  type FormEvent as ReactFormEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import {
  useUrlSearch,
  updateUrlSearch,
  emptyEventFilters,
} from './url-state.js';
import { appVersionLabel } from './revision.js';
import { useFeatureSettings } from './feature-settings.js';
import { installSwipeNavigation } from './swipe-navigation.js';
import { installFileView, type FileRequest } from './file-view.js';
import { FileView } from './FileView.js';
import { installUpdateCheck } from './app-update.js';
import { installPhoneTap } from './phone-tap.js';
import { Snackbar } from './Snackbar.js';
import { ThemeToggle } from './ThemeToggle.js';
import { MailBell } from './MailBell.js';
import { resourceSettingsEvent } from './resource-settings-event.js';
import {
  discardForHomeMessage,
  discardForSearchMessage,
  confirmNavigation,
  hasUnsavedChanges,
  installUnsavedNavigationGuard,
} from './unsaved-changes.js';

function sidebarPreference(): boolean {
  try {
    return localStorage.getItem('ak-sidebar-icon-rail') !== 'expanded';
  } catch {
    return true;
  }
}

function searchShortcutBlocked(target: EventTarget | null) {
  return (
    (target instanceof Element &&
      target.closest(
        'input, select, textarea, [contenteditable]:not([contenteditable="false"])',
      )) ||
    document.querySelector(
      'dialog[open], [role="dialog"][aria-modal="true"]:not([hidden])',
    ) ||
    (window.CSS?.supports?.('selector(:popover-open)') &&
      document.querySelector(':popover-open'))
  );
}

function searchShortcutLabel() {
  return /mac|iphone|ipad|ipod/i.test(navigator.platform) ? '⌘ K' : 'Strg K';
}

const links = [
  // TODAY-01: the start page - what needs a hand now, from every area.
  [
    'today',
    'Heute',
    'M12 3v2m0 14v2m9-9h-2M5 12H3m15.4-6.4L17 7M7 17l-1.4 1.4m12.8 0L17 17M7 7 5.6 5.6M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z',
  ],
  [
    'events',
    'Events',
    'M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2Z',
  ],
  // TASKS-01: all tasks, filterable and sortable, as a main area.
  [
    'tasks',
    'Aufgaben',
    'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
  ],
  ['postfach', 'Mails', 'M3 5h18v14H3zM3 6l9 7 9-7'],
  [
    'resources',
    'Ressourcen',
    'M12 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6ZM5 14a3 3 0 1 1 0 6 3 3 0 0 1 0-6Zm14 0a3 3 0 1 1 0 6 3 3 0 0 1 0-6ZM9.5 8 7 14m7.5-6 2.5 6M8 17h8',
  ],
  [
    'documents',
    'Dokumente',
    'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm-1 1v4h4M9 13h6m-6 3h6',
  ],
  [
    'contacts',
    'Kontakte',
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm7-8a4 4 0 0 1 0 8',
  ],
  ['settings', 'Einstellungen', 'M4 7h16M4 17h16M8 4v6m8 4v6'],
] as const;
// UI-PARITY-01: the settings follow Bookitup's grouping (observed
// 24.11.2026): single areas and named groups that open on their own page.
// Labels name what AuftragsKompass actually offers, not Bookitup's extras.
type SettingsLink = readonly [hash: string, label: string];
const settingsGroups: readonly (
  | { label: null; links: readonly SettingsLink[] }
  | { label: string; links: readonly SettingsLink[] }
)[] = [
  // DESIGN-89: the module switches live here; this link is never hidden.
  { label: null, links: [['settings-features', 'Funktionen']] },
  // COMPANY-01: the business itself; event types and states moved to "Events".
  { label: null, links: [['settings', 'Stammdaten']] },
  { label: null, links: [['settings-events', 'Events']] },
  { label: null, links: [['settings-portal', 'Kundenportal']] },
  { label: null, links: [['settings-workflows', 'Abläufe']] },
  {
    label: 'Integrationen',
    links: [
      ['settings-calendar', 'Kalender-Abos'],
      ['settings-telegram', 'Telegram'],
      ['settings-inquiry', 'Kontaktformulare'],
      ['settings-website', 'Website-Eingänge'],
      // C029.1: the public availability calendar rules and embed code.
      ['settings-availability', 'Verfügbarkeit'],
    ],
  },
  { label: null, links: [['settings-resources', 'Ressourcen']] },
  // MAIL-SET-01: unlike Bookitup's three pages, one page holds every mail
  // setting - they are rarely touched and need no jumping back and forth.
  { label: null, links: [['settings-mail', 'E-Mail']] },
  {
    label: 'Dokumente',
    links: [
      ['settings-templates', 'Dokument-Vorlagen'],
      ['settings-products', 'Produkte'],
      ['settings-document-layout', 'Dokument-Layout'],
      // KU-03: Bookitup keeps the VAT rate and the § 19 rule here.
      ['settings-vat', 'Mehrwertsteuer'],
      ['settings-numbers', 'Nummernkreise'],
      // UI-BKP-09: the file library is rarely needed; like Bookitup it lives
      // in the settings instead of the main menu.
      ['settings-files', 'Dateibibliothek'],
    ],
  },
  {
    label: 'Daten',
    links: [
      ['import-review', 'Datenimport'],
      ['settings-export', 'Datenexport'],
    ],
  },
  { label: null, links: [['settings-security', 'Passwort & Account']] },
];
// SET-LIST-01: what each area holds, for the list on narrow screens.
const settingsNotes: Record<string, string> = {
  'settings-features': 'Module, Telefonnummern, App',
  settings: 'Dein Betrieb, Kontakt, Bank',
  'settings-events': 'Eventarten, Status, eigene Felder',
  'settings-portal': 'Online-Buchung, Widerruf, Fotos',
  'settings-workflows': 'Automatische Aufgaben, Tagesübersicht',
  'settings-calendar': 'Events in deinem Kalender',
  'settings-telegram': 'Meldungen über Telegram und E-Mail',
  'settings-inquiry': 'Formulare für deine Website',
  'settings-website': 'Anfragen von der Website übernehmen',
  'settings-availability': 'Freie Tage auf deiner Website',
  'settings-resources': 'Kategorien und Reservierung',
  'settings-mail': 'Postfächer, Signaturen, Vorlagen',
  'settings-templates': 'Texte und Fristen',
  'settings-products': 'Leistungen und Preise',
  'settings-document-layout': 'Logo und Briefpapier',
  'settings-vat': 'Steuersatz und Kleinunternehmer',
  'settings-numbers': 'Nummern für Angebote und Rechnungen',
  'settings-files': 'Dateien zum Anhängen',
  'import-review': 'Daten übernehmen',
  'settings-export': 'Kontakte, Events, Produkte als CSV',
  'settings-security': 'Anmeldung und Zugänge',
};
const settingsSearchTerms: Record<string, string> = {
  'settings-features':
    'funktionen module schalter logistik drucklayout galerie website anfragen',
  settings:
    'firma betrieb adresse name steuernummer telefon kontakt webseite google bewertung bank iban konto absender',
  'settings-events':
    'eventarten status paketwerte absagegründe erinnerungen felder stammdaten',
  'settings-portal':
    'kunden portal online buchung agb widerruf vereinbarung fotos galerie löschung',
  'settings-workflows': 'status automatisierung prozess workflow',
  'settings-calendar': 'ics kalender abo feed abonnieren',
  'settings-telegram': 'benachrichtigung meldung telegram',
  'settings-inquiry': 'formular kontakt website anfrage embed',
  'settings-website': 'website eingang gateway widget',
  'settings-availability': 'verfügbarkeit öffentlich fotobox box frei',
  'settings-resources': 'ausstattung inventar geräte material',
  'settings-mail':
    'smtp imap signaturen mail e-mail email server versand absender',
  'settings-templates': 'vorlage brief angebot rechnung dokument',
  'settings-products': 'artikel katalog leistung paket preis',
  'settings-document-layout': 'logo briefpapier druck papier layout',
  'settings-vat': 'steuer ust mwst mehrwertsteuer tax',
  'settings-numbers': 'nummerierung rechnung angebot zähler nummernkreis',
  'settings-files': 'datei upload bibliothek anhang',
  'import-review': 'csv übernehmen importieren daten',
  'settings-export': 'download csv sicherung export daten',
  'settings-security': 'login kennwort passwort konto zugang',
};
const settingsSearchHints: Record<string, string> = {
  'settings-document-layout': 'Logo · Briefpapier · Druck',
  'settings-mail': 'SMTP · IMAP · Signaturen',
  'settings-templates': 'Angebote · Rechnungen',
  'settings-calendar': 'ICS · Kalender · Abos',
};
// DESIGN-67 (Nr. 32): concrete goals inside an area. A goal hit names the
// goal and its area, replaces the plain page hit of the same page and aims
// the `?ziel=` hash target at the goal heading.
const settingsSearchGoals: Record<
  string,
  ReadonlyArray<{ id: string; label: string; terms: string }>
> = {
  'settings-features': [
    {
      id: 'phone-tap',
      label: 'Telefonnummern',
      terms: 'telefon anrufen nummer kopieren zwischenablage satellite',
    },
    {
      id: 'app-install',
      label: 'Als App installieren',
      terms: 'app installieren home bildschirm dock symbol iphone',
    },
  ],
  'settings-mail': [
    {
      id: 'mail-accounts',
      label: 'Mailkonten',
      terms: 'mailkonto postfach absendermail',
    },
    {
      id: 'mail-signatures',
      label: 'Signaturen',
      terms: 'signatur unterschrift',
    },
  ],
  'settings-document-layout': [
    {
      id: 'document-layout',
      label: 'Absenderlogo',
      terms: 'absenderlogo logo briefpapier absender',
    },
  ],
  'settings-templates': [
    {
      id: 'document-deadlines-title',
      label: 'Fristen',
      terms: 'fristen dokumentfrist',
    },
  ],
  'settings-vat': [
    { id: 'vat-settings', label: 'Steuersatz', terms: 'steuersatz ust mwst' },
  ],
};
export type WorkspaceRoute =
  | (typeof links)[number][0]
  | 'settings-overview'
  | 'calendar'
  | 'subscriptions'
  | 'telegram'
  | 'mail'
  | 'import'
  | 'security'
  | 'inquiry'
  | 'export'
  | 'templates'
  | 'document-layout'
  | 'vat'
  | 'numbers'
  | 'search'
  | 'files'
  | 'resources'
  | 'resource-settings'
  | 'products'
  | 'website'
  | 'workflows'
  | 'features'
  | 'availability'
  | 'event-settings'
  | 'portal';
export const settingsRoutes: ReadonlySet<WorkspaceRoute> = new Set([
  'settings',
  'settings-overview',
  'subscriptions',
  'telegram',
  'mail',
  'import',
  'security',
  'export',
  'inquiry',
  'templates',
  'document-layout',
  'vat',
  'numbers',
  // RES-BKP-01: the resource page is a main area; only its settings are here.
  'resource-settings',
  'products',
  'website',
  'files',
  'workflows',
  'features',
  'availability',
  'event-settings',
  'portal',
]);
export function isSettingsRoute(route: WorkspaceRoute) {
  return settingsRoutes.has(route);
}
const settingsHashes = {
  settings: 'settings',
  subscriptions: 'settings-calendar',
  telegram: 'settings-telegram',
  mail: 'settings-mail',
  import: 'import-review',
  security: 'settings-security',
  export: 'settings-export',
  inquiry: 'settings-inquiry',
  templates: 'settings-templates',
  'document-layout': 'settings-document-layout',
  vat: 'settings-vat',
  numbers: 'settings-numbers',
  'resource-settings': 'settings-resources',
  products: 'settings-products',
  website: 'settings-website',
  files: 'settings-files',
  workflows: 'settings-workflows',
  features: 'settings-features',
  availability: 'settings-availability',
  'event-settings': 'settings-events',
  portal: 'settings-portal',
} satisfies Partial<Record<WorkspaceRoute, string>>;
function readRoute(): WorkspaceRoute {
  // DESIGN-67 (Nr. 32): a settings hash may carry a `?ziel=` goal target;
  // the route reads the area only.
  const hash = window.location.hash.slice(1).split('?')[0]!;
  // H034: locations are no longer a separate area; the old deep link leads to
  // the events overview instead of a blank or hidden master-data page.
  if (hash === 'locations') return 'events';
  // An address without an area opens the start page; one that carries event
  // filters is an old link into the event list.
  if (!hash) return window.location.search ? 'events' : 'today';
  if (hash === 'settings-overview') return 'settings-overview';
  if (hash === 'postfach') return 'postfach';
  if (hash === 'calendar') return 'calendar';
  if (hash === 'resources') return 'resources';
  if (hash === 'products') return 'products';
  if (hash === 'settings-resources') return 'resource-settings';
  if (hash === 'settings-products') return 'products';
  if (hash === 'settings-website') return 'website';
  if (hash === 'import-review') return 'import';
  if (hash === 'settings-calendar') return 'subscriptions';
  if (hash === 'settings-telegram') return 'telegram';
  // MAIL-SET-01: the former template and signature pages are part of it.
  if (
    hash === 'settings-mail' ||
    hash === 'settings-mail-templates' ||
    hash === 'settings-mail-signatures'
  )
    return 'mail';
  if (hash === 'settings-inquiry') return 'inquiry';
  if (hash === 'settings-availability') return 'availability';
  if (hash === 'settings-export') return 'export';
  if (hash === 'settings-security') return 'security';
  if (hash === 'settings-templates') return 'templates';
  if (hash === 'settings-document-layout') return 'document-layout';
  if (hash === 'settings-vat') return 'vat';
  if (hash === 'settings-numbers') return 'numbers';
  if (hash === 'settings-workflows') return 'workflows';
  if (hash === 'settings-features') return 'features';
  if (hash === 'settings-events') return 'event-settings';
  if (hash === 'settings-portal') return 'portal';
  if (hash.startsWith('event-')) return 'events';
  if (hash.startsWith('contact-')) return 'contacts';
  if (hash.startsWith('resource-')) return 'resources';
  if (hash === 'search') return 'search';
  // `#files` stays a working old address of the library.
  if (hash === 'files' || hash === 'settings-files') return 'files';
  return links.find(([id]) => id === hash)?.[0] ?? 'events';
}
// H034: `#locations` is retired. Rewriting it keeps the address honest without
// a reload, a new history entry or losing the query, on cold start and on any
// later hashchange/popstate.
function normalizeLocationsHash() {
  if (window.location.hash !== '#locations') return;
  window.history.replaceState(
    null,
    '',
    window.location.pathname + window.location.search + '#events',
  );
}
export function useWorkspaceRoute() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    normalizeLocationsHash();
  }, []);
  useEffect(() => {
    const changed = () => {
      normalizeLocationsHash();
      setRoute(readRoute());
    };
    window.addEventListener('hashchange', changed);
    window.addEventListener('popstate', changed);
    changed();
    return () => {
      window.removeEventListener('hashchange', changed);
      window.removeEventListener('popstate', changed);
    };
  }, []);
  return route;
}
// DESIGN-89 (UX-Review Nr. 41): the website inquiry module can be switched
// off; its settings area then disappears from navigation and search.
function useSettingsGroups() {
  const { features } = useFeatureSettings();
  return settingsGroups.map((group) => ({
    ...group,
    links: group.links.filter(
      ([hash]) => hash !== 'settings-inquiry' || features.websiteInquiries,
    ),
  }));
}
// SET-LIST-01: on narrow screens the settings start with this list. Wide ones
// show every area beside the page, so the address moves on to the first page.
export function SettingsOverview() {
  const groups = useSettingsGroups();
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const wide = window.matchMedia('(min-width: 1100px)');
    const changed = () => {
      if (wide.matches) window.location.replace('#settings');
    };
    changed();
    wide.addEventListener('change', changed);
    return () => wide.removeEventListener('change', changed);
  }, []);
  const lists = [
    {
      label: 'Allgemein',
      links: groups.flatMap((group) => (group.label ? [] : group.links)),
    },
    ...groups.filter((group) => group.label),
  ];
  return (
    <nav className="settings-overview" aria-label="Alle Einstellungen">
      {lists.map(({ label, links }) => (
        <div key={label} role="group" aria-label={label!}>
          <h2>{label}</h2>
          <ul>
            {links.map(([hash, name]) => (
              <li key={hash}>
                <a href={'#' + hash}>
                  <span>
                    {name}
                    <small>{settingsNotes[hash]}</small>
                  </span>
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
export function SettingsNavigation() {
  const route = useWorkspaceRoute(),
    overview = route === 'settings-overview';
  const visibleGroups = useSettingsGroups();
  const navigation = useRef<HTMLElement | null>(null);
  const searchDialog = useRef<HTMLDialogElement | null>(null);
  const searchInput = useRef<HTMLInputElement | null>(null);
  const searchTrigger = useRef<HTMLButtonElement | null>(null);
  const [settingsQuery, setSettingsQuery] = useState('');
  // DESIGN-67 (Nr. 32): the same route can re-aim at another goal, so the
  // focus effect also follows hash changes without a route change.
  const [hashKey, setHashKey] = useState(() => window.location.hash);
  useEffect(() => {
    const changed = () => setHashKey(window.location.hash);
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  const normalizedQuery = settingsQuery.trim().toLocaleLowerCase('de');
  type SettingsSearchResult = {
    hash: string;
    label: string;
    area?: string | undefined;
    hint?: string | undefined;
  };
  const settingsResults: SettingsSearchResult[] = visibleGroups.flatMap(
    (group) =>
      group.links.flatMap(([hash, label]): SettingsSearchResult[] => {
        // Only a real query looks for goals; the empty query keeps the plain
        // area list.
        const goals = normalizedQuery
          ? (settingsSearchGoals[hash] ?? []).filter((goal) =>
              `${goal.label} ${goal.terms}`
                .toLocaleLowerCase('de')
                .includes(normalizedQuery),
            )
          : [];
        if (goals.length)
          return goals.map((goal) => ({
            hash: `${hash}?ziel=${goal.id}`,
            label: goal.label,
            area: label,
          }));
        return `${label} ${group.label ?? ''} ${settingsSearchTerms[hash] ?? ''} ${settingsSearchHints[hash] ?? ''}`
          .toLocaleLowerCase('de')
          .includes(normalizedQuery)
          ? [{ hash, label, hint: settingsSearchHints[hash] }]
          : [];
      }),
  );
  const current = settingsHashes[route as keyof typeof settingsHashes];
  useEffect(() => {
    if (!isSettingsRoute(route)) return;
    const nav = navigation.current!;
    const active = nav.querySelector<HTMLElement>('a[aria-current="page"]');
    if (!active) return;
    // Keep the link visible across changes of orientation or viewport height.
    // Only the navigation scrolls on resize, never the form being edited.
    function reveal() {
      if (!active || !active.offsetHeight) return;
      const top = active.offsetTop;
      if (
        top < nav.scrollTop ||
        top + active.offsetHeight > nav.scrollTop + nav.clientHeight
      )
        nav.scrollTop = top - (nav.clientHeight - active.offsetHeight) / 2;
    }
    // DESIGN-67: a goal hit aims at its heading and focuses it, even where
    // layout is unavailable; a plain area keeps scrolling the workspace
    // heading into view.
    const params = new URLSearchParams(
      window.location.hash.split('?')[1] ?? '',
    );
    const goal = params.get('ziel');
    const target = goal ? document.getElementById(goal) : null;
    if (target) {
      target.scrollIntoView?.({ block: 'start' });
      target.focus({ preventScroll: true });
    } else if (active.offsetHeight)
      document
        .querySelector<HTMLElement>('.workspace-heading')
        ?.scrollIntoView?.({ block: 'start' });
    // Without the column a page starts at its way back, also when the list
    // was scrolled far down.
    else nav.scrollIntoView?.({ block: 'start' });
    reveal();
    window.addEventListener('resize', reveal);
    return () => window.removeEventListener('resize', reveal);
    // The hash key re-runs the aim for another goal of the same route.
  }, [route, hashKey]);
  return (
    <nav
      className="settings-navigation"
      aria-label="Einstellungen"
      ref={navigation}
    >
      <div className="settings-navigation-tools" data-overview={overview}>
        {!overview && (
          <a className="settings-back" href="#settings-overview">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
              <path d="m15 6-6 6 6 6" />
            </svg>
            Alle Einstellungen
          </a>
        )}
        <button
          className="secondary-action settings-search-trigger"
          title="Einstellungen suchen"
          ref={searchTrigger}
          type="button"
          onClick={() => {
            searchDialog.current?.showModal();
            searchInput.current?.focus();
          }}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
            <circle cx="10.8" cy="10.8" r="6.3" />
            <path d="m15.4 15.4 4.2 4.2" />
          </svg>
          <span>Einstellungen suchen</span>
        </button>
      </div>
      <dialog
        className="settings-search-dialog"
        ref={searchDialog}
        aria-labelledby="settings-search-title"
        onClose={() => {
          setSettingsQuery('');
          searchTrigger.current?.focus();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            searchDialog.current?.close();
          }
        }}
      >
        <form
          className="settings-search-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (settingsResults.length === 1) {
              window.location.hash = '#' + settingsResults[0]!.hash;
              searchDialog.current?.close();
            }
          }}
        >
          <h2 id="settings-search-title">Einstellungen suchen</h2>
          <label htmlFor="settings-search-input">Bereich oder Aufgabe</label>
          <input
            id="settings-search-input"
            ref={searchInput}
            type="search"
            role="searchbox"
            value={settingsQuery}
            onChange={(event) => setSettingsQuery(event.target.value)}
            placeholder="Zum Beispiel Logo oder SMTP"
          />
          <div className="settings-search-results" aria-live="polite">
            {settingsResults.length ? (
              settingsResults.map(({ hash, label, area, hint }) => (
                <a
                  key={hash + label}
                  href={'#' + hash}
                  onClick={() => searchDialog.current?.close()}
                >
                  {label}
                  {(area ?? hint) && <small>{area ?? hint}</small>}
                </a>
              ))
            ) : (
              <p>Kein Bereich gefunden. Probiere einen anderen Begriff.</p>
            )}
          </div>
          <button
            className="secondary-action"
            type="button"
            onClick={() => searchDialog.current?.close()}
          >
            Schließen
          </button>
        </form>
      </dialog>
      <div className="settings-navigation-links">
        {visibleGroups.map((group) => {
          const links = group.links.map(([hash, label]) => (
            <a
              key={hash}
              href={'#' + hash}
              aria-current={hash === current ? 'page' : undefined}
            >
              {label}
            </a>
          ));
          if (!group.label) return links;
          // Simplified from Bookitup's folding groups: always open, so no
          // area costs an extra click; the heading still names the group.
          return (
            <div
              key={group.label}
              className="settings-navigation-group"
              role="group"
              aria-label={group.label}
            >
              <span className="settings-navigation-group-label">
                {group.label}
              </span>
              {links}
            </div>
          );
        })}
      </div>
    </nav>
  );
}
// RES-BKP-01: the resource settings may hide the main entry; a change in the
// settings is announced without a reload.
function useHiddenResources() {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let current = true;
    const read = () =>
      void fetch('/api/v1/settings/resources')
        .then((response) => (response.ok ? response.json() : null))
        .then((value: { hideNavigation?: boolean } | null) => {
          if (current && value) setHidden(value.hideNavigation === true);
        })
        .catch(() => {});
    read();
    window.addEventListener(resourceSettingsEvent, read);
    return () => {
      current = false;
      window.removeEventListener(resourceSettingsEvent, read);
    };
  }, []);
  return hidden;
}
export function Navigation({ account }: { account?: ReactNode }) {
  useEffect(installUnsavedNavigationGuard, []);
  // PHONE-TAP-01: a new key shows the same number again when it is copied twice.
  const [phoneNotice, setPhoneNotice] = useState({ id: 0, message: '' });
  useEffect(
    () =>
      installPhoneTap((message) =>
        setPhoneNotice(({ id }) => ({ id: id + 1, message })),
      ),
    [],
  );
  // APP-INSTALL-01: what the browser bar did, the installed app does itself.
  const [file, setFile] = useState<FileRequest | null>(null);
  useEffect(() => installFileView(setFile), []);
  const [outdated, setOutdated] = useState(false);
  useEffect(() => installUpdateCheck(() => setOutdated(true)), []);
  const swipeMark = useRef<HTMLDivElement>(null);
  // After the guard above, so a refused navigation is no step of the way.
  useEffect(
    () =>
      installSwipeNavigation({
        menuTrigger: () => trigger.current,
        openMenu: () => openMenu('pointer'),
        closeMenu,
        indicator: () => swipeMark.current,
      }),
    [],
  );
  const search = useUrlSearch(),
    q = new URLSearchParams(search).get('q') ?? '';
  const route = useWorkspaceRoute();
  const settings = isSettingsRoute(route);
  const activeRoute = settings
    ? 'settings'
    : route === 'calendar'
      ? 'events'
      : route;
  const hideResources = useHiddenResources();
  const title =
    route === 'search'
      ? 'Suchergebnisse'
      : route === 'calendar'
        ? 'Kalender'
        : links.find(([id]) => id === activeRoute)![1];
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(sidebarPreference);
  const [searchOpen, setSearchOpen] = useState(() => readRoute() === 'search');
  const [searchDraft, setSearchDraft] = useState(q);
  const sidebar = useRef<HTMLElement>(null);
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const restoreSearchFocus = useRef(false);
  const sidebarHadFocus = useRef(false);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const viewport = window.matchMedia('(min-width: 901px)');
    const changed = () => {
      if (viewport.matches) {
        if (!dialog.current!.open) return;
        dialog.current!.close();
        setOpen(false);
        const current = sidebar.current!.querySelector<HTMLElement>(
          'a[aria-current="page"]',
        );
        (searchInput.current ?? current ?? searchTrigger.current)?.focus();
        return;
      }
      if (dialog.current?.open) return;
      if (
        sidebarHadFocus.current ||
        sidebar.current?.contains(document.activeElement)
      ) {
        sidebarHadFocus.current = false;
        trigger.current?.focus();
      }
    };
    viewport.addEventListener('change', changed);
    return () => viewport.removeEventListener('change', changed);
  }, []);
  useEffect(() => {
    const focused = (event: FocusEvent) => {
      sidebarHadFocus.current = Boolean(
        sidebar.current?.contains(event.target as Node),
      );
    };
    document.addEventListener('focusin', focused);
    return () => document.removeEventListener('focusin', focused);
  }, []);
  useEffect(() => {
    const stored = (event: StorageEvent) => {
      if (event.key === 'ak-sidebar-icon-rail' || event.key === null)
        setCollapsed(sidebarPreference());
    };
    window.addEventListener('storage', stored);
    return () => window.removeEventListener('storage', stored);
  }, []);
  useEffect(() => {
    setSearchOpen(route === 'search');
  }, [route]);
  useEffect(() => {
    setSearchDraft(q);
  }, [q]);
  useEffect(() => {
    if (searchOpen) searchInput.current?.focus({ preventScroll: true });
    else if (restoreSearchFocus.current) {
      restoreSearchFocus.current = false;
      searchTrigger.current?.focus({ preventScroll: true });
    }
  }, [searchOpen]);

  useEffect(() => {
    function openSearch(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.key.toLowerCase() !== 'k' ||
        event.ctrlKey === event.metaKey ||
        event.altKey ||
        event.shiftKey ||
        searchShortcutBlocked(event.target)
      )
        return;
      event.preventDefault();
      if (searchOpen) searchInput.current?.focus({ preventScroll: true });
      else {
        restoreSearchFocus.current = false;
        setSearchOpen(true);
      }
    }
    document.addEventListener('keydown', openSearch);
    return () => document.removeEventListener('keydown', openSearch);
  }, [searchOpen]);

  function openMenu(motion: 'pointer' | 'keyboard') {
    dialog.current!.dataset.motion = motion;
    dialog.current!.showModal();
    setOpen(true);
  }
  function closeMenu() {
    dialog.current!.close();
    setOpen(false);
    trigger.current?.focus();
  }
  function toggleSidebar() {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(
        'ak-sidebar-icon-rail',
        next ? 'collapsed' : 'expanded',
      );
    } catch {
      /* Browser privacy settings may disable preference storage. */
    }
  }
  function closeSearch() {
    restoreSearchFocus.current = true;
    setSearchOpen(false);
  }
  function submitSearch(event: ReactFormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      route !== 'search' &&
      !confirmNavigation(discardForSearchMessage, '#search')
    )
      return;
    updateUrlSearch(
      { ...emptyEventFilters, q: searchDraft },
      route === 'search' ? undefined : 'search',
    );
    setSearchOpen(true);
  }
  function followHome(event: ReactMouseEvent<HTMLAnchorElement>) {
    if (window.location.hash === '#events') {
      event.preventDefault();
      return;
    }
    if (!confirmNavigation(discardForHomeMessage, '#events'))
      event.preventDefault();
  }
  function brand() {
    return (
      <a
        className="menu-brand"
        href="#events"
        aria-label="AK – AuftragsKompass – zur Eventübersicht"
        title="AK – AuftragsKompass – zur Eventübersicht"
        onClick={(event) => {
          followHome(event);
          if (dialog.current?.open) closeMenu();
        }}
      >
        <BrandMark />
        <span className="brand-name">AuftragsKompass</span>
      </a>
    );
  }
  function menu(drawer = false, showAccount = true) {
    return (
      <>
        <p className="menu-caption">Dein Büro für Events</p>
        <nav aria-label="Hauptnavigation">
          {links
            // RES-BKP-01: the switch hides the entry, never the open page.
            .filter(
              ([id]) => !(id === 'resources' && hideResources && route !== id),
            )
            .map(([id, label, path]) => (
              <a
                key={id}
                // The drawer belongs to narrow screens, where the settings
                // start with their list.
                href={
                  '#' + (drawer && id === 'settings' ? 'settings-overview' : id)
                }
                aria-label={label}
                title={label}
                aria-current={id === activeRoute ? 'page' : undefined}
                onClick={() => {
                  if (dialog.current?.open) closeMenu();
                }}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d={path} />
                </svg>
                <span className="nav-label">{label}</span>
              </a>
            ))}
        </nav>
        {showAccount && account && (
          <div className="menu-account">{account}</div>
        )}
        <p className="sidebar-version">Version {appVersionLabel}</p>
      </>
    );
  }
  return (
    <>
      <aside
        ref={sidebar}
        className={'desktop-sidebar' + (collapsed ? ' collapsed' : '')}
        aria-label="Arbeitsbereiche"
      >
        <div className="sidebar-brand-row">
          {brand()}
          <button
            type="button"
            className="sidebar-toggle"
            aria-label={
              collapsed ? 'Navigation ausklappen' : 'Navigation einklappen'
            }
            title={
              collapsed ? 'Navigation ausklappen' : 'Navigation einklappen'
            }
            aria-expanded={!collapsed}
            onClick={toggleSidebar}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d={collapsed ? 'M10 6l6 6-6 6' : 'M14 6l-6 6 6 6'} />
            </svg>
          </button>
        </div>
        {menu()}
      </aside>
      <div className="workspace-toolbar">
        <button
          className="menu-trigger"
          aria-label="Menü öffnen"
          title="Menü öffnen"
          ref={trigger}
          aria-haspopup="dialog"
          aria-controls="workspace-menu"
          aria-expanded={open}
          onClick={(event) => openMenu(event.detail ? 'pointer' : 'keyboard')}
        >
          <svg
            viewBox="0 0 24 24"
            width="22"
            height="22"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <h1 className="workspace-heading">
          <a
            className="workspace-title"
            href="#events"
            aria-label={`${title} – zur Eventübersicht`}
            onClick={followHome}
          >
            {title}
          </a>
        </h1>
        <div className={'global-search-shell' + (searchOpen ? ' open' : '')}>
          {searchOpen ? (
            <form className="global-search" onSubmit={submitSearch}>
              <label className="sr-only" htmlFor="global-search-input">
                Globale Suche
              </label>
              <input
                id="global-search-input"
                ref={searchInput}
                type="search"
                name="q"
                maxLength={200}
                placeholder="Event, Kontakt oder Rechnungsnummer"
                value={searchDraft}
                onChange={(event) => setSearchDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    closeSearch();
                  }
                }}
              />
              <button
                type="submit"
                className="icon-action tier-quiet-icon"
                aria-label="Events, Kontakte und Dokumente suchen"
                title="Events, Kontakte und Dokumente suchen"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path d="m16 16 5 5" />
                </svg>
              </button>
              <button
                type="button"
                className="icon-action tier-quiet-icon"
                aria-label="Suche schließen"
                title="Suche schließen"
                onClick={closeSearch}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </form>
          ) : (
            <button
              ref={searchTrigger}
              type="button"
              className="search-shortcut icon-action tier-quiet-icon"
              aria-label="Suche öffnen"
              aria-keyshortcuts="Control+k Meta+k"
              title="Suche öffnen"
              aria-expanded={false}
              onClick={() => {
                restoreSearchFocus.current = false;
                setSearchOpen(true);
              }}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m16 16 5 5" />
              </svg>
              <span>Suche</span>
              <kbd aria-hidden="true" data-key={searchShortcutLabel()} />
            </button>
          )}
        </div>
        <MailBell />
        <ThemeToggle />
      </div>
      <dialog
        id="workspace-menu"
        className="mobile-menu"
        ref={dialog}
        aria-label="Menü"
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const rect = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
          )
            closeMenu();
        }}
        onClose={() => setOpen(false)}
        onCancel={() => setOpen(false)}
      >
        <button
          className="menu-close"
          aria-label="Menü schließen"
          title="Menü schließen"
          onClick={closeMenu}
        >
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
        {brand()}
        {menu(true, open)}
      </dialog>
      {outdated && (
        <Snackbar
          lasting
          message="Neue Version verfügbar"
          action={{
            label: 'Neu laden',
            onClick: () => {
              if (
                !hasUnsavedChanges() ||
                window.confirm(
                  'Ungespeicherte Eingaben verwerfen und die neue Version laden?',
                )
              )
                window.location.reload();
            },
          }}
        />
      )}
      {phoneNotice.id > 0 && (
        <Snackbar key={phoneNotice.id} message={phoneNotice.message} />
      )}
      {file && <FileView request={file} onClose={() => setFile(null)} />}
      <div ref={swipeMark} className="swipe-mark" aria-hidden="true" hidden>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path className="swipe-mark-back" d="M19 12H5m7-7-7 7 7 7" />
          <path className="swipe-mark-menu" d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </div>
    </>
  );
}
