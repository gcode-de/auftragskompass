import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { clickLink } from '../helpers/click-link.js';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react';
import { useLayoutEffect } from 'react';
import {
  Navigation,
  SettingsNavigation,
  SettingsOverview,
  useWorkspaceRoute,
} from '../../apps/admin/src/Navigation.js';
import { registerUnsavedChanges } from '../../apps/admin/src/unsaved-changes.js';
import {
  useUrlSearch,
  eventQuery,
  updateUrlSearch,
} from '../../apps/admin/src/url-state.js';
beforeEach(() => localStorage.setItem('ak-sidebar-icon-rail', 'expanded'));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});
// jsdom has no dialog implementation; the established shim opens it. A test
// that replaces it with a bare `vi.fn()` would leave every later mobile-menu
// test in this file with a closed dialog, so every shim is reset after each
// test and the drawer tests re-apply the opening shim themselves.
function shimDialog() {
  HTMLDialogElement.prototype.showModal = vi.fn(function (
    this: HTMLDialogElement,
  ) {
    this.open = true;
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  });
}
function Result() {
  return <p>{useUrlSearch()}</p>;
}
test('shared search preserves unrelated URL state, resets event filters and supports browser navigation', () => {
  window.history.replaceState(
    null,
    '',
    '/?status=option&from=2026-10-10&other=keep#search',
  );
  render(
    <>
      <Navigation />
      <Result />
    </>,
  );
  fireEvent.change(screen.getByLabelText('Globale Suche'), {
    target: { value: 'Synthetic & search' },
  });
  fireEvent.submit(
    screen
      .getByRole('button', { name: 'Events, Kontakte und Dokumente suchen' })
      .closest('form')!,
  );
  expect(window.location.search).toBe('?other=keep&q=Synthetic+%26+search');
  expect(eventQuery(window.location.search)).toBe('?q=Synthetic+%26+search');
  expect(eventQuery('?other=ignored')).toBe('');
  window.history.replaceState(null, '', '/?q=Fictional');
  fireEvent(window, new PopStateEvent('popstate'));
  expect(screen.getByText('?q=Fictional')).toBeTruthy();
  expect(
    screen.getByRole('link', { name: 'Kontakte' }).getAttribute('href'),
  ).toBe('#contacts');
  cleanup();
  updateUrlSearch({ q: '' });
  expect(window.location.search).toBe('');
});

function Workspace() {
  const route = useWorkspaceRoute();
  return (
    <>
      <Navigation />
      <output aria-label="Arbeitsbereich">{route}</output>
    </>
  );
}
test('workspace route reconciles a hash change that happens before passive listeners mount', async () => {
  function EarlySearchNavigation() {
    const route = useWorkspaceRoute();
    useLayoutEffect(() => {
      window.history.replaceState(null, '', '/?q=Fictional#search');
      fireEvent(window, new HashChangeEvent('hashchange'));
    }, []);
    return <output aria-label="Arbeitsbereich">{route}</output>;
  }

  window.history.replaceState(null, '', '/');
  render(<EarlySearchNavigation />);
  await waitFor(() => {
    expect(screen.getByLabelText('Arbeitsbereich').textContent).toBe('search');
  });
});

test('resolves deep links, settings and browser history without losing search', () => {
  window.history.replaceState(null, '', '/?q=Fictional#event-synthetic');
  render(<Workspace />);
  expect(screen.getByLabelText('Arbeitsbereich').textContent).toBe('events');
  for (const [hash, section] of [
    ['#files', 'files'],
    ['#documents', 'documents'],
    ['#calendar', 'calendar'],
    ['#settings-calendar', 'subscriptions'],
    ['#settings-telegram', 'telegram'],
    ['#settings', 'settings'],
    ['#settings-events', 'event-settings'],
    ['#settings-portal', 'portal'],
    ['#settings-overview', 'settings-overview'],
    ['#search', 'search'],
    ['#products', 'products'],
    ['#import-review', 'import'],
    ['#settings-security', 'security'],
    ['#settings-export', 'export'],
    ['#settings-inquiry', 'inquiry'],
    // C029.1: the public availability calendar rules.
    ['#settings-availability', 'availability'],
    // RES-BKP-01: the settings entry opens the resource settings page.
    ['#settings-resources', 'resource-settings'],
    ['#settings-products', 'products'],
    ['#settings-website', 'website'],
    ['#settings-workflows', 'workflows'],
    ['#settings-vat', 'vat'],
    ['#contact-synthetic', 'contacts'],
    ['#locations', 'events'],
    ['#unknown', 'events'],
  ]) {
    window.history.replaceState(null, '', '/?q=Fictional' + hash);
    fireEvent(window, new HashChangeEvent('hashchange'));
    expect(screen.getByLabelText('Arbeitsbereich').textContent).toBe(section);
  }
  window.history.replaceState(null, '', '/?q=Fictional#resources');
  fireEvent(window, new PopStateEvent('popstate'));
  expect(screen.getByLabelText('Arbeitsbereich').textContent).toBe('resources');
  expect(window.location.search).toBe('?q=Fictional');
  window.history.replaceState(null, '', '/?q=Fictional#settings-products');
  fireEvent(window, new PopStateEvent('popstate'));
  expect(screen.getByLabelText('Arbeitsbereich').textContent).toBe('products');
  expect(window.location.search).toBe('?q=Fictional');
});

