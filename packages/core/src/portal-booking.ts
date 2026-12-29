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
import { openPortalData } from './portal-crypto.js';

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
};
/** Drafts only - to be checked by a lawyer (user decision 10.12.2026). */
export const portalBookingDrafts: PortalBookingTexts = {
  introText:
    'Mit Ihrer Bestätigung buchen Sie verbindlich. Wichtig: Erst damit reservieren wir den Termin fest für Sie und sagen anderen Anfragen für diesen Tag ab.',
  termsLabel:
    'Ich habe die Allgemeinen Geschäftsbedingungen gelesen und akzeptiere sie.',
  termsUrl: '',
  consentText:
    'Ich verlange ausdrücklich, dass Sie vor Ablauf der Widerrufsfrist mit der Ausführung des Auftrags beginnen und den Termin sofort verbindlich für mich reservieren. Mir ist bekannt, dass ich bei einem Widerruf für die bis dahin erbrachten Leistungen einen angemessenen Wertersatz zahle und dass mein Widerrufsrecht erlischt, wenn der Auftrag vollständig erbracht ist.',
  withdrawalUrl: '',
};

/** What the customer page shows; part of the sealed portal content. */
export type PortalBookingContent =
  | ({
      state: 'open';
      documentId: string;
      kind: PortalBookingKind;
      number: string;
      pdfHash: string;
    } & PortalBookingTexts)
  | {
      state: 'confirmed';
      kind: PortalBookingKind;
      number: string;
      name: string;
      confirmedAt: string;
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
  } | null;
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

export async function portalBookingSettings(
  connection: Connection,
  tenantId: string,
): Promise<PortalBookingTexts & PortalContactSettings & { version: number }> {
  const [row] = await query<{
    intro_text: string;
    terms_label: string;
    terms_url: string;
    consent_text: string;
    withdrawal_url: string;
    contact_email: string;
    contact_phone: string;
    version: number;
  }>(
    connection,
    sql`SELECT intro_text, terms_label, terms_url, consent_text, withdrawal_url,
               contact_email, contact_phone, version
          FROM portal_settings WHERE tenant_id = ${tenantId}`,
  );
  if (!row)
    return {
      ...portalBookingDrafts,
      contactEmail: '',
      contactPhone: '',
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
    proof: { document: { kind: PortalBookingKind; number: string } };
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
  if (confirmation)
    return {
      state: 'confirmed',
      kind: confirmation.proof.document.kind,
      number: confirmation.proof.document.number,
      name: confirmation.signer_name,
      confirmedAt: new Date(confirmation.confirmed_at).toISOString(),
    };
  const request = await requestOf(connection, tenantId, eventId);
  if (!request) return null;
  const { introText, termsLabel, termsUrl, consentText, withdrawalUrl } =
    await portalBookingSettings(connection, tenantId);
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
    },
  };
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
    const [event] = await query<{ id: string }>(
      tx,
      sql`SELECT id FROM events WHERE tenant_id = ${tenantId} AND id = ${eventId} AND deleted_at IS NULL`,
    );
    if (!event) throw new PortalBookingError('not_found');
    if (await confirmationOf(tx, tenantId, eventId))
      throw new PortalBookingError('already_confirmed');
    if (documentId === null) {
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
      return;
    }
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
      tx,
      tenantId,
      'portal.booking_requested',
      actorId,
      documentId,
    );
  });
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
  const proof = {
    version: 1,
    eventId,
    linkId: entry.linkId,
    document: {
      id: input.documentId,
      kind: input.kind,
      number: input.number,
      pdfHash: input.pdfHash,
    },
    terms: { accepted: true, label: input.termsLabel, url: input.termsUrl },
    earlyStart: { requested: true, text: input.consentText },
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
    // The proof by mail to the event's main contact, through the mail
    // outbox like every other mail; no account or address means no mail.
    const mail = confirmationMail(proof, proofHash),
      key = 'portal-confirmation:' + id;
    try {
      await tx.transaction(async (mailTx) => {
        await query(
          mailTx,
          sql`WITH chosen AS (
                SELECT a.id AS account_id, a.username, c.id AS contact_id, c.email
                  FROM mail_accounts a
                  JOIN event_contacts ec ON ec.tenant_id = a.tenant_id
                       AND ec.event_id = ${eventId} AND ec.role = 'primary'
                  JOIN contacts c ON c.tenant_id = ec.tenant_id AND c.id = ec.contact_id
                 WHERE a.tenant_id = ${tenantId} AND a.enabled = true AND c.email <> ''
                 ORDER BY a.name, a.id LIMIT 1
              ), created AS (
                INSERT INTO mail_messages
                  (tenant_id, id, account_id, direction, folder, send_state, subject,
                   body_text, body_html, from_address, to_addresses, event_id, contact_id)
                SELECT ${tenantId}, ${randomUUID()}::uuid, c.account_id, 'out', 'drafts',
                       'scheduled', ${mail.subject}, ${mail.text}, ${mail.html}, c.username,
                       c.email, ${eventId}::uuid, c.contact_id
                  FROM chosen c
                 WHERE NOT EXISTS (SELECT 1 FROM mail_outbox o
                                    WHERE o.tenant_id = ${tenantId} AND o.idempotency_key = ${key})
                RETURNING id
              )
              INSERT INTO mail_outbox (tenant_id, id, message_id, idempotency_key)
              SELECT ${tenantId}, ${randomUUID()}::uuid, id, ${key} FROM created
              ON CONFLICT (tenant_id, idempotency_key) DO NOTHING`,
        );
      });
    } catch {
      // The proof stays stored; only its optional mail is missing.
    }
  });
  return true;
}

