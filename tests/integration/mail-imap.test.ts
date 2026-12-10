import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  GenericContainer,
  Wait,
  type StartedTestContainer,
} from 'testcontainers';
import nodemailer from 'nodemailer';
import { ImapFlow } from 'imapflow';
import { imapMailboxReader } from '../../packages/core/src/mail-inbox.js';

// IMAP-02 contract: the adapter against a real IMAP server (GreenMail, local
// container, throwaway certificate). Synthetic user, messages and addresses.
let server: StartedTestContainer, imapPort: number, smtpPort: number;
const user = 'info@example.invalid',
  secret = 'synthetic-imap-secret';

beforeAll(async () => {
  server = await new GenericContainer('greenmail/standalone:2.1.5')
    .withEnvironment({
      GREENMAIL_OPTS: [
        '-Dgreenmail.setup.test.smtp',
        '-Dgreenmail.setup.test.imaps',
        '-Dgreenmail.hostname=0.0.0.0',
        `-Dgreenmail.users=info:${secret}@example.invalid`,
        '-Dgreenmail.users.login=email',
        '-Dgreenmail.verbose=false',
      ].join(' '),
    })
    .withExposedPorts(3025, 3993)
    .withWaitStrategy(Wait.forListeningPorts())
    .start();
  imapPort = server.getMappedPort(3993);
  smtpPort = server.getMappedPort(3025);
}, 180000);

afterAll(async () => {
  await server?.stop();
});

async function deliver(subject: string) {
  await nodemailer
    .createTransport({
      host: server.getHost(),
      port: smtpPort,
      secure: false,
      ignoreTLS: true,
    })
    .sendMail({
      from: 'kunde@example.invalid',
      to: 'info@example.invalid',
      subject,
      text: 'Synthetischer Text',
      messageId: `<${subject.replace(/\W/g, '')}@example.invalid>`,
    });
}
const reader = (password = secret) =>
  imapMailboxReader({
    host: server.getHost(),
    port: imapPort,
    username: user,
    secret: password,
    rejectUnauthorized: false,
    timeoutMs: 5000,
  });

test('reads the window, then only new UIDs, and never marks a message seen', async () => {
  await deliver('Fiktiv eins');
  await deliver('Fiktiv zwei');
  const since = new Date(Date.now() - 30 * 86400000);
  const first = await reader().read(
    { uidValidity: null, lastUid: 0 },
    since,
    50,
  );
  expect(first.messages.map((entry) => entry.uid)).toEqual([1, 2]);
  expect(first.messages[0]!.source.toString()).toContain(
    'Subject: Fiktiv eins',
  );
  await deliver('Fiktiv drei');
  const next = await reader().read(
    { uidValidity: first.uidValidity, lastUid: 2 },
    since,
    50,
  );
  expect(next.uidValidity).toBe(first.uidValidity);
  expect(next.messages.map((entry) => entry.uid)).toEqual([3]);
  // Nothing beyond the cursor: "3:*" still answers UID 3, the adapter drops it.
  const none = await reader().read(
    { uidValidity: first.uidValidity, lastUid: 3 },
    since,
    50,
  );
  expect(none.messages).toEqual([]);
  // Read-only: no \Seen flag after the import.
  const check = new ImapFlow({
    host: server.getHost(),
    port: imapPort,
    secure: true,
    auth: { user, pass: secret },
    logger: false,
    tls: { rejectUnauthorized: false },
  });
  await check.connect();
  await check.mailboxOpen('INBOX', { readOnly: true });
  const flags: string[][] = [];
  for await (const entry of check.fetch('1:*', { flags: true }))
    flags.push([...(entry.flags ?? [])]);
  await check.logout();
  expect(flags).toHaveLength(3);
  for (const entry of flags) expect(entry).not.toContain('\\Seen');
}, 60000);