test('settings navigation groups its areas like Bookitup', async () => {
  window.history.replaceState(null, '', '/?q=Fictional#settings-resources');
  render(<SettingsNavigation />);
  const settingsNavigation = screen.getByRole('navigation', {
    name: 'Einstellungen',
  });
  // UI-PARITY-01: every area keeps its own hash and group.
  // DESIGN-89: the module switches lead the settings as their own area.
  expect(
    within(settingsNavigation)
      .getAllByRole('link')
      .filter((link) => link.className !== 'settings-back')
      .map((link) => [
        link.parentElement!.getAttribute('aria-label') ?? '',
        link.textContent,
        link.getAttribute('href'),
      ]),
  ).toEqual([
    ['', 'Funktionen', '#settings-features'],
    ['', 'Stammdaten', '#settings'],
    ['', 'Events', '#settings-events'],
    ['', 'Kundenportal', '#settings-portal'],
    ['', 'Abläufe', '#settings-workflows'],
    ['Integrationen', 'Kalender-Abos', '#settings-calendar'],
    ['Integrationen', 'Telegram', '#settings-telegram'],
    ['Integrationen', 'Kontaktformulare', '#settings-inquiry'],
    ['Integrationen', 'Website-Eingänge', '#settings-website'],
    // C029.1: the public availability calendar rules.
    ['Integrationen', 'Verfügbarkeit', '#settings-availability'],
    ['', 'Ressourcen', '#settings-resources'],
    ['', 'E-Mail', '#settings-mail'],
    ['Dokumente', 'Dokument-Vorlagen', '#settings-templates'],
    ['Dokumente', 'Produkte', '#settings-products'],
    ['Dokumente', 'Dokument-Layout', '#settings-document-layout'],
    ['Dokumente', 'Mehrwertsteuer', '#settings-vat'],
    ['Dokumente', 'Nummernkreise', '#settings-numbers'],
    ['Dokumente', 'Dateibibliothek', '#settings-files'],
    ['Daten', 'Datenimport', '#import-review'],
    ['Daten', 'Datenexport', '#settings-export'],
    ['', 'Passwort & Account', '#settings-security'],
  ]);
  // The link column shows the same groups as named, always open groups.
  expect(
    Array.from(
      settingsNavigation.querySelectorAll<HTMLElement>(
        '.settings-navigation-group',
      ),
    ).map((group) => [
      group.getAttribute('aria-label'),
      within(group)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ]),
  ).toEqual([
    [
      'Integrationen',
      [
        'Kalender-Abos',
        'Telegram',
        'Kontaktformulare',
        'Website-Eingänge',
        'Verfügbarkeit',
      ],
    ],
    [
      'Dokumente',
      [
        'Dokument-Vorlagen',
        'Produkte',
        'Dokument-Layout',
        'Mehrwertsteuer',
        'Nummernkreise',
        'Dateibibliothek',
      ],
    ],
    ['Daten', ['Datenimport', 'Datenexport']],
  ]);

  // SET-LIST-01: narrow screens go back to the list instead.
  expect(
    within(settingsNavigation)
      .getByRole('link', { name: 'Alle Einstellungen' })
      .getAttribute('href'),
  ).toBe('#settings-overview');
});

test('desktop settings keep the selected link visible without scrolling the page on resize', () => {
  window.history.replaceState(null, '', '/#settings-security');
  const height = vi
    .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
    .mockReturnValue(44);
  const top = vi
    .spyOn(HTMLElement.prototype, 'offsetTop', 'get')
    .mockReturnValue(800);
  const scroll = vi.fn();
  try {
    render(
      <>
        <h1
          className="workspace-heading"
          ref={(el) => {
            if (el) el.scrollIntoView = scroll;
          }}
        >
          Einstellungen
        </h1>
        <SettingsNavigation />
      </>,
    );
    const nav = screen.getByRole('navigation', { name: 'Einstellungen' });
    expect(scroll).toHaveBeenCalledWith({ block: 'start' });
    expect(nav.scrollTop).toBeGreaterThan(0);
    nav.scrollTop = 0;
    fireEvent.resize(window);
    expect(nav.scrollTop).toBeGreaterThan(0);
    expect(scroll).toHaveBeenCalledTimes(1);
    height.mockReturnValue(0);
    nav.scrollTop = 0;
    fireEvent.resize(window);
    expect(nav.scrollTop).toBe(0);
  } finally {
    height.mockRestore();
    top.mockRestore();
  }
});

test('settings finder searches task words, selects one result with Enter, and preserves the route contract', async () => {
  shimDialog();
  window.history.replaceState(null, '', '/?q=Fictional#settings');
  render(<SettingsNavigation />);
  const trigger = screen.getByRole('button', { name: 'Einstellungen suchen' });
  fireEvent.click(trigger);
  const dialog = screen.getByRole('dialog', { name: 'Einstellungen suchen' });
  const search = within(dialog).getByRole('searchbox', {
    name: 'Bereich oder Aufgabe',
  });
  fireEvent.change(search, { target: { value: 'Logo' } });
  expect(
    within(dialog).getByRole('link', { name: /Dokument-Layout/ }),
  ).toBeTruthy();
  fireEvent.submit(within(dialog).getByRole('searchbox').closest('form')!);
  await waitFor(() =>
    expect(window.location.hash).toBe(
      // DESIGN-67: the goal hit aims at the layout heading.
      '#settings-document-layout?ziel=document-layout',
    ),
  );
  expect(window.location.search).toBe('?q=Fictional');
  expect(document.activeElement).toBe(trigger);
  expect((search as HTMLInputElement).value).toBe('');
});

test('settings finder shows an empty state and Escape resets text and restores focus', () => {
  shimDialog();
  render(<SettingsNavigation />);
  const trigger = screen.getByRole('button', { name: 'Einstellungen suchen' });
  fireEvent.click(trigger);
  const dialog = screen.getByRole('dialog', { name: 'Einstellungen suchen' });
  const search = within(dialog).getByRole('searchbox');
  fireEvent.change(search, { target: { value: 'unbekanntxyz' } });
  expect(within(dialog).getByText(/Kein Bereich gefunden/)).toBeTruthy();
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(dialog.hasAttribute('open')).toBe(false);
  expect(document.activeElement).toBe(trigger);
  expect((search as HTMLInputElement).value).toBe('');
});

