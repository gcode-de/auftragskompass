import { expect, test } from 'vitest';
import {
  classifyMailboxFailure,
  MailboxReadError,
  parseInboundMail,
} from '../../packages/core/src/mail-inbox.js';

// IMAP-02: synthetic raw messages only, every address @example.invalid.
const raw = (lines: string[]) => Buffer.from(lines.join('\r\n'), 'utf8');

test('a plain reply keeps bare addresses, reply headers and its text', async () => {
  const mail = await parseInboundMail(
    raw([
      'From: "Erika <b>Muster</b>" <Erika.Muster@Example.invalid>',
      'To: info@example.invalid, Team: a@example.invalid, b@example.invalid;',
      'Cc: kopie@example.invalid, kaputt',
      'Subject: AW: Fiktive Anfrage =?UTF-8?Q?f=C3=BCr?= Juni',
      'Message-ID: <reply-1@example.invalid>',
      'In-Reply-To: <sent-1@example.invalid>',
      'References: <first@example.invalid> <sent-1@example.invalid>',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Hallo, passt gut.',
    ]),
  );
  expect(mail).toEqual({
    messageId: '<reply-1@example.invalid>',
    inReplyTo: '<sent-1@example.invalid>',
    references: '<first@example.invalid> <sent-1@example.invalid>',
    subject: 'AW: Fiktive Anfrage für Juni',
    from: 'erika.muster@example.invalid',
    to: 'info@example.invalid, a@example.invalid, b@example.invalid',
    cc: 'kopie@example.invalid',
    bodyText: 'Hallo, passt gut.',
    bodyHtml: null,
  });
});

test('html is cut to the mail allowlist and also gives the text body', async () => {
  const mail = await parseInboundMail(
    raw([
      'From: kunde@example.invalid',
      'To: info@example.invalid',
      'Subject: Nur HTML',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<p>Guten Tag <img src="https://tracker.example.invalid/p.gif"><script>alert(1)</script></p>',
      '<p><a href="javascript:alert(1)">Link</a> <strong>fett</strong></p>',
    ]),
  );
  expect(mail.bodyHtml).toBe(
    '<p>Guten Tag </p>\n<p><a>Link</a> <strong>fett</strong></p>',
  );
  expect(mail.bodyText).toContain('Guten Tag');
  expect(mail.bodyText).not.toContain('alert');
  expect(mail.messageId).toBeNull();
  expect(mail.references).toBe('');
});

test('header breaks and oversized values never reach a stored field', async () => {
  const mail = await parseInboundMail(
    raw([
      'From: kunde@example.invalid',
      'Subject: ' + 'x'.repeat(1200),
      'References: <a@example.invalid>',
      '',
      'y'.repeat(210000),
    ]),
  );
  expect(mail.subject).toHaveLength(998);
  expect(mail.bodyText).toHaveLength(200000);
  expect(mail.references).toBe('<a@example.invalid>');
});

test('provider failures map to one closed, redacted code', () => {
  expect(classifyMailboxFailure({ authenticationFailed: true })).toBe(
    'provider_auth_failed',
  );
  expect(classifyMailboxFailure({ code: 'ETIMEDOUT' })).toBe(
    'provider_timeout',
  );
  expect(classifyMailboxFailure({ code: 'GreetingTimeout' })).toBe(
    'provider_timeout',
  );
  expect(
    classifyMailboxFailure({ cause: { code: 'DEPTH_ZERO_SELF_SIGNED_CERT' } }),
  ).toBe('provider_tls_failed');
  expect(classifyMailboxFailure({ code: 'ECONNREFUSED' })).toBe(
    'provider_unavailable',
  );
  expect(classifyMailboxFailure(new MailboxReadError('provider_timeout'))).toBe(
    'provider_timeout',
  );
  expect(classifyMailboxFailure(new Error('server said: secret'))).toBe(
    'internal',
  );
  expect(classifyMailboxFailure(null)).toBe('internal');
});
