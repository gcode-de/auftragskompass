import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { sql } from 'drizzle-orm';
import { database, type Connection } from './database.js';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { appendAudit } from './audit.js';
import { encryptTelegramToken, decryptTelegramToken } from './telegram.js';
import { readDocumentPdf } from './document-artifacts.js';
import { mailboxStatuses, requestMailboxSync } from './mail-inbox.js';
import { companyDetails } from './company.js';
import { eventRepository } from './events.js';
import {
  PortalBookingError,
  activePortalToken,
  isInformal,
  offerPortalConfirmation,
  portalBookingKinds,
} from './portal-booking.js';
import { portalExpiry, portalUrl } from './portal.js';
import {
  contentDispositionHeader,
  libraryMediaTypes,
  type LibraryMediaType,
} from './library-files.js';
import {
  inquiryEmailKeyPrefix,
  renderQueuedInquiryEmail,
} from './inquiry-email-content.js';
import {
  assertMailPlaceholders,
  mailHtmlValue,
  mailBodyTextFromHtml,
  escapeMailHtmlText,
  companyPlaceholderValues,
  companyPlaceholders,
  mailPlaceholderValues,
  resolveMailPlaceholders,
  resolveMailSubject,
  sanitizeMailHtml,
  type MailPlaceholder,
  type MailValueSources,
} from './mail-content.js';
import type { StorageAdapter } from './storage.js';
import {
  salutationSettingsOf,
  type AddressForm,
  type ContactSalutation,
} from './salutation.js';
import type {
  MailSendAttachment,
  MailSendContent,
  MailSendEnvelope,
  MailSendFailureCode,
  MailSendResult,
  MailSender,
  MailSenderAccount,
  MailSmtpSecurity,
} from './mail-sender.js';

// MAIL-021-A: the durable mail core. Rows and the outbox live in reviewed SQL
// (0067) like the payment and file tables; there is no ORM mirror for them.
// MAIL-021-B adds the one external effect: a claimed job is handed to a
// MailSender adapter (`mail-sender.ts`), and the pass records exactly what came
// back - sent, definitively failed, or unclear. Without an adapter nothing
// leaves the machine and a job ends as `failed`/`provider_missing`.
export type MailDirection = 'in' | 'out';
export type MailFolder = 'inbox' | 'drafts' | 'sent' | 'trash';
/** EM-04: the editorial state, independent of folder and delivery. */
export type MailEditState = 'open' | 'done';
export type MailSendState =
  'none' | 'scheduled' | 'sending' | 'sent' | 'failed' | 'uncertain';
export type MailOutboxState =
  'pending' | 'sending' | 'sent' | 'failed' | 'uncertain' | 'cancelled';
export const mailDirections = ['in', 'out'] as const;
export const mailFolders = ['inbox', 'drafts', 'sent', 'trash'] as const;
export const mailEditStates = ['open', 'done'] as const;
export const mailSendStates = [
  'none',
  'scheduled',
  'sending',
  'sent',
  'failed',
  'uncertain',
] as const;
export const mailOutboxStates = [
  'pending',
  'sending',
  'sent',
  'failed',
  'uncertain',
  'cancelled',
] as const;

export type MailErrorReason =
  | 'not_found'
  | 'invalid_account'
  | 'invalid_sender'
  | 'invalid_security'
  | 'invalid_direction'
  | 'invalid_folder'
  | 'invalid_subject'
  | 'invalid_body'
  | 'invalid_recipients'
  | 'invalid_link'
  | 'invalid_port'
  | 'already_exists'
  | 'secret_required'
  | 'encryption_unavailable'
  | 'not_sendable'
  | 'not_retryable'
  | 'not_final'
  | 'attachment_unavailable'
  | 'forward_unavailable'
  | 'invalid_content'
  // MAIL-EVENT-02: a free mail has no document, so a placeholder only a
  // document (or a missing contact/event value) can fill is refused.
  | 'missing_placeholder'
  // PORTAL-09: "online bestätigen" needs a public gateway, an event and an
  // offer, order confirmation or invoice nobody has confirmed yet.
  | 'portal_unavailable'
  | 'not_confirmable'
  | 'already_confirmed'
  // QW5: a planned send time that is not a future time within a year.
  | 'invalid_send_at'
  // QW5: only a planned order that no worker has picked up can be withdrawn.
  | 'not_scheduled'
  | 'contact_required'
  | 'idempotency_conflict';
/** QW5: a planned send time is a future instant at most a year ahead. */
export function sendAtOf(
  value: string | null | undefined,
  now = new Date(),
): string | null {
  if (value === undefined || value === null) return null;
  const at = Date.parse(value);
  if (
    !Number.isFinite(at) ||
    at <= now.getTime() ||
    at > now.getTime() + 366 * 86400000
  )
    throw new MailError('invalid_send_at');
  return new Date(at).toISOString();
}
export class MailError extends Error {
  constructor(readonly reason: MailErrorReason) {
    super('Mail rejected');
  }
}

// The outbox moves forward only. `sending` may end in `sent`, `failed` or
// `uncertain`; `failed` may be retried; `sent` and `uncertain` are terminal
// (BKP021: an unclear provider outcome is never re-sent automatically).
const outboxTransitions: Record<MailOutboxState, readonly MailOutboxState[]> = {
  pending: ['sending', 'cancelled'],
  sending: ['sent', 'failed', 'uncertain'],
  failed: ['sending', 'cancelled'],
  sent: [],
  uncertain: [],
  cancelled: [],
};
export function canTransitionMailOutbox(
  from: MailOutboxState,
  to: MailOutboxState,
): boolean {
  return outboxTransitions[from].includes(to);
}
// Same spacing as the Telegram queue: 15s doubling, six hour ceiling.
export function mailOutboxRetryDelaySeconds(attempts: number): number {
  const bounded = Math.max(0, Math.min(Math.trunc(attempts), 20));
  return Math.min(21600, 15 * 2 ** bounded);
}

export type { MailSmtpSecurity } from './mail-sender.js';
export const mailSmtpSecurities = ['starttls', 'implicit', 'none'] as const;
export type MailAccountInput = {
  name: string;
  provider?: string;
  imapHost?: string;
  imapPort?: number | null;
  smtpHost?: string;
  smtpPort?: number | null;
  /** Display name of the sender identity; kept out of the envelope address. */
  fromName?: string;
  /** Sender address; a message without its own falls back to this one. */
  fromAddress?: string;
  /** Transport encryption; `none` is only valid without a username. */
  smtpSecurity?: MailSmtpSecurity;
  username?: string;
  /** IMAP-01: a blind copy of every mail sent from this account. */
  bccAddress?: string;
  /** IMAP-01: where customer replies go when it differs from the sender. */
  replyToAddress?: string;
  /** IMAP-01: a note for the operator only, never sent. */
  description?: string;
  /** Sealed with the existing AES-256-GCM envelope; never stored as text.
   *  Absent or empty keeps an existing secret untouched. */
  secret?: string;
  enabled?: boolean;
};
export type MailAccountRow = {
  id: string;
  name: string;
  provider: string;
  imapHost: string;
  imapPort: number | null;
  smtpHost: string;
  smtpPort: number | null;
  fromName: string;
  fromAddress: string;
  smtpSecurity: MailSmtpSecurity;
  username: string;
  bccAddress: string;
  replyToAddress: string;
  description: string;
  enabled: boolean;
  /** Never the secret itself: only whether one is sealed for this account. */
  hasSecret: boolean;
};
// Addresses are a documented text form: comma-separated, trimmed, each one
// validated before a row exists. Empty means "no recipient yet" (a draft).
export type MailMessageInput = {
  accountId: string;
  direction: MailDirection;
  folder: MailFolder;
  subject: string;
  bodyText: string;
  bodyHtml?: string | null;
  from?: string;
  to?: string;
  cc?: string;
  bcc?: string;
  messageId?: string | null;
  imapUid?: number | null;
  threadKey?: string | null;
  contactId?: string | null;
  eventId?: string | null;
};
// MAIL-EVENT-01: a free mail composed at the event - no document, no
// attachments, no placeholders. The request id plays the same idempotency
// role as for the document send.
export type MailComposeInput = {
  requestId: string;
  to: string;
  subject?: string | null;
  bodyHtml?: string | null;
  contactId?: string | null;
  eventId?: string | null;
  accountId?: string | null;
  // MAIL-FWD-01: switches only - every forwarded address is resolved on the
  // server from the stored setting and this tenant's own users.
  forwardAccounting?: boolean;
  forwardUserIds?: readonly string[];
  // MAIL-EVENT-02: the same attachment sources as the document mail.
  documentIds?: readonly string[];
  fileIds?: readonly string[];
  // MAIL-SIG-01b: the chosen signature; absent or null sends none.
  signatureId?: string | null;
  // QW5: send later - an ISO instant; absent or null sends at once.
  sendAt?: string | null;
  // MAIL-REPLY-01: the incoming mail this one answers. Its headers thread the
  // reply; its account, contact and event apply unless given explicitly.
  replyToMessageId?: string | null;
};
export type MailOutboxRow = {
  id: string;
  messageId: string;
  idempotencyKey: string;
  state: MailOutboxState;
  attempts: number;
  nextAttemptAt: string;
  lastErrorCode: string | null;
  createdAt: string;
  sentAt: string | null;
};
export type MailMessageSummary = {
  id: string;
  accountId: string;
  direction: MailDirection;
  folder: MailFolder;
  editState: MailEditState;
  sendState: MailSendState;
  subject: string;
  from: string;
  to: string;
  contactId: string | null;
  eventId: string | null;
  threadKey: string | null;
  createdAt: string;
  sentAt: string | null;
  // MAIL-STATUS-01: the error code of the latest send order, null otherwise.
  sendErrorCode: string | null;
  // QW5: when a planned order will be sent; null once it is due or sent.
  scheduledFor: string | null;
  // IMAP-03a: the next open event of a known sender with several; never an
  // assignment until the operator confirms it.
  suggestedEventId: string | null;
  suggestedEventName: string | null;
  // MAIL-UI-01: what the list row shows beside sender and subject.
  contactName: string | null;
  eventName: string | null;
  eventDate: string | null;
  hasAttachments: boolean;
  /** MAIL-SYNC-01: no longer in the IMAP INBOX (archived in the mail program). */
  removedFromInbox: boolean;
  /** DESIGN-111: the first words of the text, only where the list asks. */
  preview?: string;
};
type MailDraftEdit = {
  to: string;
  subject: string;
  bodyHtml: string;
  revision: string;
  documentIds?: readonly string[];
  fileIds?: readonly string[];
};
type MailDraftReceipt = { messageId: string };

export type MailMessageDetail = MailMessageSummary & {
  revision: string;
  bodyText: string;
  bodyHtml: string | null;
  cc: string;
  bcc: string;
  messageId: string | null;
  imapUid: number | null;
  outbox: MailOutboxRow | null;
  // IMAP-05: what came with an incoming mail; bytes only through the route.
  inboundAttachments: MailInboundAttachment[];
  outgoingAttachments: { kind: 'doc' | 'file'; id: string; filename: string }[];
};
export type MailInboundAttachment = {
  id: string;
  filename: string;
  sizeBytes: number;
  state: 'available' | 'blocked_type' | 'blocked_size' | 'unavailable';
  mediaType: string | null;
};
export type ClaimedMailOutboxJob = {
  tenantId: string;
  id: string;
  messageId: string;
  attempts: number;
};
/**
 * MAIL-DOC-01: the reference of an attachment, never its bytes. `pdfHash` names
 * the frozen artefact of the finalized document; the worker reads it again from
 * the same store the PDF route uses.
 */
export type MailAttachmentSummary = {
  documentId: string;
  filename: string;
  mediaType: 'application/pdf';
  sizeBytes: number;
};
export type MailDocumentSendInput = {
  documentId: string;
  /** Client-generated once per gesture: same id, same order. */
  requestId: string;
  to: string;
  /** MAIL-TPL-01c: plain-text subject with placeholders; empty keeps the
   *  automatic document subject. Values resolve to one line, never a header. */
  subject?: string | null;
  /** Legacy plain cover text; resolved like `bodyHtml`, never HTML. */
  bodyText?: string | null;
  /** MAIL-EDITOR-01: formatted cover text with the documented placeholders. */
  bodyHtml?: string | null;
  /** MAIL-TPL-01d: chosen library files; an unavailable file refuses the
   *  whole order and is never silently dropped. */
  fileIds?: string[];
  /** ATTACH-01a: whether the chosen document itself travels; default true.
   *  Removing it is an explicit decision, never a silent drop. */
  attachDocument?: boolean;
  /** ATTACH-01a: other final documents of the event to carry along. An
   *  unavailable one refuses the whole order like every other attachment. */
  documentIds?: string[];
  accountId?: string | null;
  // MAIL-FWD-01: switches only - every forwarded address is resolved on the
  // server from the stored setting and this tenant's own users.
  forwardAccounting?: boolean;
  forwardUserIds?: readonly string[];
  /** MAIL-SIG-01b: the chosen signature; absent or null sends none. */
  signatureId?: string | null;
  /** QW5: send later - an ISO instant; absent or null sends at once. */
  sendAt?: string | null;
  /** PORTAL-09: the customer confirms this document online; the mail names
   *  the link, which is created when the event has none. */
  confirmOnline?: boolean;
};
// MAIL-EDITOR-01: the read-only twin of a document send. It runs the very
// same checks and content assembly and stores nothing.
export type MailDocumentPreviewInput = {
  documentId: string;
  subject?: string | null;
  bodyText?: string | null;
  bodyHtml?: string | null;
  signatureId?: string | null;
  /** PORTAL-09: shows where the customer link will stand. */
  confirmOnline?: boolean;
};
export type MailDocumentPreview = {
  subject: string;
  bodyHtml: string | null;
  bodyText: string;
  /** Names of known placeholders without a value; they stay visible. */
  missing: string[];
};
// MAIL-TPL-01d: one carried library file, referenced by its frozen storage
// key - the bytes are never copied into the database.
export type MailFileAttachmentSummary = {
  libraryFileId: string;
  filename: string;
  mediaType: string;
  sizeBytes: number;
};
export type MailDocumentSendResult = {
  job: MailOutboxRow;
  messageId: string;
  /** ATTACH-01a: null when the chosen document does not travel. */
  attachment: MailAttachmentSummary | null;
  files: MailFileAttachmentSummary[];
  created: boolean;
};
/** The storage limit is the same one an artefact may have on disk. */
export const maxMailAttachmentBytes = 10 * 1024 * 1024;
export type MailOutboxConfig = {
  /** Builds one adapter per account; absent means no provider is configured. */
  createSender?: (account: MailSenderAccount) => MailSender;
  /** Key for the sealed account secret, same envelope as the Telegram token. */
  key?: Uint8Array | null;
  /** MAIL-DOC-01: content-addressed store the attachment bytes come from. */
  store?: StorageAdapter | null;
  /** Admin origin for the website-inquiry notification links. */
  noticeOrigin?: string;
};
/** MAIL-EDITOR-01: the repository may resolve {{documentLink}}. */
export type MailRepositoryOptions = {
  store?: StorageAdapter | null;
  /** Admin origin; empty leaves {{documentLink}} without a value. */
  origin?: string;
  /** PORTAL-09: the public gateway; empty leaves {{portalLink}} without one. */
  gatewayOrigin?: string;
};
export type MailOutboxFailure =
  | { type: 'database'; stage: 'claim' | 'finalize' }
  | { type: 'provider_missing' }
  | { type: 'encryption_unavailable' }
  | { type: 'failed'; code: MailSendFailureCode }
  | { type: 'uncertain' };

type ReviewedSql = {
  execute: (query: ReturnType<typeof sql>) => Promise<unknown>;
};
function reviewed(connection: Connection): ReviewedSql {
  return database(connection) as unknown as ReviewedSql;
}

function hasControlCharacters(value: string) {
  return [...value].some((character) => {
    const code = character.codePointAt(0)!;
    return code < 0x20 || (code >= 0x7f && code <= 0x9f);
  });
}
function plainText(
  value: unknown,
  max: number,
  reason: MailErrorReason,
): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new MailError(reason);
  const trimmed = value.trim();
  if (trimmed.length > max || hasControlCharacters(trimmed))
    throw new MailError(reason);
  return trimmed;
}
// Bodies may contain line breaks and tabs, nothing else below space.
function bodyText(
  value: unknown,
  max: number,
  reason: MailErrorReason,
): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new MailError(reason);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new MailError(reason);
  for (const character of trimmed) {
    const code = character.codePointAt(0)!;
    if (code === 0x09 || code === 0x0a || code === 0x0d) continue;
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f))
      throw new MailError(reason);
  }
  return trimmed;
}
// MAIL-EDITOR-01: formatted body content. Markup is allowed here - the
// sanitizer decides what survives - only the size is bounded.
function htmlBody(
  value: unknown,
  max: number,
  reason: MailErrorReason,
): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new MailError(reason);
  if (value.length > max) throw new MailError(reason);
  return value.trim();
}
const addressPattern = /^[^\s@,<>"'\\]+@[^\s@,<>"'\\]+\.[^\s@,<>"'\\]+$/;
// Shared by the mail core and the notification settings: one address form.
export function mailAddressList(
  value: unknown,
  reason: MailErrorReason = 'invalid_recipients',
): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new MailError(reason);
  const trimmed = value.trim();
  if (!trimmed) return '';
  const parts = trimmed.split(',').map((part) => part.trim());
  if (parts.length > 50) throw new MailError(reason);
  for (const part of parts)
    if (
      !part ||
      part.length > 254 ||
      hasControlCharacters(part) ||
      !addressPattern.test(part)
    )
      throw new MailError(reason);
  return parts.join(', ');
}
function portOf(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 65535
  )
    throw new MailError('invalid_port');
  return value;
}
// MAIL-FWD-01: the cc list for an outgoing mail - the stored accounting
// address when its switch is on (an unconfigured switch refuses), and the
// e-mail addresses of the named app users of this tenant (an unknown id
// refuses). A requested forwarding that cannot be fulfilled never becomes
// a silently dropped copy.
export async function resolveForwardCc(
  connection: Connection,
  tenantId: string,
  forward: {
    accounting?: boolean | undefined;
    userIds?: readonly string[] | undefined;
  },
): Promise<string> {
  return database(connection).transaction(async (tx) => {
    const cc: string[] = [];
    if (forward.accounting) {
      const { rows } = await tx.execute<{ accounting_recipient: string }>(
        sql`SELECT accounting_recipient FROM mail_forward_settings
             WHERE tenant_id = ${tenantId}`,
      );
      const configured = (rows[0]?.accounting_recipient ?? '').trim();
      if (!configured) throw new MailError('forward_unavailable');
      cc.push(...mailAddressList(configured).split(','));
    }
    const userIds = [...new Set(forward.userIds ?? [])];
    if (userIds.length > 5) throw new MailError('forward_unavailable');
    if (userIds.length) {
      const uuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
      if (!userIds.every((id) => uuid.test(id)))
        throw new MailError('invalid_link');
      // The ids come from the access list (`/api/v1/access`): they are
      // allowed-account ids, not user ids. Resolving against the wrong id
      // space refused every forwarded mail with `invalid_link`.
      const { rows } = await tx.execute<{ email: string }>(
        sql`SELECT email FROM allowed_accounts
             WHERE tenant_id = ${tenantId}
               AND id IN (${sql.join(
                 userIds.map((id) => sql`${id}::uuid`),
                 sql`, `,
               )})`,
      );
      // Every requested user must exist in this tenant - a half-fulfilled
      // forwarding would be a silent drop.
      if (rows.length !== userIds.length) throw new MailError('invalid_link');
      for (const row of rows) cc.push(...mailAddressList(row.email).split(','));
    }
    return [...new Set(cc.filter(Boolean))].join(',');
  });
}