test('settings finder maps SMTP to mail settings and closes on selection', async () => {
  shimDialog();
  render(<SettingsNavigation />);
  fireEvent.click(screen.getByRole('button', { name: 'Einstellungen suchen' }));
  const dialog = screen.getByRole('dialog', { name: 'Einstellungen suchen' });
  fireEvent.change(within(dialog).getByRole('searchbox'), {
    target: { value: 'SMTP' },
  });
  const mailResult = within(dialog).getByRole('link', { name: /E-Mail/ });
  expect(mailResult.getAttribute('href')).toBe('#settings-mail');
  fireEvent.click(mailResult);
  expect(dialog.hasAttribute('open')).toBe(false);
  // Let the fragment navigation settle before the next test starts, so its
  // hashchange cannot land in the following test (DESIGN-67).
  await waitFor(() => expect(window.location.hash).toBe('#settings-mail'));
});

test('settings finder lists concrete goals with their area (DESIGN-67)', () => {
  shimDialog();
  render(<SettingsNavigation />);
  fireEvent.click(screen.getByRole('button', { name: 'Einstellungen suchen' }));
  const dialog = screen.getByRole('dialog', { name: 'Einstellungen suchen' });
  const search = within(dialog).getByRole('searchbox');
  // A goal hit names the goal and its area, even when only the goal is known.
  fireEvent.change(search, { target: { value: 'Steuersatz' } });
  expect(
    within(dialog).getByRole('link', { name: /Steuersatz.*Mehrwertsteuer/ }),
  ).toBeTruthy();
  fireEvent.change(search, { target: { value: 'Mailkonto' } });
  expect(
    within(dialog).getByRole('link', { name: /Mailkonten.*E-Mail/ }),
  ).toBeTruthy();
  fireEvent.change(search, { target: { value: 'Signatur' } });
  expect(
    within(dialog).getByRole('link', { name: /Signaturen.*E-Mail/ }),
  ).toBeTruthy();
  fireEvent.change(search, { target: { value: 'Fristen' } });
  expect(
    within(dialog).getByRole('link', { name: /Fristen.*Dokument-Vorlagen/ }),
  ).toBeTruthy();
  fireEvent.change(search, { target: { value: 'Absenderlogo' } });
  expect(
    within(dialog).getByRole('link', { name: /Absenderlogo.*Dokument-Layout/ }),
  ).toBeTruthy();
  // A goal hit replaces the plain page hit of the same page; an empty query
  // keeps the plain area list.
  fireEvent.change(search, { target: { value: 'mail' } });
  expect(within(dialog).getAllByRole('link')).toHaveLength(1);
  fireEvent.change(search, { target: { value: '' } });
  expect(within(dialog).getByRole('link', { name: /E-Mail/ })).toBeTruthy();
});