test('a wrong password and a certificate check fail with closed codes', async () => {
  await expect(
    reader('wrong-password').read(
      { uidValidity: null, lastUid: 0 },
      new Date(),
      5,
    ),
  ).rejects.toMatchObject({ code: 'provider_auth_failed' });
  // The throwaway certificate is refused when checks stay on (production).
  await expect(
    imapMailboxReader({
      host: server.getHost(),
      port: imapPort,
      username: user,
      secret,
      timeoutMs: 5000,
    }).read({ uidValidity: null, lastUid: 0 }, new Date(), 5),
  ).rejects.toMatchObject({ code: 'provider_tls_failed' });
  await expect(
    imapMailboxReader({
      host: '127.0.0.1',
      port: 1,
      username: user,
      secret,
      timeoutMs: 2000,
    }).read({ uidValidity: null, lastUid: 0 }, new Date(), 5),
  ).rejects.toMatchObject({ code: 'provider_unavailable' });
}, 60000);

// IMAP-04: "erledigt" writes \Seen, reopening removes it; a reset mailbox
// (other UIDVALIDITY) is never written.
test('the seen changes reach the server only under the same UIDVALIDITY', async () => {
  const flagsOf = async () => {
    const check = new ImapFlow({
      host: server.getHost(),
      port: imapPort,
      secure: true,
      auth: { user, pass: secret },
      logger: false,
      tls: { rejectUnauthorized: false },
    });
    await check.connect();
    await check.mailboxOpen('INBOX', { readOnly: true });
    const flags: Record<number, string[]> = {};
    for await (const entry of check.fetch(
      '1:*',
      { uid: true, flags: true },
      { uid: true },
    ))
      flags[entry.uid] = [...(entry.flags ?? [])];
    await check.logout();
    return flags;
  };
  const first = await reader().read(
    { uidValidity: null, lastUid: 0 },
    new Date(Date.now() - 86400000),
    1,
  );
  const cursor = { uidValidity: first.uidValidity, lastUid: 3 };
  const wrong = await reader().read(cursor, new Date(), 5, {
    uidValidity: first.uidValidity + 1n,
    add: [1],
    remove: [],
  });
  expect(wrong.seenWritten).toBe(false);
  expect((await flagsOf())[1]).not.toContain('\\Seen');
  const written = await reader().read(cursor, new Date(), 5, {
    uidValidity: first.uidValidity,
    add: [1, 2],
    remove: [],
  });
  expect(written.seenWritten).toBe(true);
  let flags = await flagsOf();
  expect(flags[1]).toContain('\\Seen');
  expect(flags[2]).toContain('\\Seen');
  expect(flags[3]).not.toContain('\\Seen');
  await reader().read(cursor, new Date(), 5, {
    uidValidity: first.uidValidity,
    add: [],
    remove: [2],
  });
  flags = await flagsOf();
  expect(flags[1]).toContain('\\Seen');
  expect(flags[2]).not.toContain('\\Seen');
}, 60000);

// MAIL-SYNC-01: the reader answers every UID still in INBOX, so a mail
// deleted or moved away in the mail program is missing there.
test('the read answers the UIDs still in INBOX', async () => {
  await deliver('Wird archiviert');
  const first = await reader().read(
    { uidValidity: null, lastUid: 0 },
    new Date(Date.now() - 86400000),
    50,
  );
  const last = Math.max(...first.present!);
  expect(first.present).toContain(last);
  const client = new ImapFlow({
    host: server.getHost(),
    port: imapPort,
    secure: true,
    auth: { user, pass: secret },
    logger: false,
    tls: { rejectUnauthorized: false },
  });
  await client.connect();
  await client.mailboxOpen('INBOX');
  await client.messageDelete(String(last), { uid: true });
  await client.logout();
  const after = await reader().read(
    { uidValidity: first.uidValidity, lastUid: last },
    new Date(),
    5,
  );
  expect(after.present).not.toContain(last);
  expect(after.present!.length).toBe(first.present!.length - 1);
}, 60000);