// TASKS-05: the daily task summary orders its mail under this key, one per
// tenant-local day. Like the inquiry notification it is reserved for the system.
export const taskDigestKeyPrefix = 'task-digest:';

function idempotencyKeyOf(value: unknown): string {
  if (typeof value !== 'string') throw new MailError('idempotency_conflict');
  const trimmed = value.trim();
  if (
    !trimmed ||
    trimmed.length > 200 ||
    trimmed.startsWith(inquiryEmailKeyPrefix) ||
    trimmed.startsWith(taskDigestKeyPrefix)
  )
    throw new MailError('idempotency_conflict');
  return trimmed;
}
// One optional address of an account: empty, or exactly one valid address.
function singleAddress(
  value: string | undefined,
  code: 'invalid_sender' | 'invalid_account',
): string {
  const address = (value ?? '').trim();
  if (
    address &&
    (address.length > 254 ||
      hasControlCharacters(address) ||
      !addressPattern.test(address))
  )
    throw new MailError(code);
  return address;
}
// One validation path for creating and changing an account. The sender name
// goes into a mail header, so angle brackets, quotes and backslashes would let
// it break out of the display form; they are refused here, never escaped later.
function accountFields(input: MailAccountInput) {
  const name = plainText(input.name, 200, 'invalid_account');
  if (!name) throw new MailError('invalid_account');
  const fromName = plainText(input.fromName, 200, 'invalid_sender');
  if (/[<>"\\]/.test(fromName)) throw new MailError('invalid_sender');
  const fromAddress = singleAddress(input.fromAddress, 'invalid_sender');
  const smtpSecurity = input.smtpSecurity ?? 'starttls';
  if (!(mailSmtpSecurities as readonly string[]).includes(smtpSecurity))
    throw new MailError('invalid_security');
  const username = plainText(input.username, 255, 'invalid_account');
  // MAIL-021-B2: a password never travels without TLS; 'none' is the local
  // relay case and must not carry a username into a clear-text AUTH.
  if (smtpSecurity === 'none' && username)
    throw new MailError('invalid_security');
  return {
    name,
    bccAddress: singleAddress(input.bccAddress, 'invalid_account'),
    replyToAddress: singleAddress(input.replyToAddress, 'invalid_account'),
    description: plainText(input.description, 200, 'invalid_account'),
    provider: plainText(input.provider, 100, 'invalid_account'),
    imapHost: plainText(input.imapHost, 255, 'invalid_account'),
    imapPort: portOf(input.imapPort),
    smtpHost: plainText(input.smtpHost, 255, 'invalid_account'),
    smtpPort: portOf(input.smtpPort),
    fromName,
    fromAddress,
    smtpSecurity,
    username,
    enabled: input.enabled ?? true,
  };
}
// The stored file name is ours: one fixed prefix, the document number reduced to
// characters that cannot break a MIME header, one extension. No operator input
// ever becomes a name or a path here.
function attachmentFileName(number: string): string {
  const base = `Dokument-${number}`.replace(/[^A-Za-z0-9._-]/g, '_');
  return base.slice(0, 120) + '.pdf';
}
// MAIL-TPL-01d: the same rule for library files - the display name never
// becomes a path or a MIME header as typed, only safe characters survive and
// the derived extension is always present.
const fileExtensions: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'application/zip': 'zip',
};
function libraryFileName(displayName: string, mediaType: string): string {
  const extension = fileExtensions[mediaType] ?? 'bin';
  const base =
    displayName.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '') || 'Datei';
  const named = base.toLowerCase().endsWith('.' + extension)
    ? base
    : base + '.' + extension;
  return named.slice(0, 121);
}

// PORTAL-09: the sentence with the customer link. It goes where the text says
// {{portalLink}}, else before the closing, else to the end.
type ConfirmLink = { link: string; informal: boolean; kind: string };
const confirmNouns: Record<string, string> = {
  offer: 'das Angebot',
  order_confirmation: 'die Auftragsbestätigung',
  invoice: 'die Rechnung',
};
const confirmSentence = (number: string, { informal, kind }: ConfirmLink) =>
  `Hier ${informal ? 'kannst du' : 'können Sie'} ${confirmNouns[kind]} ${number} ansehen und direkt online bestellen:`;
function withConfirmLink(html: string, number: string, confirm: ConfirmLink) {
  if (/{{\s*portalLink\s*}}/.test(html)) return html;
  const paragraph = `<p>${escapeMailHtmlText(confirmSentence(number, confirm))}<br><a href="{{portalLink}}">{{portalLink}}</a></p>`,
    closing = html.search(/<p[^>]*>(?:(?!<\/p>)[\s\S])*{{\s*closing\s*}}/);
  return closing < 0
    ? html + paragraph
    : html.slice(0, closing) + paragraph + html.slice(closing);
}

// MAIL-SORT-01: customer mail - from a known contact, at an event, with an
// event suggestion, or answering one of our own mails. Everything else
// (newsletters, system mail, unknown senders) is "Sonstige".
const customerMail = sql`(m.contact_id IS NOT NULL OR m.event_id IS NOT NULL
  OR m.suggested_event_id IS NOT NULL
  OR (m.in_reply_to IS NOT NULL AND EXISTS (
    SELECT 1 FROM mail_messages own
     WHERE own.tenant_id=m.tenant_id AND own.direction='out'
       AND own.message_id=m.in_reply_to)))`;

export const mailFolderCounts = [
  'open',
  'unassigned',
  'other',
  'planned',
  'failed',
] as const;
export type MailFolderCount = (typeof mailFolderCounts)[number];

// MAIL-SYNC-01: sending a reply finishes the customer mail it answers.
async function finishAnswered(
  tx: Connection,
  tenantId: string,
  actorId: string,
  inReplyTo: string | null,
) {
  if (!inReplyTo) return;
  const finished = (await reviewed(tx).execute(sql`
    UPDATE mail_messages SET edit_state='done', updated_at=now()
     WHERE tenant_id=${tenantId} AND direction='in'
       AND message_id=${inReplyTo} AND edit_state='open'
    RETURNING id::text AS id`)) as { rows: { id: string }[] };
  for (const row of finished.rows)
    await reviewed(tx).execute(sql`
      INSERT INTO audit_events (tenant_id,actor_id,action,record_id)
      VALUES (${tenantId},${actorId}::uuid,'mail.message_done',${row.id}::uuid)`);
}

const messageColumns = sql`m.id::text AS id, m.account_id::text AS account_id,
  m.direction, m.folder, m.edit_state, m.send_state, m.subject,
  m.body_text, m.body_html, m.from_address, m.to_addresses,
  extract(epoch from m.updated_at)::text AS revision,
  m.cc_addresses, m.bcc_addresses, m.message_id, m.imap_uid::text AS imap_uid,
  m.thread_key, m.contact_id::text AS contact_id, m.event_id::text AS event_id,
  m.suggested_event_id::text AS suggested_event_id,
  (SELECT e.name FROM events e WHERE e.tenant_id=m.tenant_id
      AND e.id=m.suggested_event_id) AS suggested_event_name,
  (SELECT c.name FROM contacts c WHERE c.tenant_id=m.tenant_id
      AND c.id=m.contact_id) AS contact_name,
  (SELECT e.name FROM events e WHERE e.tenant_id=m.tenant_id
      AND e.id=m.event_id) AS event_name,
  (SELECT e.event_date::text FROM events e WHERE e.tenant_id=m.tenant_id
      AND e.id=m.event_id) AS event_date,
  (EXISTS (SELECT 1 FROM mail_inbound_attachments a
            WHERE a.tenant_id=m.tenant_id AND a.message_id=m.id)
   OR EXISTS (SELECT 1 FROM mail_attachments a
            WHERE a.tenant_id=m.tenant_id AND a.message_id=m.id)
   OR EXISTS (SELECT 1 FROM mail_file_attachments a
            WHERE a.tenant_id=m.tenant_id AND a.message_id=m.id)) AS has_attachments,
  to_char(m.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at,
  to_char(m.sent_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS sent_at,
  m.imap_removed_at IS NOT NULL AS removed_from_inbox`;
const outboxColumns = sql`o.id::text AS id, o.message_id::text AS message_id,
  o.idempotency_key, o.state, o.attempts,
  to_char(o.next_attempt_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS next_attempt_at,
  o.last_error_code,
  to_char(o.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at,
  to_char(o.sent_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS sent_at`;
const accountColumns = sql`a.id::text AS id, a.name, a.provider,
  a.imap_host, a.imap_port, a.smtp_host, a.smtp_port,
  a.from_name, a.from_address, a.smtp_security, a.username, a.enabled,
  a.bcc_address, a.reply_to_address, a.description,
  (a.secret_ciphertext IS NOT NULL) AS has_secret`;
type AccountQueryRow = {
  id: string;
  name: string;
  provider: string;
  imap_host: string;
  imap_port: number | null;
  smtp_host: string;
  smtp_port: number | null;
  from_name: string;
  from_address: string;
  smtp_security: MailSmtpSecurity;
  username: string;
  enabled: boolean;
  bcc_address: string;
  reply_to_address: string;
  description: string;
  has_secret: boolean;
};
function toAccount(row: AccountQueryRow): MailAccountRow {
  return {
    id: row.id,
    name: row.name,
    provider: row.provider,
    imapHost: row.imap_host,
    imapPort: row.imap_port,
    smtpHost: row.smtp_host,
    smtpPort: row.smtp_port,
    fromName: row.from_name,
    fromAddress: row.from_address,
    smtpSecurity: row.smtp_security,
    username: row.username,
    bccAddress: row.bcc_address,
    replyToAddress: row.reply_to_address,
    description: row.description,
    enabled: row.enabled,
    hasSecret: row.has_secret,
  };
}

type MessageQueryRow = {
  preview?: string;
  revision: string;
  id: string;
  account_id: string;
  direction: MailDirection;
  folder: MailFolder;
  edit_state: MailEditState;
  send_state: MailSendState;
  subject: string;
  body_text: string;
  body_html: string | null;
  from_address: string;
  to_addresses: string;
  cc_addresses: string;
  bcc_addresses: string;
  message_id: string | null;
  imap_uid: string | null;
  thread_key: string | null;
  contact_id: string | null;
  event_id: string | null;
  suggested_event_id: string | null;
  suggested_event_name: string | null;
  contact_name?: string | null;
  event_name?: string | null;
  event_date?: string | null;
  has_attachments?: boolean;
  removed_from_inbox?: boolean;
  created_at: string;
  sent_at: string | null;
  send_error_code?: string | null;
  scheduled_for?: string | null;
};
type OutboxQueryRow = {
  id: string;
  message_id: string;
  idempotency_key: string;
  state: MailOutboxState;
  attempts: number;
  next_attempt_at: string;
  last_error_code: string | null;
  created_at: string;
  sent_at: string | null;
};
function toSummary(row: MessageQueryRow): MailMessageSummary {
  return {
    id: row.id,
    accountId: row.account_id,
    direction: row.direction,
    folder: row.folder,
    editState: row.edit_state,
    sendState: row.send_state,
    subject: row.subject,
    from: row.from_address,
    to: row.to_addresses,
    contactId: row.contact_id,
    eventId: row.event_id,
    threadKey: row.thread_key,
    createdAt: new Date(row.created_at).toISOString(),
    sentAt: row.sent_at ? new Date(row.sent_at).toISOString() : null,
    sendErrorCode: row.send_error_code ?? null,
    scheduledFor: row.scheduled_for
      ? new Date(row.scheduled_for).toISOString()
      : null,
    suggestedEventId: row.suggested_event_id,
    suggestedEventName: row.suggested_event_name,
    contactName: row.contact_name ?? null,
    eventName: row.event_name ?? null,
    eventDate: row.event_date ?? null,
    hasAttachments: row.has_attachments === true,
    removedFromInbox: row.removed_from_inbox === true,
    ...(row.preview === undefined ? {} : { preview: row.preview }),
  };
}
function toDetail(
  row: MessageQueryRow,
  outbox: MailOutboxRow | null,
  inboundAttachments: MailInboundAttachment[] = [],
): MailMessageDetail {
  return {
    ...toSummary(row),
    sendErrorCode: outbox?.lastErrorCode ?? null,
    scheduledFor:
      outbox?.state === 'pending' &&
      Date.parse(outbox.nextAttemptAt) > Date.now()
        ? outbox.nextAttemptAt
        : null,
    revision: row.revision,
    bodyText: row.body_text,
    bodyHtml: row.body_html,
    cc: row.cc_addresses,
    bcc: row.bcc_addresses,
    messageId: row.message_id,
    imapUid: row.imap_uid === null ? null : Number(row.imap_uid),
    outbox,
    inboundAttachments,
    outgoingAttachments: [],
  };
}
function toOutbox(row: OutboxQueryRow): MailOutboxRow {
  return {
    id: row.id,
    messageId: row.message_id,
    idempotencyKey: row.idempotency_key,
    state: row.state,
    attempts: row.attempts,
    nextAttemptAt: new Date(row.next_attempt_at).toISOString(),
    lastErrorCode: row.last_error_code,
    createdAt: new Date(row.created_at).toISOString(),
    sentAt: row.sent_at ? new Date(row.sent_at).toISOString() : null,
  };
}

/** MAIL-EVENT-02: what a mail's placeholders may name; also PORTAL-04b. */
export async function loadMailValueSources(
  connection: Connection,
  tenantId: string,
  origin: string,
  document: {
    // MAIL-EVENT-02: null for a free mail - no total, no document link.
    id: string | null;
    grossMinor: number;
    contactId: string | null;
    eventId: string | null;
  },
): Promise<MailValueSources> {
  let contact: MailValueSources['contact'] = null;
  if (document.contactId) {
    const result = (await reviewed(connection).execute(sql`
      SELECT name, first_name, salutation, address_form, greeting,
             CASE WHEN kind = 'company' THEN contact_person ELSE name END AS personal_name
        FROM contacts
       WHERE tenant_id=${tenantId} AND id=${document.contactId}::uuid`)) as {
      rows: {
        name: string;
        first_name: string;
        personal_name: string;
        salutation: ContactSalutation;
        address_form: AddressForm;
        greeting: string;
      }[];
    };
    const row = result.rows[0];
    if (row)
      contact = {
        name: row.name,
        firstName: row.first_name,
        personalName: row.personal_name,
        salutation: row.salutation,
        addressForm: row.address_form,
        greeting: row.greeting,
      };
  }
  let event: MailValueSources['event'] = null;
  if (document.eventId) {
    const result = (await reviewed(connection).execute(sql`
      SELECT name, event_date::text AS event_date, venue, venue_override,
             location_id::text AS location_id,
             event_type_id::text AS event_type_id,
             package_id::text AS package_id
        FROM events
       WHERE tenant_id=${tenantId} AND id=${document.eventId}::uuid`)) as {
      rows: {
        name: string;
        event_date: string | null;
        venue: string | null;
        venue_override: boolean;
        location_id: string | null;
        event_type_id: string | null;
        package_id: string | null;
      }[];
    };
    const row = result.rows[0];
    if (row) {
      let locationName: string | null = null;
      if (row.location_id) {
        const location = (await reviewed(connection).execute(sql`
          SELECT name FROM locations
           WHERE tenant_id=${tenantId} AND id=${row.location_id}::uuid`)) as {
          rows: { name: string }[];
        };
        locationName = location.rows[0]?.name ?? null;
      }
      let eventTypeName: string | null = null,
        packageName: string | null = null;
      const kindIds = [row.event_type_id, row.package_id].filter(
        (value): value is string => Boolean(value),
      );
      if (kindIds.length) {
        // An explicit IN list, never an array parameter: drizzle's raw
        // parameter serialisation cannot feed `::uuid[]` (it answers
        // "cannot coerce" and used to 500 every real event with a type or
        // package - the root of the long-unclear send refusals).
        const names = (await reviewed(connection).execute(sql`
          SELECT id::text AS id, name FROM master_data
           WHERE tenant_id=${tenantId}
             AND id IN (${sql.join(
               kindIds.map((id) => sql`${id}::uuid`),
               sql`, `,
             )})`)) as {
          rows: { id: string; name: string }[];
        };
        const byId = new Map(names.rows.map((entry) => [entry.id, entry.name]));
        eventTypeName = row.event_type_id
          ? (byId.get(row.event_type_id) ?? null)
          : null;
        packageName = row.package_id
          ? (byId.get(row.package_id) ?? null)
          : null;
      }
      event = {
        name: row.name,
        eventDate: row.event_date,
        venue: row.venue,
        venueOverride: row.venue_override,
        locationName,
        eventTypeName,
        packageName,
      };
    }
  }
  const tenant = (await reviewed(connection).execute(sql`
    SELECT timezone FROM tenants WHERE id=${tenantId}`)) as {
    rows: { timezone: string }[];
  };
  return {
    origin,
    document: document.id
      ? { id: document.id, grossMinor: document.grossMinor }
      : null,
    contact,
    event,
    timezone: tenant.rows[0]?.timezone ?? 'UTC',
    company: await companyDetails(connection, tenantId),
    salutation: await salutationSettingsOf(reviewed(connection), tenantId),
  };
}

