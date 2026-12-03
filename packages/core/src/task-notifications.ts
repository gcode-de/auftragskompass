import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import { AccessError, lockTenant, requireAdministrator } from './access.js';
import { mailAddressList, MailError, taskDigestKeyPrefix } from './mail.js';
import { escapeMailHtmlText } from './mail-content.js';
import { reminderRepository, type Reminder } from './reminders.js';
import { syncWorkflowTasks } from './workflows.js';

// TASKS-05 (TD-12, ER-04): once a day, at the operator's local time and on
// the chosen weekdays, the open tasks due today or earlier and the due
// reminders go out as one summary - by e-mail through the mail outbox and by
// Telegram through its own retried job. The worker looks every minute; the
// stored `last_sent_on` makes a day count once, whatever happens in between.

export const taskNotificationChannels = ['email', 'telegram'] as const;
export type TaskNotificationChannel = (typeof taskNotificationChannels)[number];
export type TaskNotificationSettings = {
  enabled: boolean;
  channels: TaskNotificationChannel[];
  recipients: string;
  /** Local clock time, HH:MM. */
  time: string;
  /** ISO weekdays, 1 = Monday … 7 = Sunday. */
  weekdays: number[];
  onlyWhenDue: boolean;
  version: number;
};
export class TaskNotificationError extends Error {}

const defaults: Omit<TaskNotificationSettings, 'version'> = {
  enabled: false,
  channels: ['email'],
  recipients: '',
  time: '09:00',
  weekdays: [1, 2, 3, 4, 5, 6, 7],
  onlyWhenDue: true,
};

const columns = sql`enabled, channels, recipients,
  to_char(send_time, 'HH24:MI') AS time, weekdays::int[] AS weekdays,
  only_when_due AS "onlyWhenDue", version`;

export type DigestTask = {
  title: string;
  dueDate: string;
  dueTime: string | null;
  eventName: string | null;
  eventDate: string | null;
};

const dayNames = [
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
  'Sonntag',
];
const reminderLabels: Record<Reminder['kind'], string> = {
  inquiry: 'Anfrage unbeantwortet',
  offer: 'Angebot ohne Reaktion',
};
// Telegram's limit; the mail uses the same text so both channels agree.
const maxLength = 4096;

const dotted = (day: string) => day.split('-').reverse().join('.');
const short = (day: string) => dotted(day).slice(0, 6);

function eventPart(name: string | null, date: string | null) {
  if (!name) return '';
  return ` · ${name}${date ? ` (${dotted(date)})` : ''}`;
}

/**
 * The summary for one local day. `today` is YYYY-MM-DD, `weekday` its ISO
 * number. Lines past the Telegram limit are dropped from the end and counted.
 */
