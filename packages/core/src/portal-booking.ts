// PORTAL-03: online booking confirmation. The administration offers one
// finalized offer, order confirmation or invoice for confirmation; the
// customer ticks the terms and the express request for an early start (the
// binding reservation of the date) and types their name. The worker turns
// that into an immutable proof with a SHA-256 over exactly what was shown,
// books the event like the "Gebucht" action and mails the proof. If booking
// is not possible (a resource is taken, the document changed), the proof is
// kept and the event is marked for review instead.
import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { sql } from 'drizzle-orm';
import { database, type Connection } from './database.js';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { appendAudit } from './audit.js';
import { addPortalNotice } from './portal-notices.js';
import { bookEvent, EventError } from './events.js';
import { ResourcePlanError } from './event-reservations.js';
import { newPortalToken, openPortalData } from './portal-crypto.js';
import {
  PortalAgreementError,
  portalAgreement,
  portalAgreementFile,
  storePortalAgreement,
  type PortalAgreement,
  type PortalAgreementInput,
} from './portal-agreements.js';
import { readDocumentPdf } from './document-artifacts.js';
import type { StorageAdapter } from './storage.js';
import { portalMailBody, queuePortalMail } from './portal-mail.js';
import { eventWithdrawal } from './portal-withdrawal.js';

export type PortalBookingKind = 'offer' | 'order_confirmation' | 'invoice';
export const portalBookingKinds: readonly PortalBookingKind[] = [
  'offer',
  'order_confirmation',
  'invoice',
];
export type PortalBookingTexts = {
  introText: string;
  termsLabel: string;
  termsUrl: string;
  consentText: string;
  withdrawalUrl: string;
};
/** PORTAL-07: contact details; they never enter the confirmed texts. */
export type PortalContactSettings = {
  contactEmail: string;
  contactPhone: string;
  /** PORTAL-12: below the photos; empty shows nothing. */
  reviewUrl: string;
  websiteUrl: string;
};
/** PORTAL-09: whether the customer has to, may or cannot ask for a start
 * before the withdrawal period ends. */
export type PortalConsentMode = 'required' | 'optional' | 'off';
export const portalConsentModes: readonly PortalConsentMode[] = [
  'required',
  'optional',
  'off',
];
/** Drafts only - to be checked by a lawyer (user decision 10.12.2026). They
 * address nobody, so they fit customers addressed as "Sie" and as "Du". */
export const portalBookingDrafts: PortalBookingTexts = {
  introText:
    'Erst mit dieser Bestellung ist der Termin fest reserviert. Anderen Anfragen für diesen Tag sagen wir dann ab.',
  termsLabel:
    'Ich habe die Allgemeinen Geschäftsbedingungen gelesen und akzeptiere sie.',
  termsUrl: '',
  consentText:
    'Ich verlange ausdrücklich, dass vor Ablauf der Widerrufsfrist mit der Ausführung des Auftrags begonnen und der Termin sofort verbindlich für mich reserviert wird. Mir ist bekannt, dass ich bei einem Widerruf für die bis dahin erbrachten Leistungen einen angemessenen Wertersatz zahle und dass mein Widerrufsrecht erlischt, wenn der Auftrag vollständig erbracht ist.',
  withdrawalUrl: '',
};

/** PORTAL-09: what is ordered, shown directly above the button. */
export type PortalBookingSummary = {
  items: string[];
  grossMinor: number;
  taxed: boolean;
  date: string | null;
  place: string | null;
};
/** What the customer page shows; part of the sealed portal content. */
export type PortalBookingContent =
  | ({
      state: 'open';
      documentId: string;
      kind: PortalBookingKind;
      number: string;
      pdfHash: string;
      // PORTAL-09: absent in content published before it.
      summary?: PortalBookingSummary;
      consentMode?: PortalConsentMode;
      agreement?: PortalAgreement | null;
      /** PORTAL-10: the contract can be withdrawn here afterwards. */
      withdrawalForm?: true;
    } & PortalBookingTexts)
  | {
      state: 'confirmed';
      kind: PortalBookingKind;
      number: string;
      name: string;
      confirmedAt: string;
      /** PORTAL-10: 'open' while the contract can be withdrawn here. */
      withdrawal?: 'open' | { declaredAt: string };
    }
  | null;

/** What the gateway seals for the core when the customer confirms. */
export type PortalConfirmationInput = {
  documentId: string;
  kind: PortalBookingKind;
  number: string;
  pdfHash: string;
  termsLabel: string;
  termsUrl: string;
  consentText: string;
  withdrawalUrl: string;
  name: string;
  confirmedAt: string;
  // PORTAL-09: absent in confirmations made before it, which had to consent.
  consentMode?: PortalConsentMode;
  consent?: boolean;
  /** The agreement's version; its text is kept in the core. */
  agreementHash?: string | null;
  summary?: PortalBookingSummary | null;
};