export function mailRepository(
  pool: Pool,
  tenantId: string,
  encryptionKey: Uint8Array | null,
  options: MailRepositoryOptions = {},
) {
  const db = database(pool),
    store = options.store ?? null,
    origin = options.origin ?? '',
    gatewayOrigin = options.gatewayOrigin ?? '';

  // Reads are tenant-bound by this closure; routes add the membership check.
  async function requireMember(actorId: string) {
    await db.transaction((tx) => requireAdministrator(tx, tenantId, actorId));
  }

  async function outboxOf(
    connection: Connection,
    messageId: string,
  ): Promise<MailOutboxRow | null> {
    const result = (await reviewed(connection).execute(sql`
      SELECT ${outboxColumns} FROM mail_outbox o
       WHERE o.tenant_id=${tenantId} AND o.message_id=${messageId}::uuid
       ORDER BY o.created_at DESC, o.id DESC LIMIT 1`)) as {
      rows: OutboxQueryRow[];
    };
    return result.rows[0] ? toOutbox(result.rows[0]) : null;
  }

  async function draftReceipt(connection: Connection, requestId: string) {
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(requestId))
      throw new MailError('idempotency_conflict');
    const result = await reviewed(connection).execute(sql`
      SELECT id FROM mail_messages
       WHERE tenant_id=${tenantId} AND id=${requestId}::uuid
    `);
    return Boolean((result as { rows: unknown[] }).rows[0]);
  }

  // One mail account takes the order. An explicit choice must be an enabled
  // account of this tenant; without one the first enabled account is used, and
  // when none exists the order is refused instead of inventing a sender.
  async function usableAccount(
    connection: Connection,
    accountId: string | null | undefined,
  ): Promise<string> {
    const result = (await reviewed(connection).execute(
      accountId
        ? sql`SELECT id::text AS id FROM mail_accounts
               WHERE tenant_id=${tenantId} AND id=${accountId}::uuid
                 AND enabled`
        : sql`SELECT id::text AS id FROM mail_accounts
               WHERE tenant_id=${tenantId} AND enabled
               ORDER BY name, id LIMIT 1`,
    )) as { rows: { id: string }[] };
    const row = result.rows[0];
    if (!row) throw new MailError('invalid_account');
    return row.id;
  }

  // The reference of a scheduled document send: the order plus the stored
  // attachment row. The bytes are deliberately not part of this answer.
  async function documentSendOf(
    connection: Connection,
    job: MailOutboxRow,
    created: boolean,
    // ATTACH-01a: the gesture's document is the definition of "the main
    // attachment"; it travels only when the order said so.
    mainDocumentId: string,
  ): Promise<MailDocumentSendResult> {
    const result = (await reviewed(connection).execute(sql`
      SELECT a.document_id::text AS document_id, a.filename, a.media_type,
             a.size_bytes
        FROM mail_attachments a
       WHERE a.tenant_id=${tenantId} AND a.message_id=${job.messageId}::uuid
         AND a.document_id=${mainDocumentId}::uuid`)) as {
      rows: {
        document_id: string;
        filename: string;
        media_type: 'application/pdf';
        size_bytes: string;
      }[];
    };
    const reference = result.rows[0];
    // MAIL-TPL-01d: the carried library files belong to the same answer.
    const fileRows = (await reviewed(connection).execute(sql`
      SELECT library_file_id::text AS library_file_id, filename, media_type,
             size_bytes
        FROM mail_file_attachments
       WHERE tenant_id=${tenantId} AND message_id=${job.messageId}::uuid
       ORDER BY filename`)) as {
      rows: {
        library_file_id: string;
        filename: string;
        media_type: string;
        size_bytes: string;
      }[];
    };
    return {
      job,
      messageId: job.messageId,
      attachment: reference
        ? {
            documentId: reference.document_id,
            filename: reference.filename,
            mediaType: reference.media_type,
            sizeBytes: Number(reference.size_bytes),
          }
        : null,
      files: fileRows.rows.map((row) => ({
        libraryFileId: row.library_file_id,
        filename: row.filename,
        mediaType: row.media_type,
        sizeBytes: Number(row.size_bytes),
      })),
      created,
    };
  }

  // MAIL-EDITOR-01: the placeholder values of one document, read from the
  // structured fields only - a first name never comes from the full name and
  // a missing field stays a missing value.
  const mailValueSources = (
    connection: Connection,
    document: Parameters<typeof loadMailValueSources>[3],
  ) => loadMailValueSources(connection, tenantId, origin, document);

  // PORTAL-09: the event's customer link, once there is one.
  async function mailValues(
    connection: Connection,
    document: Parameters<typeof loadMailValueSources>[3],
  ) {
    const values = mailPlaceholderValues(
        await mailValueSources(connection, document),
      ),
      token =
        gatewayOrigin && document.eventId
          ? await activePortalToken(
              connection,
              tenantId,
              document.eventId,
              new Date(),
            )
          : null;
    if (token) values.portalLink = portalUrl(gatewayOrigin, token);
    return values;
  }
  const confirmable = (document: { kind: string; event_id: string | null }) =>
    document.event_id !== null &&
    (portalBookingKinds as readonly string[]).includes(document.kind);

  type FrozenFile = {
    libraryFileId: string;
    filename: string;
    mediaType: string;
    sizeBytes: number;
    storageKey: string;
    sha256: string;
  };
  type FrozenDocument = {
    id: string;
    number: string;
    pdfHash: string;
    sizeBytes: number;
  };
  // MAIL-TPL-01d: every chosen library file is checked again here and frozen
  // by its storage key. An unavailable file refuses the whole order - the
  // transaction leaves no message behind - and is never silently dropped.
  async function freezeFiles(
    connection: Connection,
    ids: readonly string[] | undefined,
    eventId: string | null,
  ): Promise<FrozenFile[]> {
    const fileIds = [...new Set(ids ?? [])];
    if (fileIds.length > 20) throw new MailError('attachment_unavailable');
    const files: FrozenFile[] = [];
    for (const fileId of fileIds) {
      const found = (await reviewed(connection).execute(
        sql`SELECT id::text AS id, display_name, media_type, size_bytes,
                   storage_key, sha256
              FROM library_files
             WHERE tenant_id=${tenantId} AND id=${fileId}::uuid
               AND (scoped_event_id IS NULL OR scoped_event_id=${eventId}::uuid)
               AND state='available' AND scan_state='not_scanned'`,
      )) as {
        rows: {
          id: string;
          display_name: string;
          media_type: string;
          size_bytes: string;
          storage_key: string;
          sha256: string;
        }[];
      };
      const row = found.rows[0];
      if (
        !row ||
        !libraryMediaTypes.some((type) => type === row.media_type) ||
        !Number.isSafeInteger(Number(row.size_bytes)) ||
        Number(row.size_bytes) < 1 ||
        Number(row.size_bytes) > maxMailAttachmentBytes
      )
        throw new MailError('attachment_unavailable');
      files.push({
        libraryFileId: row.id,
        filename: libraryFileName(row.display_name, row.media_type),
        mediaType: row.media_type,
        sizeBytes: Number(row.size_bytes),
        storageKey: row.storage_key,
        sha256: row.sha256,
      });
    }
    return files;
  }
  // ATTACH-01a: final documents travel on request; each is re-checked and
  // read once here, and an unavailable one refuses the whole order.
  async function freezeDocuments(
    connection: Connection,
    ids: readonly string[],
    eventId: string | null,
  ): Promise<FrozenDocument[]> {
    const documentIds = [...new Set(ids)];
    if (documentIds.length > 10) throw new MailError('attachment_unavailable');
    if (documentIds.length && !store)
      throw new MailError('attachment_unavailable');
    const documents: FrozenDocument[] = [];
    for (const documentId of documentIds) {
      const found = (await reviewed(connection).execute(
        sql`SELECT number, state, pdf_hash FROM documents
             WHERE tenant_id=${tenantId} AND id=${documentId}::uuid
               AND event_id IS NOT DISTINCT FROM ${eventId}::uuid`,
      )) as {
        rows: {
          number: string | null;
          state: 'draft' | 'final' | 'withdrawn';
          pdf_hash: string | null;
        }[];
      };
      const row = found.rows[0];
      if (!row || row.state !== 'final' || !row.number || !row.pdf_hash)
        throw new MailError('attachment_unavailable');
      let sizeBytes: number;
      try {
        sizeBytes = (await readDocumentPdf(store!, row.pdf_hash)).byteLength;
      } catch {
        throw new MailError('attachment_unavailable');
      }
      if (!sizeBytes || sizeBytes > maxMailAttachmentBytes)
        throw new MailError('attachment_unavailable');
      documents.push({
        id: documentId,
        number: row.number,
        pdfHash: row.pdf_hash,
        sizeBytes,
      });
    }
    return documents;
  }
  async function attachmentReferences(
    connection: Connection,
    messageId: string,
  ) {
    const result = (await reviewed(connection).execute(sql`
      SELECT 'doc' AS kind, document_id::text AS id, filename
        FROM mail_attachments WHERE tenant_id=${tenantId} AND message_id=${messageId}::uuid
      UNION ALL
      SELECT 'file' AS kind, library_file_id::text AS id, filename
        FROM mail_file_attachments WHERE tenant_id=${tenantId} AND message_id=${messageId}::uuid
      ORDER BY filename`)) as {
      rows: { kind: 'doc' | 'file'; id: string; filename: string }[];
    };
    return result.rows;
  }
  async function insertAttachments(
    connection: Connection,
    messageId: string,
    documents: readonly FrozenDocument[],
    files: readonly FrozenFile[],
  ) {
    for (const doc of documents)
      await reviewed(connection).execute(sql`
        INSERT INTO mail_attachments
          (tenant_id,message_id,document_id,pdf_hash,filename,media_type,size_bytes)
        VALUES (${tenantId},${messageId}::uuid,${doc.id}::uuid,
                ${doc.pdfHash},${attachmentFileName(doc.number)},
                'application/pdf',${doc.sizeBytes})`);
    for (const file of files)
      await reviewed(connection).execute(sql`
        INSERT INTO mail_file_attachments
          (tenant_id,message_id,library_file_id,filename,media_type,
           size_bytes,storage_key,sha256)
        VALUES (${tenantId},${messageId}::uuid,${file.libraryFileId}::uuid,
                ${file.filename},${file.mediaType},${file.sizeBytes},
                ${file.storageKey},${file.sha256})`);
  }

  // MAIL-SIG-01b: the chosen signature is appended on the server. `{{logo}}`
  // becomes the logo image - an inline `cid:` part for a send, the logo route
  // for a preview - optionally wrapped in its link. A send freezes the logo
  // bytes it checked (key, hash) so the worker reads exactly these again.
  type FrozenInline = {
    contentId: string;
    filename: string;
    mediaType: string;
    sizeBytes: number;
    storageKey: string;
    sha256: string;
  };
  async function signatureOf(
    connection: Connection,
    signatureId: string | null | undefined,
    mode: 'send' | 'preview',
  ): Promise<{ html: string; inline: FrozenInline | null } | null> {
    if (!signatureId) return null;
    const found = (await reviewed(connection).execute(sql`
      SELECT name, body_html, logo_key, logo_media_type, logo_size_bytes,
             logo_sha256, logo_link
        FROM mail_signatures
       WHERE tenant_id=${tenantId} AND id=${signatureId}::uuid`)) as {
      rows: {
        name: string;
        body_html: string;
        logo_key: string | null;
        logo_media_type: string | null;
        logo_size_bytes: number | null;
        logo_sha256: string | null;
        logo_link: string;
      }[];
    };
    const row = found.rows[0];
    // A deleted or foreign signature is a link this tenant does not own.
    if (!row) throw new MailError('invalid_link');
    let inline: FrozenInline | null = null,
      image = '';
    if (row.logo_key && row.logo_media_type && row.logo_sha256) {
      if (mode === 'send') {
        if (!store) throw new MailError('attachment_unavailable');
        try {
          const bytes = await store.read(row.logo_key);
          if (
            createHash('sha256').update(bytes).digest('hex') !== row.logo_sha256
          )
            throw new MailError('attachment_unavailable');
        } catch {
          throw new MailError('attachment_unavailable');
        }
        inline = {
          contentId: 'signature-logo',
          filename:
            row.logo_media_type === 'image/png' ? 'logo.png' : 'logo.jpg',
          mediaType: row.logo_media_type,
          sizeBytes: Number(row.logo_size_bytes),
          storageKey: row.logo_key,
          sha256: row.logo_sha256,
        };
      }
      const src =
        mode === 'send'
          ? 'cid:signature-logo'
          : '/api/v1/mail-signatures/' + signatureId + '/logo';
      image = `<img src="${src}" alt="${escapeMailHtmlText(row.name)}" style="max-width:240px;height:auto;border:0">`;
      if (row.logo_link)
        image = `<a href="${escapeMailHtmlText(row.logo_link)}">${image}</a>`;
    }
    // COMPANY-01: phone, address and links from the Stammdaten. What is not
    // entered there leaves nothing behind.
    const company = row.body_html.includes('{{')
        ? companyPlaceholderValues(await companyDetails(connection, tenantId))
        : {},
      text = companyPlaceholders.reduce(
        (html, name) =>
          html.split(`{{${name}}}`).join(mailHtmlValue(company[name] ?? '')),
        row.body_html,
      );
    return { html: text.split('{{logo}}').join(image), inline };
  }
  // A plain cover text becomes paragraphs, so the signature can follow it.
  function withSignature(
    bodyHtml: string | null,
    bodyText: string,
    signature: { html: string } | null,
  ): { bodyHtml: string | null; bodyText: string } {
    if (!signature) return { bodyHtml, bodyText };
    const html =
      (bodyHtml ??
        bodyText
          .split(/\n{2,}/)
          .map(
            (part) =>
              '<p>' + escapeMailHtmlText(part).replace(/\n/g, '<br>') + '</p>',
          )
          .join('')) + signature.html;
    return { bodyHtml: html, bodyText: mailBodyTextFromHtml(html) };
  }
  async function insertInline(
    connection: Connection,
    messageId: string,
    inline: FrozenInline | null | undefined,
  ) {
    if (!inline) return;
    await reviewed(connection).execute(sql`
      INSERT INTO mail_inline_images
        (tenant_id,message_id,content_id,filename,media_type,size_bytes,
         storage_key,sha256)
      VALUES (${tenantId},${messageId}::uuid,${inline.contentId},
              ${inline.filename},${inline.mediaType},${inline.sizeBytes},
              ${inline.storageKey},${inline.sha256})`);
  }

  // MAIL-EDITOR-01: the body of a document mail. Unknown placeholders are
  // invalid content; known ones without a value stay visible instead of
  // being silently emptied. The HTML is always sanitized and the text
  // alternative is always derived on the server.
  async function documentMailContent(
    connection: Connection,
    document: {
      id: string;
      number: string;
      grossMinor: number;
      contactId: string | null;
      eventId: string | null;
    },
    input: {
      subject?: string | null;
      bodyHtml: string | null;
      bodyText: string | null;
    },
    confirm?: ConfirmLink | null,
  ): Promise<{
    subject: string;
    bodyHtml: string | null;
    bodyText: string;
    missing: string[];
  }> {
    const raw = input.bodyHtml ?? input.bodyText ?? '',
      rawSubject = input.subject ?? '';
    try {
      assertMailPlaceholders(raw, rawSubject);
    } catch {
      throw new MailError('invalid_content');
    }
    // MAIL-TPL-01c: the subject is plain text - a value may never split a
    // header line - and an empty one keeps the automatic document subject.
    if (rawSubject.length > 998 || hasControlCharacters(rawSubject))
      throw new MailError('invalid_subject');
    const values = await mailValues(connection, document);
    if (confirm) values.portalLink = confirm.link;
    const fallback = `Anbei erhalten Sie das Dokument ${document.number} als PDF.`;
    const subject = rawSubject
      ? resolveMailSubject(rawSubject, values)
      : { subject: `Dokument ${document.number}`, missing: [] };
    if (subject.subject.length > 998) throw new MailError('invalid_subject');
    const missing = [...subject.missing];
    if (input.bodyHtml) {
      // Values are text: escaped for the HTML, raw for the text alternative.
      const escaped = Object.fromEntries(
        Object.entries(values).map(([name, value]) => [
          name,
          mailHtmlValue(value),
        ]),
      ) as Partial<Record<MailPlaceholder, string>>;
      const resolved = resolveMailPlaceholders(
          confirm
            ? withConfirmLink(input.bodyHtml, document.number, confirm)
            : input.bodyHtml,
          escaped,
        ),
        html = sanitizeMailHtml(resolved.text);
      return {
        subject: subject.subject,
        bodyHtml: html,
        bodyText: mailBodyTextFromHtml(html),
        missing: [...new Set([...missing, ...resolved.missing])],
      };
    }
    const resolved = resolveMailPlaceholders(input.bodyText ?? '', values);
    if (confirm && !/{{\s*portalLink\s*}}/.test(input.bodyText ?? ''))
      resolved.text = [
        resolved.text || fallback,
        confirmSentence(document.number, confirm) + ' ' + confirm.link,
      ].join('\n\n');
    return {
      subject: subject.subject,
      bodyHtml: null,
      bodyText: resolved.text || fallback,
      missing: [...new Set([...missing, ...resolved.missing])],
    };
  }

  return {
    requireMember,

    async listAccounts(): Promise<MailAccountRow[]> {
      const result = (await reviewed(db).execute(sql`
        SELECT ${accountColumns} FROM mail_accounts a
         WHERE a.tenant_id=${tenantId} ORDER BY a.name`)) as {
        rows: AccountQueryRow[];
      };
      return result.rows.map(toAccount);
    },

    // The secret is sealed with the same key file and envelope as the Telegram
    // token. Without a key nothing is stored (fail closed), never in plaintext.
    async saveAccount(
      actorId: string,
      input: MailAccountInput,
    ): Promise<MailAccountRow> {
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const fields = accountFields(input);
        const sealed =
          input.secret === undefined || input.secret === ''
            ? null
            : encryptTelegramToken(input.secret, requireKey(encryptionKey));
        if (fields.enabled && !sealed) throw new MailError('secret_required');
        try {
          const result = (await reviewed(tx).execute(sql`
            INSERT INTO mail_accounts AS a
              (tenant_id,id,name,provider,imap_host,imap_port,smtp_host,smtp_port,
               from_name,from_address,smtp_security,username,secret_ciphertext,
               secret_nonce,secret_tag,enabled,bcc_address,reply_to_address,
               description)
            VALUES (${tenantId},${randomUUID()}::uuid,${fields.name},
                    ${fields.provider},${fields.imapHost},${fields.imapPort},
                    ${fields.smtpHost},${fields.smtpPort},${fields.fromName},
                    ${fields.fromAddress},${fields.smtpSecurity},
                    ${fields.username},${sealed?.ciphertext ?? null},
                    ${sealed?.nonce ?? null},${sealed?.tag ?? null},
                    ${fields.enabled},${fields.bccAddress},
                    ${fields.replyToAddress},${fields.description})
            RETURNING ${accountColumns}`)) as { rows: AccountQueryRow[] };
          const row = result.rows[0]!;
          await appendAudit(
            tx,
            tenantId,
            'mail.account_saved',
            actorId,
            row.id,
          );
          return toAccount(row);
        } catch (error) {
          const code =
            (error as { code?: string }).code ??
            (error as { cause?: { code?: string } }).cause?.code;
          if (code === '23505') throw new MailError('already_exists');
          throw error;
        }
      });
    },

    // Changing an account never touches its secret unless a new one is handed
    // in: an empty or missing password keeps the sealed one. Enabling needs a
    // secret to exist, the one already sealed is enough.
    async updateAccount(
      actorId: string,
      id: string,
      input: MailAccountInput,
    ): Promise<MailAccountRow> {
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const fields = accountFields(input);
        const found = await tx.execute<{ secret_ciphertext: Buffer | null }>(
          sql`SELECT secret_ciphertext FROM mail_accounts
               WHERE tenant_id=${tenantId} AND id=${id}::uuid FOR UPDATE`,
        );
        const existing = found.rows[0];
        // Another tenant's account is missing, never forbidden: no leak.
        if (!existing) throw new MailError('not_found');
        const sealed =
          input.secret === undefined || input.secret === ''
            ? null
            : encryptTelegramToken(input.secret, requireKey(encryptionKey));
        if (fields.enabled && !sealed && !existing.secret_ciphertext)
          throw new MailError('secret_required');
        try {
          const result = (await reviewed(tx).execute(sql`
            UPDATE mail_accounts AS a
               SET name=${fields.name}, provider=${fields.provider},
                   imap_host=${fields.imapHost}, imap_port=${fields.imapPort},
                   smtp_host=${fields.smtpHost}, smtp_port=${fields.smtpPort},
                   from_name=${fields.fromName},
                   from_address=${fields.fromAddress},
                   smtp_security=${fields.smtpSecurity},
                   username=${fields.username},
                   bcc_address=${fields.bccAddress},
                   reply_to_address=${fields.replyToAddress},
                   description=${fields.description},
                   secret_ciphertext=COALESCE(${sealed?.ciphertext ?? null}, secret_ciphertext),
                   secret_nonce=COALESCE(${sealed?.nonce ?? null}, secret_nonce),
                   secret_tag=COALESCE(${sealed?.tag ?? null}, secret_tag),
                   enabled=${fields.enabled}, updated_at=now()
             WHERE a.tenant_id=${tenantId} AND a.id=${id}::uuid
             RETURNING ${accountColumns}`)) as { rows: AccountQueryRow[] };
          const row = result.rows[0]!;
          await appendAudit(
            tx,
            tenantId,
            'mail.account_saved',
            actorId,
            row.id,
          );
          return toAccount(row);
        } catch (error) {
          const code =
            (error as { code?: string }).code ??
            (error as { cause?: { code?: string } }).cause?.code;
          if (code === '23505') throw new MailError('already_exists');
          throw error;
        }
      });
    },

    async createMessage(
      actorId: string,
      input: MailMessageInput,
    ): Promise<MailMessageDetail> {
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const direction = input.direction;
        if (!(mailDirections as readonly string[]).includes(direction))
          throw new MailError('invalid_direction');
        const folder = input.folder;
        if (!(mailFolders as readonly string[]).includes(folder))
          throw new MailError('invalid_folder');
        // Incoming mail is in the inbox; outgoing mail starts as a draft. A
        // directly "sent" row only comes from the outbox transition below.
        if (direction === 'in' && folder !== 'inbox')
          throw new MailError('invalid_folder');
        if (direction === 'out' && folder !== 'drafts')
          throw new MailError('invalid_folder');
        const subject = plainText(input.subject, 998, 'invalid_subject'),
          text = bodyText(input.bodyText, 200000, 'invalid_body'),
          html =
            input.bodyHtml === undefined || input.bodyHtml === null
              ? null
              : bodyText(input.bodyHtml, 400000, 'invalid_body'),
          from = mailAddressList(input.from),
          to = mailAddressList(input.to),
          cc = mailAddressList(input.cc),
          bcc = mailAddressList(input.bcc);
        const account = await tx.execute<{ id: string }>(
          sql`SELECT id::text AS id FROM mail_accounts
               WHERE tenant_id=${tenantId} AND id=${input.accountId}::uuid`,
        );
        if (!account.rows[0]) throw new MailError('invalid_account');
        // A contact or event of another tenant is not a link this tenant owns.
        if (input.contactId) {
          const linked = await tx.execute<{ id: string }>(
            sql`SELECT id::text AS id FROM contacts
                 WHERE tenant_id=${tenantId} AND id=${input.contactId}::uuid`,
          );
          if (!linked.rows[0]) throw new MailError('invalid_link');
        }
        if (input.eventId) {
          const linked = await tx.execute<{ id: string }>(
            sql`SELECT id::text AS id FROM events
                 WHERE tenant_id=${tenantId} AND id=${input.eventId}::uuid`,
          );
          if (!linked.rows[0]) throw new MailError('invalid_link');
        }
        const result = (await reviewed(tx).execute(sql`
          INSERT INTO mail_messages AS m
            (tenant_id,id,account_id,direction,folder,subject,body_text,body_html,
             from_address,to_addresses,cc_addresses,bcc_addresses,message_id,
             imap_uid,thread_key,contact_id,event_id)
          VALUES (${tenantId},${randomUUID()}::uuid,${input.accountId}::uuid,
                  ${direction},${folder},${subject},${text},${html},${from},${to},
                  ${cc},${bcc},${input.messageId ?? null},${input.imapUid ?? null},
                  ${input.threadKey ?? null},${input.contactId ?? null}::uuid,
                  ${input.eventId ?? null}::uuid)
          RETURNING ${messageColumns}`)) as { rows: MessageQueryRow[] };
        const id = result.rows[0]!.id;
        await appendAudit(tx, tenantId, 'mail.message_created', actorId, id);
        return toDetail(result.rows[0]!, null);
      });
    },

    async get(id: string): Promise<MailMessageDetail> {
      const result = (await reviewed(db).execute(sql`
        SELECT ${messageColumns} FROM mail_messages m
         WHERE m.tenant_id=${tenantId} AND m.id=${id}::uuid`)) as {
        rows: MessageQueryRow[];
      };
      const row = result.rows[0];
      // A foreign tenant's message is missing, never forbidden: no leak.
      if (!row) throw new MailError('not_found');
      const attachments = (await reviewed(db).execute(sql`
        SELECT id::text, filename, size_bytes, state, media_type
          FROM mail_inbound_attachments
         WHERE tenant_id=${tenantId} AND message_id=${id}::uuid
         ORDER BY position`)) as {
        rows: {
          id: string;
          filename: string;
          size_bytes: number;
          state: MailInboundAttachment['state'];
          media_type: string | null;
        }[];
      };
      const detail = toDetail(
        row,
        await outboxOf(db, id),
        attachments.rows.map((item) => ({
          id: item.id,
          filename: item.filename,
          sizeBytes: item.size_bytes,
          state: item.state,
          mediaType: item.media_type,
        })),
      );
      detail.outgoingAttachments = await attachmentReferences(db, id);
      return detail;
    },

    // IMAP-05: the bytes of one kept attachment, checked against the hash it
    // was stored with; a replaced or missing file is a named failure.
    async inboundAttachment(messageId: string, attachmentId: string) {
      const found = (await reviewed(db).execute(sql`
        SELECT filename, media_type, storage_key, sha256
          FROM mail_inbound_attachments
         WHERE tenant_id=${tenantId} AND message_id=${messageId}::uuid
           AND id=${attachmentId}::uuid AND state='available'`)) as {
        rows: {
          filename: string;
          media_type: LibraryMediaType;
          storage_key: string;
          sha256: string;
        }[];
      };
      const item = found.rows[0];
      if (!item) throw new MailError('not_found');
      if (!store) throw new MailError('attachment_unavailable');
      let bytes: Buffer;
      try {
        bytes = await store.read(item.storage_key);
      } catch {
        throw new MailError('attachment_unavailable');
      }
      if (createHash('sha256').update(bytes).digest('hex') !== item.sha256)
        throw new MailError('attachment_unavailable');
      return { filename: item.filename, mediaType: item.media_type, bytes };
    },

    async list(
      filter: {
        folder?: string;
        contactId?: string;
        eventId?: string;
        /** MAIL-THREAD-02: with `eventId`, also mails only suggested for it. */
        includeSuggested?: boolean;
        accountId?: string;
        stateGroup?: string;
        unassigned?: boolean;
        open?: boolean;
        customer?: boolean;
        other?: boolean;
        offset?: number;
        q?: string;
      } = {},
    ): Promise<MailMessageSummary[]> {
      const conditions = [sql`m.tenant_id=${tenantId}`];
      if (filter.folder !== undefined) {
        if (!(mailFolders as readonly string[]).includes(filter.folder))
          throw new MailError('invalid_folder');
        conditions.push(sql`m.folder=${filter.folder}`);
      }
      if (filter.stateGroup === 'draft')
        conditions.push(sql`m.send_state='none'`);
      if (filter.stateGroup === 'planned')
        conditions.push(sql`m.send_state IN ('scheduled','sending')`);
      if (filter.stateGroup === 'failed')
        conditions.push(sql`m.send_state IN ('failed','uncertain')`);
      if (filter.contactId !== undefined)
        conditions.push(sql`m.contact_id=${filter.contactId}::uuid`);
      if (filter.eventId !== undefined)
        conditions.push(
          filter.includeSuggested
            ? sql`(m.event_id=${filter.eventId}::uuid
                OR (m.event_id IS NULL AND m.direction='in' AND m.folder='inbox'
                    AND m.suggested_event_id=${filter.eventId}::uuid))`
            : sql`m.event_id=${filter.eventId}::uuid`,
        );
      if (filter.accountId !== undefined)
        conditions.push(sql`m.account_id=${filter.accountId}::uuid`);
      // IMAP-03a: Bookitup's "ohne Eventbezug" - incoming mail nobody placed.
      if (filter.unassigned)
        conditions.push(sql`m.direction='in' AND m.event_id IS NULL`);
      // IMAP-04: Bookitup's "Unerledigt" - incoming mail nobody finished.
      if (filter.open)
        conditions.push(sql`m.direction='in' AND m.edit_state='open'`);
      // MAIL-SORT-01: the inbox folders show customer mail, "Sonstige" the rest.
      if (filter.customer)
        conditions.push(sql`m.direction='in' AND ${customerMail}`);
      if (filter.other)
        conditions.push(sql`m.direction='in' AND NOT ${customerMail}`);
      // DESIGN-111: the search looks where an operator remembers something -
      // people, subject, event and the text itself; wildcards stay literal.
      if (filter.q?.trim()) {
        const pattern = '%' + filter.q.trim().replace(/[\\%_]/g, '\\$&') + '%';
        conditions.push(sql`(m.subject ILIKE ${pattern}
          OR m.from_address ILIKE ${pattern}
          OR m.to_addresses ILIKE ${pattern}
          OR m.body_text ILIKE ${pattern}
          OR EXISTS (SELECT 1 FROM contacts c WHERE c.tenant_id=m.tenant_id
                      AND c.id=m.contact_id AND c.name ILIKE ${pattern})
          OR EXISTS (SELECT 1 FROM events e WHERE e.tenant_id=m.tenant_id
                      AND e.id=m.event_id AND e.name ILIKE ${pattern}))`);
      }
      const result = (await reviewed(db).execute(sql`
        SELECT ${messageColumns},
               left(btrim(regexp_replace(left(m.body_text, 600),
                 '\\s+', ' ', 'g')), 160) AS preview,
               (SELECT o.last_error_code FROM mail_outbox o
                 WHERE o.tenant_id=m.tenant_id AND o.message_id=m.id
                 ORDER BY o.created_at DESC, o.id DESC LIMIT 1) AS send_error_code,
               (SELECT o.next_attempt_at FROM mail_outbox o
                 WHERE o.tenant_id=m.tenant_id AND o.message_id=m.id
                   AND o.state='pending' AND o.next_attempt_at > now()
                 ORDER BY o.created_at DESC, o.id DESC LIMIT 1) AS scheduled_for
          FROM mail_messages m
         WHERE ${sql.join(conditions, sql` AND `)}
         ORDER BY m.created_at DESC, m.id DESC LIMIT 100 OFFSET ${filter.offset ?? 0}`)) as {
        rows: MessageQueryRow[];
      };
      return result.rows.map(toSummary);
    },

    // The only external effect a message can cause is a durable send order.
    // Same key = same job; one open job per message; no second send.
    async scheduleSend(
      actorId: string,
      messageId: string,
      idempotencyKey: string,
      sendAt?: string | null,
      revision?: string,
    ): Promise<{ job: MailOutboxRow; created: boolean }> {
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const key = idempotencyKeyOf(idempotencyKey);
        const message = await tx.execute<{
          direction: MailDirection;
          folder: MailFolder;
          send_state: MailSendState;
          to_addresses: string;
          subject: string;
          body_text: string;
          in_reply_to: string | null;
          event_id: string | null;
          revision: string;
        }>(
          sql`SELECT direction, folder, send_state, to_addresses, subject, body_text, in_reply_to, event_id, extract(epoch from updated_at)::text AS revision
               FROM mail_messages
               WHERE tenant_id=${tenantId} AND id=${messageId}::uuid FOR UPDATE`,
        );
        const found = message.rows[0];
        if (!found) throw new MailError('not_found');
        const existing = (await reviewed(tx).execute(sql`
          SELECT ${outboxColumns} FROM mail_outbox o
           WHERE o.tenant_id=${tenantId} AND o.idempotency_key=${key}`)) as {
          rows: OutboxQueryRow[];
        };
        if (existing.rows[0]) {
          if (existing.rows[0].message_id !== messageId)
            throw new MailError('idempotency_conflict');
          return { job: toOutbox(existing.rows[0]), created: false };
        }
        if (revision !== undefined && found.revision !== revision)
          throw new MailError('not_sendable');
        if (found.direction !== 'out') throw new MailError('not_sendable');
        if (!['none', 'failed'].includes(found.send_state))
          throw new MailError('not_sendable');
        if (found.folder !== 'drafts') throw new MailError('not_sendable');
        const references = await attachmentReferences(tx, messageId);
        if (references.length && found.event_id) {
          const event =
            await tx.execute(sql`SELECT 1 FROM events WHERE tenant_id=${tenantId}
            AND id=${found.event_id}::uuid AND deleted_at IS NULL`);
          if (!event.rowCount) throw new MailError('attachment_unavailable');
        }
        await freezeDocuments(
          tx,
          references
            .filter((item) => item.kind === 'doc')
            .map((item) => item.id),
          found.event_id,
        );
        await freezeFiles(
          tx,
          references
            .filter((item) => item.kind === 'file')
            .map((item) => item.id),
          found.event_id,
        );
        if (!found.to_addresses.trim())
          throw new MailError('invalid_recipients');
        if (!found.subject.trim()) throw new MailError('invalid_subject');
        if (/{{\s*\w+\s*}}/.test(found.subject + '\n' + found.body_text))
          throw new MailError('missing_placeholder');
        const open = await tx.execute<{ id: string }>(
          sql`SELECT id::text AS id FROM mail_outbox
               WHERE tenant_id=${tenantId} AND message_id=${messageId}::uuid
                 AND state IN ('pending','sending','failed') LIMIT 1`,
        );
        if (open.rows[0]) throw new MailError('not_sendable');
        const inserted = (await reviewed(tx).execute(sql`
          INSERT INTO mail_outbox AS o (tenant_id,id,message_id,idempotency_key,next_attempt_at)
          VALUES (${tenantId},${randomUUID()}::uuid,${messageId}::uuid,${key},
                  coalesce(${sendAtOf(sendAt)}::timestamptz, now()))
          ON CONFLICT (tenant_id,idempotency_key) DO NOTHING
          RETURNING ${outboxColumns}`)) as { rows: OutboxQueryRow[] };
        const row = inserted.rows[0];
        // A parallel request with the same key won the insert: answer with it.
        if (!row) {
          const raced = (await reviewed(tx).execute(sql`
            SELECT ${outboxColumns} FROM mail_outbox o
             WHERE o.tenant_id=${tenantId} AND o.idempotency_key=${key}`)) as {
            rows: OutboxQueryRow[];
          };
          const job = raced.rows[0]!;
          if (job.message_id !== messageId)
            throw new MailError('idempotency_conflict');
          return { job: toOutbox(job), created: false };
        }
        await tx.execute(
          sql`UPDATE mail_messages SET send_state='scheduled', updated_at=now()
               WHERE tenant_id=${tenantId} AND id=${messageId}::uuid`,
        );
        await appendAudit(tx, tenantId, 'mail.send_scheduled', actorId, row.id);
        await finishAnswered(tx, tenantId, actorId, found.in_reply_to);
        return { job: toOutbox(row), created: true };
      });
    },

    // QW5: withdraw a planned order before any worker picked it up. The job
    // goes, the message stays as an unsent draft that can be sent again.
    async unschedule(actorId: string, messageId: string) {
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const removed = await tx.execute<{ id: string }>(
          sql`UPDATE mail_outbox SET state='cancelled', updated_at=now()
               WHERE tenant_id=${tenantId} AND message_id=${messageId}::uuid
                 AND state='pending' AND attempts=0
                 AND next_attempt_at > now()
           RETURNING id::text AS id`,
        );
        const job = removed.rows[0];
        if (!job) {
          const exists = await tx.execute(
            sql`SELECT 1 FROM mail_messages
                 WHERE tenant_id=${tenantId} AND id=${messageId}::uuid`,
          );
          throw new MailError(exists.rows[0] ? 'not_scheduled' : 'not_found');
        }
        await tx.execute(
          sql`UPDATE mail_messages SET send_state='none', updated_at=now()
               WHERE tenant_id=${tenantId} AND id=${messageId}::uuid`,
        );
        await appendAudit(tx, tenantId, 'mail.send_cancelled', actorId, job.id);
      });
    },

    async reschedule(actorId: string, messageId: string, sendAt: string) {
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const next = sendAtOf(sendAt);
        if (!next) throw new MailError('invalid_send_at');
        const result = await tx.execute<{ id: string }>(sql`
          UPDATE mail_outbox SET next_attempt_at=${next}::timestamptz, updated_at=now()
           WHERE tenant_id=${tenantId} AND message_id=${messageId}::uuid
             AND state='pending' AND attempts=0 AND next_attempt_at>now()
           RETURNING id::text AS id
        `);
        const job = result.rows[0];
        if (!job) throw new MailError('not_scheduled');
        await appendAudit(
          tx,
          tenantId,
          'mail.send_rescheduled',
          actorId,
          job.id,
        );
      });
    },

    async editDraft(actorId: string, messageId: string, input: MailDraftEdit) {
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const to = mailAddressList(input.to);
        const subject = plainText(input.subject, 998, 'invalid_subject');
        const html = sanitizeMailHtml(
          htmlBody(input.bodyHtml, 200000, 'invalid_body'),
        );
        const text = mailBodyTextFromHtml(html);
        // Use the same lock order as the worker. If the worker has claimed
        // this failure, the draft update refuses and the transaction rolls back.
        await tx.execute(sql`
          UPDATE mail_outbox SET state='cancelled', last_error_code=NULL, updated_at=now()
           WHERE tenant_id=${tenantId} AND message_id=${messageId}::uuid AND state='failed'
        `);
        const result = (await reviewed(tx).execute(sql`
          UPDATE mail_messages AS m
             SET to_addresses=${to}, subject=${subject},
                 body_html=CASE WHEN coalesce(m.body_html,'')=${input.bodyHtml} THEN m.body_html ELSE ${html || null} END,
                 body_text=CASE WHEN coalesce(m.body_html,'')=${input.bodyHtml} THEN m.body_text ELSE ${text} END,
                 send_state='none', updated_at=now()
           WHERE tenant_id=${tenantId} AND id=${messageId}::uuid
             AND direction='out' AND folder='drafts' AND send_state IN ('none','failed')
             AND extract(epoch from updated_at)::text=${input.revision}
           RETURNING ${messageColumns}
        `)) as { rows: MessageQueryRow[] };
        const row = result.rows[0];
        if (!row) throw new MailError('not_sendable');
        if (input.documentIds !== undefined || input.fileIds !== undefined) {
          const existing = await attachmentReferences(tx, messageId);
          const oldDocs = existing
            .filter((item) => item.kind === 'doc')
            .map((item) => item.id);
          const oldFiles = existing
            .filter((item) => item.kind === 'file')
            .map((item) => item.id);
          const docIds = input.documentIds;
          const fileIds = input.fileIds;
          const docs = await freezeDocuments(
            tx,
            (docIds ?? []).filter((id) => !oldDocs.includes(id)),
            row.event_id,
          );
          const files = await freezeFiles(
            tx,
            (fileIds ?? []).filter((id) => !oldFiles.includes(id)),
            row.event_id,
          );
          if (docIds !== undefined)
            for (const id of oldDocs.filter((id) => !docIds.includes(id)))
              await tx.execute(
                sql`DELETE FROM mail_attachments WHERE tenant_id=${tenantId} AND message_id=${messageId}::uuid AND document_id=${id}::uuid`,
              );
          if (fileIds !== undefined)
            for (const id of oldFiles.filter((id) => !fileIds.includes(id)))
              await tx.execute(
                sql`DELETE FROM mail_file_attachments WHERE tenant_id=${tenantId} AND message_id=${messageId}::uuid AND library_file_id=${id}::uuid`,
              );
          await insertAttachments(tx, messageId, docs, files);
        }
        await appendAudit(tx, tenantId, 'mail.message_edited', actorId, row.id);
        const detail = toDetail(row, null);
        detail.outgoingAttachments = await attachmentReferences(tx, messageId);
        detail.hasAttachments = detail.outgoingAttachments.length > 0;
        return detail;
      });
    },

    // IMAP-03a: the operator places an incoming mail at an event (or takes it
    // off again). Confirming a suggestion is the same gesture; either way the
    // suggestion is gone afterwards.
    async assign(actorId: string, messageId: string, eventId: string | null) {
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        if (eventId !== null) {
          const event = (await tx.execute(sql`
            SELECT 1 FROM events WHERE tenant_id=${tenantId}
               AND id=${eventId}::uuid AND deleted_at IS NULL`)) as {
            rows: unknown[];
          };
          if (!event.rows.length) throw new MailError('not_found');
        }
        const result = await tx.execute(sql`
          UPDATE mail_messages SET event_id=${eventId}::uuid,
                 suggested_event_id=NULL, updated_at=now()
           WHERE tenant_id=${tenantId} AND id=${messageId}::uuid
             AND direction='in'`);
        if (!result.rowCount) throw new MailError('not_found');
        // IMAP-04: the event's logbook names the mail it now holds.
        await tx.execute(sql`
          INSERT INTO event_activities (tenant_id,event_id,kind,source,occurred_at)
          SELECT tenant_id, event_id, 'mail_received',
                 left(coalesce(nullif(subject,''),'(ohne Betreff)'),200), created_at
            FROM mail_messages
           WHERE tenant_id=${tenantId} AND id=${messageId}::uuid AND event_id IS NOT NULL`);
        await appendAudit(
          tx,
          tenantId,
          'mail.message_assigned',
          actorId,
          messageId,
        );
      });
    },

    // IMAP-03b: "Kontakt anlegen" links the new (or chosen) contact to this
    // mail and to every other unplaced mail from the same sender address.
    async linkContact(actorId: string, messageId: string, contactId: string) {
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const contact = (await tx.execute(sql`
          SELECT email FROM contacts WHERE tenant_id=${tenantId}
             AND id=${contactId}::uuid AND state='active'`)) as {
          rows: { email: string }[];
        };
        if (!contact.rows.length) throw new MailError('not_found');
        const result = (await tx.execute(sql`
          UPDATE mail_messages SET contact_id=${contactId}::uuid, updated_at=now()
           WHERE tenant_id=${tenantId} AND id=${messageId}::uuid
             AND direction='in'
           RETURNING from_address`)) as { rows: { from_address: string }[] };
        const from = result.rows[0]?.from_address;
        if (from === undefined) throw new MailError('not_found');
        if (from && from === contact.rows[0]!.email)
          await tx.execute(sql`
            UPDATE mail_messages SET contact_id=${contactId}::uuid, updated_at=now()
             WHERE tenant_id=${tenantId} AND direction='in'
               AND from_address=${from} AND contact_id IS NULL`);
        await appendAudit(
          tx,
          tenantId,
          'mail.message_assigned',
          actorId,
          messageId,
        );
      });
    },

    // IMAP-03b: Bookitup's "Event daraus erstellen" - an inquiry for the
    // mail's contact, named after it; the mail is placed there in the same
    // transaction. A mail that already has an event is left alone.
    async createEvent(actorId: string, messageId: string) {
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const found = (await tx.execute(sql`
          SELECT m.event_id::text AS event_id, m.subject, c.id::text AS contact_id,
                 c.name AS contact_name
            FROM mail_messages m
            LEFT JOIN contacts c ON c.tenant_id=m.tenant_id
             AND c.id=m.contact_id AND c.state='active'
           WHERE m.tenant_id=${tenantId} AND m.id=${messageId}::uuid
             AND m.direction='in'
           FOR UPDATE OF m`)) as {
          rows: {
            event_id: string | null;
            subject: string;
            contact_id: string | null;
            contact_name: string | null;
          }[];
        };
        const mail = found.rows[0];
        if (!mail) throw new MailError('not_found');
        if (mail.event_id) throw new MailError('already_exists');
        // Without a contact there is no honest event name: "Kontakt anlegen"
        // comes first.
        if (!mail.contact_id) throw new MailError('contact_required');
        const event = await eventRepository(tx, tenantId).save(actorId, {
          name: mail.contact_name!,
          status: 'inquiry',
          eventTypeId: null,
          packageId: null,
          locationId: null,
          primaryContactId: mail.contact_id,
          additionalContactIds: [],
          source: 'E-Mail',
          eventDate: null,
          startsAt: null,
          endsAt: null,
          description: Array.from(
            'Aus der Mail: ' + (mail.subject || '(ohne Betreff)'),
          )
            .slice(0, 4000)
            .join(''),
          notesHtml: '',
        });
        await tx.execute(sql`
          UPDATE mail_messages SET event_id=${event.id}::uuid,
                 suggested_event_id=NULL, updated_at=now()
           WHERE tenant_id=${tenantId} AND id=${messageId}::uuid`);
        await tx.execute(sql`
          INSERT INTO event_activities (tenant_id,event_id,kind,source,occurred_at)
          SELECT tenant_id, event_id, 'mail_received',
                 left(coalesce(nullif(subject,''),'(ohne Betreff)'),200), created_at
            FROM mail_messages
           WHERE tenant_id=${tenantId} AND id=${messageId}::uuid AND event_id IS NOT NULL`);
        await appendAudit(
          tx,
          tenantId,
          'mail.message_assigned',
          actorId,
          messageId,
        );
        return { eventId: event.id };
      });
    },

    // IMAP-04: "erledigt" is the operator's mark; the worker mirrors it to
    // the mail server as \Seen on its next pass.
    async setDone(actorId: string, messageId: string, done: boolean) {
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const result = await tx.execute(sql`
          UPDATE mail_messages SET edit_state=${done ? 'done' : 'open'},
                 updated_at=now()
           WHERE tenant_id=${tenantId} AND id=${messageId}::uuid`);
        if (!result.rowCount) throw new MailError('not_found');
        await appendAudit(
          tx,
          tenantId,
          'mail.message_done',
          actorId,
          messageId,
        );
      });
    },

    // MAIL-UI-04: the numbers beside the mailbox folders - open mail per
    // inbox folder and the outgoing mail that waits or failed.
    async folderCounts(): Promise<Record<MailFolderCount, number>> {
      const result = (await reviewed(db).execute(sql`
        SELECT
          count(*) FILTER (WHERE m.direction='in' AND m.folder='inbox'
            AND m.edit_state='open' AND ${customerMail})::int AS open,
          count(*) FILTER (WHERE m.direction='in' AND m.folder='inbox'
            AND m.edit_state='open' AND m.event_id IS NULL
            AND ${customerMail})::int AS unassigned,
          count(*) FILTER (WHERE m.direction='in' AND m.folder='inbox'
            AND m.edit_state='open' AND NOT ${customerMail})::int AS other,
          count(*) FILTER (WHERE m.folder='drafts'
            AND m.send_state IN ('scheduled','sending'))::int AS planned,
          count(*) FILTER (WHERE m.folder='drafts'
            AND m.send_state IN ('failed','uncertain'))::int AS failed
          FROM mail_messages m WHERE m.tenant_id=${tenantId}`)) as {
        rows: Record<MailFolderCount, number>[];
      };
      return result.rows[0]!;
    },

    // IMAP-04: the bell - how many incoming mails are open, and the newest.
    async openInbound(): Promise<{
      count: number;
      items: {
        id: string;
        subject: string;
        from: string;
        createdAt: string;
        eventId: string | null;
      }[];
    }> {
      // MAIL-SORT-01: only customer mail rings the bell.
      const count = (await reviewed(db).execute(sql`
        SELECT count(*)::int AS n FROM mail_messages m
         WHERE m.tenant_id=${tenantId} AND m.direction='in' AND m.folder='inbox'
           AND m.edit_state='open' AND ${customerMail}`)) as {
        rows: { n: number }[];
      };
      const items = (await reviewed(db).execute(sql`
        SELECT m.id::text, m.subject, m.from_address, m.event_id::text,
               to_char(m.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at
          FROM mail_messages m
         WHERE m.tenant_id=${tenantId} AND m.direction='in' AND m.folder='inbox'
           AND m.edit_state='open' AND ${customerMail}
         ORDER BY m.created_at DESC, m.id DESC LIMIT 8`)) as {
        rows: {
          id: string;
          subject: string;
          from_address: string;
          event_id: string | null;
          created_at: string;
        }[];
      };
      return {
        count: count.rows[0]!.n,
        items: items.rows.map((row) => ({
          id: row.id,
          subject: row.subject,
          from: row.from_address,
          createdAt: row.created_at,
          eventId: row.event_id,
        })),
      };
    },

    async moveTrash(actorId: string, messageId: string, restore: boolean) {
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const result = await tx.execute(sql`
          UPDATE mail_messages SET updated_at=now(), folder=
            CASE WHEN NOT ${restore} THEN 'trash' WHEN direction='in' THEN 'inbox'
                 WHEN send_state='sent' THEN 'sent' ELSE 'drafts' END
           WHERE tenant_id=${tenantId} AND id=${messageId}::uuid
             AND (folder='trash')=${restore} AND send_state IN ('none','sent')
        `);
        if (!result.rowCount) throw new MailError('not_sendable');
        await appendAudit(
          tx,
          tenantId,
          'mail.message_moved',
          actorId,
          messageId,
        );
      });
    },

    // MAIL-EVENT-01: a free mail is one explicit gesture like the document
    // send - the request id is the idempotency key, so a repeat or an
    // unclear answer can never become a second order. The body runs through
    // the same allowlist sanitizer and text derivation as the document
    // mail; subject and addresses go through the same plain-text and
    // address validation, so no header line can be split.
    async scheduleCompose<Draft extends boolean = false>(
      actorId: string,
      input: MailComposeInput,
      saveAsDraft?: Draft,
    ): Promise<
      Draft extends true
        ? MailDraftReceipt
        : { job: MailOutboxRow; created: boolean }
    > {
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const requestId = idempotencyKeyOf(input.requestId);
        if (saveAsDraft && (await draftReceipt(tx, requestId)))
          return { messageId: requestId };
        const key = `mail-compose:${requestId}`;
        const existing = (await reviewed(tx).execute(sql`
          SELECT ${outboxColumns} FROM mail_outbox o
           WHERE o.tenant_id=${tenantId} AND o.idempotency_key=${key}`)) as {
          rows: OutboxQueryRow[];
        };
        if (!saveAsDraft && existing.rows[0])
          return { job: toOutbox(existing.rows[0]), created: false };
        const to = mailAddressList(input.to);
        if (!saveAsDraft && !to) throw new MailError('invalid_recipients');
        const rawSubject = plainText(
            input.subject ?? '',
            998,
            'invalid_subject',
          ),
          rawHtml = htmlBody(input.bodyHtml, 200000, 'invalid_body');
        if (!saveAsDraft && !rawSubject) throw new MailError('invalid_subject');
        try {
          assertMailPlaceholders(rawHtml, rawSubject);
        } catch {
          throw new MailError('invalid_content');
        }
        // MAIL-REPLY-01: a reply threads under the incoming mail (In-Reply-To,
        // References) and stays with its account, contact and event.
        let reply: {
          inReplyTo: string | null;
          references: string;
        } | null = null;
        if (input.replyToMessageId) {
          const original = await tx.execute<{
            account_id: string;
            contact_id: string | null;
            event_id: string | null;
            message_id: string | null;
            reference_ids: string;
          }>(
            sql`SELECT account_id::text AS account_id,
                       contact_id::text AS contact_id,
                       event_id::text AS event_id, message_id, reference_ids
                  FROM mail_messages
                 WHERE tenant_id=${tenantId}
                   AND id=${input.replyToMessageId}::uuid AND direction='in'`,
          );
          const found = original.rows[0];
          if (!found) throw new MailError('invalid_link');
          const chain = [
            ...found.reference_ids.split(/\s+/).filter(Boolean),
            ...(found.message_id ? [found.message_id] : []),
          ];
          // References may grow long; the newest ids matter most.
          let references = chain.join(' ');
          while (references.length > 8000) {
            chain.shift();
            references = chain.join(' ');
          }
          reply = { inReplyTo: found.message_id, references };
          if (
            input.eventId !== undefined &&
            input.eventId !== found.event_id &&
            (input.documentIds?.length || input.fileIds?.length)
          )
            throw new MailError('invalid_link');
          input = {
            ...input,
            accountId: input.accountId ?? found.account_id,
            contactId:
              input.contactId === undefined
                ? found.contact_id
                : input.contactId,
            eventId:
              input.eventId === undefined ? found.event_id : input.eventId,
          };
        }
        // A contact or event of another tenant is not a link this tenant owns.
        if (input.contactId) {
          const linked = await tx.execute<{ id: string }>(
            sql`SELECT id::text AS id FROM contacts
                 WHERE tenant_id=${tenantId} AND id=${input.contactId}::uuid`,
          );
          if (!linked.rows[0]) throw new MailError('invalid_link');
        }
        if (input.eventId) {
          const linked = await tx.execute<{ id: string }>(
            sql`SELECT id::text AS id FROM events
                 WHERE tenant_id=${tenantId} AND id=${input.eventId}::uuid`,
          );
          if (!linked.rows[0]) throw new MailError('invalid_link');
        }
        // MAIL-EVENT-02: an applied template brings placeholders. They resolve
        // from the linked contact and event like a document mail; one that
        // stays without a value is refused, never sent as literal text.
        const values = await mailValues(tx, {
            id: null,
            grossMinor: 0,
            contactId: input.contactId ?? null,
            eventId: input.eventId ?? null,
          }),
          resolvedSubject = resolveMailSubject(rawSubject, values),
          resolvedBody = resolveMailPlaceholders(
            rawHtml,
            Object.fromEntries(
              Object.entries(values).map(([name, value]) => [
                name,
                mailHtmlValue(value),
              ]),
            ),
          );
        if (
          !saveAsDraft &&
          (resolvedSubject.missing.length || resolvedBody.missing.length)
        )
          throw new MailError('missing_placeholder');
        const subject = resolvedSubject.subject;
        if (subject.length > 998) throw new MailError('invalid_subject');
        // The same sanitizer as the document mail: only the mail allowlist
        // leaves the server, and the text alternative is derived here.
        const signature = await signatureOf(tx, input.signatureId, 'send'),
          signed = withSignature(
            sanitizeMailHtml(resolvedBody.text),
            '',
            signature,
          ),
          html = signed.bodyHtml ?? '',
          text = mailBodyTextFromHtml(html);
        const files = await freezeFiles(
            tx,
            input.fileIds,
            input.eventId ?? null,
          ),
          documents = await freezeDocuments(
            tx,
            input.documentIds ?? [],
            input.eventId ?? null,
          );
        // MAIL-FWD-01: the forwarding switches resolve their addresses here;
        // an unconfigured switch refuses instead of dropping a copy.
        const cc = await resolveForwardCc(tx, tenantId, {
          accounting: input.forwardAccounting,
          userIds: input.forwardUserIds,
        });
        const account = await usableAccount(tx, input.accountId),
          messageId = saveAsDraft ? requestId : randomUUID();
        await reviewed(tx).execute(sql`
          INSERT INTO mail_messages AS m
            (tenant_id,id,account_id,direction,folder,subject,body_text,
             body_html,to_addresses,cc_addresses,contact_id,event_id,
             send_state,in_reply_to,reference_ids)
          VALUES (${tenantId},${messageId}::uuid,${account}::uuid,'out','drafts',
                  ${subject},${text},${html || null},${to},${cc || ''},
                  ${input.contactId ?? null}::uuid,${input.eventId ?? null}::uuid,
                  ${saveAsDraft ? 'none' : 'scheduled'},
                  ${reply?.inReplyTo ?? null},${reply?.references ?? ''})`);
        await insertAttachments(tx, messageId, documents, files);
        await insertInline(tx, messageId, signature?.inline);
        await appendAudit(
          tx,
          tenantId,
          'mail.message_created',
          actorId,
          messageId,
        );
        if (saveAsDraft) return { messageId };
        const job = (await reviewed(tx).execute(sql`
          INSERT INTO mail_outbox AS o
            (tenant_id,id,message_id,idempotency_key,next_attempt_at)
          VALUES (${tenantId},${randomUUID()}::uuid,${messageId}::uuid,${key},
                  coalesce(${sendAtOf(input.sendAt)}::timestamptz, now()))
          ON CONFLICT (tenant_id,idempotency_key) DO NOTHING
          RETURNING ${outboxColumns}`)) as { rows: OutboxQueryRow[] };
        // The tenant lock serialises this path; a conflict can only mean a
        // request id that already belongs to another message.
        if (!job.rows[0]) throw new MailError('idempotency_conflict');
        await appendAudit(
          tx,
          tenantId,
          'mail.send_scheduled',
          actorId,
          job.rows[0].id,
        );
        await finishAnswered(tx, tenantId, actorId, reply?.inReplyTo ?? null);
        return { job: toOutbox(job.rows[0]), created: true };
      }) as Promise<
        Draft extends true
          ? MailDraftReceipt
          : { job: MailOutboxRow; created: boolean }
      >;
    },

    // MAIL-DOC-01: a document send is one explicit gesture: a client request id
    // is the idempotency key, so the same gesture can never become a second
    // order - also after an unclear answer. The attachment references the frozen
    // artefact of a finalized, tenant-owned document; the bytes are read once
    // here to prove they exist and to record their size, and again for every
    // attempt. Nothing is rendered, copied into the database or taken from a
    // user-provided path.
    async scheduleDocumentSend<Draft extends boolean = false>(
      actorId: string,
      input: MailDocumentSendInput,
      saveAsDraft?: Draft,
    ): Promise<Draft extends true ? MailDraftReceipt : MailDocumentSendResult> {
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const requestId = idempotencyKeyOf(input.requestId),
          key = `document-send:${input.documentId}:${requestId}`;
        if (saveAsDraft && (await draftReceipt(tx, requestId)))
          return { messageId: requestId };
        // A replay answers the very same order, even if the document was
        // withdrawn in between: the job already exists and is not re-decided.
        const existing = (await reviewed(tx).execute(sql`
          SELECT ${outboxColumns} FROM mail_outbox o
           WHERE o.tenant_id=${tenantId} AND o.idempotency_key=${key}`)) as {
          rows: OutboxQueryRow[];
        };
        if (!saveAsDraft && existing.rows[0])
          return await documentSendOf(
            tx,
            toOutbox(existing.rows[0]),
            false,
            input.documentId,
          );

        const to = mailAddressList(input.to),
          text = bodyText(input.bodyText ?? '', 20000, 'invalid_body'),
          html = htmlBody(input.bodyHtml, 200000, 'invalid_body');
        // At most one body kind: the formatted body wins nothing silently.
        if (html && text) throw new MailError('invalid_body');
        if (!saveAsDraft && !to) throw new MailError('invalid_recipients');
        const found = await tx.execute<{
          number: string | null;
          state: 'draft' | 'final' | 'withdrawn';
          pdf_hash: string | null;
          gross_minor: string;
          contact_id: string | null;
          event_id: string | null;
          kind: string;
        }>(
          sql`SELECT kind, number, state, pdf_hash, gross_minor,
                     contact_id::text AS contact_id, event_id::text AS event_id
                FROM documents
               WHERE tenant_id=${tenantId} AND id=${input.documentId}::uuid`,
        );
        const document = found.rows[0];
        // Another tenant's row is missing, never forbidden: no leak.
        if (!document) throw new MailError('not_found');
        // Only the frozen artefact of a final row may travel. A draft has none,
        // a withdrawn document is no longer a valid document to hand out.
        if (
          document.state !== 'final' ||
          !document.number ||
          !document.pdf_hash
        )
          throw new MailError('not_final');
        if (!store) throw new MailError('attachment_unavailable');
        let bytes: Buffer;
        try {
          bytes = await readDocumentPdf(store, document.pdf_hash);
        } catch {
          throw new MailError('attachment_unavailable');
        }
        if (!bytes.byteLength || bytes.byteLength > maxMailAttachmentBytes)
          throw new MailError('attachment_unavailable');

        // MAIL-TPL-01d: every chosen library file is checked again here and
        // frozen by its storage key. An unavailable file refuses the whole
        // order - the transaction leaves no message behind - and is never
        // silently dropped.
        const attachDocument = input.attachDocument ?? true,
          files = await freezeFiles(tx, input.fileIds, document.event_id),
          extraDocuments = await freezeDocuments(
            tx,
            (input.documentIds ?? []).filter((id) => id !== input.documentId),
            document.event_id,
          );

        let confirm: ConfirmLink | null = null;
        if (input.confirmOnline) {
          if (!gatewayOrigin) throw new MailError('portal_unavailable');
          if (!confirmable(document)) throw new MailError('not_confirmable');
          const at = new Date(),
            eventId = document.event_id!;
          try {
            confirm = {
              link: portalUrl(
                gatewayOrigin,
                await offerPortalConfirmation(
                  tx,
                  tenantId,
                  actorId,
                  eventId,
                  input.documentId,
                  at,
                  (event) => portalExpiry(at, event),
                ),
              ),
              informal: await isInformal(tx, tenantId, eventId),
              kind: document.kind,
            };
          } catch (error) {
            if (error instanceof PortalBookingError)
              throw new MailError(
                error.message === 'already_confirmed'
                  ? 'already_confirmed'
                  : 'not_confirmable',
              );
            throw error;
          }
        }
        const account = await usableAccount(tx, input.accountId),
          messageId = saveAsDraft ? requestId : randomUUID(),
          filename = attachmentFileName(document.number),
          // MAIL-EDITOR-01/MAIL-TPL-01c: resolve subject and body, sanitize
          // and derive - on the server.
          content = await documentMailContent(
            tx,
            {
              id: input.documentId,
              number: document.number,
              grossMinor: Number(document.gross_minor),
              contactId: document.contact_id,
              eventId: document.event_id,
            },
            {
              subject: input.subject ?? null,
              bodyHtml: html || null,
              bodyText: text || null,
            },
            confirm,
          );
        const signature = await signatureOf(tx, input.signatureId, 'send'),
          signed = withSignature(content.bodyHtml, content.bodyText, signature);
        // MAIL-FWD-01: the forwarding switches resolve their addresses here;
        // an unconfigured switch refuses instead of dropping a copy.
        const cc = await resolveForwardCc(tx, tenantId, {
          accounting: input.forwardAccounting,
          userIds: input.forwardUserIds,
        });
        const inserted = (await reviewed(tx).execute(sql`
          INSERT INTO mail_messages AS m
            (tenant_id,id,account_id,direction,folder,subject,body_text,
             body_html,to_addresses,cc_addresses,contact_id,event_id)
          VALUES (${tenantId},${messageId}::uuid,${account}::uuid,'out','drafts',
                  ${content.subject},${signed.bodyText},${signed.bodyHtml},${to},
                  ${cc || ''},
                  ${document.contact_id}::uuid,${document.event_id}::uuid)
          RETURNING ${messageColumns}`)) as { rows: MessageQueryRow[] };
        // ATTACH-01a: the document itself travels only on request - removing
        // it is an explicit decision and never a silent drop.
        if (attachDocument)
          await reviewed(tx).execute(sql`
            INSERT INTO mail_attachments
              (tenant_id,message_id,document_id,pdf_hash,filename,media_type,size_bytes)
            VALUES (${tenantId},${messageId}::uuid,${input.documentId}::uuid,
                    ${document.pdf_hash},${filename},'application/pdf',
                    ${bytes.byteLength})`);
        await insertAttachments(tx, messageId, extraDocuments, files);
        await insertInline(tx, messageId, signature?.inline);
        if (saveAsDraft) {
          await appendAudit(
            tx,
            tenantId,
            'mail.message_created',
            actorId,
            messageId,
          );
          return { messageId };
        }
        const job = (await reviewed(tx).execute(sql`
          INSERT INTO mail_outbox AS o
            (tenant_id,id,message_id,idempotency_key,next_attempt_at)
          VALUES (${tenantId},${randomUUID()}::uuid,${messageId}::uuid,${key},
                  coalesce(${sendAtOf(input.sendAt)}::timestamptz, now()))
          ON CONFLICT (tenant_id,idempotency_key) DO NOTHING
          RETURNING ${outboxColumns}`)) as { rows: OutboxQueryRow[] };
        // The tenant lock serialises this path; a conflict can only mean a
        // request id that already belongs to another message. Rolling back
        // removes the message and attachment again.
        if (!job.rows[0]) throw new MailError('idempotency_conflict');
        await tx.execute(
          sql`UPDATE mail_messages SET send_state='scheduled', updated_at=now()
               WHERE tenant_id=${tenantId} AND id=${messageId}::uuid`,
        );
        await appendAudit(
          tx,
          tenantId,
          'mail.document_send_scheduled',
          actorId,
          job.rows[0].id,
        );
        return {
          job: toOutbox(job.rows[0]),
          messageId: inserted.rows[0]!.id,
          attachment: attachDocument
            ? {
                documentId: input.documentId,
                filename,
                mediaType: 'application/pdf' as const,
                sizeBytes: bytes.byteLength,
              }
            : null,
          files: files.map(
            ({ libraryFileId, filename: name, mediaType, sizeBytes }) => ({
              libraryFileId,
              filename: name,
              mediaType,
              sizeBytes,
            }),
          ),
          created: true,
        };
      }) as Promise<
        Draft extends true ? MailDraftReceipt : MailDocumentSendResult
      >;
    },

    // MAIL-EDITOR-01: the read-only twin of the send above. The same document
    // checks and the same content assembly - but no order, no attachment
    // check, no audit and no row of any kind.
    async previewDocumentSend(
      input: MailDocumentPreviewInput,
    ): Promise<MailDocumentPreview> {
      return db.transaction(async (tx) => {
        const text = bodyText(input.bodyText ?? '', 20000, 'invalid_body'),
          html = htmlBody(input.bodyHtml, 200000, 'invalid_body');
        if (html && text) throw new MailError('invalid_body');
        const found = await tx.execute<{
          number: string | null;
          state: 'draft' | 'final' | 'withdrawn';
          gross_minor: string;
          contact_id: string | null;
          event_id: string | null;
          kind: string;
        }>(
          sql`SELECT kind, number, state, gross_minor,
                     contact_id::text AS contact_id, event_id::text AS event_id
                FROM documents
               WHERE tenant_id=${tenantId} AND id=${input.documentId}::uuid`,
        );
        const document = found.rows[0];
        // Another tenant's row is missing, never forbidden: no leak.
        if (!document) throw new MailError('not_found');
        // A draft has no final content to preview honestly.
        if (document.state !== 'final' || !document.number)
          throw new MailError('not_final');
        const content = await documentMailContent(
          tx,
          {
            id: input.documentId,
            number: document.number,
            grossMinor: Number(document.gross_minor),
            contactId: document.contact_id,
            eventId: document.event_id,
          },
          {
            subject: input.subject ?? null,
            bodyHtml: html || null,
            bodyText: text || null,
          },
          // Nothing is created for a preview: without a link it says so.
          input.confirmOnline && gatewayOrigin && confirmable(document)
            ? {
                link: portalUrl(
                  gatewayOrigin,
                  (await activePortalToken(
                    tx,
                    tenantId,
                    document.event_id!,
                    new Date(),
                  )) ?? 'wird-beim-Senden-erstellt',
                ),
                informal: await isInformal(tx, tenantId, document.event_id!),
                kind: document.kind,
              }
            : null,
        );
        const signed = withSignature(
          content.bodyHtml,
          content.bodyText,
          await signatureOf(tx, input.signatureId, 'preview'),
        );
        return {
          subject: content.subject,
          bodyHtml: signed.bodyHtml,
          bodyText: signed.bodyText,
          missing: content.missing,
        };
      });
    },

    // MAIL-021-B: the only way out of `uncertain`. A terminal unclear outcome is
    // never restarted by the loop, so an operator must decide it - and that
    // decision is audited on its own. The same job goes back to `pending`; no
    // second order and no second idempotency key exists for this attempt.
    async retryUncertainSend(
      actorId: string,
      outboxId: string,
    ): Promise<MailOutboxRow> {
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const found = await tx.execute<{
          state: MailOutboxState;
          message_id: string;
        }>(
          sql`SELECT state, message_id::text AS message_id FROM mail_outbox
               WHERE tenant_id=${tenantId} AND id=${outboxId}::uuid FOR UPDATE`,
        );
        const current = found.rows[0];
        // Another tenant's job is missing, never forbidden: no leak.
        if (!current) throw new MailError('not_found');
        if (current.state !== 'uncertain') throw new MailError('not_retryable');
        const updated = (await reviewed(tx).execute(sql`
          UPDATE mail_outbox o
             SET state='pending', next_attempt_at=now(), locked_at=NULL,
                 last_error_code=NULL, updated_at=now()
           WHERE o.tenant_id=${tenantId} AND o.id=${outboxId}::uuid
             AND o.state='uncertain'
          RETURNING ${outboxColumns}`)) as { rows: OutboxQueryRow[] };
        const row = updated.rows[0];
        if (!row) throw new MailError('not_retryable');
        await tx.execute(
          sql`UPDATE mail_messages SET send_state='scheduled', updated_at=now()
               WHERE tenant_id=${tenantId} AND id=${current.message_id}::uuid`,
        );
        await appendAudit(tx, tenantId, 'mail.send_retry', actorId, outboxId);
        return toOutbox(row);
      });
    },
  };
}

