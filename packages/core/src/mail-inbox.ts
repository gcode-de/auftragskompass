import { createHash, randomUUID } from 'node:crypto';
import { ImapFlow } from 'imapflow';
import { simpleParser, type AddressObject } from 'mailparser';
import type { Pool, PoolClient } from 'pg';
import { mailBodyTextFromHtml, sanitizeMailHtml } from './mail-content.js';
import { decryptTelegramToken } from './telegram.js';
import {
  libraryFileExtension,
  sniffLibraryMediaType,
} from './library-files.js';
import type { StorageAdapter } from './storage.js';

// IMAP-02: the business inbox is read, never changed by the import. The
// adapter opens INBOX read-only (EXAMINE) and fetches with BODY.PEEK, so
// importing marks nothing as seen on the server (IMAP-04 writes \Seen only for
// mails the operator marked "erledigt"). It answers messages or one redacted code - never a
// server text, an address or the secret.
export type MailboxFailureCode =
  | 'provider_auth_failed'
  | 'provider_timeout'
  | 'provider_unavailable'
  | 'provider_tls_failed'
  | 'encryption_unavailable'
  | 'internal';
export type MailboxCursor = { uidValidity: bigint | null; lastUid: number };
export type MailboxMessage = { uid: number; source: Buffer; receivedAt: Date };
/** IMAP-04: \Seen to write for UIDs of one UIDVALIDITY ("erledigt"). */
export type MailboxSeenChanges = {
  uidValidity: bigint;
  add: number[];
  remove: number[];
};
export type MailboxReader = {
  read(
    cursor: MailboxCursor,
    since: Date,
    limit: number,
    seen?: MailboxSeenChanges,
  ): Promise<{
    uidValidity: bigint;
    messages: MailboxMessage[];
    /** True only when the changes were written under the same UIDVALIDITY. */
    seenWritten?: boolean;
    /** MAIL-SYNC-01: every UID still in INBOX; absent means unknown. */
    present?: number[];
  }>;
};
export type MailboxReaderOptions = {
  host: string;
  port: number;
  username: string;
  secret: string;
  /** Tests against a local server with a throwaway certificate only. */
  rejectUnauthorized?: boolean;
  timeoutMs?: number;
};

export class MailboxReadError extends Error {
  constructor(readonly code: MailboxFailureCode) {
    super(code);
  }
}

const tlsCodes =
  /^(ERR_TLS|ERR_SSL|CERT_|DEPTH_ZERO|SELF_SIGNED|UNABLE_TO_VERIFY|ERR_OSSL)/;
// One decision, many library shapes: authentication, time, reachability, TLS.
export function classifyMailboxFailure(error: unknown): MailboxFailureCode {
  if (error instanceof MailboxReadError) return error.code;
  const failure = error as {
    authenticationFailed?: boolean;
    code?: string;
    cause?: { code?: string };
  } | null;
  if (failure?.authenticationFailed) return 'provider_auth_failed';
  const code = String(failure?.code ?? failure?.cause?.code ?? '');
  if (/TIMEOUT|ETIMEDOUT|ESOCKETTIMEDOUT/i.test(code))
    return 'provider_timeout';
  if (tlsCodes.test(code)) return 'provider_tls_failed';
  if (
    /^(ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|ENETUNREACH|ECONNRESET|EAI_AGAIN|NoConnection)$/.test(
      code,
    )
  )
    return 'provider_unavailable';
  return 'internal';
}