test('settings finder aims goal hits at their heading and re-aims within the page (DESIGN-67)', async () => {
  shimDialog();
  window.history.replaceState(null, '', '/#settings');
  render(<SettingsNavigation />);
  // DOM stand-ins for the real goal headings of the mail page.
  const signatures = document.createElement('h2');
  signatures.id = 'mail-signatures';
  signatures.tabIndex = -1;
  const accounts = document.createElement('h2');
  accounts.id = 'mail-accounts';
  accounts.tabIndex = -1;
  document.body.append(signatures, accounts);
  try {
    fireEvent.click(
      screen.getByRole('button', { name: 'Einstellungen suchen' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Einstellungen suchen' });
    const search = within(dialog).getByRole('searchbox');
    // Enter on the single goal result carries the target into the URL.
    fireEvent.change(search, { target: { value: 'Signatur' } });
    const result = within(dialog).getByRole('link', {
      name: /Signaturen.*E-Mail/,
    });
    expect(result.getAttribute('href')).toBe(
      '#settings-mail?ziel=mail-signatures',
    );
    fireEvent.submit(result.closest('form')!);
    await waitFor(() =>
      expect(window.location.hash).toBe('#settings-mail?ziel=mail-signatures'),
    );
    await waitFor(() => expect(document.activeElement).toBe(signatures));
    // A second goal of the same page re-aims without a route change.
    fireEvent.click(
      screen.getByRole('button', { name: 'Einstellungen suchen' }),
    );
    fireEvent.change(search, { target: { value: 'Mailkonto' } });
    fireEvent.click(
      within(dialog).getByRole('link', { name: /Mailkonten.*E-Mail/ }),
    );
    await waitFor(() =>
      expect(window.location.hash).toBe('#settings-mail?ziel=mail-accounts'),
    );
    await waitFor(() => expect(document.activeElement).toBe(accounts));
  } finally {
    signatures.remove();
    accounts.remove();
  }
});

test('an unsaved change keeps the goal navigation pending confirmation (DESIGN-67)', async () => {
  shimDialog();
  window.history.replaceState(null, '', '/#settings');
  // Navigation installs the unsaved guard; the settings area holds the finder.
  render(
    <>
      <Navigation />
      <SettingsNavigation />
    </>,
  );
  const unregister = registerUnsavedChanges(() => true, true);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  fireEvent.click(screen.getByRole('button', { name: 'Einstellungen suchen' }));
  const dialog = screen.getByRole('dialog', { name: 'Einstellungen suchen' });
  fireEvent.change(within(dialog).getByRole('searchbox'), {
    target: { value: 'Signatur' },
  });
  expect(
    clickLink(within(dialog).getByRole('link', { name: /Signaturen.*E-Mail/ })),
  ).toBe(true);
  expect(confirm).toHaveBeenCalledOnce();
  expect(window.location.hash).toBe('#settings');
  unregister();
});

test('the retired locations link redirects to events without a new history entry or query loss', () => {
  window.history.replaceState(null, '', '/?q=Fictional#locations');
  const before = window.history.length;
  render(<Workspace />);
  expect(screen.getByLabelText('Arbeitsbereich').textContent).toBe('events');
  expect(window.location.hash).toBe('#events');
  expect(window.location.search).toBe('?q=Fictional');
  expect(window.history.length).toBe(before);
  expect(
    screen
      .getByRole('navigation', { name: 'Hauptnavigation' })
      .querySelector('a[href="#locations"]'),
  ).toBeNull();
  // A later hash change is normalized too, not only the first mount.
  window.history.replaceState(null, '', '/?q=Fictional#calendar');
  fireEvent(window, new HashChangeEvent('hashchange'));
  expect(screen.getByLabelText('Arbeitsbereich').textContent).toBe('calendar');
  window.history.replaceState(null, '', '/?q=Fictional#locations');
  fireEvent(window, new HashChangeEvent('hashchange'));
  expect(screen.getByLabelText('Arbeitsbereich').textContent).toBe('events');
  expect(window.location.hash).toBe('#events');
  expect(window.location.search).toBe('?q=Fictional');
  expect(window.history.length).toBe(before);
  // Browser back/forward follows the same rule.
  window.history.replaceState(null, '', '/?q=Fictional#locations');
  fireEvent(window, new PopStateEvent('popstate'));
  expect(screen.getByLabelText('Arbeitsbereich').textContent).toBe('events');
  expect(window.location.hash).toBe('#events');
});

test('resources are directly accessible in desktop and mobile navigation while settings links remain available', () => {
  window.history.replaceState(null, '', '/#resources');
  shimDialog();
  render(
    <>
      <Navigation />
      <SettingsNavigation />
    </>,
  );
  const sidebar = screen.getByLabelText('Arbeitsbereiche');
  expect(
    within(sidebar)
      .getByRole('link', { name: 'Ressourcen' })
      .getAttribute('href'),
  ).toBe('#resources');
  expect(
    within(sidebar)
      .getByRole('link', { name: 'Ressourcen' })
      .getAttribute('aria-current'),
  ).toBe('page');
  expect(within(sidebar).queryByRole('link', { name: 'Produkte' })).toBeNull();
  expect(
    within(sidebar)
      .getByRole('link', { name: 'Einstellungen' })
      .getAttribute('aria-current'),
  ).toBeNull();
  expect(
    screen.getByRole('heading', { name: 'Ressourcen – zur Eventübersicht' }),
  ).toBeTruthy();
  const settingsNavigation = screen.getByRole('navigation', {
    name: 'Einstellungen',
  });
  const resourcesLink = within(settingsNavigation).getByRole('link', {
    name: 'Ressourcen',
  });
  const productsLink = within(settingsNavigation).getByRole('link', {
    name: 'Produkte',
  });
  expect(resourcesLink.getAttribute('href')).toBe('#settings-resources');
  expect(productsLink.getAttribute('href')).toBe('#settings-products');
  // RES-BKP-01: on the resource page the settings entry (its settings) is
  // not the current one; the main entry is.
  expect(resourcesLink.getAttribute('aria-current')).toBeNull();
  expect(productsLink.getAttribute('aria-current')).toBeNull();
  // The website diagnosis is a settings section of its own, not an event block.
  const websiteLink = within(settingsNavigation).getByRole('link', {
    name: 'Website-Eingänge',
  });
  expect(websiteLink.getAttribute('href')).toBe('#settings-website');
  expect(websiteLink.getAttribute('aria-current')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Menü öffnen' }));
  const drawer = screen.getByRole('dialog', { name: 'Menü' });
  expect(
    within(drawer)
      .getByRole('link', { name: 'Ressourcen', hidden: true })
      .getAttribute('aria-current'),
  ).toBe('page');
  expect(
    within(drawer).queryByRole('link', { name: 'Produkte', hidden: true }),
  ).toBeNull();
  expect(
    within(drawer)
      .getByRole('link', { name: 'Einstellungen' })
      .getAttribute('aria-current'),
  ).toBeNull();

  for (const [hash, current, other] of [
    ['#settings-products', 'Produkte', 'Ressourcen'],
    ['#products', 'Produkte', 'Ressourcen'],
    // RES-BKP-01: only the settings hash makes the settings entry current.
    ['#settings-resources', 'Ressourcen', 'Produkte'],
    ['#settings-website', 'Website-Eingänge', 'Ressourcen'],
  ] as const) {
    window.history.replaceState(null, '', '/' + hash);
    fireEvent(window, new HashChangeEvent('hashchange'));
    expect(
      within(settingsNavigation)
        .getByRole('link', { name: current })
        .getAttribute('aria-current'),
    ).toBe('page');
    expect(
      within(settingsNavigation)
        .getByRole('link', { name: other })
        .getAttribute('aria-current'),
    ).toBeNull();
    expect(
      within(sidebar)
        .getByRole('link', { name: 'Einstellungen' })
        .getAttribute('aria-current'),
    ).toBe('page');
    // RES-BKP-01: every settings page, including the resource settings,
    // belongs to Einstellungen; the main Ressourcen entry is the list page.
    expect(
      within(sidebar)
        .getByRole('link', { name: 'Ressourcen' })
        .getAttribute('aria-current'),
    ).toBeNull();
  }
});
test.each(['Ressourcen', 'Dokumente'])(
  '%s shortcut respects unsaved event changes',
  (name) => {
    window.history.replaceState(null, '', '/#event-fictional');
    render(<Navigation />);
    const unregister = registerUnsavedChanges(() => true, true);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const resourceLink = within(
      screen.getByLabelText('Arbeitsbereiche'),
    ).getByRole('link', { name });
    expect(clickLink(resourceLink)).toBe(true);
    expect(confirm).toHaveBeenCalledOnce();
    expect(window.location.hash).toBe('#event-fictional');
    unregister();
  },
);
test('mobile menu opens as a modal and closes on selection or Escape', () => {
  shimDialog();
  render(<Workspace />);
  const trigger = screen.getByRole('button', { name: 'Menü öffnen' });
  expect(trigger.getAttribute('title')).toBe('Menü öffnen');
  fireEvent.click(screen.getByRole('link', { name: 'Events' }));
  fireEvent.click(trigger, { detail: 1 });
  const dialog = screen.getByRole('dialog', { name: 'Menü' });
  expect(dialog.hasAttribute('open')).toBe(true);
  expect(
    within(dialog)
      .getByRole('button', { name: 'Menü schließen' })
      .getAttribute('title'),
  ).toBe('Menü schließen');
  fireEvent.click(within(dialog).getByRole('link', { name: 'Kontakte' }));
  expect(dialog.hasAttribute('open')).toBe(false);
  fireEvent.click(trigger);
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Menü schließen' }),
  );
  expect(dialog.hasAttribute('open')).toBe(false);
  fireEvent.click(trigger);
  window.history.replaceState(null, '', '/#events');
  const menuBrand = within(dialog).getByRole('link', {
    name: 'AK – AuftragsKompass – zur Eventübersicht',
  });
  expect(menuBrand.getAttribute('href')).toBe('#events');
  // BRAND-02: the drawn mark leads the wordmark and stays decorative.
  const mark = menuBrand.querySelector('svg.brand-mark')!;
  expect(mark.getAttribute('aria-hidden')).toBe('true');
  expect(mark.querySelector('linearGradient')?.id).toBeTruthy();
  expect(mark.querySelector('path[fill^="url(#"]')?.getAttribute('fill')).toBe(
    `url(#${mark.querySelector('linearGradient')!.id})`,
  );
  expect(clickLink(menuBrand)).toBe(true);
  expect(dialog.hasAttribute('open')).toBe(false);
  fireEvent.click(trigger);
  fireEvent(dialog, new Event('cancel', { cancelable: true }));
  fireEvent(dialog, new Event('close'));
  fireEvent.click(trigger);
  fireEvent.click(dialog, { clientX: 400, clientY: 10 });
  expect(dialog.hasAttribute('open')).toBe(false);
  expect(
    screen
      .getByRole('button', { name: 'Menü öffnen' })
      .getAttribute('aria-expanded'),
  ).toBe('false');
});

test('keeps account actions in the menu and reveals the mobile copy only while open', () => {
  shimDialog();
  render(<Navigation account={<button>Fictional logout</button>} />);
  expect(screen.getAllByText('Fictional logout')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Menü öffnen' }));
  expect(
    within(screen.getByRole('dialog', { name: 'Menü' })).getByRole('button', {
      name: 'Fictional logout',
    }),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Menü schließen' }));
  expect(screen.getAllByText('Fictional logout')).toHaveLength(1);
});

test.each(['#events', '#search'])(
  'desktop switch closes the mobile menu and restores visible focus on %s',
  (hash) => {
    window.history.replaceState(null, '', '/' + hash);
    let changed = () => {};
    const viewport = {
      matches: false,
      addEventListener: vi.fn((_name: string, listener: () => void) => {
        changed = listener;
      }),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => viewport),
    );
    HTMLDialogElement.prototype.showModal = vi.fn(function (
      this: HTMLDialogElement,
    ) {
      this.open = true;
    });
    HTMLDialogElement.prototype.close = vi.fn(function (
      this: HTMLDialogElement,
    ) {
      this.open = false;
    });
    render(<Navigation />);
    viewport.matches = true;
    act(changed);
    viewport.matches = false;
    const trigger = screen.getByRole('button', { name: 'Menü öffnen' });
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog', {
      name: 'Menü',
    }) as HTMLDialogElement;
    act(changed);
    expect(dialog.open).toBe(true);
    viewport.matches = true;
    act(changed);
    expect(dialog.open).toBe(false);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    const target =
      hash === '#search'
        ? screen.getByLabelText('Globale Suche')
        : within(screen.getByLabelText('Arbeitsbereiche')).getByRole('link', {
            name: 'Events',
          });
    expect(document.activeElement).toBe(target);
    cleanup();
    expect(viewport.removeEventListener).toHaveBeenCalledWith(
      'change',
      changed,
    );
  },
);
test('brand and workspace title are real home links from both layouts without dropping filters', () => {
  window.history.replaceState(null, '', '/?q=Fictional#calendar');
  const confirm = vi.spyOn(window, 'confirm');
  render(<Workspace />);
  const brand = within(screen.getByLabelText('Arbeitsbereiche')).getByRole(
    'link',
    { name: 'AK – AuftragsKompass – zur Eventübersicht' },
  );
  const title = screen.getByRole('link', {
    name: 'Kalender – zur Eventübersicht',
  });
  expect(brand.getAttribute('href')).toBe('#events');
  expect(title.getAttribute('href')).toBe('#events');
  brand.focus();
  expect(document.activeElement).toBe(brand);
  // jsdom does not perform fragment navigation itself. The real click must not
  // be cancelled; the following replaceState mirrors the browser's hash step.
  expect(clickLink(brand, 0)).toBe(false);
  window.history.replaceState(null, '', '/?q=Fictional#events');
  fireEvent(window, new HashChangeEvent('hashchange'));
  expect(window.location.hash).toBe('#events');
  expect(window.location.search).toBe('?q=Fictional');
  expect(screen.getByLabelText('Arbeitsbereich').textContent).toBe('events');
  expect(confirm).not.toHaveBeenCalled();
  window.history.replaceState(null, '', '/?q=Fictional#calendar');
  fireEvent(window, new HashChangeEvent('hashchange'));
  const titleLink = screen.getByRole('link', {
    name: 'Kalender – zur Eventübersicht',
  });
  expect(clickLink(titleLink)).toBe(false);
  window.history.replaceState(null, '', '/?q=Fictional#events');
  fireEvent(window, new HashChangeEvent('hashchange'));
  expect(window.location.hash).toBe('#events');
  expect(window.location.search).toBe('?q=Fictional');
  expect(screen.getByLabelText('Arbeitsbereich').textContent).toBe('events');
  expect(clickLink(brand)).toBe(true);
  expect(window.location.hash).toBe('#events');
  expect(window.location.search).toBe('?q=Fictional');
  expect(confirm).not.toHaveBeenCalled();
});

test('shows the running version at the bottom of the sidebar and omits it from the toolbar', () => {
  render(<Navigation />);
  const sidebar = within(screen.getByLabelText('Arbeitsbereiche'));
  expect(screen.getByLabelText('Arbeitsbereiche').lastElementChild).toBe(
    sidebar.getByText(/^Version /),
  );
  expect(
    document.querySelector('.workspace-toolbar')?.textContent,
  ).not.toContain('Version');
  expect(sidebar.getByText(/^Version /).textContent).toBe(
    'Version Entwicklung',
  );
  expect(sidebar.getByRole('link', { name: 'Events' })).toBeTruthy();
});

test('desktop navigation starts as an icon rail even with an old expanded preference', () => {
  localStorage.removeItem('ak-sidebar-icon-rail');
  localStorage.setItem('ak-sidebar', 'expanded');
  render(<Workspace />);
  const sidebar = screen.getByLabelText('Arbeitsbereiche');
  expect(sidebar.className).toContain('collapsed');
  expect(
    within(sidebar).getByRole('button', { name: 'Navigation ausklappen' }),
  ).toBeTruthy();
  expect(
    within(sidebar).getByRole('link', {
      name: 'AK – AuftragsKompass – zur Eventübersicht',
    }),
  ).toBeTruthy();
});

test('desktop navigation collapses to labelled icons and remembers the preference', () => {
  window.history.replaceState(null, '', '/#events');
  render(<Workspace />);
  const sidebar = screen.getByLabelText('Arbeitsbereiche');
  const collapse = within(sidebar).getByRole('button', {
    name: 'Navigation einklappen',
  });
  expect(collapse.getAttribute('title')).toBe('Navigation einklappen');
  expect(collapse.getAttribute('aria-expanded')).toBe('true');
  collapse.focus();
  fireEvent.click(collapse);
  expect(sidebar.className).toContain('collapsed');
  expect(localStorage.getItem('ak-sidebar-icon-rail')).toBe('collapsed');
  const events = within(sidebar).getByRole('link', { name: 'Events' });
  expect(events.getAttribute('title')).toBe('Events');
  expect(events.getAttribute('aria-current')).toBe('page');
  expect(document.activeElement?.getAttribute('aria-label')).toBe(
    'Navigation ausklappen',
  );
  cleanup();
  render(<Workspace />);
  const collapsedSidebar = screen.getByLabelText('Arbeitsbereiche');
  expect(collapsedSidebar.className).toContain('collapsed');
  const expand = within(collapsedSidebar).getByRole('button', {
    name: 'Navigation ausklappen',
  });
  expect(expand.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(expand);
  expect(collapsedSidebar.className).not.toContain('collapsed');
  expect(localStorage.getItem('ak-sidebar-icon-rail')).toBe('expanded');
  const collapsedBrand = within(collapsedSidebar).getByRole('link', {
    name: 'AK – AuftragsKompass – zur Eventübersicht',
  });
  expect(collapsedBrand.getAttribute('title')).toBe(
    'AK – AuftragsKompass – zur Eventübersicht',
  );
  localStorage.setItem('ak-sidebar-icon-rail', 'collapsed');
  fireEvent(
    window,
    new StorageEvent('storage', { key: 'ak-sidebar-icon-rail' }),
  );
  expect(collapsedSidebar.className).toContain('collapsed');
  localStorage.clear();
  fireEvent(window, new StorageEvent('storage', { key: null }));
  expect(collapsedSidebar.className).toContain('collapsed');
});

test('an unknown sidebar preference falls back to collapsed', () => {
  localStorage.setItem('ak-sidebar-icon-rail', 'invalid');
  render(<Workspace />);
  expect(screen.getByLabelText('Arbeitsbereiche').className).toContain(
    'collapsed',
  );
  expect(
    screen.getByRole('button', { name: 'Navigation ausklappen' }),
  ).toBeTruthy();
});

test('global search expands from an icon, keeps a draft on close and submits with the hash', () => {
  window.history.replaceState(null, '', '/?status=option#calendar');
  render(<Workspace />);
  const open = screen.getByRole('button', { name: 'Suche öffnen' });
  expect(open.getAttribute('title')).toBe('Suche öffnen');
  expect(open.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(open);
  const input = screen.getByLabelText('Globale Suche') as HTMLInputElement;
  expect(document.activeElement).toBe(input);
  expect(
    screen
      .getByRole('button', { name: 'Events, Kontakte und Dokumente suchen' })
      .getAttribute('title'),
  ).toBe('Events, Kontakte und Dokumente suchen');
  expect(
    screen
      .getByRole('button', { name: 'Suche schließen' })
      .getAttribute('title'),
  ).toBe('Suche schließen');
  fireEvent.change(input, { target: { value: 'Synthetic draft search' } });
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(screen.queryByLabelText('Globale Suche')).toBeNull();
  const trigger = screen.getByRole('button', { name: 'Suche öffnen' });
  expect(document.activeElement).toBe(trigger);
  fireEvent.click(trigger);
  expect(
    (screen.getByLabelText('Globale Suche') as HTMLInputElement).value,
  ).toBe('Synthetic draft search');
  fireEvent.submit(
    screen
      .getByRole('button', { name: 'Events, Kontakte und Dokumente suchen' })
      .closest('form')!,
  );
  expect(window.location.hash).toBe('#search');
  expect(window.location.search).toContain('q=Synthetic+draft+search');
  expect(screen.getByLabelText('Arbeitsbereich').textContent).toBe('search');
  expect(screen.getByLabelText('Globale Suche')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Suche schließen' }));
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: 'Suche öffnen' }),
  );
});

test.each([
  ['MacIntel', '⌘ K'],
  ['Win32', 'Strg K'],
])(
  'search shortcut on %s opens or refocuses without navigation',
  (platform, key) => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
    render(<Workspace />);
    const trigger = screen.getByRole('button', { name: 'Suche öffnen' });
    expect(trigger.getAttribute('aria-keyshortcuts')).toBe('Control+k Meta+k');
    expect(trigger.querySelector('kbd')?.dataset.key).toBe(key);
    expect(fireEvent.keyDown(trigger, { key: 'k', ctrlKey: true })).toBe(false);
    const input = screen.getByLabelText('Globale Suche');
    expect(document.activeElement).toBe(input);
    input.blur();
    expect(fireEvent.keyDown(document, { key: 'K', metaKey: true })).toBe(
      false,
    );
    expect(document.activeElement).toBe(input);
  },
);

test('the shortcut preserves editing, dialogs and modified keystrokes', () => {
  render(
    <>
      <Workspace />
      <input />
      <textarea />
      <select />
      <div contentEditable="true" />
    </>,
  );
  const chord = { key: 'k', ctrlKey: true };
  for (const field of Array.from(
    document.querySelectorAll('input, textarea, select, [contenteditable]'),
  ))
    expect(fireEvent.keyDown(field, chord)).toBe(true);
  for (const extra of [
    { repeat: true },
    { isComposing: true },
    { shiftKey: true },
    { altKey: true },
    { metaKey: true },
    { ctrlKey: false },
    { key: 'j' },
  ])
    expect(fireEvent.keyDown(document, { ...chord, ...extra })).toBe(true);
  const claimed = new KeyboardEvent('keydown', { ...chord, cancelable: true });
  claimed.preventDefault();
  fireEvent(document, claimed);
  render(<dialog open />);
  expect(fireEvent.keyDown(document, chord)).toBe(true);
  expect(screen.queryByLabelText('Globale Suche')).toBeNull();
});

test('sidebar collapse still works when browser storage is blocked', () => {
  const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  render(<Workspace />);
  const sidebar = screen.getByLabelText('Arbeitsbereiche');
  expect(sidebar.className).toContain('collapsed');
  fireEvent.click(
    within(sidebar).getByRole('button', { name: 'Navigation ausklappen' }),
  );
  expect(sidebar.className).not.toContain('collapsed');
  get.mockRestore();
  set.mockRestore();
});

test('shrinking to the mobile breakpoint moves focused sidebar controls to the menu trigger', () => {
  window.history.replaceState(null, '', '/#events');
  let changed = () => {};
  const viewport = {
    matches: true,
    addEventListener: vi.fn((_name: string, listener: () => void) => {
      changed = listener;
    }),
    removeEventListener: vi.fn(),
  };
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => viewport),
  );
  render(<Workspace />);
  const sidebar = screen.getByLabelText('Arbeitsbereiche');
  const toggle = within(sidebar).getByRole('button', {
    name: 'Navigation einklappen',
  });
  toggle.focus();
  expect(document.activeElement).toBe(toggle);
  viewport.matches = false;
  act(changed);
  const trigger = screen.getByRole('button', { name: 'Menü öffnen' });
  expect(document.activeElement).toBe(trigger);
  expect(document.activeElement).not.toBe(document.body);
  act(() => {
    fireEvent.click(screen.getByRole('button', { name: 'Suche öffnen' }));
  });
  const input = screen.getByLabelText('Globale Suche');
  expect(document.activeElement).toBe(input);
  viewport.matches = true;
  act(changed);
  viewport.matches = false;
  act(changed);
  expect(document.activeElement).toBe(input);
});

