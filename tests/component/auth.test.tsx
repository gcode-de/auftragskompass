import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AuthPanel } from '../../apps/admin/src/AuthPanel.js';
afterEach(() => {
  cleanup();
  localStorage.clear();
  window.history.replaceState(null, '', '/#events');
  vi.unstubAllGlobals();
});
test('offers Google login only when configured', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response(null, { status: 401 })),
  );
  render(<AuthPanel />);
  expect(
    (
      await screen.findByRole('link', { name: 'Mit Google anmelden' })
    ).getAttribute('href'),
  ).toBe('/auth/login');
});
test('handles unavailable configuration and transport failure', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response(null, { status: 503 })),
  );
  render(<AuthPanel />);
  expect(await screen.findByText(/noch nicht eingerichtet/)).toBeTruthy();
  expect(screen.queryByRole('link')).toBeNull();
  cleanup();
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  render(<AuthPanel />);
  expect(await screen.findByText(/nicht geprüft/)).toBeTruthy();
});
test('authenticated logout carries CSRF protection and supports retry', async () => {
  let logoutCalls = 0;
  const fetcher = vi.fn(async (url: string) => {
    if (url === '/api/v1/events')
      return Response.json({ timeZone: 'Europe/Berlin', events: [] });
    if (url.startsWith('/api/')) return Response.json([]);
    if (url === '/auth/me')
      return Response.json({
        email: 'synthetic@example.invalid',
        csrfToken: 'synthetic-csrf',
      });
    return new Response(null, { status: ++logoutCalls === 1 ? 500 : 204 });
  });
  vi.stubGlobal('fetch', fetcher);
  render(<AuthPanel />);
  const logout = await screen.findByRole('button', { name: 'Abmelden' });
  expect(logout.getAttribute('title')).toBe('Abmelden');
  fireEvent.click(logout);
  expect(await screen.findByText(/Abmelden fehlgeschlagen/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Abmelden' }));
  expect(await screen.findByText('Abgemeldet')).toBeTruthy();
  // A list may still ask once more while signing out, so only these calls count.
  const calls = (fetcher.mock.calls as unknown[][]).filter(
    ([url]) => url === '/auth/logout',
  );
  expect(calls).toHaveLength(2);
  expect(calls[1]).toEqual([
    '/auth/logout',
    { method: 'POST', headers: { 'x-csrf-token': 'synthetic-csrf' } },
  ]);
});

test('collapsed sidebar keeps a failed logout status visible and announced', async () => {
  localStorage.setItem('ak-sidebar-icon-rail', 'collapsed');
  let logoutCalls = 0;
  const fetcher = vi.fn(async (url: string) => {
    if (url === '/api/v1/events')
      return Response.json({ timeZone: 'Europe/Berlin', events: [] });
    if (url.startsWith('/api/')) return Response.json([]);
    if (url === '/auth/me')
      return Response.json({
        email: 'synthetic@example.invalid',
        csrfToken: 'synthetic-csrf',
      });
    return new Response(null, { status: ++logoutCalls === 1 ? 500 : 204 });
  });
  vi.stubGlobal('fetch', fetcher);
  render(<AuthPanel />);
  await screen.findByText('synthetic@example.invalid');
  const sidebar = screen.getByLabelText('Arbeitsbereiche');
  expect(sidebar.className).toContain('collapsed');
  const logout = screen.getByRole('button', { name: 'Abmelden' });
  fireEvent.click(logout);
  const failure = await screen.findByText(/Abmelden fehlgeschlagen/);
  expect(failure.getAttribute('role')).toBe('status');
  expect(failure.className).not.toContain('account-email');
  expect(failure.closest('.account-bar')).toBeTruthy();
  expect(screen.getByText('synthetic@example.invalid').className).toContain(
    'account-email',
  );
  expect(logout.isConnected).toBe(true);
  fireEvent.click(logout);
  expect(await screen.findByText('Abgemeldet')).toBeTruthy();
});

test('returns to login when a session expires or own access is blocked', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === '/auth/me'
        ? Response.json({
            email: 'synthetic@example.invalid',
            csrfToken: 'synthetic-csrf',
          })
        : new Response(null, { status: 401 }),
    ),
  );
  render(<AuthPanel />);
  expect(
    await screen.findByText('Sitzung beendet. Bitte erneut anmelden.'),
  ).toBeTruthy();
  expect(
    screen.getByRole('link', { name: 'Mit Google anmelden' }),
  ).toBeTruthy();
});