export type PortalBookingView = {
  request: {
    documentId: string;
    kind: PortalBookingKind;
    number: string;
    requestedAt: string;
  } | null;
  confirmation: {
    signerName: string;
    confirmedAt: string;
    kind: PortalBookingKind;
    number: string;
    proofHash: string;
    bookingState: 'booked' | 'already_booked' | 'needs_review';
    bookingProblem: string | null;
    /** PORTAL-09: whether the customer asked for the immediate start. */
    earlyStart: boolean;
  } | null;
  /** PORTAL-10: the customer's withdrawal, unchanged. */
  withdrawal: { name: string; email: string; declaredAt: string } | null;
};

type ReviewedSql = {
  execute: (query: ReturnType<typeof sql>) => Promise<unknown>;
};
async function query<T>(
  connection: Connection,
  statement: ReturnType<typeof sql>,
) {
  const result = (await (
    database(connection) as unknown as ReviewedSql
  ).execute(statement)) as { rows: T[] };
  return result.rows;
}

export class PortalBookingError extends Error {}

export type PortalSettings = PortalBookingTexts &
  PortalContactSettings & {
    consentMode: PortalConsentMode;
    agreement: PortalAgreement | null;
    /** PORTAL-10: offers "Vertrag widerrufen" after an online booking. */
    withdrawalForm: boolean;
    version: number;
  };

export async function portalBookingSettings(
  connection: Connection,
  tenantId: string,
): Promise<PortalSettings> {
  const [row] = await query<{
    intro_text: string;
    terms_label: string;
    terms_url: string;
    consent_text: string;
    withdrawal_url: string;
    contact_email: string;
    contact_phone: string;
    consent_mode: PortalConsentMode;
    agreement_hash: string | null;
    withdrawal_form: boolean;
    review_url: string;
    website_url: string;
    version: number;
  }>(
    connection,
    sql`SELECT intro_text, terms_label, terms_url, consent_text, withdrawal_url,
               contact_email, contact_phone, consent_mode, agreement_hash,
               withdrawal_form, review_url, website_url, version
          FROM portal_settings WHERE tenant_id = ${tenantId}`,
  );
  if (!row)
    return {
      ...portalBookingDrafts,
      contactEmail: '',
      contactPhone: '',
      consentMode: 'required',
      agreement: null,
      withdrawalForm: false,
      reviewUrl: '',
      websiteUrl: '',
      version: 0,
    };
  return {
    introText: row.intro_text,
    termsLabel: row.terms_label,
    termsUrl: row.terms_url,
    consentText: row.consent_text,
    withdrawalUrl: row.withdrawal_url,
    contactEmail: row.contact_email,
    contactPhone: row.contact_phone,
    consentMode: row.consent_mode,
    agreement: await portalAgreement(connection, tenantId, row.agreement_hash),
    withdrawalForm: row.withdrawal_form,
    reviewUrl: row.review_url,
    websiteUrl: row.website_url,
    version: row.version,
  };
}

async function confirmationOf(
  connection: Connection,
  tenantId: string,
  eventId: string,
) {
  const [row] = await query<{
    signer_name: string;
    confirmed_at: Date;
    proof: {
      document: { kind: PortalBookingKind; number: string };
      earlyStart: { requested: boolean };
    };
    proof_hash: string;
    booking_state: 'booked' | 'already_booked' | 'needs_review';
    booking_problem: string | null;
  }>(
    connection,
    sql`SELECT signer_name, confirmed_at, proof, proof_hash, booking_state, booking_problem
          FROM portal_confirmations
         WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
         ORDER BY confirmed_at DESC, id LIMIT 1`,
  );
  return row ?? null;
}

async function requestOf(
  connection: Connection,
  tenantId: string,
  eventId: string,
) {
  const [row] = await query<{
    document_id: string;
    kind: PortalBookingKind;
    number: string;
    pdf_hash: string;
    requested_at: Date;
  }>(
    connection,
    sql`SELECT r.document_id, d.kind, d.number, d.pdf_hash, r.requested_at
          FROM portal_booking_requests r
          JOIN documents d ON d.tenant_id = r.tenant_id AND d.id = r.document_id
         WHERE r.tenant_id = ${tenantId} AND r.event_id = ${eventId}
           AND d.event_id = ${eventId} AND d.state = 'final'
           AND d.number IS NOT NULL AND d.pdf_hash IS NOT NULL
           AND d.kind IN ('offer', 'order_confirmation', 'invoice')`,
  );
  return row ?? null;
}