// UI-BKP-09: like Bookitup the file library is a settings page, not a main
// menu entry; the old `#files` address keeps working.
test('the file library lives in the settings, also under its old address', () => {
  for (const hash of ['#settings-files', '#files']) {
    window.history.replaceState(null, '', '/?q=Fictional' + hash);
    const view = render(<Workspace />);
    expect(screen.getByLabelText('Arbeitsbereich').textContent).toBe('files');
    const sidebar = within(screen.getByLabelText('Arbeitsbereiche'));
    expect(sidebar.queryByRole('link', { name: 'Dateien' })).toBeNull();
    // The settings entry is the current main area.
    expect(
      sidebar
        .getByRole('link', { name: 'Einstellungen' })
        .getAttribute('aria-current'),
    ).toBe('page');
    expect(window.location.search).toBe('?q=Fictional');
    view.unmount();
  }
  window.history.replaceState(null, '', '/#settings-files');
  render(<SettingsNavigation />);
  expect(
    screen
      .getByRole('link', { name: 'Dateibibliothek' })
      .getAttribute('aria-current'),
  ).toBe('page');
});

// MAIL-SET-01: one settings page holds every mail setting; the old
// addresses of the three former pages still lead there.
test('all mail settings are one settings area, also under the old addresses', () => {
  for (const hash of [
    '#settings-mail',
    '#settings-mail-templates',
    '#settings-mail-signatures',
  ]) {
    window.history.replaceState(null, '', '/' + hash);
    const view = render(<Workspace />);
    expect(screen.getByLabelText('Arbeitsbereich').textContent).toBe('mail');
    view.unmount();
    render(<SettingsNavigation />);
    expect(
      screen.getByRole('link', { name: 'E-Mail' }).getAttribute('aria-current'),
    ).toBe('page');
    cleanup();
  }
});

