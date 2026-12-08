import type { Pool } from 'pg';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { appendAudit } from './audit.js';

// SAL-01: the greeting line and the closing of a mail follow the contact. The
// contact says how it is addressed (Frau/Herr or nothing) and whether the
// tenant says "Sie" or "Du"; the tenant chooses the words for both forms.

export const contactSalutations = ['', 'ms', 'mr'] as const;
export type ContactSalutation = (typeof contactSalutations)[number];
export const addressForms = ['formal', 'informal'] as const;
export type AddressForm = (typeof addressForms)[number];

export type SalutationSettings = {
  greetingFormal: string;
  greetingInformal: string;
  closingFormal: string;
  closingInformal: string;
  version: number;
};
export const salutationDefaults: Omit<SalutationSettings, 'version'> = {
  greetingFormal: 'Hallo',
  greetingInformal: 'Hallo',
  closingFormal: 'Mit freundlichen Grüßen',
  closingInformal: 'Viele Grüße',
};

export type SalutationContact = {
  salutation: ContactSalutation;
  addressForm: AddressForm;
  /** A free greeting line; when set it replaces the generated one. */
  greeting: string;
  firstName: string;
  /** The person's full name (the contact person of a company). */
  personalName: string;
};

/**
 * A greeting word with a slash picks its form by the salutation: a short
 * lower-case second part is a suffix ("Liebe/r" → Liebe, Lieber), anything
 * else is the whole male word ("Liebe/Lieber"). Without Frau/Herr the
 * slash form stays as written, so the gap is visible instead of guessed.
 */
export function greetingWord(word: string, salutation: ContactSalutation) {
  if (!salutation) return word;
  return word.replace(
    /(\S+)\/(\S+)/g,
    (_match, female: string, male: string) => {
      if (salutation === 'ms') return female;
      return /^[a-zäöüß]{1,3}$/.test(male) ? female + male : male;
    },
  );
}

const collapse = (value: string) => value.trim().replace(/\s+/g, ' ');

/** The surname, only when the stored first name matches the full name. */
export function lastNameOf(firstName: string, personalName: string) {
  const first = collapse(firstName),
    full = collapse(personalName);
  return first && full.startsWith(first + ' ')
    ? full.slice(first.length + 1)
    : '';
}

/**
 * The greeting line: "Hallo Frau Beispiel" (Sie with Frau/Herr), "Hallo
 * Alex" (Du), "Hallo Alex Beispiel" (Sie without Frau/Herr or without a
 * matching surname). A contact without any personal name gets the word alone.
 */
export function greetingLine(
  contact: SalutationContact,
  settings: Omit<SalutationSettings, 'version'>,
): string {
  const own = contact.greeting.trim();
  if (own) return own;
  const informal = contact.addressForm === 'informal',
    word = greetingWord(
      informal ? settings.greetingInformal : settings.greetingFormal,
      contact.salutation,
    ),
    full = collapse(contact.personalName),
    first = collapse(contact.firstName);
  let name: string;
  if (informal) name = first || full;
  else {
    const last = lastNameOf(first, full);
    name =
      contact.salutation && (last || full)
        ? (contact.salutation === 'ms' ? 'Frau ' : 'Herr ') + (last || full)
        : full;
  }
  return name ? word + ' ' + name : word;
}

export function closingOf(
  addressForm: AddressForm,
  settings: Omit<SalutationSettings, 'version'>,
) {
  return addressForm === 'informal'
    ? settings.closingInformal
    : settings.closingFormal;
}

export class SalutationError extends Error {}

const columns = sql`greeting_formal AS "greetingFormal",
  greeting_informal AS "greetingInformal",
  closing_formal AS "closingFormal",
  closing_informal AS "closingInformal", version`;

