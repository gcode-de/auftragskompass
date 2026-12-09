import type { Pool } from 'pg';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { appendAudit } from './audit.js';
import { addressForms, lastNameOf, type AddressForm } from './salutation.js';

// SAL-04: Du or Sie from mails already sent to a contact, without AI. The
// greeting line decides when it is clear ("Hallo Herr Beispiel" is Sie,
// "Hallo Alex" is Du); otherwise the pronouns of the own text do, when one
// side is clearly ahead. Quoted lines never count: they are the customer's.

export type AddressEvidence = {
  form: AddressForm;
  /** What decided: the greeting line or the pronouns. */
  basis: 'greeting' | 'pronouns';
};

const informalWords =
  /(?<![\p{L}])(du|dich|dir|dein|deine|deinen|deinem|deiner|deines|euch|euer|eure|euren|eurem|eurer)(?![\p{L}])/giu;
// Formal pronouns are capitalised; at a sentence start every word is, so only
// a capital inside a sentence counts.
const formalWords =
  /(?<=[\p{Ll},;:][ \t]+)(Sie|Ihnen|Ihr|Ihre|Ihren|Ihrem|Ihrer|Ihres)(?![\p{L}])/gu;

function ownLines(text: string) {
  const lines: string[] = [];
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    // A reply header ends the own text ("Am … schrieb …:").
    if (/^(Am|On) .+(schrieb|wrote).*:\s*$/.test(line.trim())) break;
    if (/^\s*>/.test(line)) continue;
    lines.push(line);
  }
  return lines;
}

export function addressFormOfMail(
  text: string,
  contact: { firstName: string; lastName: string },
): AddressEvidence | null {
  const lines = ownLines(text);
  const first = lines.find((line) => line.trim())?.trim() ?? '';
  const firstName = contact.firstName.trim().split(/\s+/)[0] ?? '';
  const lastName = contact.lastName.trim();
  if (/(?<![\p{L}])(Herr|Frau)\s+\p{Lu}/u.test(first))
    return { form: 'formal', basis: 'greeting' };
  if (
    first.length <= 80 &&
    firstName &&
    new RegExp(`(?<![\\p{L}])${escape(firstName)}(?![\\p{L}])`, 'iu').test(
      first,
    ) &&
    !(lastName && first.toLowerCase().includes(lastName.toLowerCase()))
  )
    return { form: 'informal', basis: 'greeting' };
  const body = lines.join('\n');
  const informal = body.match(informalWords)?.length ?? 0,
    formal = body.match(formalWords)?.length ?? 0;
  if (informal >= 2 && formal === 0)
    return { form: 'informal', basis: 'pronouns' };
  if (formal >= 2 && informal === 0)
    return { form: 'formal', basis: 'pronouns' };
  return null;
}