// BKP006: the desktop collapse control belongs to the compact brand row, so it
// must share one line with the home link instead of owning a row above it.
function brandRow(sidebar: HTMLElement) {
  return sidebar.firstElementChild as HTMLElement;
}

test('the collapse control shares one compact row with the home link', () => {
  window.history.replaceState(null, '', '/#calendar');
  render(<Workspace />);
  const sidebar = screen.getByLabelText('Arbeitsbereiche');
  const brand = within(sidebar).getByRole('link', {
    name: 'AK – AuftragsKompass – zur Eventübersicht',
  });
  const toggle = within(sidebar).getByRole('button', {
    name: 'Navigation einklappen',
  });
  const row = brandRow(sidebar);
  expect(row.contains(toggle)).toBe(true);
  expect(row.contains(brand)).toBe(true);
  // Brand first, control second: one logical position in every state.
  expect(row.firstElementChild).toBe(brand);
  // A sibling, never nested: the home link stays independently operable and
  // the control can never become a link target.
  expect(brand.contains(toggle)).toBe(false);
  expect(toggle.tagName).toBe('BUTTON');
  expect(toggle.getAttribute('type')).toBe('button');
  // Nothing of the sort exists as an extra leading row above the row itself.
  expect(sidebar.children[0]).toBe(row);
  expect(sidebar.querySelectorAll('.sidebar-toggle')).toHaveLength(1);
});