function requireKey(key: Uint8Array | null): Uint8Array {
  if (!key) throw new MailError('encryption_unavailable');
  return key;
}

// Claims one due job with a two minute lease and SKIP LOCKED. A `sending` row is
// only reclaimable after its lease expired, so a crashed worker's job resumes
// on restart, while a parallel worker never touches the same row.
export async function claimMailOutboxJob(
  client: PoolClient,
): Promise<ClaimedMailOutboxJob | null> {
  const claim = await client.query<{
    tenant_id: string;
    id: string;
    message_id: string;
    attempts: number;
  }>(
    `WITH picked AS (
       SELECT o.tenant_id, o.id FROM mail_outbox o
        WHERE o.state IN ('pending','sending','failed')
          AND o.next_attempt_at <= now()
          AND (o.locked_at IS NULL OR o.locked_at < now()-interval '2 minutes')
        ORDER BY o.created_at
        FOR UPDATE SKIP LOCKED LIMIT 1)
     UPDATE mail_outbox o
        SET state='sending', attempts=o.attempts+1, locked_at=now(),
            last_error_code=NULL, updated_at=now()
       FROM picked p
      WHERE o.tenant_id=p.tenant_id AND o.id=p.id
        AND o.state IN ('pending','sending','failed')
     RETURNING o.tenant_id, o.id, o.message_id, o.attempts`,
  );
  const row = claim.rows[0];
  if (!row) return null;
  // IMAP-03a: a stable Message-ID, fixed before the first attempt, so a reply
  // finds its event through In-Reply-To and a retry sends the very same id.
  await client.query(
    `UPDATE mail_messages m SET send_state='sending', updated_at=now(),
            message_id=coalesce(m.message_id, '<' || m.id || '@' ||
              coalesce(nullif(split_part(a.from_address,'@',2),''),
                nullif(split_part(m.from_address,'@',2),''),'auftragskompass.invalid') || '>')
       FROM mail_accounts a
      WHERE m.tenant_id=$1 AND m.id=$2 AND a.tenant_id=m.tenant_id AND a.id=m.account_id
        AND m.send_state IN ('none','scheduled','failed')`,
    [row.tenant_id, row.message_id],
  );
  return {
    tenantId: row.tenant_id,
    id: row.id,
    messageId: row.message_id,
    attempts: row.attempts,
  };
}

