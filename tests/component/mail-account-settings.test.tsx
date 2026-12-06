import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MailAccountSettingsPanel } from '../../apps/admin/src/MailAccountSettingsPanel.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// IMAP-01: the mailboxes moved to Mails → "Posteingang einrichten".
test('the settings point to the mailbox setup instead of an account form', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ accountingRecipient: '' })),
  );
  render(<MailAccountSettingsPanel csrfToken="fictional-csrf" />);
  expect(
    (await screen.findByRole('link', { name: 'Mails' })).getAttribute('href'),
  ).toBe('#postfach');
  expect(screen.queryByLabelText('SMTP-Server')).toBeNull();
  expect(
    vi
      .mocked(fetch)
      .mock.calls.some(([url]) => String(url).includes('/mail/accounts')),
  ).toBe(false);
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