export function imapMailboxReader(
  options: MailboxReaderOptions,
): MailboxReader {
  return {
    async read(cursor, since, limit, seen) {
      const timeout = options.timeoutMs ?? 20000;
      const client = new ImapFlow({
        host: options.host,
        port: options.port,
        // Implicit TLS on 993, certificate checks untouched by default.
        secure: true,
        auth: { user: options.username, pass: options.secret },
        logger: false,
        disableAutoIdle: true,
        connectionTimeout: timeout,
        greetingTimeout: timeout,
        socketTimeout: timeout * 3,
        tls: { rejectUnauthorized: options.rejectUnauthorized ?? true },
      });
      // A dropped connection emits an error event; it must not crash the worker.
      client.on('error', () => undefined);
      try {
        await client.connect();
        // IMAP-04: the only write - \Seen for mails marked "erledigt" (and
        // its removal when reopened), and only under the UIDVALIDITY they were
        // imported with. Reading then continues in a read-only selection.
        let seenWritten = false;
        if (seen && (seen.add.length || seen.remove.length)) {
          const writable = await client.mailboxOpen('INBOX');
          if (BigInt(writable.uidValidity) === seen.uidValidity) {
            if (seen.add.length)
              await client.messageFlagsAdd(seen.add.join(','), ['\\Seen'], {
                uid: true,
              });
            if (seen.remove.length)
              await client.messageFlagsRemove(
                seen.remove.join(','),
                ['\\Seen'],
                { uid: true },
              );
            seenWritten = true;
          }
        }
        const box = await client.mailboxOpen('INBOX', { readOnly: true });
        const uidValidity = BigInt(box.uidValidity);
        const fresh =
          cursor.uidValidity === null || cursor.uidValidity !== uidValidity;
        // A new or reset mailbox starts at the import window; otherwise only
        // UIDs above the cursor ("n:*" also answers the last one, so filter).
        const found = fresh
          ? await client.search({ since }, { uid: true })
          : await client.search(
              { uid: `${cursor.lastUid + 1}:*` },
              { uid: true },
            );
        const uids = (found || [])
          .filter((uid) => fresh || uid > cursor.lastUid)
          .sort((a, b) => a - b)
          .slice(0, limit);
        const messages: MailboxMessage[] = [];
        if (uids.length)
          for await (const message of client.fetch(
            uids.join(','),
            { uid: true, source: true, internalDate: true },
            { uid: true },
          ))
            if (message.source)
              messages.push({
                uid: message.uid,
                source: message.source,
                receivedAt: new Date(message.internalDate ?? Date.now()),
              });
        messages.sort((a, b) => a.uid - b.uid);
        // MAIL-SYNC-01: what is still in INBOX. A mail the operator archived,
        // moved or deleted in the mail program is missing here.
        const present = ((await client.search({ all: true }, { uid: true })) ||
          []) as number[];
        present.sort((a, b) => a - b);
        return { uidValidity, messages, seenWritten, present };
      } catch (error) {
        throw new MailboxReadError(classifyMailboxFailure(error));
      } finally {
        await client.logout().catch(() => client.close());
      }
    },
  };
}