// One attempt of this tenant's job: everything the adapter needs, read in a
// single statement so a message or account removed in between cannot produce a
// half attempt.
type MailAttempt =
  | {
      account: MailSenderAccount;
      envelope: MailSendEnvelope;
      content: MailSendContent;
    }
  | {
      problem:
        MailSendFailureCode | 'provider_missing' | 'encryption_unavailable';
    };

type AttemptRow = {
  idempotency_key: string;
  subject: string;
  body_text: string;
  body_html: string | null;
  from_address: string;
  to_addresses: string;
  cc_addresses: string;
  bcc_addresses: string;
  message_id: string | null;
  in_reply_to: string | null;
  reference_ids: string;
  enabled: boolean;
  smtp_host: string;
  smtp_port: number | null;
  smtp_security: MailSmtpSecurity;
  from_name: string;
  account_from_address: string;
  account_bcc_address: string;
  reply_to_address: string;
  username: string;
  secret_ciphertext: Buffer | null;
  secret_nonce: Buffer | null;
  secret_tag: Buffer | null;
};

function addressesOf(value: string): string[] {
  return value.trim()
    ? value
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
    : [];
}

type AttemptAttachmentRow = {
  document_id: string;
  pdf_hash: string;
  filename: string;
  media_type: string;
};

async function prepareMailAttempt(
  client: PoolClient,
  job: ClaimedMailOutboxJob,
  key: Uint8Array | null,
  store: StorageAdapter | null,
  noticeOrigin: string,
): Promise<MailAttempt> {
  const { rows } = await client.query<AttemptRow>(
    `SELECT o.idempotency_key, m.subject, m.body_text, m.body_html, m.from_address, m.to_addresses,
            m.cc_addresses, m.bcc_addresses, m.message_id,
            m.in_reply_to, m.reference_ids,
            a.enabled, a.smtp_host, a.smtp_port, a.smtp_security, a.from_name,
            a.from_address AS account_from_address, a.username,
            a.bcc_address AS account_bcc_address, a.reply_to_address,
            a.secret_ciphertext, a.secret_nonce, a.secret_tag
       FROM mail_outbox o
       JOIN mail_messages m ON m.tenant_id=o.tenant_id AND m.id=o.message_id
       JOIN mail_accounts a ON a.tenant_id=m.tenant_id AND a.id=m.account_id
      WHERE o.tenant_id=$1 AND o.id=$2`,
    [job.tenantId, job.id],
  );
  const row = rows[0];
  if (!row) return { problem: 'internal' };
  // A paused or hostless account is not a provider: say so instead of guessing.
  if (!row.enabled || !row.smtp_host) return { problem: 'provider_missing' };
  if (!row.secret_ciphertext || !row.secret_nonce || !row.secret_tag || !key)
    return { problem: 'encryption_unavailable' };
  let secret: string;
  try {
    // Same AES-256-GCM envelope as the Telegram token: one crypto, one key.
    secret = decryptTelegramToken(
      {
        ciphertext: row.secret_ciphertext,
        nonce: row.secret_nonce,
        tag: row.secret_tag,
      },
      key,
    );
  } catch {
    return { problem: 'encryption_unavailable' };
  }
  // The sender identity: the message's own address first, then the account's
  // configured one, then the username. The display name decorates the header
  // only; the envelope always carries the bare address.
  const from =
    row.from_address.trim() ||
    row.account_from_address.trim() ||
    row.username.trim();
  const to = addressesOf(row.to_addresses);
  if (!from) return { problem: 'provider_missing' };
  if (!to.length) return { problem: 'internal' };
  // MAIL-DOC-01: an attachment is a reference to one frozen artefact. The bytes
  // are read here, once per attempt, from the content-addressed store - never
  // from a path, never from a second rendering of the document.
  const references = await client.query<AttemptAttachmentRow>(
    `SELECT document_id::text, pdf_hash, filename, media_type
       FROM mail_attachments
      WHERE tenant_id=$1 AND message_id=$2
      ORDER BY filename`,
    [job.tenantId, job.messageId],
  );
  const attachments: MailSendAttachment[] = [];
  if (references.rows.length && !store)
    return { problem: 'attachment_unavailable' };
  for (const reference of references.rows) {
    try {
      attachments.push({
        filename: reference.filename,
        content: await readDocumentPdf(store!, reference.pdf_hash),
        contentType: reference.media_type,
      });
    } catch {
      // A referenced document that cannot be read is a definite non-delivery:
      // the mail must not go out without the document it announces.
      return { problem: 'attachment_unavailable' };
    }
  }
  // MAIL-TPL-01d: library files travel from the same store through their
  // frozen key, and every attempt verifies the recorded hash - a replaced or
  // corrupted file is a named failure and never the wrong bytes.
  const fileReferences = await client.query<{
    filename: string;
    media_type: string;
    storage_key: string;
    sha256: string;
  }>(
    `SELECT filename, media_type, storage_key, sha256
       FROM mail_file_attachments
      WHERE tenant_id=$1 AND message_id=$2
      ORDER BY filename`,
    [job.tenantId, job.messageId],
  );
  if (fileReferences.rows.length && !store)
    return { problem: 'attachment_unavailable' };
  for (const reference of fileReferences.rows) {
    try {
      const content = await store!.read(reference.storage_key);
      if (
        content.byteLength <= 0 ||
        content.byteLength > maxMailAttachmentBytes ||
        createHash('sha256').update(content).digest('hex') !== reference.sha256
      )
        return { problem: 'attachment_unavailable' };
      attachments.push({
        filename: reference.filename,
        content,
        contentType: reference.media_type,
      });
    } catch {
      return { problem: 'attachment_unavailable' };
    }
  }
  // MAIL-SIG-01b: the frozen signature logo, verified like a library file.
  const inlineImages = await client.query<{
    content_id: string;
    filename: string;
    media_type: string;
    storage_key: string;
    sha256: string;
  }>(
    `SELECT content_id, filename, media_type, storage_key, sha256
       FROM mail_inline_images
      WHERE tenant_id=$1 AND message_id=$2
      ORDER BY content_id`,
    [job.tenantId, job.messageId],
  );
  if (inlineImages.rows.length && !store)
    return { problem: 'attachment_unavailable' };
  for (const image of inlineImages.rows) {
    try {
      const content = await store!.read(image.storage_key);
      if (createHash('sha256').update(content).digest('hex') !== image.sha256)
        return { problem: 'attachment_unavailable' };
      attachments.push({
        filename: image.filename,
        content,
        contentType: image.media_type,
        cid: image.content_id,
      });
    } catch {
      return { problem: 'attachment_unavailable' };
    }
  }
  // The local receipt precedes event creation. Refresh the notification at
  // dispatch, as Telegram does, and keep the original snapshot as a fallback.
  if (noticeOrigin && row.idempotency_key.startsWith(inquiryEmailKeyPrefix)) {
    const notice = await renderQueuedInquiryEmail(
      client,
      job.tenantId,
      row.idempotency_key,
      noticeOrigin,
    ).catch(() => null);
    if (notice) {
      await client.query(
        `UPDATE mail_messages SET body_text=$3, body_html=$4
          WHERE tenant_id=$1 AND id=$2 AND send_state='sending'`,
        [job.tenantId, job.messageId, notice.text, notice.html],
      );
      row.body_text = notice.text;
      row.body_html = notice.html;
    }
  }
  return {
    account: {
      host: row.smtp_host,
      port: row.smtp_port,
      username: row.username,
      secret,
      security: row.smtp_security,
    },
    envelope: {
      from,
      fromName: row.from_name.trim() || undefined,
      to,
      cc: addressesOf(row.cc_addresses),
      // IMAP-01: the account's blind copy joins the mail's own, once.
      bcc: [
        ...new Set([
          ...addressesOf(row.bcc_addresses),
          ...addressesOf(row.account_bcc_address),
        ]),
      ],
      ...(row.reply_to_address.trim()
        ? { replyTo: row.reply_to_address.trim() }
        : {}),
    },
    content: {
      subject: row.subject,
      text: row.body_text,
      html: row.body_html,
      messageId: row.message_id,
      // MAIL-REPLY-01: thread the reply under the customer's mail.
      ...(row.in_reply_to ? { inReplyTo: row.in_reply_to } : {}),
      ...(row.reference_ids.trim()
        ? { references: row.reference_ids.trim() }
        : {}),
      ...(attachments.length ? { attachments } : {}),
    },
  };
}