export async function portalBookingContent(
  connection: Connection,
  tenantId: string,
  eventId: string,
): Promise<PortalBookingContent> {
  const confirmation = await confirmationOf(connection, tenantId, eventId);
  const withdrawal =
    confirmation && (await eventWithdrawal(connection, tenantId, eventId));
  if (confirmation)
    return {
      state: 'confirmed',
      kind: confirmation.proof.document.kind,
      number: confirmation.proof.document.number,
      name: confirmation.signer_name,
      confirmedAt: new Date(confirmation.confirmed_at).toISOString(),
      ...(withdrawal
        ? { withdrawal: { declaredAt: withdrawal.declaredAt } }
        : (await portalBookingSettings(connection, tenantId)).withdrawalForm
          ? { withdrawal: 'open' as const }
          : {}),
    };
  const request = await requestOf(connection, tenantId, eventId);
  if (!request) return null;
  const {
    introText,
    termsLabel,
    termsUrl,
    consentText,
    withdrawalUrl,
    consentMode,
    agreement,
    withdrawalForm,
  } = await portalBookingSettings(connection, tenantId);
  return {
    state: 'open',
    documentId: request.document_id,
    kind: request.kind,
    number: request.number,
    pdfHash: request.pdf_hash,
    introText,
    termsLabel,
    termsUrl,
    consentText,
    withdrawalUrl,
    summary: await bookingSummary(
      connection,
      tenantId,
      eventId,
      request.document_id,
    ),
    consentMode,
    agreement: consentMode === 'off' ? null : agreement,
    ...(withdrawalForm ? { withdrawalForm: true as const } : {}),
  };
}

/** At most this much of the document stands above the button. */
const summaryItems = 10,
  summaryText = 120;
async function bookingSummary(
  connection: Connection,
  tenantId: string,
  eventId: string,
  documentId: string,
): Promise<PortalBookingSummary> {
  const [document] = await query<{
    gross_minor: string | number;
    tax_minor: string | number;
    event_date: string | null;
    place: string | null;
  }>(
    connection,
    sql`SELECT d.gross_minor, d.tax_minor, e.event_date::text AS event_date,
               CASE WHEN e.venue_override THEN nullif(btrim(e.venue), '')
                    ELSE nullif(concat_ws(', ', nullif(l.name, ''), nullif(l.city, '')), '')
               END AS place
          FROM documents d
          JOIN events e ON e.tenant_id = d.tenant_id AND e.id = ${eventId}
          LEFT JOIN locations l ON l.tenant_id = e.tenant_id AND l.id = e.location_id
         WHERE d.tenant_id = ${tenantId} AND d.id = ${documentId}`,
  );
  // Notes and unordered options are no part of what the price covers.
  const lines = await query<{ description: string; quantity: number | null }>(
    connection,
    sql`SELECT description, quantity FROM document_lines
         WHERE tenant_id = ${tenantId} AND document_id = ${documentId}
           AND NOT is_information AND NOT is_optional
         ORDER BY position LIMIT ${summaryItems + 1}`,
  );
  const items = lines.slice(0, summaryItems).map((line) => {
    const text = line.description.trim().split('\n')[0]!.slice(0, summaryText);
    return (line.quantity ?? 1) > 1 ? `${line.quantity} × ${text}` : text;
  });
  if (lines.length > summaryItems)
    items.push('und weitere Positionen laut Dokument');
  return {
    items,
    grossMinor: Number(document!.gross_minor),
    taxed: Number(document!.tax_minor) > 0,
    date: document!.event_date,
    place: document!.place?.slice(0, 160) ?? null,
  };
}

export async function portalBookingView(
  connection: Connection,
  tenantId: string,
  eventId: string,
): Promise<PortalBookingView> {
  const request = await requestOf(connection, tenantId, eventId),
    confirmation = await confirmationOf(connection, tenantId, eventId);
  return {
    request: request && {
      documentId: request.document_id,
      kind: request.kind,
      number: request.number,
      requestedAt: new Date(request.requested_at).toISOString(),
    },
    confirmation: confirmation && {
      signerName: confirmation.signer_name,
      confirmedAt: new Date(confirmation.confirmed_at).toISOString(),
      kind: confirmation.proof.document.kind,
      number: confirmation.proof.document.number,
      proofHash: confirmation.proof_hash,
      bookingState: confirmation.booking_state,
      bookingProblem: confirmation.booking_problem,
      earlyStart: confirmation.proof.earlyStart.requested,
    },
    withdrawal: await eventWithdrawal(connection, tenantId, eventId),
  };
}

const requireOpenEvent = async (
  connection: Connection,
  tenantId: string,
  eventId: string,
) => {
  const [event] = await query<{ id: string }>(
    connection,
    sql`SELECT id FROM events
         WHERE tenant_id = ${tenantId} AND id = ${eventId} AND deleted_at IS NULL`,
  );
  if (!event) throw new PortalBookingError('not_found');
  if (await confirmationOf(connection, tenantId, eventId))
    throw new PortalBookingError('already_confirmed');
};

/** Offers one document for confirmation; the caller holds the tenant lock. */
async function requestConfirmation(
  tx: Connection,
  tenantId: string,
  actorId: string,
  eventId: string,
  documentId: string,
  now: Date,
) {
  const [document] = await query<{ id: string }>(
    tx,
    sql`SELECT id FROM documents
         WHERE tenant_id = ${tenantId} AND id = ${documentId} AND event_id = ${eventId}
           AND state = 'final' AND number IS NOT NULL AND pdf_hash IS NOT NULL
           AND kind IN ('offer', 'order_confirmation', 'invoice')`,
  );
  if (!document) throw new PortalBookingError('not_found');
  await query(
    tx,
    sql`INSERT INTO portal_booking_requests (tenant_id, event_id, document_id, requested_at, requested_by)
        VALUES (${tenantId}, ${eventId}, ${documentId}, ${now}, ${actorId})
        ON CONFLICT (tenant_id, event_id) DO UPDATE
          SET document_id = EXCLUDED.document_id, requested_at = EXCLUDED.requested_at,
              requested_by = EXCLUDED.requested_by`,
  );
  // The customer must be able to open what they confirm.
  await query(
    tx,
    sql`INSERT INTO portal_documents (tenant_id, event_id, document_id, released_at)
        VALUES (${tenantId}, ${eventId}, ${documentId}, ${now}) ON CONFLICT DO NOTHING`,
  );
  await appendAudit(
    database(tx),
    tenantId,
    'portal.booking_requested',
    actorId,
    documentId,
  );
}

