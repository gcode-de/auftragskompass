import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  MailboxSetupDialog,
  probableImapHost,
  type MailboxAccount,
} from '../../apps/admin/src/MailboxSetupDialog.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const account: MailboxAccount = {
  id: '8b1c4a2e-0000-4000-8000-000000000001',
  name: 'Fictional Versandkonto',
  fromName: 'Fotobox Muster',
  fromAddress: 'versand@example.invalid',
  smtpHost: 'smtp.example.invalid',
  smtpPort: 587,
  smtpSecurity: 'starttls',
  imapHost: '',
  username: 'synthetic.sender@example.invalid',
  bccAddress: '',
  replyToAddress: '',
  description: '',
  enabled: true,
  hasSecret: true,
};

function stub(answer: () => Response) {
  const calls: { path: string; options: RequestInit }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, options: RequestInit) => {
      calls.push({ path, options });
      return answer();
    }),
  );
  return calls;
}
const field = (label: string) =>
  screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });

test('the probable IMAP server follows SMTP host or address domain', () => {
  expect(probableImapHost('smtp.example.invalid', 'a@b.invalid')).toBe(
    'imap.example.invalid',
  );
  expect(probableImapHost('mail.example.invalid', 'a@B.invalid')).toBe(
    'imap.b.invalid',
  );
  expect(probableImapHost('', 'kein-at')).toBe('');
});

test('a new mailbox is set up like Bookitup and the password is sent once', async () => {
  const calls = stub(() =>
    Response.json(
      { ...account, imapHost: 'imap.example.invalid' },
      { status: 201 },
    ),
  );
  const onSaved = vi.fn();
  render(
    <MailboxSetupDialog
      account={null}
      csrfToken="fictional-csrf"
      onClose={() => {}}
      onSaved={onSaved}
    />,
  );
  expect(
    screen.getByRole('heading', { name: 'Posteingang einrichten' }),
  ).toBeTruthy();
  type('E-Mail-Adresse', 'versand@example.invalid');
  type('SMTP-Host', 'smtp.example.invalid');
  // The IMAP host is guessed until the operator types one.
  expect(field('IMAP-Host').value).toBe('imap.example.invalid');
  expect(field('StartTLS').checked).toBe(true);
  fireEvent.click(field('SSL-verschlüsselt'));
  expect(field('StartTLS').checked).toBe(false);
  type('SMTP-Port', '465');
  type('Benutzername', 'synthetic.sender@example.invalid');
  type('Passwort', 'fictional-secret-password');
  type('Blind-Kopie-E-Mail (BCC)', 'archiv@example.invalid');
  type('Antwort-E-Mail-Adresse', 'antwort@example.invalid');
  type('Beschreibung (nur für Dich)', 'Fiktives Hauptpostfach');
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(calls[0]!.path).toBe('/api/v1/mail/accounts');
  expect(calls[0]!.options.method).toBe('POST');
  expect(calls[0]!.options.headers).toMatchObject({
    'x-csrf-token': 'fictional-csrf',
  });
  expect(JSON.parse(String(calls[0]!.options.body))).toEqual({
    name: 'versand@example.invalid',
    fromName: '',
    fromAddress: 'versand@example.invalid',
    smtpHost: 'smtp.example.invalid',
    smtpPort: 465,
    smtpSecurity: 'implicit',
    imapHost: 'imap.example.invalid',
    imapPort: 993,
    username: 'synthetic.sender@example.invalid',
    bccAddress: 'archiv@example.invalid',
    replyToAddress: 'antwort@example.invalid',
    description: 'Fiktives Hauptpostfach',
    enabled: true,
    secret: 'fictional-secret-password',
  });
});

test('editing keeps the name and the sealed password and may leave IMAP empty', async () => {
  const calls = stub(() => Response.json(account));
  render(
    <MailboxSetupDialog
      account={{ ...account, imapHost: 'imap.example.invalid' }}
      csrfToken="fictional-csrf"
      onClose={() => {}}
      onSaved={() => {}}
    />,
  );
  expect(field('Passwort').value).toBe('');
  expect(screen.getByText(/Leer lassen, um es beizubehalten/)).toBeTruthy();
  type('IMAP-Host', '');
  // A typed host is never overwritten by a new guess.
  type('SMTP-Host', 'smtp.other.invalid');
  expect(field('IMAP-Host').value).toBe('');
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  await vi.waitFor(() => expect(calls).toHaveLength(1));
  expect(calls[0]!.path).toBe(`/api/v1/mail/accounts/${account.id}`);
  expect(calls[0]!.options.method).toBe('PUT');
  const body = JSON.parse(String(calls[0]!.options.body));
  expect(body).toMatchObject({ name: 'Fictional Versandkonto', imapHost: '' });
  expect(body).not.toHaveProperty('secret');
  expect(body).not.toHaveProperty('imapPort');
});

test('a refused or unclear save names the problem and keeps the input', async () => {
  let answer = () =>
    Response.json({ error: 'invalid_security' }, { status: 400 });
  stub(() => answer());
  const onClose = vi.fn();
  render(
    <MailboxSetupDialog
      account={account}
      csrfToken="fictional-csrf"
      onClose={onClose}
      onSaved={() => {}}
    />,
  );
  fireEvent.click(field('StartTLS'));
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Ohne Verschlüsselung ist keine Anmeldung möglich',
  );
  expect(field('SMTP-Host').value).toBe('smtp.example.invalid');
  answer = () => new Response('', { status: 500 });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
  expect(
    (await screen.findByText(/Speichern nicht bestätigt/)).textContent,
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
  expect(onClose).toHaveBeenCalled();
});