type MailOutcome =
  | { state: 'sent' }
  | { state: 'failed'; code: string }
  | { state: 'uncertain' };

function failureOf(code: string): MailOutboxFailure {
  if (code === 'provider_missing') return { type: 'provider_missing' };
  if (code === 'encryption_unavailable')
    return { type: 'encryption_unavailable' };
  return { type: 'failed', code: code as MailSendFailureCode };
}

// The row and the message state move in one transaction. A claimed job whose
// lease was taken over by a restarted worker keeps what the other worker wrote:
// every statement is bound to `state='sending'`, so an old attempt can never
// overwrite a newer outcome.
async function finalizeMailOutboxAttempt(
  client: PoolClient,
  job: ClaimedMailOutboxJob,
  outcome: MailOutcome,
): Promise<void> {
  if (outcome.state === 'sent') {
    const closed = await client.query(
      `UPDATE mail_outbox
          SET state='sent', sent_at=now(), locked_at=NULL,
              last_error_code=NULL, updated_at=now()
        WHERE tenant_id=$1 AND id=$2 AND state='sending'`,
      [job.tenantId, job.id],
    );
    await client.query(
      `UPDATE mail_messages m
          SET send_state='sent', sent_at=now(), updated_at=now(),
              folder=CASE WHEN m.folder='drafts' THEN 'sent' ELSE m.folder END
         FROM mail_outbox o
        WHERE o.tenant_id=$1 AND o.id=$2 AND o.state='sent'
          AND m.tenant_id=o.tenant_id AND m.id=o.message_id`,
      [job.tenantId, job.id],
    );
    if (closed.rowCount) {
      await client.query(
        `INSERT INTO audit_events (tenant_id, actor_id, action, record_id)
         VALUES ($1, NULL, 'mail.sent', $2)`,
        [job.tenantId, job.id],
      );
      // Only attached PDFs count. Lock the document rows in a consistent order
      // when two different mails include some of the same documents.
      await client.query(
        `WITH attached AS MATERIALIZED (
           SELECT d.id, (d.kind='offer' AND d.state='final' AND d.offer_status IS NULL) AS mark_offer
             FROM mail_attachments a
             JOIN documents d ON d.tenant_id=a.tenant_id AND d.id=a.document_id AND d.pdf_hash=a.pdf_hash
            WHERE a.tenant_id=$1 AND a.message_id=$2
              AND d.state<>'draft' AND d.mail_sent_at IS NULL
            ORDER BY d.id FOR UPDATE OF d
         ), marked AS (
           UPDATE documents d
              SET mail_sent_at=now(),
                  offer_status=CASE WHEN a.mark_offer THEN 'sent' ELSE d.offer_status END,
                  status_changed_at=CASE WHEN a.mark_offer THEN now() ELSE d.status_changed_at END,
                  version=CASE WHEN a.mark_offer THEN d.version+1 ELSE d.version END
             FROM attached a WHERE d.tenant_id=$1 AND d.id=a.id
           RETURNING d.id
         )
         INSERT INTO audit_events (tenant_id, actor_id, action, record_id)
         SELECT $1, NULL, 'document.sent', id FROM marked`,
        [job.tenantId, job.messageId],
      );
    }
    return;
  }
  if (outcome.state === 'failed')
    await client.query(
      `UPDATE mail_outbox
          SET state='failed', last_error_code=$3, locked_at=NULL,
              next_attempt_at=now()+make_interval(secs=>$4::int),
              updated_at=now()
        WHERE tenant_id=$1 AND id=$2 AND state='sending'`,
      [
        job.tenantId,
        job.id,
        outcome.code,
        mailOutboxRetryDelaySeconds(job.attempts),
      ],
    );
  else
    await client.query(
      `UPDATE mail_outbox
          SET state='uncertain', last_error_code='provider_uncertain',
              locked_at=NULL, updated_at=now()
        WHERE tenant_id=$1 AND id=$2 AND state='sending'`,
      [job.tenantId, job.id],
    );
  await client.query(
    `UPDATE mail_messages m SET send_state=$3, updated_at=now()
       FROM mail_outbox o
      WHERE o.tenant_id=$1 AND o.id=$2 AND o.state=$3
        AND m.tenant_id=o.tenant_id AND m.id=o.message_id`,
    [job.tenantId, job.id, outcome.state],
  );
}