/** Request or withdraw the online confirmation of one document. */
export async function setPortalBookingRequest(
  pool: Pool,
  tenantId: string,
  actorId: string,
  eventId: string,
  documentId: string | null,
  now: Date,
) {
  return database(pool).transaction(async (tx) => {
    await lockTenant(tx, tenantId);
    await requireAdministrator(tx, tenantId, actorId);
    await requireOpenEvent(tx, tenantId, eventId);
    if (documentId !== null)
      return requestConfirmation(
        tx,
        tenantId,
        actorId,
        eventId,
        documentId,
        now,
      );
    const removed = await query(
      tx,
      sql`DELETE FROM portal_booking_requests
           WHERE tenant_id = ${tenantId} AND event_id = ${eventId} RETURNING event_id`,
    );
    if (removed.length)
      await appendAudit(
        tx,
        tenantId,
        'portal.booking_withdrawn',
        actorId,
        eventId,
      );
  });
}

/** The token of the event's customer link, if one is active. */
export async function activePortalToken(
  connection: Connection,
  tenantId: string,
  eventId: string,
  now: Date,
): Promise<string | null> {
  const [link] = await query<{ token: string }>(
    connection,
    sql`SELECT token FROM portal_links
         WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
           AND scope = 'portal' AND revoked_at IS NULL AND expires_at > ${now}`,
  );
  return link?.token ?? null;
}

/** PORTAL-09: everything a mail with "online bestätigen" needs, in the
 * caller's transaction: an active customer link (created when missing) and
 * the document offered for confirmation. Returns the link's token. */
export async function offerPortalConfirmation(
  tx: Connection,
  tenantId: string,
  actorId: string,
  eventId: string,
  documentId: string,
  now: Date,
  expiry: (event: { eventDate: string | null; endsAt: Date | null }) => Date,
): Promise<string> {
  await requireOpenEvent(tx, tenantId, eventId);
  await requestConfirmation(tx, tenantId, actorId, eventId, documentId, now);
  return ensurePortalLink(tx, tenantId, actorId, eventId, now, expiry);
}

/** The event's active customer link, created when there is none. */
export async function ensurePortalLink(
  tx: Connection,
  tenantId: string,
  actorId: string,
  eventId: string,
  now: Date,
  expiry: (event: { eventDate: string | null; endsAt: Date | null }) => Date,
): Promise<string> {
  const active = await activePortalToken(tx, tenantId, eventId, now);
  if (active) return active;
  // An expired link still holds the one active place.
  await query(
    tx,
    sql`UPDATE portal_links SET revoked_at = ${now}
         WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
           AND scope = 'portal' AND revoked_at IS NULL`,
  );
  const [event] = await query<{
    event_date: string | null;
    ends_at: Date | null;
  }>(
    tx,
    sql`SELECT event_date::text AS event_date, ends_at FROM events
         WHERE tenant_id = ${tenantId} AND id = ${eventId} AND deleted_at IS NULL`,
  );
  if (!event) throw new PortalBookingError('not_found');
  const id = randomUUID(),
    token = newPortalToken();
  await query(
    tx,
    sql`INSERT INTO portal_links
          (tenant_id, id, event_id, token, created_at, created_by, expires_at)
        VALUES (${tenantId}, ${id}, ${eventId}, ${token}, ${now}, ${actorId},
                ${expiry({
                  eventDate: event.event_date,
                  endsAt: event.ends_at ? new Date(event.ends_at) : null,
                })})`,
  );
  await appendAudit(database(tx), tenantId, 'portal.created', actorId, id);
  return token;
}

function validSummary(summary: PortalBookingSummary): boolean {
  return (
    Array.isArray(summary.items) &&
    summary.items.length <= summaryItems + 1 &&
    summary.items.every(
      (item) => typeof item === 'string' && item.length <= summaryText + 20,
    ) &&
    Number.isSafeInteger(summary.grossMinor) &&
    [summary.date, summary.place].every(
      (value) =>
        value === null || (typeof value === 'string' && value.length <= 160),
    )
  );
}