test('the collapse control keeps its row and its focus node in both states', () => {
  render(<Workspace />);
  const sidebar = screen.getByLabelText('Arbeitsbereiche');
  const brand = within(sidebar).getByRole('link', {
    name: 'AK – AuftragsKompass – zur Eventübersicht',
  });
  const toggle = within(sidebar).getByRole('button', {
    name: 'Navigation einklappen',
  });
  const row = brandRow(sidebar);
  toggle.focus();
  fireEvent.click(toggle);
  expect(sidebar.className).toContain('collapsed');
  // The same DOM node keeps focus; a remount would silently drop the target.
  expect(document.activeElement).toBe(toggle);
  expect(toggle.parentElement).toBe(row);
  expect(brandRow(sidebar)).toBe(row);
  expect(row.firstElementChild).toBe(brand);
  expect(toggle.getAttribute('aria-label')).toBe('Navigation ausklappen');
  expect(toggle.getAttribute('title')).toBe('Navigation ausklappen');
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(toggle);
  expect(document.activeElement).toBe(toggle);
  expect(brandRow(sidebar)).toBe(row);
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
});

test('a stored preference change keeps focus on the collapse control', () => {
  render(<Workspace />);
  const sidebar = screen.getByLabelText('Arbeitsbereiche');
  const toggle = within(sidebar).getByRole('button', {
    name: 'Navigation einklappen',
  });
  toggle.focus();
  localStorage.setItem('ak-sidebar-icon-rail', 'collapsed');
  fireEvent(
    window,
    new StorageEvent('storage', { key: 'ak-sidebar-icon-rail' }),
  );
  expect(sidebar.className).toContain('collapsed');
  expect(document.activeElement).toBe(toggle);
  expect(toggle.getAttribute('aria-label')).toBe('Navigation ausklappen');
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  localStorage.setItem('ak-sidebar-icon-rail', 'expanded');
  fireEvent(
    window,
    new StorageEvent('storage', { key: 'ak-sidebar-icon-rail' }),
  );
  expect(sidebar.className).not.toContain('collapsed');
  expect(document.activeElement).toBe(toggle);
});