// One honest pass. The job is claimed, handed to the adapter once, and the
// outcome is written down: `sent` for an accepted message, `failed` with a
// redacted category and the usual backoff for a definite refusal, and
// `uncertain` - terminal - when the provider may have taken the message.
export async function runMailOutboxPass(
  pool: Pool,
  reportError: (failure: MailOutboxFailure) => void = () => {},
  config: MailOutboxConfig = {},
): Promise<boolean> {
  const client = await pool.connect();
  try {
    let job: ClaimedMailOutboxJob | null = null;
    try {
      await client.query('BEGIN');
      job = await claimMailOutboxJob(client);
      await client.query('COMMIT');
    } catch {
      await client.query('ROLLBACK').catch(() => {});
      reportError({ type: 'database', stage: 'claim' });
      return false;
    }
    if (!job) return false;
    const claimed = job;
    const conclude = async (
      outcome: MailOutcome,
      failure: MailOutboxFailure | null,
    ) => {
      try {
        await client.query('BEGIN');
        await finalizeMailOutboxAttempt(client, claimed, outcome);
        await client.query('COMMIT');
      } catch {
        await client.query('ROLLBACK').catch(() => {});
        reportError({ type: 'database', stage: 'finalize' });
        return false;
      }
      if (failure) reportError(failure);
      return true;
    };
    const { createSender, key, store, noticeOrigin = '' } = config;
    // Without an adapter nothing can leave the machine: the job says so.
    if (!createSender)
      return conclude(
        { state: 'failed', code: 'provider_missing' },
        {
          type: 'provider_missing',
        },
      );
    let attempt: MailAttempt;
    try {
      attempt = await prepareMailAttempt(
        client,
        claimed,
        key ?? null,
        store ?? null,
        noticeOrigin,
      );
    } catch {
      // The attempt never began. The job keeps its lease and is retried after
      // it expires, exactly like a crashed worker.
      reportError({ type: 'database', stage: 'finalize' });
      return false;
    }
    if ('problem' in attempt)
      return conclude(
        { state: 'failed', code: attempt.problem },
        failureOf(attempt.problem),
      );
    let result: MailSendResult;
    try {
      result = await createSender(attempt.account).send(
        attempt.envelope,
        attempt.content,
      );
    } catch {
      // An adapter that throws did not tell us what happened: never retry blind.
      result = 'uncertain';
    }
    if (result === 'sent') return conclude({ state: 'sent' }, null);
    if (result === 'uncertain')
      return conclude({ state: 'uncertain' }, { type: 'uncertain' });
    return conclude(
      { state: 'failed', code: result.failed },
      {
        type: 'failed',
        code: result.failed,
      },
    );
  } finally {
    client.release();
  }
}

export function startMailOutbox(
  pool: Pool,
  reportError: (failure: MailOutboxFailure) => void = () => {},
  intervalMs = 5000,
  config: MailOutboxConfig = {},
) {
  let pending: Promise<void> | null = null;
  const run = () => {
    if (pending) return;
    pending = runMailOutboxPass(pool, reportError, config)
      .then(() => {})
      .catch(() => reportError({ type: 'database', stage: 'claim' }))
      .finally(() => {
        pending = null;
      });
  };
  run();
  const timer = setInterval(run, intervalMs);
  timer.unref();
  return {
    // Exactly like the Telegram loop: a provider failure is a job state, not a
    // reason to pull the worker's readiness down.
    ready: () => true,
    stop: async () => {
      clearInterval(timer);
      await pending;
    },
  };
}

const nullableText = { anyOf: [{ type: 'string' }, { type: 'null' }] },
  nullableUuid = {
    anyOf: [{ type: 'string', format: 'uuid' }, { type: 'null' }],
  };
const summarySchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'id',
    'accountId',
    'direction',
    'folder',
    'editState',
    'sendState',
    'subject',
    'from',
    'to',
    'contactId',
    'eventId',
    'threadKey',
    'createdAt',
    'sentAt',
    'sendErrorCode',
    'scheduledFor',
    'suggestedEventId',
    'suggestedEventName',
    'contactName',
    'eventName',
    'eventDate',
    'hasAttachments',
    'removedFromInbox',
  ],
  properties: {
    id: { type: 'string', format: 'uuid' },
    accountId: { type: 'string', format: 'uuid' },
    direction: { type: 'string', enum: [...mailDirections] },
    folder: { type: 'string', enum: [...mailFolders] },
    editState: { type: 'string', enum: [...mailEditStates] },
    sendState: { type: 'string', enum: [...mailSendStates] },
    subject: { type: 'string' },
    from: { type: 'string' },
    to: { type: 'string' },
    contactId: nullableUuid,
    eventId: nullableUuid,
    threadKey: nullableText,
    createdAt: { type: 'string', format: 'date-time' },
    sentAt: nullableText,
    sendErrorCode: nullableText,
    scheduledFor: nullableText,
    suggestedEventId: nullableUuid,
    suggestedEventName: nullableText,
    contactName: nullableText,
    eventName: nullableText,
    eventDate: nullableText,
    hasAttachments: { type: 'boolean' },
    preview: { type: 'string' },
    removedFromInbox: { type: 'boolean' },
  },
} as const;
// QW5: an ISO instant or null; the repository checks it is a future time.
const sendAtSchema = {
  anyOf: [{ type: 'string', format: 'date-time' }, { type: 'null' }],
};
const outboxSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'id',
    'messageId',
    'idempotencyKey',
    'state',
    'attempts',
    'nextAttemptAt',
    'lastErrorCode',
    'createdAt',
    'sentAt',
  ],
  properties: {
    id: { type: 'string', format: 'uuid' },
    messageId: { type: 'string', format: 'uuid' },
    idempotencyKey: { type: 'string' },
    state: { type: 'string', enum: [...mailOutboxStates] },
    attempts: { type: 'integer', minimum: 0 },
    nextAttemptAt: { type: 'string', format: 'date-time' },
    lastErrorCode: nullableText,
    createdAt: { type: 'string', format: 'date-time' },
    sentAt: nullableText,
  },
} as const;
const draftReceiptSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['messageId'],
  properties: { messageId: { type: 'string', format: 'uuid' } },
};
const detailSchema = {
  ...summarySchema,
  required: [
    ...summarySchema.required,
    'revision',
    'bodyText',
    'bodyHtml',
    'cc',
    'bcc',
    'messageId',
    'imapUid',
    'outbox',
    'inboundAttachments',
  ],
  properties: {
    ...summarySchema.properties,
    revision: { type: 'string' },
    bodyText: { type: 'string' },
    bodyHtml: nullableText,
    cc: { type: 'string' },
    bcc: { type: 'string' },
    messageId: nullableText,
    imapUid: { anyOf: [{ type: 'integer', minimum: 0 }, { type: 'null' }] },
    outbox: { anyOf: [outboxSchema, { type: 'null' }] },
    outgoingAttachments: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'id', 'filename'],
        properties: {
          kind: { type: 'string', enum: ['doc', 'file'] },
          id: { type: 'string', format: 'uuid' },
          filename: { type: 'string' },
        },
      },
    },
    inboundAttachments: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'filename', 'sizeBytes', 'state', 'mediaType'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          filename: { type: 'string' },
          sizeBytes: { type: 'integer', minimum: 0 },
          state: {
            type: 'string',
            enum: ['available', 'blocked_type', 'blocked_size', 'unavailable'],
          },
          mediaType: nullableText,
        },
      },
    },
  },
} as const;
// MAIL-DOC-01: the answer names the frozen artefact by its document and file
// name - never its bytes, its hash or any content of the document.
const attachmentSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['documentId', 'filename', 'mediaType', 'sizeBytes'],
  properties: {
    documentId: { type: 'string', format: 'uuid' },
    filename: { type: 'string' },
    mediaType: { type: 'string', const: 'application/pdf' },
    sizeBytes: { type: 'integer', minimum: 1 },
  },
} as const;
const fileAttachmentSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['libraryFileId', 'filename', 'mediaType', 'sizeBytes'],
  properties: {
    libraryFileId: { type: 'string', format: 'uuid' },
    filename: { type: 'string' },
    mediaType: { type: 'string' },
    sizeBytes: { type: 'integer', minimum: 1 },
  },
} as const;
const documentSendSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['messageId', 'job', 'attachment', 'files'],
  properties: {
    messageId: { type: 'string', format: 'uuid' },
    job: outboxSchema,
    // ATTACH-01a: null when the chosen document does not travel.
    attachment: { anyOf: [attachmentSchema, { type: 'null' }] },
    files: { type: 'array', maxItems: 20, items: fileAttachmentSchema },
  },
} as const;
// MAIL-ACCOUNT-01: an account answer is this whitelist and nothing else - the
// sealed secret columns have no schema entry, so they can never serialize.
const accountSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'id',
    'name',
    'provider',
    'imapHost',
    'imapPort',
    'smtpHost',
    'smtpPort',
    'fromName',
    'fromAddress',
    'smtpSecurity',
    'username',
    'bccAddress',
    'replyToAddress',
    'description',
    'enabled',
    'hasSecret',
  ],
  properties: {
    id: { type: 'string', format: 'uuid' },
    name: { type: 'string' },
    provider: { type: 'string' },
    imapHost: { type: 'string' },
    imapPort: { anyOf: [{ type: 'integer', minimum: 1 }, { type: 'null' }] },
    smtpHost: { type: 'string' },
    smtpPort: { anyOf: [{ type: 'integer', minimum: 1 }, { type: 'null' }] },
    fromName: { type: 'string' },
    fromAddress: { type: 'string' },
    smtpSecurity: { type: 'string', enum: [...mailSmtpSecurities] },
    username: { type: 'string' },
    bccAddress: { type: 'string' },
    replyToAddress: { type: 'string' },
    description: { type: 'string' },
    enabled: { type: 'boolean' },
    hasSecret: { type: 'boolean' },
  },
} as const;
const accountBodySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'fromAddress', 'smtpHost', 'smtpPort', 'smtpSecurity'],
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 200 },
    provider: { type: 'string', maxLength: 100 },
    imapHost: { type: 'string', maxLength: 255 },
    imapPort: { type: 'integer', minimum: 1, maximum: 65535 },
    smtpHost: { type: 'string', minLength: 1, maxLength: 255 },
    smtpPort: { type: 'integer', minimum: 1, maximum: 65535 },
    fromName: { type: 'string', maxLength: 200 },
    fromAddress: { type: 'string', minLength: 3, maxLength: 254 },
    smtpSecurity: { type: 'string', enum: [...mailSmtpSecurities] },
    username: { type: 'string', maxLength: 255 },
    bccAddress: { type: 'string', maxLength: 254 },
    replyToAddress: { type: 'string', maxLength: 254 },
    description: { type: 'string', maxLength: 200 },
    // Omitted or empty keeps an existing secret; only a non-empty one replaces.
    secret: { type: 'string', maxLength: 512 },
    enabled: { type: 'boolean' },
  },
} as const;