export function renderTaskDigest(
  input: {
    today: string;
    weekday: number;
    tasks: readonly DigestTask[];
    reminders: readonly Pick<
      Reminder,
      'kind' | 'eventName' | 'eventDate' | 'documentNumber'
    >[];
  },
  origin: string,
) {
  const overdue = input.tasks.filter((task) => task.dueDate < input.today),
    today = input.tasks.filter((task) => task.dueDate >= input.today);
  const head = `Aufgaben für ${dayNames[input.weekday - 1]}, ${dotted(input.today)}`;
  const items: string[] = [];
  const group = (label: string, lines: string[]) => {
    if (lines.length) items.push('', `${label} (${lines.length})`, ...lines);
  };
  group(
    'Überfällig',
    overdue.map(
      (task) =>
        `- ${short(task.dueDate)} ${task.title}${eventPart(task.eventName, task.eventDate)}`,
    ),
  );
  group(
    'Heute',
    today.map(
      (task) =>
        `- ${task.dueTime ? `${task.dueTime} ` : ''}${task.title}${eventPart(task.eventName, task.eventDate)}`,
    ),
  );
  group(
    'Erinnerungen',
    input.reminders.map(
      (reminder) =>
        `- ${reminderLabels[reminder.kind]}${
          reminder.documentNumber ? ` ${reminder.documentNumber}` : ''
        }${eventPart(reminder.eventName, reminder.eventDate)}`,
    ),
  );
  if (!items.length) items.push('', 'Heute ist nichts fällig.');
  const link = origin
    ? `Alle Aufgaben: ${origin.replace(/\/+$/, '')}/#tasks`
    : '';
  const tail = link ? ['', link] : [];
  const fits = (lines: string[]) => lines.join('\n').length <= maxLength;
  let body = [head, ...items, ...tail];
  if (!fits(body)) {
    const kept = [...items];
    let dropped = 0;
    const withMore = () => [head, ...kept, `… und ${dropped} weitere`, ...tail];
    while (kept.length && !fits(withMore())) {
      if (kept.pop()!.startsWith('- ')) dropped += 1;
    }
    body = withMore();
  }
  const text = body.join('\n');
  const count = input.tasks.length + input.reminders.length;
  const subject = count
    ? `Aufgaben am ${dotted(input.today)}: ${count} fällig`
    : `Aufgaben am ${dotted(input.today)}: nichts fällig`;
  const html =
    '<p>' +
    body
      .map((line) =>
        line === link
          ? `<a href="${escapeMailHtmlText(link.slice('Alle Aufgaben: '.length))}">Alle Aufgaben</a>`
          : escapeMailHtmlText(line),
      )
      .join('<br>') +
    '</p>';
  return { subject, text, html, count };
}

export function taskNotificationRepository(pool: Pool, tenantId: string) {
  const db = drizzle(pool);
  return {
    async get(actorId: string): Promise<TaskNotificationSettings> {
      return db.transaction(async (tx) => {
        await requireAdministrator(tx, tenantId, actorId);
        const { rows } = await tx.execute<TaskNotificationSettings>(sql`
          SELECT ${columns} FROM task_notification_settings
           WHERE tenant_id = ${tenantId}`);
        return rows[0] ?? { ...defaults, version: 0 };
      });
    },
    // Version 0 means "never saved". Saving after today's time marks today
    // as done, so a new or moved time never fires a surprise summary at once.
    async save(
      actorId: string,
      input: TaskNotificationSettings,
      now: Date = new Date(),
    ): Promise<TaskNotificationSettings> {
      let recipients: string;
      try {
        recipients = mailAddressList(input.recipients);
      } catch (error) {
        if (error instanceof MailError)
          throw new TaskNotificationError('invalid_recipients');
        throw error;
      }
      const channels = taskNotificationChannels.filter((channel) =>
        input.channels.includes(channel),
      );
      const weekdays = [...new Set(input.weekdays)].sort();
      if (input.enabled && !channels.length)
        throw new TaskNotificationError('channel_required');
      if (input.enabled && channels.includes('email') && !recipients)
        throw new TaskNotificationError('recipients_required');
      const channelList = `{${channels.join(',')}}`,
        weekdayList = `{${weekdays.join(',')}}`;
      return db.transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        await requireAdministrator(tx, tenantId, actorId);
        const local = sql`(${now.toISOString()}::timestamptz
          AT TIME ZONE (SELECT timezone FROM tenants WHERE id = ${tenantId}))`;
        const skipToday = sql`CASE WHEN ${local}::time >= ${input.time}::time
          THEN ${local}::date END`;
        const { rows } = await tx.execute<TaskNotificationSettings>(sql`
          INSERT INTO task_notification_settings
                 (tenant_id, enabled, channels, recipients, send_time,
                  weekdays, only_when_due, last_sent_on)
          SELECT ${tenantId}, ${input.enabled}, ${channelList}::text[],
                 ${recipients}, ${input.time}::time, ${weekdayList}::smallint[],
                 ${input.onlyWhenDue}, ${skipToday}
           WHERE ${input.version} = 0
          ON CONFLICT (tenant_id) DO NOTHING
          RETURNING ${columns}`);
        if (rows[0]) return rows[0];
        const { rows: updated } =
          await tx.execute<TaskNotificationSettings>(sql`
          UPDATE task_notification_settings
             SET enabled = ${input.enabled}, channels = ${channelList}::text[],
                 recipients = ${recipients}, send_time = ${input.time}::time,
                 weekdays = ${weekdayList}::smallint[],
                 only_when_due = ${input.onlyWhenDue},
                 last_sent_on = greatest(last_sent_on, ${skipToday}),
                 version = version + 1
           WHERE tenant_id = ${tenantId} AND version = ${input.version}
          RETURNING ${columns}`);
        if (!updated[0]) throw new TaskNotificationError('conflict');
        return updated[0];
      });
    },
  };
}