test('the mobile drawer keeps exactly one menu access and no desktop collapse', () => {
  shimDialog();
  render(<Workspace />);
  expect(screen.getAllByRole('button', { name: 'Menü öffnen' })).toHaveLength(
    1,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Menü öffnen' }));
  const drawer = screen.getByRole('dialog', { name: 'Menü' });
  expect(
    within(drawer).queryByRole('button', {
      name: /Navigation (ein|aus)klappen/,
    }),
  ).toBeNull();
  expect(drawer.querySelector('.sidebar-toggle')).toBeNull();
  expect(
    within(drawer).getByRole('link', {
      name: 'AK – AuftragsKompass – zur Eventübersicht',
    }),
  ).toBeTruthy();
  expect(
    within(drawer).getByRole('button', { name: 'Menü schließen' }),
  ).toBeTruthy();
});

test('the collapse control never hijacks the home link or its native clicks', () => {
  window.history.replaceState(null, '', '/?q=keep#calendar');
  const confirm = vi.spyOn(window, 'confirm');
  render(<Workspace />);
  const sidebar = screen.getByLabelText('Arbeitsbereiche');
  const toggle = within(sidebar).getByRole('button', {
    name: 'Navigation einklappen',
  });
  fireEvent.click(toggle);
  expect(confirm).not.toHaveBeenCalled();
  expect(window.location.hash).toBe('#calendar');
  expect(localStorage.getItem('ak-sidebar-icon-rail')).toBe('collapsed');
  const brand = within(sidebar).getByRole('link', {
    name: 'AK – AuftragsKompass – zur Eventübersicht',
  });
  expect(brand.getAttribute('href')).toBe('#events');
  // A modifier click opens a new tab: the app must not cancel it.
  expect(clickLink(brand, 1, { metaKey: true })).toBe(false);
  expect(window.location.hash).toBe('#calendar');
  expect(
    clickLink(within(sidebar).getByRole('link', { name: 'Events' }), 1, {
      metaKey: true,
    }),
  ).toBe(false);
  expect(within(sidebar).getByRole('link', { name: 'Events' })).toBeTruthy();
});

test('delivery links resolve to the mailbox', () => {
  function Route() {
    return <p>{useWorkspaceRoute()}</p>;
  }
  window.history.replaceState(null, '', '/#postfach?folder=sent');
  render(<Route />);
  expect(screen.getByText('postfach')).toBeTruthy();
});

// SET-LIST-01: narrow screens start with every area and what it holds.
test('the settings list names each area once and gives way on wide screens', async () => {
  shimDialog();
  let wide = false;
  const listeners = new Set<() => void>();
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return wide;
    },
    addEventListener: (_: string, listener: () => void) =>
      listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) =>
      listeners.delete(listener),
  }));
  window.history.replaceState(null, '', '/#settings-overview');
  const view = render(
    <>
      <SettingsNavigation />
      <SettingsOverview />
    </>,
  );
  const list = screen.getByRole('navigation', { name: 'Alle Einstellungen' });
  const areas = ['Allgemein', 'Integrationen', 'Dokumente', 'Daten'].map(
    (name) =>
      within(within(list).getByRole('group', { name })).getAllByRole('link'),
  );
  expect(areas.map((links) => links.length)).toEqual([8, 5, 6, 2]);
  expect(areas[0]!.map((link) => link.getAttribute('href'))).toEqual([
    '#settings-features',
    '#settings',
    '#settings-events',
    '#settings-portal',
    '#settings-workflows',
    '#settings-resources',
    '#settings-mail',
    '#settings-security',
  ]);
  // Every area explains itself.
  for (const link of areas.flat())
    expect(link.querySelector('small')!.textContent).not.toBe('');
  expect(screen.queryByRole('link', { name: 'Alle Einstellungen' })).toBeNull();
  wide = true;
  act(() => listeners.forEach((listener) => listener()));
  await waitFor(() => expect(window.location.hash).toBe('#settings'));
  view.unmount();
  expect(listeners.size).toBe(0);
});