function escape(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The verdict over a contact's mails: the majority of clear mails; a tie
 * follows the newest clear mail. Mails come newest first.
 */
export function addressFormOfMails(
  evidence: (AddressEvidence | null)[],
): { form: AddressForm; mails: number } | null {
  const clear = evidence.filter((item): item is AddressEvidence => !!item);
  if (!clear.length) return null;
  const informal = clear.filter((item) => item.form === 'informal').length,
    formal = clear.length - informal;
  const form =
    informal === formal
      ? clear[0]!.form
      : informal > formal
        ? 'informal'
        : 'formal';
  return {
    form,
    mails: clear.filter((item) => item.form === form).length,
  };
}

export type AddressFormSuggestion = {
  contactId: string;
  name: string;
  version: number;
  current: AddressForm;
  suggested: AddressForm;
  /** Clear mails that point to the suggestion. */
  mails: number;
};

const mailsPerContact = 20;

/** Active contacts whose sent mails point to the other address form. */
export async function addressFormSuggestions(
  pool: Pool,
  tenantId: string,
  actorId: string,
): Promise<{ checked: number; suggestions: AddressFormSuggestion[] }> {
  await drizzle(pool).transaction((tx) =>
    requireAdministrator(tx, tenantId, actorId),
  );
  const { rows } = await pool.query<{
    id: string;
    version: number;
    name: string;
    first_name: string;
    personal_name: string;
    address_form: AddressForm;
    body_text: string;
  }>(
    `SELECT c.id::text AS id, c.version, c.name, c.first_name,
            CASE WHEN c.kind = 'company' THEN c.contact_person ELSE c.name END
              AS personal_name,
            c.address_form, m.body_text
       FROM contacts c
       JOIN LATERAL (
         SELECT body_text FROM mail_messages
          WHERE tenant_id = c.tenant_id AND contact_id = c.id
            AND direction = 'out' AND send_state = 'sent'
          ORDER BY sent_at DESC, id
          LIMIT ${mailsPerContact}
       ) m ON true
      WHERE c.tenant_id = $1 AND c.deleted_at IS NULL AND c.state = 'active'
      ORDER BY lower(c.name), c.id`,
    [tenantId],
  );
  const byContact = new Map<string, typeof rows>();
  for (const row of rows)
    byContact.set(row.id, [...(byContact.get(row.id) ?? []), row]);
  const suggestions: AddressFormSuggestion[] = [];
  for (const mails of byContact.values()) {
    const contact = mails[0]!;
    const names = {
      firstName: contact.first_name,
      lastName: lastNameOf(contact.first_name, contact.personal_name),
    };
    const verdict = addressFormOfMails(
      mails.map((mail) => addressFormOfMail(mail.body_text, names)),
    );
    if (verdict && verdict.form !== contact.address_form)
      suggestions.push({
        contactId: contact.id,
        name: contact.name,
        version: contact.version,
        current: contact.address_form,
        suggested: verdict.form,
        mails: verdict.mails,
      });
  }
  return { checked: byContact.size, suggestions };
}

class AddressFormError extends Error {}

/** Sets only the address form, with the contact's version. */
export async function setAddressForm(
  pool: Pool,
  tenantId: string,
  actorId: string,
  contactId: string,
  addressForm: AddressForm,
  version: number,
) {
  return drizzle(pool).transaction(async (tx) => {
    await lockTenant(tx, tenantId);
    await requireAdministrator(tx, tenantId, actorId);
    const { rows } = await tx.execute<{ version: number }>(sql`
      UPDATE contacts SET address_form = ${addressForm},
             version = version + 1
       WHERE tenant_id = ${tenantId} AND id = ${contactId}::uuid
         AND deleted_at IS NULL AND version = ${version}
      RETURNING version`);
    if (!rows[0]) {
      const { rows: found } = await tx.execute(sql`
        SELECT 1 FROM contacts
         WHERE tenant_id = ${tenantId} AND id = ${contactId}::uuid
           AND deleted_at IS NULL`);
      throw new AddressFormError(found.length ? 'conflict' : 'not_found');
    }
    await appendAudit(tx, tenantId, 'contact.updated', actorId, contactId);
    return { id: contactId, addressForm, version: rows[0].version };
  });
}

export function registerAddressFormRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  const form = { type: 'string', enum: [...addressForms] };
  function failure(error: unknown, reply: FastifyReply) {
    if (error instanceof AccessError)
      return reply.code(403).send({ error: 'forbidden' });
    if (error instanceof AddressFormError)
      return reply
        .code(error.message === 'not_found' ? 404 : 409)
        .send({ error: error.message });
    throw error;
  }
  app.get(
    '/api/v1/address-form-suggestions',
    {
      schema: {
        response: {
          200: {
            type: 'object',
            additionalProperties: false,
            required: ['checked', 'suggestions'],
            properties: {
              checked: { type: 'integer' },
              suggestions: {
                type: 'array',
                items: {
                  type: 'object',
                  additionalProperties: false,
                  required: [
                    'contactId',
                    'name',
                    'version',
                    'current',
                    'suggested',
                    'mails',
                  ],
                  properties: {
                    contactId: { type: 'string' },
                    name: { type: 'string' },
                    version: { type: 'integer' },
                    current: form,
                    suggested: form,
                    mails: { type: 'integer' },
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
        return await addressFormSuggestions(
          pool,
          tenantId,
          request.authSession!.userId,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.post<{
    Params: { id: string };
    Body: { addressForm: AddressForm; version: number };
  }>(
    '/api/v1/contacts/:id/address-form',
    {
      schema: {
        params: {
          type: 'object',
          required: ['id'],
          properties: { id: { type: 'string', format: 'uuid' } },
        },
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['addressForm', 'version'],
          properties: {
            addressForm: form,
            version: { type: 'integer', minimum: 1 },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        return await setAddressForm(
          pool,
          tenantId,
          request.authSession!.userId,
          request.params.id,
          request.body.addressForm,
          request.body.version,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}