/**
 * One pass over all tenants whose summary is due now. Returns how many
 * tenants it settled (sent or found nothing worth sending).
 */
export async function runTaskDigestPass(
  pool: Pool,
  options: { origin?: string; now?: Date } = {},
): Promise<number> {
  const now = options.now ?? new Date();
  const db = drizzle(pool);
  const { rows: candidates } = await db.execute<{ tenant_id: string }>(sql`
    SELECT s.tenant_id FROM task_notification_settings s
      JOIN tenants t ON t.id = s.tenant_id
     CROSS JOIN LATERAL (SELECT ${now.toISOString()}::timestamptz
                                AT TIME ZONE t.timezone AS at) l
     WHERE s.enabled
       AND l.at::time >= s.send_time
       AND extract(isodow FROM l.at)::smallint = ANY (s.weekdays)
       AND (s.last_sent_on IS NULL OR s.last_sent_on < l.at::date)`);
  let settled = 0;
  for (const { tenant_id: tenantId } of candidates) {
    const done = await db.transaction(async (tx) => {
      // Re-read under a row lock: a second worker skips, a changed setting
      // since the candidate query is honoured.
      const { rows } = await tx.execute<{
        channels: TaskNotificationChannel[];
        recipients: string;
        only_when_due: boolean;
        today: string;
        weekday: number;
      }>(sql`
        SELECT s.channels, s.recipients, s.only_when_due,
               l.at::date::text AS today,
               extract(isodow FROM l.at)::int AS weekday
          FROM task_notification_settings s
          JOIN tenants t ON t.id = s.tenant_id
         CROSS JOIN LATERAL (SELECT ${now.toISOString()}::timestamptz
                                    AT TIME ZONE t.timezone AS at) l
         WHERE s.tenant_id = ${tenantId} AND s.enabled
           AND (s.last_sent_on IS NULL OR s.last_sent_on < l.at::date)
           FOR UPDATE OF s SKIP LOCKED`);
      const setting = rows[0];
      if (!setting) return false;
      await syncWorkflowTasks(tx, tenantId);
      const { rows: tasks } = await tx.execute<DigestTask>(sql`
        SELECT t.title, t.due_date::text AS "dueDate",
               to_char(t.due_time, 'HH24:MI') AS "dueTime",
               e.name AS "eventName", e.event_date::text AS "eventDate"
          FROM tasks t
          LEFT JOIN events e ON e.tenant_id = t.tenant_id AND e.id = t.event_id
         WHERE t.tenant_id = ${tenantId} AND t.status = 'open'
           AND t.due_date <= ${setting.today}::date
           AND (t.event_id IS NULL OR e.deleted_at IS NULL)
         ORDER BY t.due_date, t.due_time NULLS FIRST, t.title, t.id`);
      const reminders = await reminderRepository(pool, tenantId).list(
        'open',
        now,
      );
      const digest = renderTaskDigest(
        { today: setting.today, weekday: setting.weekday, tasks, reminders },
        options.origin ?? '',
      );
      if (digest.count || !setting.only_when_due) {
        // No enabled mail account means no honest sender: nothing is ordered,
        // exactly as for the inquiry notification.
        if (setting.channels.includes('email') && setting.recipients)
          await tx.execute(sql`
            WITH chosen AS (
              SELECT a.id AS account_id, a.username FROM mail_accounts a
               WHERE a.tenant_id = ${tenantId} AND a.enabled = true
               ORDER BY a.name, a.id LIMIT 1
            ), created AS (
              INSERT INTO mail_messages
                (tenant_id, id, account_id, direction, folder, send_state,
                 subject, body_text, body_html, from_address, to_addresses)
              SELECT ${tenantId}, ${randomUUID()}::uuid, c.account_id, 'out',
                     'drafts', 'scheduled', ${digest.subject}, ${digest.text},
                     ${digest.html}, c.username, ${setting.recipients}
                FROM chosen c
               WHERE NOT EXISTS (
                 SELECT 1 FROM mail_outbox o WHERE o.tenant_id = ${tenantId}
                    AND o.idempotency_key = ${taskDigestKeyPrefix + setting.today})
              RETURNING id
            )
            INSERT INTO mail_outbox (tenant_id, id, message_id, idempotency_key)
            SELECT ${tenantId}, ${randomUUID()}::uuid, id,
                   ${taskDigestKeyPrefix + setting.today} FROM created
            ON CONFLICT (tenant_id, idempotency_key) DO NOTHING`);
        if (setting.channels.includes('telegram'))
          await tx.execute(sql`
            INSERT INTO telegram_digest_jobs (tenant_id, day, body)
            SELECT ${tenantId}, ${setting.today}::date, ${digest.text}
             WHERE EXISTS (SELECT 1 FROM telegram_settings
                            WHERE tenant_id = ${tenantId} AND enabled)
            ON CONFLICT (tenant_id, day) DO NOTHING`);
      }
      await tx.execute(sql`
        UPDATE task_notification_settings
           SET last_sent_on = ${setting.today}::date
         WHERE tenant_id = ${tenantId}`);
      return true;
    });
    if (done) settled += 1;
  }
  return settled;
}