function validInput(value: unknown): value is PortalConfirmationInput {
  const input = value as PortalConfirmationInput;
  const text = (entry: unknown, min: number, max: number) =>
    typeof entry === 'string' && entry.length >= min && entry.length <= max;
  return (
    typeof value === 'object' &&
    value !== null &&
    text(input.documentId, 36, 36) &&
    portalBookingKinds.includes(input.kind) &&
    text(input.number, 1, 80) &&
    /^[0-9a-f]{64}$/.test(String(input.pdfHash)) &&
    text(input.termsLabel, 1, 500) &&
    text(input.termsUrl, 0, 520) &&
    text(input.consentText, 1, 2000) &&
    text(input.withdrawalUrl, 0, 520) &&
    text(input.name?.trim(), 3, 120) &&
    (input.consentMode === undefined ||
      portalConsentModes.includes(input.consentMode)) &&
    (input.consent === undefined || typeof input.consent === 'boolean') &&
    (input.agreementHash === undefined ||
      input.agreementHash === null ||
      /^[0-9a-f]{64}$/.test(String(input.agreementHash))) &&
    (!input.summary || validSummary(input.summary)) &&
    !Number.isNaN(Date.parse(String(input.confirmedAt)))
  );
}

const problemOf = (error: unknown): string =>
  error instanceof ResourcePlanError || error instanceof EventError
    ? (error as Error).message.slice(0, 80)
    : 'failed';

const kindLabels: Record<PortalBookingKind, string> = {
  offer: 'Angebot',
  order_confirmation: 'Auftragsbestätigung',
  invoice: 'Rechnung',
};

/**
 * Store one confirmation fetched from the gateway. Returns false only for an
 * unreadable entry (dropped). Idempotent per link: a repeated fetch after a
 * lost acknowledgement stores nothing twice.
 */
export async function receivePortalConfirmation(
  pool: Pool,
  tenantId: string,
  actorId: string | null,
  entry: {
    confirmationId: string;
    linkId: string;
    receivedAt: string;
    data: { iv: Buffer; tag: Buffer; data: Buffer };
  },
  store?: StorageAdapter,
): Promise<boolean> {
  const [link] = await query<{ token: string; event_id: string }>(
    pool,
    sql`SELECT token, event_id FROM portal_links WHERE tenant_id = ${tenantId} AND id = ${entry.linkId} AND scope = 'portal'`,
  );
  if (!link) return false;
  const plain = openPortalData(link.token, entry.linkId, entry.data);
  let input: unknown;
  try {
    input = plain ? JSON.parse(plain.toString('utf8')) : null;
  } catch {
    input = null;
  }
  if (!validInput(input)) return false;
  const eventId = link.event_id;
  const consentMode = input.consentMode ?? 'required',
    agreement = await portalAgreement(
      pool,
      tenantId,
      input.agreementHash ?? null,
    );
  // Before PORTAL-09 the page let nobody through without the consent.
  const consent =
    consentMode !== 'off' && (input.consent ?? input.consentMode === undefined);
  const proof = {
    version: 2,
    eventId,
    linkId: entry.linkId,
    document: {
      id: input.documentId,
      kind: input.kind,
      number: input.number,
      pdfHash: input.pdfHash,
    },
    terms: { accepted: true, label: input.termsLabel, url: input.termsUrl },
    earlyStart: {
      requested: consent,
      mode: consentMode,
      text: consentMode === 'off' ? '' : input.consentText,
      agreement:
        agreement ??
        (input.agreementHash ? { hash: input.agreementHash } : null),
    },
    summary: input.summary ?? null,
    withdrawalUrl: input.withdrawalUrl,
    signerName: input.name.trim(),
    confirmedAt: new Date(input.confirmedAt).toISOString(),
    receivedAt: new Date(entry.receivedAt).toISOString(),
  };
  const proofHash = createHash('sha256')
    .update(JSON.stringify(proof))
    .digest('hex');
  await database(pool).transaction(async (tx) => {
    await lockTenant(tx, tenantId);
    const [known] = await query(
      tx,
      sql`SELECT 1 FROM portal_confirmations WHERE tenant_id = ${tenantId} AND link_id = ${entry.linkId}`,
    );
    if (known) return;
    const request = await requestOf(tx, tenantId, eventId);
    const [event] = await query<{ status: string }>(
      tx,
      sql`SELECT status FROM events WHERE tenant_id = ${tenantId} AND id = ${eventId}`,
    );
    let state: 'booked' | 'already_booked' | 'needs_review' = 'needs_review',
      problem: string | null = null;
    if (
      !request ||
      request.document_id !== input.documentId ||
      request.pdf_hash !== input.pdfHash
    )
      problem = 'document_changed';
    else if (event?.status === 'booked') state = 'already_booked';
    else if (!actorId) problem = 'no_actor';
    else {
      try {
        // A savepoint: a refused booking keeps the proof all the same.
        await tx.transaction((booking) =>
          bookEvent(booking, tenantId, actorId, eventId),
        );
        state = 'booked';
      } catch (error) {
        problem = problemOf(error);
      }
    }
    if (state !== 'needs_review') problem = null;
    const id = randomUUID();
    await query(
      tx,
      sql`INSERT INTO portal_confirmations
            (tenant_id, id, event_id, link_id, document_id, signer_name, confirmed_at,
             proof, proof_hash, booking_state, booking_problem)
          VALUES (${tenantId}, ${id}, ${eventId}, ${entry.linkId}, ${input.documentId},
                  ${proof.signerName}, ${new Date(proof.confirmedAt)}, ${JSON.stringify(proof)}::jsonb,
                  ${proofHash}, ${state}, ${problem})`,
    );
    await query(
      tx,
      sql`DELETE FROM portal_booking_requests WHERE tenant_id = ${tenantId} AND event_id = ${eventId}`,
    );
    await appendAudit(tx, tenantId, 'portal.booking_confirmed', actorId, id);
    await (state === 'needs_review'
      ? addPortalNotice(tx, tenantId, eventId, 'booking_review', problem ?? '')
      : addPortalNotice(
          tx,
          tenantId,
          eventId,
          'booking_confirmed',
          `${kindLabels[input.kind]} ${input.number}, ${proof.signerName}`,
        ));
    const informal = await isInformal(tx, tenantId, eventId);
    // The proof by mail to the event's main contact, through the mail
    // outbox like every other mail; no account or address means no mail.
    const mail = confirmationMail(
      { ...proof, earlyStart: { ...proof.earlyStart, agreement } },
      proofHash,
      informal,
    );
    try {
      const messageId = await tx.transaction((mailTx) =>
        queuePortalMail(mailTx, tenantId, {
          key: 'portal-confirmation:' + id,
          eventId,
          ...mail,
        }),
      );
      if (store)
        await attachConfirmed(tx, tenantId, store, messageId, {
          document: proof.document,
          agreementHash: consent ? (agreement?.hash ?? null) : null,
        });
    } catch {
      // The proof stays stored; only its optional mail is missing.
    }
  });
  return true;
}