test('password login supports retries, clears secrets and sends no CSRF token before login', async () => {
  let attempts = 0;
  let loggedIn = false;
  const fetcher = vi.fn(async (url: string) => {
    if (url.startsWith('/api/'))
      return url === '/api/v1/events'
        ? Response.json({ timeZone: 'Europe/Berlin', events: [] })
        : Response.json([]);
    if (url === '/auth/me')
      return loggedIn
        ? Response.json(
            {
              email: 'fictional.owner@example.invalid',
              csrfToken: 'fictional-csrf',
            },
            { headers: { 'x-auth-mode': 'password' } },
          )
        : new Response(null, {
            status: 401,
            headers: { 'x-auth-mode': 'password' },
          });
    attempts++;
    if (attempts === 1) return new Response(null, { status: 429 });
    if (attempts === 2) return new Response(null, { status: 401 });
    if (attempts === 3) throw new Error('offline');
    loggedIn = true;
    return new Response(null, { status: 204 });
  });
  vi.stubGlobal('fetch', fetcher);
  render(<AuthPanel />);
  const identifier = await screen.findByLabelText('E-Mail oder Benutzername');
  const password = screen.getByLabelText('Passwort') as HTMLInputElement;
  expect(password.type).toBe('password');
  expect(screen.queryByText('Mit Google anmelden')).toBeNull();
  fireEvent.change(identifier, { target: { value: 'fictional.owner' } });
  for (const message of [
    /Zu viele Anfragen/,
    /Zugangsdaten prüfen/,
    /Bitte erneut versuchen/,
    /^Angemeldet$/,
  ]) {
    fireEvent.change(password, {
      target: { value: 'Fictional password 123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Anmelden$/ }));
    expect(await screen.findByText(message)).toBeTruthy();
    expect(
      (screen.queryByLabelText('Passwort') as HTMLInputElement | null)?.value ??
        '',
    ).toBe('');
  }
  expect(fetcher).toHaveBeenCalledWith('/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      identifier: 'fictional.owner',
      password: 'Fictional password 123!',
    }),
  });
  window.history.replaceState(null, '', '/#settings-security');
  fireEvent(window, new HashChangeEvent('hashchange'));
  expect(await screen.findByText(/Weitere Passwortkonten/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Konto freigeben' })).toBeNull();
});

test('successful password submission still requires a working session', async () => {
  let reads = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === '/auth/login'
        ? new Response(null, { status: 204 })
        : new Response(null, {
            status: ++reads === 1 ? 401 : 500,
            headers: { 'x-auth-mode': 'password' },
          }),
    ),
  );
  render(<AuthPanel />);
  fireEvent.change(await screen.findByLabelText('E-Mail oder Benutzername'), {
    target: { value: 'fictional.owner' },
  });
  fireEvent.change(screen.getByLabelText('Passwort'), {
    target: { value: 'Fictional password 123!' },
  });
  fireEvent.click(screen.getByRole('button', { name: /^Anmelden$/ }));
  expect(
    await screen.findByText(/Anmeldung fehlgeschlagen. Bitte erneut versuchen/),
  ).toBeTruthy();
});