export function startTaskDigest(
  pool: Pool,
  reportError: () => void,
  options: { origin?: string; intervalMs?: number } = {},
) {
  let pending: Promise<void> | null = null;
  const run = () => {
    if (pending) return;
    pending = runTaskDigestPass(pool, { origin: options.origin ?? '' })
      .then(() => {})
      .catch(() => reportError())
      .finally(() => {
        pending = null;
      });
  };
  run();
  const timer = setInterval(run, options.intervalMs ?? 60_000);
  timer.unref();
  return {
    ready: () => true,
    stop: async () => {
      clearInterval(timer);
      await pending;
    },
  };
}

export function registerTaskNotificationRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  const repo = taskNotificationRepository(pool, tenantId);
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: [
      'enabled',
      'channels',
      'recipients',
      'time',
      'weekdays',
      'onlyWhenDue',
      'version',
    ],
    properties: {
      enabled: { type: 'boolean' },
      channels: {
        type: 'array',
        maxItems: 2,
        items: { type: 'string', enum: [...taskNotificationChannels] },
      },
      recipients: { type: 'string', maxLength: 4000 },
      time: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' },
      weekdays: {
        type: 'array',
        minItems: 1,
        maxItems: 7,
        items: { type: 'integer', minimum: 1, maximum: 7 },
      },
      onlyWhenDue: { type: 'boolean' },
      version: { type: 'integer', minimum: 0 },
    },
  };
  function failure(error: unknown, reply: FastifyReply) {
    if (error instanceof AccessError)
      return reply.code(403).send({ error: 'forbidden' });
    if (error instanceof TaskNotificationError)
      return reply
        .code(error.message === 'conflict' ? 409 : 400)
        .send({ error: error.message });
    throw error;
  }
  app.get(
    '/api/v1/settings/task-notifications',
    { schema: { response: { 200: schema } } },
    async (request, reply) => {
      try {
        return await repo.get(request.authSession!.userId);
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.put<{ Body: TaskNotificationSettings }>(
    '/api/v1/settings/task-notifications',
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