/** PORTAL-09: the main contact is addressed as "Du". */
export async function isInformal(
  connection: Connection,
  tenantId: string,
  eventId: string,
): Promise<boolean> {
  const [row] = await query<{ address_form: string }>(
    connection,
    sql`SELECT c.address_form FROM event_contacts ec
          JOIN contacts c ON c.tenant_id = ec.tenant_id AND c.id = ec.contact_id
         WHERE ec.tenant_id = ${tenantId} AND ec.event_id = ${eventId}
           AND ec.role = 'primary'`,
  );
  return row?.address_form === 'informal';
}

/** The customer keeps what they agreed to: the document and the agreement
 * travel with the confirmation. A missing file never stops the mail. */
async function attachConfirmed(
  tx: Connection,
  tenantId: string,
  store: StorageAdapter,
  messageId: string,
  confirmed: {
    document: { id: string; number: string; pdfHash: string };
    agreementHash: string | null;
  },
) {
  const safe = (name: string) =>
    name.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '');
  const { id, number, pdfHash } = confirmed.document;
  const size = (await readDocumentPdf(store, pdfHash).catch(() => null))
    ?.byteLength;
  const exists = sql`EXISTS (SELECT 1 FROM mail_messages
                              WHERE tenant_id = ${tenantId} AND id = ${messageId}::uuid)`;
  if (size)
    await database(tx)
      .transaction((part) =>
        query(
          part,
          sql`INSERT INTO mail_attachments
                (tenant_id, message_id, document_id, pdf_hash, filename, media_type, size_bytes)
              SELECT ${tenantId}, ${messageId}::uuid, ${id}::uuid, ${pdfHash},
                     ${`Dokument-${safe(number)}`.slice(0, 115) + '.pdf'},
                     'application/pdf', ${size}::bigint
               WHERE ${exists}`,
        ),
      )
      .catch(() => null);
  const file = confirmed.agreementHash
    ? await portalAgreementFile(tx, tenantId, confirmed.agreementHash)
    : null;
  if (file)
    await database(tx)
      .transaction((part) =>
        query(
          part,
          sql`INSERT INTO mail_file_attachments
                (tenant_id, message_id, library_file_id, filename, media_type, size_bytes, storage_key, sha256)
              SELECT ${tenantId}, ${messageId}::uuid, ${file.id}::uuid,
                     ${(safe(file.name.replace(/\.pdf$/i, '')) || 'Vereinbarung').slice(0, 115) + '.pdf'},
                     'application/pdf', ${file.bytes}::bigint, ${file.key}, ${file.sha256}
               WHERE ${exists}`,
        ),
      )
      .catch(() => null);
}

export const summaryDay = (date: string) =>
  new Intl.DateTimeFormat('de-DE', {
    dateStyle: 'full',
    timeZone: 'UTC',
  }).format(new Date(date + 'T12:00:00Z'));
export const summaryPrice = (summary: PortalBookingSummary) =>
  new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(
    summary.grossMinor / 100,
  ) + (summary.taxed ? ' inkl. MwSt.' : '');
const summaryLines = (summary: PortalBookingSummary | null) =>
  summary
    ? [
        ...(summary.date ? [`Termin: ${summaryDay(summary.date)}`] : []),
        ...(summary.place ? [`Ort: ${summary.place}`] : []),
        ...(summary.items.length
          ? [`Leistung: ${summary.items.join(', ')}`]
          : []),
        `Gesamtpreis: ${summaryPrice(summary)}`,
        '',
      ]
    : [];

