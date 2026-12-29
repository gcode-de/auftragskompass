// The portal's own mails to the customer: queued in the mail outbox like every
// other mail, once per key. Without a mail account or address there is none.
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { database, type Connection } from './database.js';

/** Returns the id the message has if it was created. */
export async function queuePortalMail(
  connection: Connection,
  tenantId: string,
  mail: {
    key: string;
    eventId: string;
    /** Absent: the address of the event's main contact. */
    to?: string;
    subject: string;
    text: string;
    html: string;
  },
): Promise<string> {
  const messageId = randomUUID(),
    to = mail.to ?? null;
  await database(connection).execute(
    sql`WITH chosen AS (
          SELECT a.id AS account_id, a.username, c.id AS contact_id,
                 coalesce(${to}::text, c.email) AS recipient
            FROM mail_accounts a
            LEFT JOIN event_contacts ec ON ec.tenant_id = a.tenant_id
                 AND ec.event_id = ${mail.eventId} AND ec.role = 'primary'
            LEFT JOIN contacts c ON c.tenant_id = ec.tenant_id AND c.id = ec.contact_id
           WHERE a.tenant_id = ${tenantId} AND a.enabled = true
             AND coalesce(${to}::text, c.email, '') <> ''
           ORDER BY a.name, a.id LIMIT 1
        ), created AS (
          INSERT INTO mail_messages
            (tenant_id, id, account_id, direction, folder, send_state, subject,
             body_text, body_html, from_address, to_addresses, event_id, contact_id)
          SELECT ${tenantId}, ${messageId}::uuid, c.account_id, 'out', 'drafts',
                 'scheduled', ${mail.subject}, ${mail.text}, ${mail.html}, c.username,
                 c.recipient, ${mail.eventId}::uuid, c.contact_id
            FROM chosen c
           WHERE NOT EXISTS (SELECT 1 FROM mail_outbox o
                              WHERE o.tenant_id = ${tenantId} AND o.idempotency_key = ${mail.key})
          RETURNING id
        )
        INSERT INTO mail_outbox (tenant_id, id, message_id, idempotency_key)
        SELECT ${tenantId}, ${randomUUID()}::uuid, id, ${mail.key} FROM created
        ON CONFLICT (tenant_id, idempotency_key) DO NOTHING`,
  );
  return messageId;
}

const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        character
      ]!,
  );
/** One paragraph per line; an empty line only separates them in the text. */
export const portalMailBody = (lines: string[]) => ({
  text: lines.join('\n'),
  html: lines.map((line) => (line ? `<p>${escape(line)}</p>` : '')).join(''),
});