test.each([204, 401])(
  'native password result %s returns the parent to login',
  async (status) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url === '/auth/me'
          ? Response.json(
              {
                email: 'fictional.owner@example.invalid',
                csrfToken: 'fictional-csrf',
              },
              { headers: { 'x-auth-mode': 'password' } },
            )
          : url === '/auth/password'
            ? new Response(null, { status })
            : url === '/api/v1/events'
              ? Response.json({ timeZone: 'Europe/Berlin', events: [] })
              : Response.json([]),
      ),
    );
    window.history.replaceState(null, '', '/#settings-security');
    render(<AuthPanel />);
    fireEvent.change(
      await screen.findByLabelText('Aktuelles Passwort', { exact: true }),
      { target: { value: 'Fictional old password' } },
    );
    for (const label of ['Neues Passwort', 'Neues Passwort wiederholen'])
      fireEvent.change(screen.getByLabelText(label, { exact: true }), {
        target: { value: 'Fictional new password' },
      });
    fireEvent.submit(
      screen.getByRole('button', { name: 'Passwort ändern' }).closest('form')!,
    );
    expect(
      await screen.findByLabelText('E-Mail oder Benutzername'),
    ).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain(
      status === 204 ? 'Passwort geändert' : 'Sitzung beendet',
    );
  },
);

test('shows one workspace and preserves unsaved input across section changes', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === '/auth/me'
        ? Response.json({
            email: 'fictional.owner@example.invalid',
            csrfToken: 'fictional-csrf',
          })
        : url === '/api/v1/events'
          ? Response.json({ timeZone: 'Europe/Berlin', events: [] })
          : Response.json([]),
    ),
  );
  render(<AuthPanel />);
  await screen.findByRole('region', { name: 'Events' });
  expect(screen.queryByRole('region', { name: 'Kontakte' })).toBeNull();
  window.history.replaceState(null, '', '/#contacts');
  fireEvent(window, new HashChangeEvent('hashchange'));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Kontakt anlegen' }),
  );
  const input = await screen.findByLabelText('Nachname');
  fireEvent.change(input, { target: { value: 'Fictional unsaved contact' } });
  window.history.replaceState(null, '', '/#calendar');
  fireEvent(window, new HashChangeEvent('hashchange'));
  expect(screen.queryByRole('region', { name: 'Kontakte' })).toBeNull();
  window.history.replaceState(null, '', '/#contacts');
  fireEvent(window, new PopStateEvent('popstate'));
  expect((screen.getByLabelText('Nachname') as HTMLInputElement).value).toBe(
    'Fictional unsaved contact',
  );
});

// UI-BKP-09: the file library is a settings page with one page heading;
// the business documents are no longer repeated there.
test('the file library renders as a settings page with exactly one page heading', async () => {
  window.history.replaceState(null, '', '/?q=keep#settings-files');
  const requested: string[] = [];
  const fetcher = vi.fn(async (url: string) => {
    if (url === '/auth/me')
      return Response.json({
        email: 'synthetic@example.invalid',
        csrfToken: 'synthetic-csrf',
      });
    if (url.startsWith('/api/v1/documents'))
      requested.push(url.replace(/^.*\/api\/v1\/documents/, ''));
    if (url === '/api/v1/events' || url.startsWith('/api/v1/events?'))
      return Response.json({ timeZone: 'Europe/Berlin', events: [] });
    if (url.startsWith('/api/')) return Response.json([]);
    return new Response(null, { status: 204 });
  });
  vi.stubGlobal('fetch', fetcher);
  render(<AuthPanel />);
  expect(
    await screen.findByRole('region', { name: 'Dateibibliothek' }),
  ).toBeTruthy();
  const headings = screen.getAllByRole('heading', { level: 1 });
  expect(headings).toHaveLength(1);
  expect(
    screen.getByRole('heading', {
      level: 1,
      name: 'Einstellungen – zur Eventübersicht',
    }),
  ).toBe(headings[0]);
  // The document list belongs to "Dokumente" only and is not loaded here.
  expect(screen.queryByRole('region', { name: 'Dateien' })).toBeNull();
  expect(requested).toEqual([]);
  expect(new URLSearchParams(window.location.search).get('q')).toBe('keep');
});