export function confirmationMail(
  proof: {
    document: { kind: PortalBookingKind; number: string };
    terms: { label: string; url: string };
    earlyStart: {
      requested: boolean;
      text: string;
      agreement: PortalAgreement | null;
    };
    summary: PortalBookingSummary | null;
    withdrawalUrl: string;
    signerName: string;
    confirmedAt: string;
  },
  proofHash: string,
  informal = false,
) {
  const at = new Intl.DateTimeFormat('de-DE', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Europe/Berlin',
  }).format(new Date(proof.confirmedAt));
  const document = `${kindLabels[proof.document.kind]} ${proof.document.number}`,
    article = proof.document.kind === 'offer' ? 'das' : 'die';
  const agreement = proof.earlyStart.agreement;
  const lines = [
    informal ? `Hallo ${proof.signerName},` : `Guten Tag ${proof.signerName},`,
    '',
    informal
      ? `vielen Dank für deine Buchung. Du hast am ${at} Uhr ${article} ${document} verbindlich bestätigt.`
      : `vielen Dank für Ihre Buchung. Sie haben am ${at} Uhr ${article} ${document} verbindlich bestätigt.`,
    '',
    ...summaryLines(proof.summary),
    informal ? 'Deine Erklärungen:' : 'Ihre Erklärungen:',
    `- ${proof.terms.label}${proof.terms.url ? ` (${proof.terms.url})` : ''}`,
    ...(proof.earlyStart.requested ? [`- ${proof.earlyStart.text}`] : []),
    ...(proof.withdrawalUrl
      ? [`Widerrufsbelehrung: ${proof.withdrawalUrl}`]
      : []),
    ...(proof.earlyStart.requested && agreement
      ? [
          '',
          `${agreement.title}:`,
          ...agreement.body.split(/\n+/).filter((line) => line.trim()),
          ...(agreement.file ? [`Datei: ${agreement.file.name}`] : []),
        ]
      : []),
    '',
    `Nachweis (SHA-256): ${proofHash}`,
  ];
  return {
    subject: `${informal ? 'Deine' : 'Ihre'} Buchung ist bestätigt – ${document}`,
    ...portalMailBody(lines),
  };
}

const settingsSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'introText',
    'termsLabel',
    'termsUrl',
    'consentText',
    'withdrawalUrl',
  ],
  properties: {
    introText: { type: 'string', maxLength: 2000 },
    termsLabel: { type: 'string', minLength: 1, maxLength: 500 },
    termsUrl: {
      type: 'string',
      maxLength: 520,
      pattern: '^(|https://\\S+)$',
    },
    consentText: { type: 'string', minLength: 1, maxLength: 2000 },
    withdrawalUrl: {
      type: 'string',
      maxLength: 520,
      pattern: '^(|https://\\S+)$',
    },
    contactEmail: {
      type: 'string',
      maxLength: 254,
      pattern: '^(|[^\\s@]+@[^\\s@]+\\.[^\\s@]+)$',
    },
    contactPhone: {
      type: 'string',
      maxLength: 40,
      pattern: '^(|[+0-9][0-9 ()/-]*)$',
    },
    consentMode: { type: 'string', enum: [...portalConsentModes] },
    withdrawalForm: { type: 'boolean' },
    reviewUrl: { type: 'string', maxLength: 520, pattern: '^(|https://\\S+)$' },
    websiteUrl: {
      type: 'string',
      maxLength: 520,
      pattern: '^(|https://\\S+)$',
    },
  },
};
const agreementInput = {
  anyOf: [
    { type: 'null' },
    {
      type: 'object',
      additionalProperties: false,
      required: ['title', 'body', 'fileId'],
      properties: {
        title: { type: 'string', maxLength: 120 },
        body: { type: 'string', maxLength: 20000 },
        fileId: { type: ['string', 'null'], format: 'uuid' },
      },
    },
  ],
};
const agreementOutput = {
  anyOf: [
    { type: 'null' },
    {
      type: 'object',
      additionalProperties: false,
      required: ['hash', 'title', 'body', 'file'],
      properties: {
        hash: { type: 'string' },
        title: { type: 'string' },
        body: { type: 'string' },
        file: {
          anyOf: [
            { type: 'null' },
            {
              type: 'object',
              additionalProperties: false,
              required: ['id', 'name', 'sha256'],
              properties: {
                id: { type: 'string' },
                name: { type: 'string' },
                sha256: { type: 'string' },
              },
            },
          ],
        },
      },
    },
  ],
};

