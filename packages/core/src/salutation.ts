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
  /** SAL-02: suggest Frau/Herr from the first name (genderize.io). */
  suggestSalutation: boolean;
  version: number;
};
export const salutationDefaults: Omit<SalutationSettings, 'version'> = {
  greetingFormal: 'Hallo',
  greetingInformal: 'Hallo',
  closingFormal: 'Mit freundlichen Grüßen',
  closingInformal: 'Viele Grüße',
  suggestSalutation: true,
};

/** The four words; what greeting and closing need. */
export type SalutationWords = Pick<
  SalutationSettings,
  'greetingFormal' | 'greetingInformal' | 'closingFormal' | 'closingInformal'
>;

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
  settings: SalutationWords,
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

export function closingOf(addressForm: AddressForm, settings: SalutationWords) {
  return addressForm === 'informal'
    ? settings.closingInformal
    : settings.closingFormal;
}

export class SalutationError extends Error {}

/** A write may omit the switch (older clients); it then keeps its value. */
export type SalutationInput = Omit<SalutationSettings, 'suggestSalutation'> & {
  suggestSalutation?: boolean;
};

const columns = sql`greeting_formal AS "greetingFormal",
  greeting_informal AS "greetingInformal",
  closing_formal AS "closingFormal",
  closing_informal AS "closingInformal",
  suggest_salutation AS "suggestSalutation", version`;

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