const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        character
      ]!,
  );

export function confirmationMail(
  proof: {
    document: { kind: PortalBookingKind; number: string };
    terms: { label: string; url: string };
    earlyStart: { text: string };
    withdrawalUrl: string;
    signerName: string;
    confirmedAt: string;
  },
  proofHash: string,
) {
  const at = new Intl.DateTimeFormat('de-DE', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Europe/Berlin',
  }).format(new Date(proof.confirmedAt));
  const document = `${kindLabels[proof.document.kind]} ${proof.document.number}`,
    article = proof.document.kind === 'offer' ? 'das' : 'die';
  const lines = [
    `Guten Tag ${proof.signerName},`,
    '',
    `vielen Dank für Ihre Buchung. Sie haben am ${at} Uhr ${article} ${document} verbindlich bestätigt.`,
    '',
    'Ihre Erklärungen:',
    `- ${proof.terms.label}${proof.terms.url ? ` (${proof.terms.url})` : ''}`,
    `- ${proof.earlyStart.text}`,
    ...(proof.withdrawalUrl
      ? [`Widerrufsbelehrung: ${proof.withdrawalUrl}`]
      : []),
    '',
    `Nachweis (SHA-256): ${proofHash}`,
  ];
  return {
    subject: `Ihre Buchung ist bestätigt – ${document}`,
    text: lines.join('\n'),
    html: lines.map((line) => (line ? `<p>${escape(line)}</p>` : '')).join(''),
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
  },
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
      'version',
    ],
    properties: {
      ...settingsSchema.properties,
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
      Partial<PortalContactSettings> & { version: number };
  }>(
    '/api/v1/settings/portal',
    {
      schema: {
        body: {
          ...settingsSchema,
          required: [...settingsSchema.required, 'version'],
          properties: {
            ...settingsSchema.properties,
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
          await query(
            tx,
            sql`INSERT INTO portal_settings
                  (tenant_id, intro_text, terms_label, terms_url, consent_text, withdrawal_url,
                   contact_email, contact_phone, version, updated_at)
                VALUES (${tenantId}, ${body.introText.trim()}, ${body.termsLabel.trim()},
                        ${body.termsUrl}, ${body.consentText.trim()}, ${body.withdrawalUrl},
                        ${body.contactEmail ?? current.contactEmail},
                        ${(body.contactPhone ?? current.contactPhone).trim()}, 1, ${now()})
                ON CONFLICT (tenant_id) DO UPDATE
                  SET intro_text = EXCLUDED.intro_text, terms_label = EXCLUDED.terms_label,
                      terms_url = EXCLUDED.terms_url, consent_text = EXCLUDED.consent_text,
                      withdrawal_url = EXCLUDED.withdrawal_url,
                      contact_email = EXCLUDED.contact_email,
                      contact_phone = EXCLUDED.contact_phone,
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