export function registerMailRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
  // MAIL-ACCOUNT-01: the same AES-GCM key that seals the Telegram token seals
  // account secrets; without it the account routes fail closed (503).
  options: {
    store?: StorageAdapter | null;
    key?: Uint8Array | null;
    /** MAIL-EDITOR-01: admin origin for {{documentLink}}. */
    origin?: string;
    /** PORTAL-09: the public gateway for {{portalLink}}. */
    gatewayOrigin?: string;
  } = {},
) {
  const repo = mailRepository(pool, tenantId, options.key ?? null, {
      store: options.store ?? null,
      origin: options.origin ?? '',
      gatewayOrigin: options.gatewayOrigin ?? '',
    }),
    params = {
      type: 'object',
      required: ['id'],
      properties: { id: { type: 'string', format: 'uuid' } },
    },
    nullableUuidParam = {
      type: 'string',
      format: 'uuid',
    };
  function failure(error: unknown, reply: FastifyReply) {
    if (error instanceof AccessError)
      return reply.code(403).send({ error: 'forbidden' });
    if (error instanceof MailError) {
      if (error.reason === 'not_found')
        return reply.code(404).send({ error: 'not_found' });
      // No key is sealed for this deployment, not a bad request.
      if (error.reason === 'encryption_unavailable')
        return reply.code(503).send({ error: 'encryption_unavailable' });
      // The target exists but cannot be sent from its current state.
      if (
        [
          'not_sendable',
          'not_retryable',
          'not_final',
          'attachment_unavailable',
          'forward_unavailable',
          'idempotency_conflict',
          'already_exists',
          'not_scheduled',
          'contact_required',
          'portal_unavailable',
          'not_confirmable',
          'already_confirmed',
        ].includes(error.reason)
      )
        return reply.code(409).send({ error: error.reason });
      return reply.code(400).send({ error: error.reason });
    }
    // MAIL-UX-02: an unexpected failure is neither a bad request nor a
    // foreign Fastify body. The client names every code it knows, so this
    // answer carries a stable `internal` and the full error stays in the
    // server log where it belongs - never in the reply.
    reply.log.error({ err: error }, 'mail route failed unexpectedly');
    return reply.code(500).send({ error: 'internal' });
  }
  // Address matches are suggestions. Return only the context needed to choose
  // an event, scoped to the current tenant and only for authenticated members.
  app.get<{ Querystring: { q: string; suggestedId?: string } }>(
    '/api/v1/mail/event-choices',
    {
      schema: {
        querystring: {
          type: 'object',
          required: ['q'],
          properties: {
            q: { type: 'string', minLength: 2, maxLength: 200 },
            suggestedId: { type: 'string', format: 'uuid' },
          },
        },
        response: {
          200: {
            type: 'object',
            additionalProperties: false,
            required: ['events', 'total'],
            properties: {
              total: { type: 'integer' },
              events: {
                type: 'array',
                items: {
                  type: 'object',
                  additionalProperties: false,
                  required: [
                    'id',
                    'name',
                    'status',
                    'stateId',
                    'eventDate',
                    'locationName',
                    'contactName',
                  ],
                  properties: {
                    id: { type: 'string' },
                    name: { type: 'string' },
                    status: { type: 'string' },
                    stateId: { type: ['string', 'null'] },
                    eventDate: { type: ['string', 'null'] },
                    locationName: { type: ['string', 'null'] },
                    contactName: { type: ['string', 'null'] },
                  },
                },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        await repo.requireMember(request.authSession!.userId);
        const matches = await eventRepository(pool, tenantId).list(undefined, {
          q: request.query.q,
        });
        // Inline suggestions contain only current open events. Keep the
        // original suggestion visible even when earlier matches fill the page.
        const suggestedId = request.query.suggestedId;
        const open = suggestedId
          ? matches.filter(
              (event) =>
                ['inquiry', 'option', 'booked'].includes(event.status) &&
                (!event.eventDate ||
                  event.eventDate >=
                    new Intl.DateTimeFormat('sv-SE', {
                      timeZone: event.timeZone,
                    }).format(new Date())),
            )
          : matches;
        const suggested = suggestedId
          ? open.find((event) => event.id === suggestedId)
          : undefined;
        const ordered = suggestedId
          ? suggested
            ? [suggested, ...open.filter((event) => event.id !== suggestedId)]
            : []
          : open;
        const events = ordered.slice(0, 20);
        const context = await pool.query<{
          id: string;
          location_name: string | null;
          contact_name: string | null;
        }>(
          `SELECT e.id::text, CASE WHEN e.venue_override THEN NULLIF(trim(e.venue), '') ELSE l.name END AS location_name,
                  c.name AS contact_name
             FROM events e
             LEFT JOIN locations l ON l.tenant_id=e.tenant_id AND l.id=e.location_id
             LEFT JOIN event_contacts ec ON ec.tenant_id=e.tenant_id AND ec.event_id=e.id AND ec.role='primary'
             LEFT JOIN contacts c ON c.tenant_id=e.tenant_id AND c.id=ec.contact_id
            WHERE e.tenant_id=$1 AND e.id=ANY($2::uuid[]) AND e.deleted_at IS NULL`,
          [tenantId, events.map((event) => event.id)],
        );
        const names = new Map(context.rows.map((row) => [row.id, row]));
        return {
          total: ordered.length,
          events: events.map(({ id, name, status, stateId, eventDate }) => ({
            id,
            name,
            status,
            stateId,
            eventDate,
            locationName: names.get(id)?.location_name ?? null,
            contactName: names.get(id)?.contact_name ?? null,
          })),
        };
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  // MAIL-ACCOUNT-01: the operator's sending accounts. Every answer is the
  // account whitelist above - the sealed secret never leaves the database, and
  // a missing or empty secret in a change keeps the stored one untouched.
  app.get(
    '/api/v1/mail/accounts',
    {
      schema: {
        response: { 200: { type: 'array', items: accountSchema } },
      },
    },
    async (request, reply) => {
      try {
        await repo.requireMember(request.authSession!.userId);
        return await repo.listAccounts();
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  // IMAP-02: when each inbox was last read and the redacted reason it failed.
  app.get(
    '/api/v1/mail/mailbox-status',
    {
      schema: {
        response: {
          200: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['accountId', 'syncedAt', 'errorCode', 'failedAt'],
              properties: {
                accountId: { type: 'string', format: 'uuid' },
                syncedAt: nullableText,
                errorCode: nullableText,
                failedAt: nullableText,
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        await repo.requireMember(request.authSession!.userId);
        return await mailboxStatuses(pool, tenantId);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  // IMAP-06: "Jetzt abrufen" - asks the worker for a pass now. It only
  // signals; the answer is the status route above once the pass is done.
  app.post(
    '/api/v1/mail/fetch-now',
    { schema: { response: { 202: { type: 'null' } } } },
    async (request, reply) => {
      try {
        await repo.requireMember(request.authSession!.userId);
        await requestMailboxSync(pool);
        return reply.code(202).send();
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.post<{ Body: MailAccountInput }>(
    '/api/v1/mail/accounts',
    {
      schema: {
        body: accountBodySchema,
        response: { 201: accountSchema },
      },
    },
    async (request, reply) => {
      try {
        const account = await repo.saveAccount(
          request.authSession!.userId,
          request.body,
        );
        return reply.code(201).send(account);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.put<{ Params: { id: string }; Body: MailAccountInput }>(
    '/api/v1/mail/accounts/:id',
    {
      schema: {
        params,
        body: accountBodySchema,
        response: { 200: accountSchema },
      },
    },
    async (request, reply) => {
      try {
        return await repo.updateAccount(
          request.authSession!.userId,
          request.params.id,
          request.body,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.get<{
    Querystring: {
      folder?: string;
      contactId?: string;
      eventId?: string;
      includeSuggested?: boolean;
      accountId?: string;
      stateGroup?: string;
      unassigned?: boolean;
      open?: boolean;
      customer?: boolean;
      other?: boolean;
      offset?: number;
      q?: string;
    };
  }>(
    '/api/v1/mail/messages',
    {
      schema: {
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: {
            folder: { type: 'string', maxLength: 20 },
            offset: { type: 'integer', minimum: 0, maximum: 100000 },
            q: { type: 'string', maxLength: 200 },
            stateGroup: {
              type: 'string',
              enum: ['draft', 'planned', 'failed'],
            },
            contactId: nullableUuidParam,
            eventId: nullableUuidParam,
            includeSuggested: { type: 'boolean' },
            accountId: nullableUuidParam,
            unassigned: { type: 'boolean' },
            open: { type: 'boolean' },
            customer: { type: 'boolean' },
            other: { type: 'boolean' },
          },
        },
        response: { 200: { type: 'array', items: summarySchema } },
      },
    },
    async (request, reply) => {
      try {
        // Reading mail requires an active membership of this tenant.
        await repo.requireMember(request.authSession!.userId);
        return await repo.list(request.query);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.get<{ Params: { id: string } }>(
    '/api/v1/mail/messages/:id',
    { schema: { params, response: { 200: detailSchema } } },
    async (request, reply) => {
      try {
        await repo.requireMember(request.authSession!.userId);
        return await repo.get(request.params.id);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.put<{ Params: { id: string }; Body: MailDraftEdit }>(
    '/api/v1/mail/messages/:id',
    {
      schema: {
        params,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['to', 'subject', 'bodyHtml', 'revision'],
          properties: {
            to: { type: 'string', maxLength: 4000 },
            subject: { type: 'string', maxLength: 998 },
            bodyHtml: { type: 'string', maxLength: 200000 },
            revision: { type: 'string', maxLength: 100 },
            documentIds: {
              type: 'array',
              maxItems: 10,
              items: { type: 'string', format: 'uuid' },
            },
            fileIds: {
              type: 'array',
              maxItems: 20,
              items: { type: 'string', format: 'uuid' },
            },
          },
        },
        response: { 200: detailSchema },
      },
    },
    async (request, reply) => {
      try {
        return await repo.editDraft(
          request.authSession!.userId,
          request.params.id,
          request.body,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.post<{ Params: { id: string }; Body: { sendAt: string } }>(
    '/api/v1/mail/messages/:id/reschedule',
    {
      schema: {
        params,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['sendAt'],
          properties: { sendAt: { type: 'string', format: 'date-time' } },
        },
      },
    },
    async (request, reply) => {
      try {
        await repo.reschedule(
          request.authSession!.userId,
          request.params.id,
          request.body.sendAt,
        );
        return reply.code(204).send();
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.post<{ Params: { id: string }; Body: { eventId: string | null } }>(
    '/api/v1/mail/messages/:id/assign',
    {
      schema: {
        params,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['eventId'],
          properties: {
            eventId: {
              anyOf: [{ type: 'string', format: 'uuid' }, { type: 'null' }],
            },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        await repo.assign(
          request.authSession!.userId,
          request.params.id,
          request.body.eventId,
        );
        return reply.code(204).send();
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.get<{ Params: { id: string; attachmentId: string } }>(
    '/api/v1/mail/messages/:id/attachments/:attachmentId',
    {
      schema: {
        params: {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'attachmentId'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            attachmentId: { type: 'string', format: 'uuid' },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        await repo.requireMember(request.authSession!.userId);
        const file = await repo.inboundAttachment(
          request.params.id,
          request.params.attachmentId,
        );
        // Always a download, never rendered in the admin's origin.
        return reply
          .type(file.mediaType)
          .header('X-Content-Type-Options', 'nosniff')
          .header('Cache-Control', 'private, no-store')
          .header(
            'Content-Disposition',
            contentDispositionHeader(file.filename, file.mediaType),
          )
          .header('Content-Security-Policy', "default-src 'none'; sandbox")
          .send(file.bytes);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.post<{ Params: { id: string }; Body: { done: boolean } }>(
    '/api/v1/mail/messages/:id/done',
    {
      schema: {
        params,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['done'],
          properties: { done: { type: 'boolean' } },
        },
      },
    },
    async (request, reply) => {
      try {
        await repo.setDone(
          request.authSession!.userId,
          request.params.id,
          request.body.done,
        );
        return reply.code(204).send();
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.get(
    '/api/v1/mail/folder-counts',
    {
      schema: {
        response: {
          200: {
            type: 'object',
            additionalProperties: false,
            required: [...mailFolderCounts],
            properties: Object.fromEntries(
              mailFolderCounts.map((name) => [
                name,
                { type: 'integer', minimum: 0 },
              ]),
            ),
          },
        },
      },
    },
    async (request, reply) => {
      try {
        await repo.requireMember(request.authSession!.userId);
        return await repo.folderCounts();
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.get(
    '/api/v1/mail/open-inbound',
    {
      schema: {
        response: {
          200: {
            type: 'object',
            additionalProperties: false,
            required: ['count', 'items'],
            properties: {
              count: { type: 'integer', minimum: 0 },
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['id', 'subject', 'from', 'createdAt', 'eventId'],
                  properties: {
                    id: { type: 'string', format: 'uuid' },
                    subject: { type: 'string' },
                    from: { type: 'string' },
                    createdAt: { type: 'string', format: 'date-time' },
                    eventId: nullableUuid,
                  },
                },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        await repo.requireMember(request.authSession!.userId);
        return await repo.openInbound();
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.post<{ Params: { id: string }; Body: { contactId: string } }>(
    '/api/v1/mail/messages/:id/contact',
    {
      schema: {
        params,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['contactId'],
          properties: { contactId: { type: 'string', format: 'uuid' } },
        },
      },
    },
    async (request, reply) => {
      try {
        await repo.linkContact(
          request.authSession!.userId,
          request.params.id,
          request.body.contactId,
        );
        return reply.code(204).send();
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.post<{ Params: { id: string } }>(
    '/api/v1/mail/messages/:id/create-event',
    {
      schema: {
        params,
        response: {
          201: {
            type: 'object',
            additionalProperties: false,
            required: ['eventId'],
            properties: { eventId: { type: 'string', format: 'uuid' } },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        return reply
          .code(201)
          .send(
            await repo.createEvent(
              request.authSession!.userId,
              request.params.id,
            ),
          );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.post<{ Params: { id: string }; Body: { restore: boolean } }>(
    '/api/v1/mail/messages/:id/trash',
    {
      schema: {
        params,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['restore'],
          properties: { restore: { type: 'boolean' } },
        },
      },
    },
    async (request, reply) => {
      try {
        await repo.moveTrash(
          request.authSession!.userId,
          request.params.id,
          request.body.restore,
        );
        return reply.code(204).send();
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  // Only the durable send order: no SMTP call happens in a request, and a
  // repeat with the same key answers 200 with the very same job.
  app.post<{
    Params: { id: string };
    Body: { idempotencyKey: string; sendAt?: string | null; revision?: string };
  }>(
    '/api/v1/mail/messages/:id/send',
    {
      schema: {
        params,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['idempotencyKey'],
          properties: {
            idempotencyKey: { type: 'string', minLength: 1, maxLength: 200 },
            sendAt: sendAtSchema,
            revision: { type: 'string', maxLength: 100 },
          },
        },
        response: { 200: outboxSchema, 201: outboxSchema },
      },
    },
    async (request, reply) => {
      try {
        const { job, created } = await repo.scheduleSend(
          request.authSession!.userId,
          request.params.id,
          request.body.idempotencyKey,
          request.body.sendAt,
          request.body.revision,
        );
        return reply.code(created ? 201 : 200).send(job);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  // QW5: withdraw a planned send that no worker has picked up yet.
  app.post<{ Params: { id: string } }>(
    '/api/v1/mail/messages/:id/unschedule',
    { schema: { params } },
    async (request, reply) => {
      try {
        await repo.unschedule(request.authSession!.userId, request.params.id);
        return reply.code(204).send();
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  // MAIL-021-B: the deliberate way out of `uncertain`. No provider is contacted
  // here - the job simply becomes claimable again as the very same job.
  app.post<{ Params: { id: string } }>(
    '/api/v1/mail/outbox/:id/retry',
    { schema: { params, response: { 200: outboxSchema } } },
    async (request, reply) => {
      try {
        return await repo.retryUncertainSend(
          request.authSession!.userId,
          request.params.id,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  // MAIL-EVENT-01: a free mail composed at the event - one gesture, one
  // durable order, the same refusal codes as the document send. The reply
  // is the outbox job; a repeat with the same request id answers the very
  // same job.
  app.post<{ Body: MailComposeInput & { saveAsDraft?: boolean } }>(
    '/api/v1/mail/compose',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['requestId', 'to'],
          properties: {
            requestId: { type: 'string', minLength: 1, maxLength: 200 },
            to: { type: 'string', maxLength: 4000 },
            saveAsDraft: { type: 'boolean' },
            subject: { type: 'string', maxLength: 998 },
            bodyHtml: { type: 'string', maxLength: 200000 },
            contactId: nullableUuidParam,
            eventId: nullableUuidParam,
            accountId: nullableUuidParam,
            forwardAccounting: { type: 'boolean' },
            forwardUserIds: {
              type: 'array',
              maxItems: 5,
              items: { type: 'string', format: 'uuid' },
            },
            documentIds: {
              type: 'array',
              maxItems: 10,
              items: { type: 'string', format: 'uuid' },
            },
            fileIds: {
              type: 'array',
              maxItems: 20,
              items: { type: 'string', format: 'uuid' },
            },
            signatureId: { type: 'string', format: 'uuid' },
            sendAt: sendAtSchema,
            replyToMessageId: { type: 'string', format: 'uuid' },
          },
        },
        response: {
          200: outboxSchema,
          201: outboxSchema,
          202: draftReceiptSchema,
        },
      },
    },
    async (request, reply) => {
      try {
        if (request.body.saveAsDraft)
          return reply
            .code(202)
            .send(
              await repo.scheduleCompose(
                request.authSession!.userId,
                request.body,
                true,
              ),
            );
        const { job, created } = await repo.scheduleCompose(
          request.authSession!.userId,
          request.body,
        );
        return reply.code(created ? 201 : 200).send(job);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  // MAIL-DOC-01: the only route that carries a document. It schedules the same
  // durable order as every other send and answers the same job for the same
  // request id, so an unclear answer can be repeated without a second mail.
  app.post<{ Body: MailDocumentSendInput & { saveAsDraft?: boolean } }>(
    '/api/v1/mail/document-send',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['documentId', 'requestId', 'to'],
          properties: {
            documentId: { type: 'string', format: 'uuid' },
            requestId: { type: 'string', minLength: 1, maxLength: 200 },
            to: { type: 'string', maxLength: 4000 },
            saveAsDraft: { type: 'boolean' },
            subject: { type: 'string', maxLength: 998 },
            bodyText: { type: 'string', maxLength: 20000 },
            bodyHtml: { type: 'string', maxLength: 200000 },
            attachDocument: { type: 'boolean' },
            documentIds: {
              type: 'array',
              maxItems: 10,
              items: { type: 'string', format: 'uuid' },
            },
            fileIds: {
              type: 'array',
              maxItems: 20,
              items: { type: 'string', format: 'uuid' },
            },
            accountId: { type: 'string', format: 'uuid' },
            signatureId: { type: 'string', format: 'uuid' },
            forwardAccounting: { type: 'boolean' },
            forwardUserIds: {
              type: 'array',
              maxItems: 5,
              items: { type: 'string', format: 'uuid' },
            },
            sendAt: sendAtSchema,
            confirmOnline: { type: 'boolean' },
          },
        },
        response: {
          200: documentSendSchema,
          201: documentSendSchema,
          202: draftReceiptSchema,
        },
      },
    },
    async (request, reply) => {
      try {
        if (request.body.saveAsDraft)
          return reply
            .code(202)
            .send(
              await repo.scheduleDocumentSend(
                request.authSession!.userId,
                request.body,
                true,
              ),
            );
        const result = await repo.scheduleDocumentSend(
          request.authSession!.userId,
          request.body,
        );
        return reply.code(result.created ? 201 : 200).send({
          messageId: result.messageId,
          job: result.job,
          attachment: result.attachment,
          files: result.files,
        });
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  // MAIL-EDITOR-01: the read-only twin of the order above. It runs the same
  // checks and content assembly so the preview is the actual result, and it
  // writes nothing - no message, no order, no audit.
  app.post<{ Body: MailDocumentPreviewInput }>(
    '/api/v1/mail/document-send/preview',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['documentId'],
          properties: {
            documentId: { type: 'string', format: 'uuid' },
            subject: { type: 'string', maxLength: 998 },
            bodyText: { type: 'string', maxLength: 20000 },
            bodyHtml: { type: 'string', maxLength: 200000 },
            signatureId: { type: 'string', format: 'uuid' },
            confirmOnline: { type: 'boolean' },
          },
        },
        response: {
          200: {
            type: 'object',
            additionalProperties: false,
            required: ['subject', 'bodyHtml', 'bodyText', 'missing'],
            properties: {
              subject: { type: 'string' },
              bodyHtml: nullableText,
              bodyText: { type: 'string' },
              missing: {
                type: 'array',
                maxItems: 9,
                items: { type: 'string', maxLength: 40 },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        // Reading the resolved content requires an active membership.
        await repo.requireMember(request.authSession!.userId);
        return await repo.previewDocumentSend(request.body);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}