function normalized(input: SalutationInput) {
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
      input: SalutationInput,
    ): Promise<SalutationSettings> {
      const value = normalized(input),
        suggest = input.suggestSalutation ?? null;
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const { rows } = await tx.execute<SalutationSettings>(sql`
          INSERT INTO mail_salutation_settings
                 (tenant_id, greeting_formal, greeting_informal,
                  closing_formal, closing_informal, suggest_salutation)
          SELECT ${tenantId}, ${value.greetingFormal},
                 ${value.greetingInformal}, ${value.closingFormal},
                 ${value.closingInformal}, coalesce(${suggest}::boolean, true)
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
                   suggest_salutation =
                     coalesce(${suggest}::boolean, suggest_salutation),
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

// SAL-02: Frau/Herr from the first name. Only the first name leaves the
// house (genderize.io, country DE); the answer is cached per name for a year
// and suggests only when it is clear. A failure is "unavailable", never a
// guess, and is not cached.
export type GenderLookup = (name: string) => Promise<{
  gender: 'female' | 'male' | null;
  probability: number;
  count: number;
}>;

export type SalutationSuggestion = {
  salutation: 'ms' | 'mr' | null;
  probability: number | null;
  /** The lookup failed (offline, limit reached); try again later. */
  unavailable: boolean;
  /** The tenant switched suggestions off. */
  enabled: boolean;
};

const minimumProbability = 0.9,
  minimumCount = 10;

/** The first name as genderize.io reads it: the first word, lower case. */
export function suggestionName(firstName: string): string | null {
  const word = firstName.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  return /^\p{L}[\p{L}'-]{0,49}$/u.test(word) ? word : null;
}

export function genderizeLookup(
  apiKey = '',
  fetcher: typeof fetch = fetch,
): GenderLookup {
  return async (name) => {
    const url = new URL('https://api.genderize.io/');
    url.searchParams.set('name', name);
    url.searchParams.set('country_id', 'DE');
    if (apiKey) url.searchParams.set('apikey', apiKey);
    const reply = await fetcher(url, { signal: AbortSignal.timeout(3000) });
    if (!reply.ok) throw new Error('genderize ' + reply.status);
    const body = (await reply.json()) as {
      gender?: unknown;
      probability?: unknown;
      count?: unknown;
    };
    const gender =
      body.gender === 'female' || body.gender === 'male' ? body.gender : null;
    const probability = Number(body.probability),
      count = Number(body.count);
    if (!Number.isFinite(probability) || !Number.isInteger(count))
      throw new Error('genderize answer');
    return {
      gender,
      probability: Math.min(1, Math.max(0, probability)),
      count: Math.max(0, count),
    };
  };
}

export async function suggestSalutation(
  pool: Pool,
  tenantId: string,
  actorId: string,
  firstName: string,
  lookup: GenderLookup,
): Promise<SalutationSuggestion> {
  const db = drizzle(pool);
  const enabled = await db.transaction(async (tx) => {
    await requireAdministrator(tx, tenantId, actorId);
    return (await salutationSettingsOf(tx, tenantId)).suggestSalutation;
  });
  const none = { salutation: null, probability: null, enabled };
  const name = suggestionName(firstName);
  if (!enabled || !name) return { ...none, unavailable: false };
  const { rows } = await pool.query<{
    gender: 'female' | 'male' | null;
    probability: string;
    sample_count: number;
  }>(
    `SELECT gender, probability::text, sample_count FROM first_name_genders
      WHERE name = $1 AND fetched_at > now() - interval '365 days'`,
    [name],
  );
  let answer = rows[0]
    ? {
        gender: rows[0].gender,
        probability: Number(rows[0].probability),
        count: rows[0].sample_count,
      }
    : null;
  if (!answer) {
    try {
      answer = await lookup(name);
    } catch {
      return { ...none, unavailable: true };
    }
    await pool.query(
      `INSERT INTO first_name_genders (name, gender, probability, sample_count)
       VALUES ($1, $2, round($3::numeric, 3), $4)
       ON CONFLICT (name) DO UPDATE
         SET gender = excluded.gender, probability = excluded.probability,
             sample_count = excluded.sample_count, fetched_at = now()`,
      [name, answer.gender, answer.probability, answer.count],
    );
  }
  const clear =
    answer.gender &&
    answer.probability >= minimumProbability &&
    answer.count >= minimumCount;
  return {
    salutation: clear ? (answer.gender === 'female' ? 'ms' : 'mr') : null,
    probability: clear ? answer.probability : null,
    unavailable: false,
    enabled,
  };
}

export function registerSalutationRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
  lookup: GenderLookup = genderizeLookup(),
) {
  const repo = salutationRepository(pool, tenantId);
  const greeting = { type: 'string', maxLength: 60 },
    closing = { type: 'string', maxLength: 300 };
  const properties = {
    greetingFormal: greeting,
    greetingInformal: greeting,
    closingFormal: closing,
    closingInformal: closing,
    suggestSalutation: { type: 'boolean' },
    version: { type: 'integer', minimum: 0 },
  };
  const words = [
    'greetingFormal',
    'greetingInformal',
    'closingFormal',
    'closingInformal',
    'version',
  ];
  // A write may omit the switch; an answer always carries it.
  const body = {
      type: 'object',
      additionalProperties: false,
      required: words,
      properties,
    },
    schema = { ...body, required: [...words, 'suggestSalutation'] };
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
  app.put<{ Body: SalutationInput }>(
    '/api/v1/settings/salutation',
    { schema: { body, response: { 200: schema } } },
    async (request, reply) => {
      try {
        return await repo.save(request.authSession!.userId, request.body);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.get<{ Querystring: { firstName: string } }>(
    '/api/v1/salutation-suggestion',
    {
      schema: {
        querystring: {
          type: 'object',
          additionalProperties: false,
          required: ['firstName'],
          properties: { firstName: { type: 'string', maxLength: 200 } },
        },
        response: {
          200: {
            type: 'object',
            additionalProperties: false,
            required: ['salutation', 'probability', 'unavailable', 'enabled'],
            properties: {
              salutation: { anyOf: [{ enum: ['ms', 'mr'] }, { type: 'null' }] },
              probability: { anyOf: [{ type: 'number' }, { type: 'null' }] },
              unavailable: { type: 'boolean' },
              enabled: { type: 'boolean' },
            },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        return await suggestSalutation(
          pool,
          tenantId,
          request.authSession!.userId,
          request.query.firstName,
          lookup,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}
