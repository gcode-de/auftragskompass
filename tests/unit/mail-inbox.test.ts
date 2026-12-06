import { expect, test } from 'vitest';
import {
  classifyMailboxFailure,
  inboundAttachmentMaxBytes,
  keepInboundAttachment,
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
    attachments: [],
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

// IMAP-05: attachments are judged by their bytes; only PDF, PNG and JPEG stay.
const pdf = Buffer.from('%PDF-1.4\nfiktiv\n%%EOF');
const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
test('real attachments are listed, inline parts of the HTML are not', async () => {
  const boundary = 'fiktiv-grenze';
  const mail = await parseInboundMail(
    raw([
      'From: kunde@example.invalid',
      'To: info@example.invalid',
      'Subject: Mit Anhang',
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Siehe Anhang.',
      `--${boundary}`,
      'Content-Type: application/pdf; name="Vertrag\u0007.pdf"',
      'Content-Disposition: attachment; filename="Vertrag.pdf"',
      'Content-Transfer-Encoding: base64',
      '',
      pdf.toString('base64'),
      `--${boundary}`,
      'Content-Type: image/png',
      'Content-Disposition: inline',
      'Content-ID: <logo@example.invalid>',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString(
        'base64',
      ),
      `--${boundary}`,
      'Content-Type: application/octet-stream',
      'Content-Disposition: attachment',
      'Content-Transfer-Encoding: base64',
      '',
      zip.toString('base64'),
      `--${boundary}--`,
    ]),
  );
  expect(mail.bodyText).toBe('Siehe Anhang.');
  expect(
    mail.attachments.map(({ filename, declaredType, content }) => ({
      filename,
      declaredType,
      size: content.byteLength,
    })),
  ).toEqual([
    {
      filename: 'Vertrag.pdf',
      declaredType: 'application/pdf',
      size: pdf.length,
    },
    // Related inline images belong to the HTML; this one is inline only.
    { filename: 'Anhang', declaredType: 'image/png', size: 8 },
    { filename: 'Anhang', declaredType: 'application/octet-stream', size: 6 },
  ]);
});

test('an attachment is kept only for an allowed type, size and working store', async () => {
  const puts: string[] = [];
  const store = {
    put: async (key: string) => {
      puts.push(key);
    },
    read: async () => Buffer.alloc(0),
    remove: async () => undefined,
  };
  const kept = await keepInboundAttachment(
    { filename: 'Vertrag.pdf', declaredType: 'text/html', content: pdf },
    store,
  );
  expect(kept).toMatchObject({
    state: 'available',
    mediaType: 'application/pdf',
    sizeBytes: pdf.length,
    declaredType: 'text/html',
  });
  expect(kept.storageKey).toMatch(/^mailin-[a-f0-9]{64}\.pdf$/);
  expect(puts).toEqual([kept.storageKey]);
  // A ZIP (also a Word file) or a script stays at the provider.
  for (const content of [zip, Buffer.from('<script>alert(1)</script>')])
    expect(
      await keepInboundAttachment(
        { filename: 'x', declaredType: 'application/pdf', content },
        store,
      ),
    ).toMatchObject({ state: 'blocked_type', storageKey: null, sha256: null });
  expect(
    (
      await keepInboundAttachment(
        {
          filename: 'gross.pdf',
          declaredType: 'application/pdf',
          content: Buffer.concat([
            pdf,
            Buffer.alloc(inboundAttachmentMaxBytes),
          ]),
        },
        store,
      )
    ).state,
  ).toBe('blocked_size');
  expect(
    (
      await keepInboundAttachment(
        { filename: 'a.pdf', declaredType: '', content: pdf },
        null,
      )
    ).state,
  ).toBe('unavailable');
  expect(
    (
      await keepInboundAttachment(
        { filename: 'a.pdf', declaredType: '', content: pdf },
        {
          ...store,
          put: async () => {
            throw new Error('disk full');
          },
        },
      )
    ).state,
  ).toBe('unavailable');
  expect(puts).toHaveLength(1);
});