// The stored text form: bare addresses, comma-separated, never a display name
// that could carry markup or a header break into a later reply.
const plainAddress = /^[^\s@,<>"'\\]+@[^\s@,<>"'\\]+$/;
function addressesOf(value: AddressObject | AddressObject[] | undefined) {
  const list = (Array.isArray(value) ? value : value ? [value] : [])
    .flatMap((entry) => entry.value)
    .flatMap((entry) => [entry, ...(entry.group ?? [])])
    .map((entry) => (entry.address ?? '').trim().toLowerCase())
    .filter((address) => address.length <= 254 && plainAddress.test(address));
  let text = '';
  for (const address of new Set(list)) {
    const next = text ? text + ', ' + address : address;
    if (next.length > 4000) break;
    text = next;
  }
  return text;
}
// Control characters (header breaks included) become one space.
// eslint-disable-next-line no-control-regex -- stripping them is the point
const controls = new RegExp('[\\u0000-\\u001f\\u007f]+', 'g');
const oneLine = (value: string, max: number) =>
  value.replace(controls, ' ').trim().slice(0, max);
const messageIdOf = (value: string | undefined) => {
  const id = oneLine(value ?? '', 998);
  return id || null;
};

export type InboundMail = {
  messageId: string | null;
  inReplyTo: string | null;
  references: string;
  subject: string;
  from: string;
  to: string;
  cc: string;
  bodyText: string;
  bodyHtml: string | null;
  /** IMAP-05: real attachments, not the inline parts of the HTML. */
  attachments: InboundAttachment[];
};
export type InboundAttachment = {
  filename: string;
  declaredType: string;
  content: Buffer;
};
/**
 * Parses one raw message into the stored shape: sanitized HTML with the same
 * allowlist as outgoing mail (no images, no remote content, no scripts), a text
 * body, bare addresses and the reply headers. A message that cannot be parsed
 * is still kept, honestly named, so nothing silently disappears (NF-08).
 */
export async function parseInboundMail(source: Buffer): Promise<InboundMail> {
  try {
    const parsed = await simpleParser(source, {
      // The text of an HTML-only mail comes from the sanitized HTML below,
      // never from the raw markup with its link targets.
      skipHtmlToText: true,
      skipImageLinks: true,
      skipTextLinks: true,
    });
    const html =
      typeof parsed.html === 'string' ? sanitizeMailHtml(parsed.html) : '';
    const bodyHtml = html && html.length <= 400000 ? html : null;
    const text = (parsed.text ?? '').trim() || mailBodyTextFromHtml(html);
    const references = (
      Array.isArray(parsed.references)
        ? parsed.references
        : parsed.references
          ? [parsed.references]
          : []
    )
      .map((reference) => oneLine(reference, 998))
      .filter(Boolean)
      .join(' ')
      .slice(0, 8000);
    return {
      messageId: messageIdOf(parsed.messageId),
      inReplyTo: messageIdOf(parsed.inReplyTo),
      references,
      subject: oneLine(parsed.subject ?? '', 998),
      from: addressesOf(parsed.from),
      to: addressesOf(parsed.to),
      cc: addressesOf(parsed.cc),
      bodyText: text.slice(0, 200000),
      bodyHtml,
      attachments: (parsed.attachments ?? [])
        // Inline parts belong to the HTML, which keeps no images anyway.
        .filter((part) => !part.related)
        .slice(0, 50)
        .map((part) => ({
          filename: oneLine(part.filename ?? '', 200) || 'Anhang',
          declaredType: oneLine(part.contentType ?? '', 200),
          content: part.content,
        })),
    };
  } catch {
    return {
      messageId: null,
      inReplyTo: null,
      references: '',
      subject: '(Nachricht konnte nicht gelesen werden)',
      from: '',
      to: '',
      cc: '',
      bodyText:
        'Diese Nachricht ließ sich nicht lesen. Sie liegt unverändert im Postfach beim Anbieter.',
      bodyHtml: null,
      attachments: [],
    };
  }
}

export type MailboxSyncConfig = {
  createReader?: (options: MailboxReaderOptions) => MailboxReader;
  key: Uint8Array | null;
  now?: () => Date;
  /** Messages per account and pass; the next pass continues at the cursor. */
  limit?: number;
  /** Days fetched once when a mailbox is new or its UIDVALIDITY changed. */
  windowDays?: number;
  /** IMAP-05: where allowed attachments are kept; without it none are. */
  store?: StorageAdapter | null;
};
export type MailboxSyncFailure = {
  type: MailboxFailureCode | 'database';
};

type SyncAccountRow = {
  tenant_id: string;
  id: string;
  imap_host: string;
  imap_port: number | null;
  username: string;
  secret_ciphertext: Buffer | null;
  secret_nonce: Buffer | null;
  secret_tag: Buffer | null;
  uid_validity: string | null;
  last_uid: string | null;
};

async function recordFailure(
  pool: Pool,
  account: SyncAccountRow,
  code: MailboxFailureCode,
) {
  await pool.query(
    `INSERT INTO mail_mailbox_sync (tenant_id,account_id,error_code,failed_at)
     VALUES ($1,$2,$3,now())
     ON CONFLICT (tenant_id,account_id)
     DO UPDATE SET error_code=EXCLUDED.error_code, failed_at=EXCLUDED.failed_at`,
    [account.tenant_id, account.id, code],
  );
}

type Assignment = {
  eventId: string | null;
  contactId: string | null;
  suggestedEventId: string | null;
};
const references = (mail: Pick<InboundMail, 'inReplyTo' | 'references'>) =>
  [mail.inReplyTo, ...mail.references.split(/\s+/).reverse()].filter(
    (value): value is string => Boolean(value),
  );

/**
 * IMAP-03a, header-only like Bookitup: a reply follows the event of the mail
 * it answers (In-Reply-To, then References from the newest). Otherwise one
 * active contact with this sender address and exactly one open event assign
 * it; several open events only suggest the next one.
 */
export async function assignInbound(
  client: Pick<PoolClient, 'query'>,
  tenantId: string,
  mail: Pick<InboundMail, 'from' | 'inReplyTo' | 'references'>,
  now: Date,
): Promise<Assignment> {
  const none = { eventId: null, contactId: null, suggestedEventId: null };
  const ids = references(mail);
  if (ids.length) {
    const replied = await client.query<{
      event_id: string;
      contact_id: string | null;
    }>(
      `SELECT m.event_id::text, m.contact_id::text FROM mail_messages m
         JOIN events e ON e.tenant_id=m.tenant_id AND e.id=m.event_id
        WHERE m.tenant_id=$1 AND m.message_id=ANY($2::text[])
          AND e.deleted_at IS NULL
        ORDER BY array_position($2::text[], m.message_id), m.created_at
        LIMIT 1`,
      [tenantId, ids],
    );
    const found = replied.rows[0];
    if (found)
      return {
        eventId: found.event_id,
        contactId: found.contact_id,
        suggestedEventId: null,
      };
  }
  if (!mail.from || mail.from.includes(',')) return none;
  const contacts = await client.query<{ id: string }>(
    `SELECT id::text FROM contacts
      WHERE tenant_id=$1 AND email=$2 AND state='active' LIMIT 2`,
    [tenantId, mail.from],
  );
  if (contacts.rows.length !== 1) return none;
  const contactId = contacts.rows[0]!.id;
  const open = await client.query<{ id: string }>(
    `SELECT e.id::text FROM event_contacts c
       JOIN events e ON e.tenant_id=c.tenant_id AND e.id=c.event_id
      WHERE c.tenant_id=$1 AND c.contact_id=$2 AND e.deleted_at IS NULL
        AND e.status IN ('inquiry','option','booked')
        AND (e.event_date IS NULL
             OR e.event_date >= ($3::timestamptz AT TIME ZONE e.time_zone)::date)
      ORDER BY e.event_date NULLS LAST, e.id
      LIMIT 2`,
    [tenantId, contactId, now],
  );
  if (open.rows.length === 1)
    return { eventId: open.rows[0]!.id, contactId, suggestedEventId: null };
  return {
    eventId: null,
    contactId,
    suggestedEventId: open.rows[0]?.id ?? null,
  };
}

// IMAP-05: what an attachment becomes. Its bytes decide the type; only the
// three document and image types are kept, everything else stays at the
// provider. The key is the content hash, so a repeated pass writes nothing new.
export const inboundAttachmentMaxBytes = 10 * 1024 * 1024;
const keptTypes = ['application/pdf', 'image/png', 'image/jpeg'] as const;
export type StoredAttachment = {
  filename: string;
  declaredType: string;
  sizeBytes: number;
  state: 'available' | 'blocked_type' | 'blocked_size' | 'unavailable';
  mediaType: (typeof keptTypes)[number] | null;
  storageKey: string | null;
  sha256: string | null;
};
export async function keepInboundAttachment(
  attachment: InboundAttachment,
  store: StorageAdapter | null,
): Promise<StoredAttachment> {
  const base = {
    filename: attachment.filename,
    declaredType: attachment.declaredType,
    sizeBytes: attachment.content.byteLength,
    mediaType: null,
    storageKey: null,
    sha256: null,
  };
  if (attachment.content.byteLength > inboundAttachmentMaxBytes)
    return { ...base, state: 'blocked_size' };
  const sniffed = sniffLibraryMediaType(attachment.content);
  const mediaType = (keptTypes as readonly string[]).includes(sniffed ?? '')
    ? (sniffed as (typeof keptTypes)[number])
    : null;
  if (!mediaType) return { ...base, state: 'blocked_type' };
  if (!store) return { ...base, state: 'unavailable' };
  const sha256 = createHash('sha256').update(attachment.content).digest('hex');
  const storageKey = `mailin-${sha256}.${libraryFileExtension(mediaType)}`;
  try {
    await store.put(storageKey, attachment.content);
  } catch {
    return { ...base, state: 'unavailable' };
  }
  return { ...base, state: 'available', mediaType, storageKey, sha256 };
}

/** IMAP-04: a mail placed at an event becomes one line in its logbook. */
export async function recordMailActivity(
  client: Pick<PoolClient, 'query'>,
  tenantId: string,
  messageId: string,
) {
  await client.query(
    `INSERT INTO event_activities (tenant_id,event_id,kind,source,occurred_at)
     SELECT tenant_id, event_id, 'mail_received',
            left(coalesce(nullif(subject,''),'(ohne Betreff)'),200), created_at
       FROM mail_messages
      WHERE tenant_id=$1 AND id=$2 AND direction='in' AND event_id IS NOT NULL`,
    [tenantId, messageId],
  );
}

async function storeMessages(
  client: PoolClient,
  account: SyncAccountRow,
  uidValidity: bigint,
  messages: {
    uid: number;
    receivedAt: Date;
    mail: InboundMail;
    attachments: StoredAttachment[];
  }[],
  now: Date,
) {
  let imported = 0;
  for (const { uid, receivedAt, mail, attachments } of messages) {
    // A copy of a mail we sent (own BCC) or one already imported under an
    // earlier UIDVALIDITY is the same message: keep the existing row.
    if (mail.messageId) {
      const known = await client.query(
        `SELECT 1 FROM mail_messages WHERE tenant_id=$1 AND account_id=$2
           AND message_id=$3 LIMIT 1`,
        [account.tenant_id, account.id, mail.messageId],
      );
      if (known.rowCount) continue;
    }
    const assigned = await assignInbound(client, account.tenant_id, mail, now);
    const id = randomUUID();
    const inserted = await client.query(
      `INSERT INTO mail_messages
         (tenant_id,id,account_id,direction,folder,subject,body_text,body_html,
          from_address,to_addresses,cc_addresses,message_id,in_reply_to,
          reference_ids,imap_uid,imap_uid_validity,created_at,updated_at,
          event_id,contact_id,suggested_event_id)
       VALUES ($1,$2,$3,'in','inbox',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,now(),
               $16,$17,$18)
       ON CONFLICT DO NOTHING`,
      [
        account.tenant_id,
        id,
        account.id,
        mail.subject,
        mail.bodyText,
        mail.bodyHtml,
        mail.from,
        mail.to,
        mail.cc,
        mail.messageId,
        mail.inReplyTo,
        mail.references,
        uid,
        uidValidity.toString(),
        receivedAt,
        assigned.eventId,
        assigned.contactId,
        assigned.suggestedEventId,
      ],
    );
    imported += inserted.rowCount ?? 0;
    if (inserted.rowCount && assigned.eventId)
      await recordMailActivity(client, account.tenant_id, id);
    if (inserted.rowCount)
      for (const [position, item] of attachments.entries())
        await client.query(
          `INSERT INTO mail_inbound_attachments
             (tenant_id,message_id,id,position,filename,declared_type,size_bytes,
              state,media_type,storage_key,sha256)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [
            account.tenant_id,
            id,
            randomUUID(),
            position,
            item.filename,
            item.declaredType,
            item.sizeBytes,
            item.state,
            item.mediaType,
            item.storageKey,
            item.sha256,
          ],
        );
  }
  return imported;
}

/**
 * One pass over every enabled account with an IMAP host. Network reads happen
 * outside any transaction; the import and the cursor move together in one, and
 * the unique IMAP identity makes an overlapping pass harmless. Answers how many
 * messages were imported.
 */
export async function runMailboxSyncPass(
  pool: Pool,
  report: (failure: MailboxSyncFailure) => void,
  config: MailboxSyncConfig,
): Promise<number> {
  const createReader = config.createReader ?? imapMailboxReader;
  const now = (config.now ?? (() => new Date()))();
  const since = new Date(now.getTime() - (config.windowDays ?? 30) * 86400000);
  const { rows } = await pool.query<SyncAccountRow>(
    `SELECT a.tenant_id::text, a.id::text, a.imap_host, a.imap_port, a.username,
            a.secret_ciphertext, a.secret_nonce, a.secret_tag,
            s.uid_validity::text, s.last_uid::text
       FROM mail_accounts a
       LEFT JOIN mail_mailbox_sync s
         ON s.tenant_id=a.tenant_id AND s.account_id=a.id
      WHERE a.enabled AND a.imap_host<>''
      ORDER BY a.tenant_id, a.id`,
  );
  let imported = 0;
  for (const account of rows) {
    let secret: string;
    try {
      if (
        !config.key ||
        !account.secret_ciphertext ||
        !account.secret_nonce ||
        !account.secret_tag
      )
        throw new Error('key');
      secret = decryptTelegramToken(
        {
          ciphertext: account.secret_ciphertext,
          nonce: account.secret_nonce,
          tag: account.secret_tag,
        },
        config.key,
      );
    } catch {
      report({ type: 'encryption_unavailable' });
      await recordFailure(pool, account, 'encryption_unavailable');
      continue;
    }
    const cursor: MailboxCursor = {
      uidValidity:
        account.uid_validity === null ? null : BigInt(account.uid_validity),
      lastUid: Number(account.last_uid ?? 0),
    };
    // IMAP-04: what "erledigt" changed since the last pass, oldest first.
    const pending =
      cursor.uidValidity === null
        ? []
        : (
            await pool.query<{ id: string; uid: string; done: boolean }>(
              `SELECT id::text, imap_uid::text AS uid, edit_state='done' AS done
                 FROM mail_messages
                WHERE tenant_id=$1 AND account_id=$2 AND direction='in'
                  AND imap_uid IS NOT NULL AND imap_uid_validity=$3
                  AND (edit_state='done') <> imap_seen
                  AND imap_removed_at IS NULL
                ORDER BY imap_uid LIMIT 200`,
              [account.tenant_id, account.id, cursor.uidValidity.toString()],
            )
          ).rows;
    const seen: MailboxSeenChanges | undefined =
      cursor.uidValidity !== null && pending.length
        ? {
            uidValidity: cursor.uidValidity,
            add: pending
              .filter((row) => row.done)
              .map((row) => Number(row.uid)),
            remove: pending
              .filter((row) => !row.done)
              .map((row) => Number(row.uid)),
          }
        : undefined;
    let result: Awaited<ReturnType<MailboxReader['read']>>;
    try {
      result = await createReader({
        host: account.imap_host,
        port: account.imap_port ?? 993,
        username: account.username,
        secret,
      }).read(cursor, since, config.limit ?? 50, seen);
    } catch (error) {
      const code = classifyMailboxFailure(error);
      report({ type: code });
      await recordFailure(pool, account, code);
      continue;
    }
    const parsed = [];
    for (const message of result.messages) {
      const mail = await parseInboundMail(message.source);
      const attachments: StoredAttachment[] = [];
      for (const attachment of mail.attachments)
        attachments.push(
          await keepInboundAttachment(attachment, config.store ?? null),
        );
      parsed.push({
        uid: message.uid,
        receivedAt: message.receivedAt,
        mail,
        attachments,
      });
    }
    const sameValidity = cursor.uidValidity === result.uidValidity;
    const highest = Math.max(
      sameValidity ? cursor.lastUid : 0,
      ...result.messages.map((message) => message.uid),
    );
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      imported += await storeMessages(
        client,
        account,
        result.uidValidity,
        parsed,
        now,
      );
      // The flag we wrote is remembered; a later toggle differs again and is
      // written on the next pass.
      if (result.seenWritten)
        for (const done of [true, false])
          await client.query(
            `UPDATE mail_messages SET imap_seen=$3
              WHERE tenant_id=$1 AND id=ANY($2::uuid[])`,
            [
              account.tenant_id,
              pending.filter((row) => row.done === done).map((row) => row.id),
              done,
            ],
          );
      // MAIL-SYNC-01: a known mail no longer in INBOX was archived, moved or
      // deleted in the mail program - it is "erledigt" once. Only under the
      // same UIDVALIDITY and only for UIDs the cursor already covered; the
      // mail itself stays in the app with its event and logbook.
      if (result.present && sameValidity) {
        const removed = await client.query<{ id: string; was_open: boolean }>(
          `UPDATE mail_messages m SET imap_removed_at=$5, imap_seen=true,
                  edit_state='done'
             FROM (SELECT id, edit_state='open' AS was_open FROM mail_messages
                    WHERE tenant_id=$1 AND account_id=$2 AND direction='in'
                      AND imap_uid_validity=$3 AND imap_uid IS NOT NULL
                      AND imap_uid <= $4 AND imap_removed_at IS NULL
                      AND NOT (imap_uid = ANY($6::bigint[]))
                    FOR UPDATE) found
            WHERE m.tenant_id=$1 AND m.id=found.id
           RETURNING m.id::text AS id, found.was_open`,
          [
            account.tenant_id,
            account.id,
            result.uidValidity.toString(),
            cursor.lastUid,
            now,
            result.present,
          ],
        );
        for (const row of removed.rows)
          if (row.was_open)
            await client.query(
              `INSERT INTO audit_events (tenant_id,action,record_id)
               VALUES ($1,'mail.message_done',$2)`,
              [account.tenant_id, row.id],
            );
      }
      // The cursor only grows within one UIDVALIDITY; a reset starts over.
      await client.query(
        `INSERT INTO mail_mailbox_sync
           (tenant_id,account_id,uid_validity,last_uid,synced_at)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (tenant_id,account_id) DO UPDATE SET
           last_uid=CASE WHEN mail_mailbox_sync.uid_validity=EXCLUDED.uid_validity
                         THEN GREATEST(mail_mailbox_sync.last_uid,EXCLUDED.last_uid)
                         ELSE EXCLUDED.last_uid END,
           uid_validity=EXCLUDED.uid_validity, synced_at=EXCLUDED.synced_at,
           error_code=NULL, failed_at=NULL`,
        [
          account.tenant_id,
          account.id,
          result.uidValidity.toString(),
          highest,
          now,
        ],
      );
      await client.query('COMMIT');
    } catch {
      await client.query('ROLLBACK').catch(() => undefined);
      report({ type: 'database' });
    } finally {
      client.release();
    }
  }
  return imported;
}

// IMAP-06: "Jetzt abrufen" - the API signals this channel; the worker that
// listens runs one pass at once. The payload is ignored, so nothing a caller
// sends can steer the pass; repeated signals fold into one extra pass.
export const mailboxSyncChannel = 'ak_mailbox_sync';
export async function requestMailboxSync(pool: Pool) {
  await pool.query('SELECT pg_notify($1, $2)', [mailboxSyncChannel, '']);
}

export function startMailboxSync(
  pool: Pool,
  report: (failure: MailboxSyncFailure) => void,
  intervalMs = 60000,
  config: MailboxSyncConfig,
) {
  let pending: Promise<void> | null = null,
    again = false,
    stopped = false,
    listener: PoolClient | null = null,
    connecting: Promise<void> | null = null;
  const run = () => {
    if (pending) {
      again = true;
      return;
    }
    pending = runMailboxSyncPass(pool, report, config)
      .then(() => {})
      .catch(() => report({ type: 'database' }))
      .finally(() => {
        pending = null;
        if (again && !stopped) {
          again = false;
          run();
        }
      });
  };
  // A lost listening connection is replaced at the next tick; until then the
  // interval still reads every mailbox.
  const drop = (client: PoolClient) => {
    if (listener !== client) return;
    listener = null;
    client.release(true);
  };
  const listen = () => {
    if (stopped || listener || connecting) return;
    connecting = pool
      .connect()
      .then(async (client) => {
        client.on('error', () => drop(client));
        client.on('notification', (message) => {
          if (message.channel === mailboxSyncChannel && !stopped) run();
        });
        listener = client;
        try {
          await client.query('LISTEN ' + mailboxSyncChannel);
        } catch {
          drop(client);
        }
        if (stopped) drop(client);
      })
      .catch(() => undefined)
      .finally(() => {
        connecting = null;
      });
  };
  listen();
  run();
  const timer = setInterval(() => {
    listen();
    run();
  }, intervalMs);
  timer.unref();
  return {
    // A provider problem is shown at the mailbox, not as worker ill health.
    ready: () => true,
    stop: async () => {
      stopped = true;
      clearInterval(timer);
      await connecting;
      if (listener) drop(listener);
      await pending;
    },
  };
}

export type MailboxStatus = {
  accountId: string;
  syncedAt: string | null;
  errorCode: MailboxFailureCode | null;
  failedAt: string | null;
};
export async function mailboxStatuses(
  pool: Pool,
  tenantId: string,
): Promise<MailboxStatus[]> {
  const { rows } = await pool.query<{
    account_id: string;
    synced_at: string | null;
    error_code: MailboxFailureCode | null;
    failed_at: string | null;
  }>(
    `SELECT account_id::text,
            to_char(synced_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS synced_at,
            error_code,
            to_char(failed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS failed_at
       FROM mail_mailbox_sync WHERE tenant_id=$1 ORDER BY account_id`,
    [tenantId],
  );
  return rows.map((row) => ({
    accountId: row.account_id,
    syncedAt: row.synced_at,
    errorCode: row.error_code,
    failedAt: row.failed_at,
  }));
}