export function registerPortalBookingRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
  options: {
    view: (eventId: string) => Promise<unknown>;
    now?: () => Date;
  },
) {
  const now = options.now ?? (() => new Date());
  const failure = (error: unknown, reply: FastifyReply) => {
    if (error instanceof AccessError)
      return reply.code(403).send({ error: 'forbidden' });
    if (error instanceof PortalBookingError)
      return reply
        .code(error.message === 'not_found' ? 404 : 409)
        .send({ error: error.message });
    if (error instanceof PortalAgreementError)
      return reply.code(400).send({ error: error.message });
    throw error;
  };
  const params = {
    type: 'object',
    additionalProperties: false,
    required: ['id'],
    properties: { id: { type: 'string', format: 'uuid' } },
  };
  app.put<{ Params: { id: string }; Body: { documentId: string } }>(
    '/api/v1/events/:id/portal/booking',
    {
      schema: {
        params,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['documentId'],
          properties: { documentId: { type: 'string', format: 'uuid' } },
        },
      },
    },
    async (request, reply) => {
      try {
        await setPortalBookingRequest(
          pool,
          tenantId,
          request.authSession!.userId,
          request.params.id,
          request.body.documentId,
          now(),
        );
        return await options.view(request.params.id);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.delete<{ Params: { id: string } }>(
    '/api/v1/events/:id/portal/booking',
    { schema: { params } },
    async (request, reply) => {
      try {
        await setPortalBookingRequest(
          pool,
          tenantId,
          request.authSession!.userId,
          request.params.id,
          null,
          now(),
        );
        return await options.view(request.params.id);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  const settingsResponse = {
    ...settingsSchema,
    required: [
      ...settingsSchema.required,
      'contactEmail',
      'contactPhone',
      'consentMode',
      'agreement',
      'withdrawalForm',
      'reviewUrl',
      'websiteUrl',
      'version',
    ],
    properties: {
      ...settingsSchema.properties,
      agreement: agreementOutput,
      version: { type: 'integer', minimum: 0 },
    },
  };
  app.get(
    '/api/v1/settings/portal',
    { schema: { response: { 200: settingsResponse } } },
    async () => portalBookingSettings(pool, tenantId),
  );
  app.put<{
    Body: PortalBookingTexts &
      Partial<PortalContactSettings> & {
        consentMode?: PortalConsentMode;
        withdrawalForm?: boolean;
        /** Absent keeps the current one; null removes it. */
        agreement?: PortalAgreementInput | null;
        version: number;
      };
  }>(
    '/api/v1/settings/portal',
    {
      schema: {
        body: {
          ...settingsSchema,
          required: [...settingsSchema.required, 'version'],
          properties: {
            ...settingsSchema.properties,
            agreement: agreementInput,
            version: { type: 'integer', minimum: 0 },
          },
        },
        response: { 200: settingsResponse },
      },
    },
    async (request, reply) => {
      const body = request.body;
      if (!body.termsLabel.trim() || !body.consentText.trim())
        return reply.code(400).send({ error: 'invalid_request' });
      try {
        return await database(pool).transaction(async (tx) => {
          await lockTenant(tx, tenantId);
          await requireAdministrator(tx, tenantId, request.authSession!.userId);
          const current = await portalBookingSettings(tx, tenantId);
          if (current.version !== body.version)
            throw new PortalBookingError('conflict');
          const agreementHash =
            body.agreement === undefined
              ? (current.agreement?.hash ?? null)
              : body.agreement === null
                ? null
                : await storePortalAgreement(
                    tx,
                    tenantId,
                    body.agreement,
                    now(),
                  );
          await query(
            tx,
            sql`INSERT INTO portal_settings
                  (tenant_id, intro_text, terms_label, terms_url, consent_text, withdrawal_url,
                   contact_email, contact_phone, consent_mode, agreement_hash,
                   withdrawal_form, review_url, website_url, version, updated_at)
                VALUES (${tenantId}, ${body.introText.trim()}, ${body.termsLabel.trim()},
                        ${body.termsUrl}, ${body.consentText.trim()}, ${body.withdrawalUrl},
                        ${body.contactEmail ?? current.contactEmail},
                        ${(body.contactPhone ?? current.contactPhone).trim()},
                        ${body.consentMode ?? current.consentMode}, ${agreementHash},
                        ${body.withdrawalForm ?? current.withdrawalForm},
                        ${body.reviewUrl ?? current.reviewUrl},
                        ${body.websiteUrl ?? current.websiteUrl}, 1, ${now()})
                ON CONFLICT (tenant_id) DO UPDATE
                  SET intro_text = EXCLUDED.intro_text, terms_label = EXCLUDED.terms_label,
                      terms_url = EXCLUDED.terms_url, consent_text = EXCLUDED.consent_text,
                      withdrawal_url = EXCLUDED.withdrawal_url,
                      contact_email = EXCLUDED.contact_email,
                      contact_phone = EXCLUDED.contact_phone,
                      consent_mode = EXCLUDED.consent_mode,
                      agreement_hash = EXCLUDED.agreement_hash,
                      withdrawal_form = EXCLUDED.withdrawal_form,
                      review_url = EXCLUDED.review_url,
                      website_url = EXCLUDED.website_url,
                      version = portal_settings.version + 1, updated_at = EXCLUDED.updated_at`,
          );
          await appendAudit(
            tx,
            tenantId,
            'portal.settings_updated',
            request.authSession!.userId,
            null,
          );
          return portalBookingSettings(tx, tenantId);
        });
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}