/** The tenant's words; the defaults until they were saved once. */
export async function salutationSettingsOf(
  connection: { execute: (query: ReturnType<typeof sql>) => Promise<unknown> },
  tenantId: string,
): Promise<SalutationSettings> {
  const { rows } = (await connection.execute(sql`
    SELECT ${columns} FROM mail_salutation_settings
     WHERE tenant_id = ${tenantId}`)) as { rows: SalutationSettings[] };
  return rows[0] ?? { ...salutationDefaults, version: 0 };
}

function normalized(input: SalutationSettings) {
  const line = (value: string) => collapse(value),
    block = (value: string) =>
      value
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .map((part) => part.trim())
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
  const value = {
    greetingFormal: line(input.greetingFormal),
    greetingInformal: line(input.greetingInformal),
    closingFormal: block(input.closingFormal),
    closingInformal: block(input.closingInformal),
  };
  if (
    !value.greetingFormal ||
    !value.greetingInformal ||
    !value.closingFormal ||
    !value.closingInformal
  )
    throw new SalutationError('invalid_text');
  return value;
}

export function salutationRepository(pool: Pool, tenantId: string) {
  const db = drizzle(pool);
  return {
    async get(actorId: string): Promise<SalutationSettings> {
      return db.transaction(async (tx) => {
        await requireAdministrator(tx, tenantId, actorId);
        return salutationSettingsOf(tx, tenantId);
      });
    },
    // Version 0 means "never saved"; a stale version is a conflict.
    async save(
      actorId: string,
      input: SalutationSettings,
    ): Promise<SalutationSettings> {
      const value = normalized(input);
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const { rows } = await tx.execute<SalutationSettings>(sql`
          INSERT INTO mail_salutation_settings
                 (tenant_id, greeting_formal, greeting_informal,
                  closing_formal, closing_informal)
          SELECT ${tenantId}, ${value.greetingFormal},
                 ${value.greetingInformal}, ${value.closingFormal},
                 ${value.closingInformal}
           WHERE ${input.version} = 0
          ON CONFLICT (tenant_id) DO NOTHING
          RETURNING ${columns}`);
        let saved = rows[0];
        if (!saved) {
          const { rows: updated } = await tx.execute<SalutationSettings>(sql`
            UPDATE mail_salutation_settings
               SET greeting_formal = ${value.greetingFormal},
                   greeting_informal = ${value.greetingInformal},
                   closing_formal = ${value.closingFormal},
                   closing_informal = ${value.closingInformal},
                   version = version + 1
             WHERE tenant_id = ${tenantId} AND version = ${input.version}
            RETURNING ${columns}`);
          saved = updated[0];
        }
        if (!saved) throw new SalutationError('conflict');
        await appendAudit(tx, tenantId, 'mail.salutation_saved', actorId);
        return saved;
      });
    },
  };
}

export function registerSalutationRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  const repo = salutationRepository(pool, tenantId);
  const greeting = { type: 'string', maxLength: 60 },
    closing = { type: 'string', maxLength: 300 };
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: [
      'greetingFormal',
      'greetingInformal',
      'closingFormal',
      'closingInformal',
      'version',
    ],
    properties: {
      greetingFormal: greeting,
      greetingInformal: greeting,
      closingFormal: closing,
      closingInformal: closing,
      version: { type: 'integer', minimum: 0 },
    },
  };
  function failure(error: unknown, reply: FastifyReply) {
    if (error instanceof AccessError)
      return reply.code(403).send({ error: 'forbidden' });
    if (error instanceof SalutationError)
      return reply
        .code(error.message === 'conflict' ? 409 : 400)
        .send({ error: error.message });
    throw error;
  }
  app.get(
    '/api/v1/settings/salutation',
    { schema: { response: { 200: schema } } },
    async (request, reply) => {
      try {
        return await repo.get(request.authSession!.userId);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.put<{ Body: SalutationSettings }>(
    '/api/v1/settings/salutation',
    { schema: { body: schema, response: { 200: schema } } },
    async (request, reply) => {
      try {
        return await repo.save(request.authSession!.userId, request.body);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}
