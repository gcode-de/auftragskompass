import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MailAccountSettingsPanel } from '../../apps/admin/src/MailAccountSettingsPanel.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// MAIL-SET-01: the mailboxes are set up on the mail settings page with
// Bookitup's "Posteingang einrichten" dialog, and the list reloads after it.
test('the settings set up a mailbox and list it after saving', async () => {
  let accounts: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/v1/mail/accounts' && init?.method === 'POST') {
        accounts = [
          {
            id: 'fictional-account',
            name: 'versand@example.invalid',
            fromAddress: 'versand@example.invalid',
            description: 'Fiktives Hauptpostfach',
            imapHost: 'imap.example.invalid',
            enabled: true,
          },
        ];
        return Response.json(accounts[0], { status: 201 });
      }
      if (url === '/api/v1/mail/accounts') return Response.json(accounts);
      if (url === '/api/v1/mail/mailbox-status') return Response.json([]);
      return Response.json({ accountingRecipient: '' });
    }),
  );
  render(<MailAccountSettingsPanel csrfToken="fictional-csrf" />);
  const setup = await screen.findByRole('button', {
    name: 'Posteingang einrichten',
  });
  fireEvent.click(setup);
  await screen.findByRole('heading', { name: 'Posteingang einrichten' });
  for (const [label, value] of [
    ['E-Mail-Adresse', 'versand@example.invalid'],
    ['SMTP-Host', 'smtp.example.invalid'],
    ['Passwort', 'fictional-secret-password'],
  ])
    fireEvent.change(screen.getByLabelText(label!), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(
    await screen.findByRole('button', {
      name: 'Postfach bearbeiten: versand@example.invalid',
    }),
  ).toBeTruthy();
  expect(screen.getByText(/Fiktives Hauptpostfach/)).toBeTruthy();
  expect(await screen.findByText('Postfach gespeichert.')).toBeTruthy();
  expect(
    screen.queryByRole('heading', { name: 'Posteingang einrichten' }),
  ).toBeNull();
  // Further mailboxes can be added; focus returns to the opening button.
  expect(
    screen.getByRole('button', { name: 'Postfach hinzufügen' }),
  ).toBeTruthy();
});

// IMAP-02: each inbox shows its last fetch or the operator's next step.
test('each mailbox shows its fetch state, a failure and send-only accounts', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/v1/mail/accounts')
        return Response.json([
          {
            id: 'a',
            name: 'a',
            fromAddress: 'a@example.invalid',
            imapHost: 'imap.example.invalid',
            enabled: true,
          },
          {
            id: 'b',
            name: 'b',
            fromAddress: 'b@example.invalid',
            imapHost: 'imap.example.invalid',
            enabled: true,
          },
          {
            id: 'c',
            name: 'c',
            fromAddress: 'c@example.invalid',
            imapHost: '',
            enabled: false,
          },
        ]);
      if (url === '/api/v1/mail/mailbox-status')
        return Response.json([
          {
            accountId: 'a',
            syncedAt: null,
            errorCode: 'provider_auth_failed',
          },
        ]);
      return Response.json({ accountingRecipient: '' });
    }),
  );
  render(<MailAccountSettingsPanel csrfToken="fictional-csrf" />);
  expect(
    await screen.findByText(
      /Anmeldung abgelehnt. Benutzername und Passwort prüfen/,
    ),
  ).toBeTruthy();
  expect(
    screen.getByText('Posteingang verbunden, erster Abruf folgt.'),
  ).toBeTruthy();
  expect(
    screen.getByText('Nur Versand, kein Posteingang verbunden'),
  ).toBeTruthy();
  expect(screen.getByText(/c@example\.invalid \(pausiert\)/)).toBeTruthy();
  expect(
    screen.getByRole('button', {
      name: 'Posteingang einrichten: c@example.invalid',
    }),
  ).toBeTruthy();
});

// A failed list is said honestly and can be retried; nothing is invented.
test('a failed mailbox list offers a retry', async () => {
  let fail = true;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/v1/mail/accounts')
        return fail ? new Response(null, { status: 500 }) : Response.json([]);
      if (url === '/api/v1/mail/mailbox-status') throw Error('offline');
      return Response.json({ accountingRecipient: '' });
    }),
  );
  render(<MailAccountSettingsPanel csrfToken="fictional-csrf" />);
  await screen.findByText(/Postfächer konnten nicht geladen werden/);
  expect(
    screen.queryByRole('button', { name: 'Posteingang einrichten' }),
  ).toBeNull();
  fail = false;
  fireEvent.click(screen.getByRole('button', { name: 'Erneut laden' }));
  expect(
    await screen.findByRole('button', { name: 'Posteingang einrichten' }),
  ).toBeTruthy();
  expect(
    screen.queryByText(/Postfächer konnten nicht geladen werden/),
  ).toBeNull();
});

// MAIL-FWD-01: the accounting address saves with its own honest states -
// a refused address, an unclear outcome and the success.
test('the accounting address saves, refuses invalid input and names an unclear outcome', async () => {
  const calls: Array<{ url: string; method: string; body?: unknown }> = [];
  let mode: 'ok' | 'bad-request' | 'failure' = 'ok';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input),
        method = init?.method ?? 'GET';
      if (url.includes('/mail/accounts')) return Response.json([]);
      if (url.includes('/settings/mail-accounting')) {
        calls.push({ url, method, body: init?.body });
        if (method === 'PUT') {
          if (mode === 'bad-request')
            return Response.json(
              { error: 'invalid_recipients' },
              { status: 400 },
            );
          if (mode === 'failure') return new Response(null, { status: 500 });
          return new Response(null, { status: 204 });
        }
        return Response.json({ accountingRecipient: '' });
      }
      return new Response(null, { status: 404 });
    }),
  );
  render(<MailAccountSettingsPanel csrfToken="fictional-csrf" />);
  const input = await screen.findByLabelText('Adresse der Buchhaltung');
  fireEvent.change(input, {
    target: { value: 'synthetic.accounting@example.invalid' },
  });
  fireEvent.click(
    screen.getByRole('button', { name: 'Buchhaltungs-Mail festlegen' }),
  );
  await screen.findByText('Buchhaltungs-Mail gespeichert.');
  const puts = calls.filter((call) => call.method === 'PUT');
  expect(puts).toHaveLength(1);
  expect(puts[0]!.body).toBe(
    JSON.stringify({
      accountingRecipient: 'synthetic.accounting@example.invalid',
    }),
  );
  mode = 'bad-request';
  fireEvent.click(
    screen.getByRole('button', { name: 'Buchhaltungs-Mail festlegen' }),
  );
  await screen.findByText('Bitte eine gültige Adresse eingeben.');
  mode = 'failure';
  fireEvent.click(
    screen.getByRole('button', { name: 'Buchhaltungs-Mail festlegen' }),
  );
  await screen.findByText(/Der Speicherstand ist unklar/);
});
