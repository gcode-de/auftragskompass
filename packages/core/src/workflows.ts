import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import {
  AccessError,
  requireAdministrator,
  type Transaction,
} from './access.js';
import { payableMinorSql } from './document-payments.js';
import {
  normalizeTaskAction,
  TaskActionError,
  taskActionSchema,
  type TaskAction,
} from './task-actions.js';

// TASKS-02 (TD-04..TD-10): workflow templates whose steps become tasks due
// relative to an anchor of the event. Anchors are derived from the record
// (activities, mails, documents, payments, the event date) on every sync, so
// a moved event date moves every open task that the operator did not pin.
export const workflowAnchors = [
  'created',
  'inquiry_received',
  'first_reply',
  'last_mail',
  'option',
  'booked',
  'cancelled',
  'offer_sent',
  'offer_accepted',
  'order_confirmation_sent',
  'deposit_invoice_sent',
  'deposit_invoice_paid',
  'invoice_sent',
  'invoice_paid',
  'event_start',
  'event_end',
] as const;
export type WorkflowAnchor = (typeof workflowAnchors)[number];
// TASKS-04: a step may lapse on any anchor or on an incoming customer mail.
export const workflowUntilAnchors = [
  ...workflowAnchors,
  'customer_reply',
] as const;
export const workflowStatuses = [
  'inquiry',
  'option',
  'booked',
  'unavailable',
  'cancelled',
] as const;
export type WorkflowTrigger = 'manual' | 'inquiry' | 'booked';
export type WorkflowState = 'active' | 'inactive' | 'archived';
export type WorkflowStepInput = {
  id?: string | undefined;
  title: string;
  description: string;
  anchor: WorkflowAnchor;
  offsetAmount: number;
  offsetUnit: 'hours' | 'days' | 'weeks' | 'months';
  direction: 'before' | 'after';
  dueTime: string | null;
  action: TaskAction | null;
  statuses: (typeof workflowStatuses)[number][];
  untilAnchor: (typeof workflowUntilAnchors)[number] | null;
  repeatDays: number | null;
  repeatMax: number | null;
};
export type WorkflowInput = {
  name: string;
  trigger: WorkflowTrigger;
  eventTypeId: string | null;
  packageId: string | null;
  state: WorkflowState;
  steps: WorkflowStepInput[];
};
export type Workflow = Omit<WorkflowInput, 'steps'> & {
  id: string;
  version: number;
  steps: (WorkflowStepInput & { id: string })[];
  applied?: boolean;
};
export class WorkflowError extends Error {}

type Executor = Pick<ReturnType<typeof drizzle>, 'execute'>;

// One row per event and reached anchor, as an instant. A date without a
// time (event day, payment day) counts from local midnight.
function anchorsSql(tenantId: string, workflowId?: string) {
  const local = (day: ReturnType<typeof sql>) =>
    sql`(${day})::timestamp AT TIME ZONE (SELECT timezone FROM tenants WHERE id = ${tenantId})`;
  return sql`
    ev AS (
      SELECT e.id, e.status, e.event_date, e.starts_at, e.ends_at FROM events e
       WHERE e.tenant_id = ${tenantId} AND e.deleted_at IS NULL
         AND EXISTS (SELECT 1 FROM workflow_applications ap
                      WHERE ap.tenant_id = e.tenant_id AND ap.event_id = e.id)),
    anchors (event_id, anchor, at) AS (
      SELECT a.event_id, 'created', min(a.occurred_at)
        FROM event_activities a JOIN ev ON ev.id = a.event_id
       WHERE a.tenant_id = ${tenantId} GROUP BY a.event_id
      UNION ALL
      SELECT ev.id, 'inquiry_received', coalesce(
               (SELECT min(w.received_at) FROM website_inquiries w
                 WHERE w.tenant_id = ${tenantId} AND w.event_id = ev.id),
               (SELECT min(a.occurred_at) FROM event_activities a
                 WHERE a.tenant_id = ${tenantId} AND a.event_id = ev.id))
        FROM ev
      UNION ALL
      SELECT a.event_id, a.next_status, max(a.occurred_at)
        FROM event_activities a JOIN ev ON ev.id = a.event_id
       WHERE a.tenant_id = ${tenantId}
         AND a.next_status IN ('option', 'booked', 'cancelled')
         AND a.previous_status IS DISTINCT FROM a.next_status
       GROUP BY a.event_id, a.next_status
      UNION ALL
      SELECT m.event_id, x.anchor,
             CASE x.anchor WHEN 'first_reply' THEN min(m.sent_at) ELSE max(m.sent_at) END
        FROM mail_messages m JOIN ev ON ev.id = m.event_id
       CROSS JOIN (VALUES ('first_reply'), ('last_mail')) x (anchor)
       WHERE m.tenant_id = ${tenantId} AND m.direction = 'out'
         AND m.send_state = 'sent' AND m.sent_at IS NOT NULL
       GROUP BY m.event_id, x.anchor
      UNION ALL
      SELECT m.event_id, 'customer_reply', max(m.created_at)
        FROM mail_messages m JOIN ev ON ev.id = m.event_id
       WHERE m.tenant_id = ${tenantId} AND m.direction = 'in'
       GROUP BY m.event_id
      UNION ALL
      SELECT d.event_id, d.kind || '_sent',
             min(CASE WHEN d.kind = 'offer'
                      THEN coalesce(d.mail_sent_at, d.status_changed_at)
                      ELSE d.mail_sent_at END)
        FROM documents d JOIN ev ON ev.id = d.event_id
       WHERE d.tenant_id = ${tenantId} AND d.state = 'final'
         AND d.kind IN ('offer', 'order_confirmation', 'deposit_invoice', 'invoice')
         AND (d.kind <> 'offer' OR d.offer_status IS NOT NULL)
       GROUP BY d.event_id, d.kind
      UNION ALL
      SELECT d.event_id, 'offer_accepted', min(d.accepted_at)
        FROM documents d JOIN ev ON ev.id = d.event_id
       WHERE d.tenant_id = ${tenantId} AND d.kind = 'offer'
       GROUP BY d.event_id
      UNION ALL
      SELECT d.event_id, d.kind || '_paid', min(${local(sql`paid.last_on`)})
        FROM documents d JOIN ev ON ev.id = d.event_id
       CROSS JOIN LATERAL (
         SELECT sum(p.amount_minor) AS total, max(p.received_on) AS last_on
           FROM document_payments p
          WHERE p.tenant_id = d.tenant_id AND p.document_id = d.id
            AND p.cancelled_at IS NULL) paid
       WHERE d.tenant_id = ${tenantId} AND d.state = 'final'
         AND d.kind IN ('deposit_invoice', 'invoice')
         AND paid.total >= ${payableMinorSql('d')}
             - coalesce(d.deposit_applied_minor, 0)
             - (SELECT coalesce(sum(${payableMinorSql('c')}), 0) FROM documents c
                 WHERE c.tenant_id = d.tenant_id AND c.source_document_id = d.id
                   AND c.kind = 'correction' AND c.state = 'final'
                   AND c.correction_direction = 'credit')
             + (SELECT coalesce(sum(${payableMinorSql('c')}), 0) FROM documents c
                 WHERE c.tenant_id = d.tenant_id AND c.source_document_id = d.id
                   AND c.kind = 'correction' AND c.state = 'final'
                   AND c.correction_direction = 'debit')
       GROUP BY d.event_id, d.kind
      UNION ALL
      SELECT ev.id, x.anchor, CASE x.anchor
               WHEN 'event_start' THEN coalesce(ev.starts_at, ${local(sql`ev.event_date`)})
               ELSE coalesce(ev.ends_at, ${local(sql`ev.event_date`)}) END
        FROM ev CROSS JOIN (VALUES ('event_start'), ('event_end')) x (anchor)
       WHERE ev.event_date IS NOT NULL
    ),
    due AS (
      SELECT ap.event_id, s.workflow_id, s.id AS step_id, s.title, s.description,
             s.action, s.repeat_days, s.repeat_max, tz.zone,
             CASE WHEN s.offset_unit = 'hours' THEN NULL
                  ELSE s.due_time END AS step_time,
             -- TASKS-04: the event state the step asks for, and its end.
             (cardinality(s.statuses) = 0 OR ev.status = ANY (s.statuses))
               AS allowed,
             coalesce(un.at >= an.at, false) AS lapsed,
             CASE WHEN s.offset_unit = 'hours'
                  THEN (shifted.at AT TIME ZONE tz.zone)::date
                  ELSE ((an.at AT TIME ZONE tz.zone)::date + shifted.span)::date
             END AS due_date,
             CASE WHEN s.offset_unit = 'hours'
                  THEN date_trunc('minute', shifted.at AT TIME ZONE tz.zone)::time
                  ELSE s.due_time END AS due_time
        FROM workflow_applications ap
        JOIN workflow_steps s
          ON s.tenant_id = ap.tenant_id AND s.workflow_id = ap.workflow_id
        JOIN anchors an ON an.event_id = ap.event_id AND an.anchor = s.anchor
        JOIN ev ON ev.id = ap.event_id
        LEFT JOIN anchors un
          ON un.event_id = ap.event_id AND un.anchor = s.until_anchor
       CROSS JOIN (SELECT timezone AS zone FROM tenants WHERE id = ${tenantId}) tz
       CROSS JOIN LATERAL (
         SELECT (CASE s.direction WHEN 'before' THEN -1 ELSE 1 END) * CASE s.offset_unit
                  WHEN 'hours' THEN make_interval(hours => s.offset_amount)
                  WHEN 'days' THEN make_interval(days => s.offset_amount)
                  WHEN 'weeks' THEN make_interval(weeks => s.offset_amount)
                  ELSE make_interval(months => s.offset_amount) END AS span) sp
       CROSS JOIN LATERAL (SELECT an.at + sp.span AS at, sp.span) shifted
       WHERE ap.tenant_id = ${tenantId} AND an.at IS NOT NULL
         AND (${workflowId ?? null}::uuid IS NULL OR ap.workflow_id = ${workflowId ?? null}::uuid)
    )`;
}

// Applies active workflows to new arrivals and bookings, creates the tasks of
// reached anchors and moves open, unpinned ones. Safe to run concurrently.
export async function syncWorkflowTasks(
  db: Executor,
  tenantId: string,
  workflowId?: string,
) {
  await db.execute(sql`
    INSERT INTO workflow_applications (tenant_id, event_id, workflow_id)
    SELECT w.tenant_id, e.id, w.id
      FROM workflows w
      JOIN events e ON e.tenant_id = w.tenant_id AND e.deleted_at IS NULL
     WHERE w.tenant_id = ${tenantId} AND w.state = 'active'
       AND (${workflowId ?? null}::uuid IS NULL OR w.id = ${workflowId ?? null}::uuid)
       AND w.trigger <> 'manual'
       AND (w.event_type_id IS NULL OR w.event_type_id = e.event_type_id)
       AND (w.package_id IS NULL OR w.package_id = e.package_id)
       AND (CASE w.trigger
              WHEN 'inquiry' THEN coalesce(
                (SELECT min(i.received_at) FROM website_inquiries i
                  WHERE i.tenant_id = e.tenant_id AND i.event_id = e.id),
                (SELECT min(a.occurred_at) FROM event_activities a
                  WHERE a.tenant_id = e.tenant_id AND a.event_id = e.id))
              ELSE (SELECT max(a.occurred_at) FROM event_activities a
                     WHERE a.tenant_id = e.tenant_id AND a.event_id = e.id
                       AND a.next_status = 'booked'
                       AND a.previous_status IS DISTINCT FROM 'booked')
            END) >= w.activated_at
    ON CONFLICT DO NOTHING`);
  await db.execute(sql`
    WITH ${anchorsSql(tenantId, workflowId)}
    INSERT INTO tasks (tenant_id, event_id, title, description, due_date,
                       due_time, workflow_id, step_id, action)
    SELECT ${tenantId}, due.event_id, due.title, due.description, due.due_date,
           due.due_time, due.workflow_id, due.step_id, due.action
      FROM due
     WHERE due.allowed AND NOT due.lapsed
    ON CONFLICT (tenant_id, event_id, step_id, occurrence)
       WHERE step_id IS NOT NULL
    DO NOTHING`);
  await db.execute(sql`
    WITH ${anchorsSql(tenantId, workflowId)}
    UPDATE tasks t
       SET due_date = due.due_date, due_time = due.due_time,
           version = t.version + 1
      FROM due
     WHERE t.tenant_id = ${tenantId} AND t.event_id = due.event_id
       AND t.step_id = due.step_id AND t.status = 'open' AND NOT t.due_pinned
       AND t.occurrence = 0
       AND (t.due_date, t.due_time) IS DISTINCT FROM (due.due_date, due.due_time)`);
  // TASKS-04: an open task whose event left the asked state or reached the
  // step's end lapses; the system closes it without a person.
  await db.execute(sql`
    WITH ${anchorsSql(tenantId, workflowId)}
    UPDATE tasks t
       SET status = 'dismissed', resolved_at = now(),
           resolved_reason = 'lapsed', version = t.version + 1
      FROM due
     WHERE t.tenant_id = ${tenantId} AND t.event_id = due.event_id
       AND t.step_id = due.step_id AND t.status = 'open'
       AND (NOT due.allowed OR due.lapsed)`);
  // A completed round of a repeating step brings the next one, due the
  // given days after that completion.
  await db.execute(sql`
    WITH ${anchorsSql(tenantId, workflowId)}
    INSERT INTO tasks (tenant_id, event_id, title, description, due_date,
                       due_time, workflow_id, step_id, action, occurrence)
    SELECT ${tenantId}, t.event_id, due.title, due.description,
           (t.resolved_at AT TIME ZONE due.zone)::date + due.repeat_days,
           due.step_time, t.workflow_id, t.step_id, due.action,
           t.occurrence + 1
      FROM tasks t
      JOIN due ON due.event_id = t.event_id AND due.step_id = t.step_id
     WHERE t.tenant_id = ${tenantId} AND t.status = 'done'
       AND due.repeat_days IS NOT NULL AND t.occurrence + 1 < due.repeat_max
       AND due.allowed AND NOT due.lapsed
    ON CONFLICT (tenant_id, event_id, step_id, occurrence)
       WHERE step_id IS NOT NULL
    DO NOTHING`);
}

export function workflowRepository(pool: Pool, tenantId: string) {
  const db = drizzle(pool);
  async function select(where: ReturnType<typeof sql>, eventId?: string) {
    const { rows } = await db.execute<Workflow>(sql`
      SELECT w.id, w.name, w.trigger, w.event_type_id AS "eventTypeId",
             w.package_id AS "packageId", w.state, w.version,
             coalesce((SELECT json_agg(json_build_object(
                        'id', s.id, 'title', s.title,
                        'description', s.description, 'anchor', s.anchor,
                        'offsetAmount', s.offset_amount,
                        'offsetUnit', s.offset_unit, 'direction', s.direction,
                        'dueTime', to_char(s.due_time, 'HH24:MI'),
                        'action', s.action, 'statuses', s.statuses,
                        'untilAnchor', s.until_anchor,
                        'repeatDays', s.repeat_days,
                        'repeatMax', s.repeat_max)
                        ORDER BY s.position)
                         FROM workflow_steps s
                        WHERE s.tenant_id = w.tenant_id
                          AND s.workflow_id = w.id), '[]') AS steps
             ${
               eventId
                 ? sql`, EXISTS (SELECT 1 FROM workflow_applications ap
                          WHERE ap.tenant_id = w.tenant_id
                            AND ap.workflow_id = w.id
                            AND ap.event_id = ${eventId}) AS applied`
                 : sql``
             }
        FROM workflows w
       WHERE w.tenant_id = ${tenantId} AND ${where}
       ORDER BY w.state = 'archived', lower(w.name), w.id`);
    return rows;
  }
  async function writeSteps(
    tx: Executor,
    workflowId: string,
    steps: WorkflowStepInput[],
  ) {
    const kept = steps.flatMap((step) => (step.id ? [step.id] : []));
    await tx.execute(sql`
      DELETE FROM workflow_steps
       WHERE tenant_id = ${tenantId} AND workflow_id = ${workflowId}
         AND NOT (id = ANY (${`{${kept.join(',')}}`}::uuid[]))`);
    for (const [position, step] of steps.entries()) {
      if ((step.repeatDays === null) !== (step.repeatMax === null))
        throw new WorkflowError('invalid_repeat');
      let action: TaskAction | null;
      try {
        action = normalizeTaskAction(step.action, {
          hasEvent: true,
          template: true,
        });
      } catch (error) {
        if (error instanceof TaskActionError)
          throw new WorkflowError(error.message);
        throw error;
      }
      const values = sql`${step.title.trim()}, ${step.description},
        ${step.anchor}, ${step.offsetAmount}, ${step.offsetUnit},
        ${step.direction}, ${step.offsetUnit === 'hours' ? null : step.dueTime},
        ${action && JSON.stringify(action)}::jsonb,
        ${`{${[...new Set(step.statuses)].join(',')}}`}::text[],
        ${step.untilAnchor}, ${step.repeatDays}, ${step.repeatMax}`;
      if (step.id) {
        const { rows } = await tx.execute(sql`
          UPDATE workflow_steps
             SET position = ${position},
                 (title, description, anchor, offset_amount, offset_unit,
                  direction, due_time, action, statuses, until_anchor,
                  repeat_days, repeat_max) = (${values})
           WHERE tenant_id = ${tenantId} AND workflow_id = ${workflowId}
             AND id = ${step.id}
          RETURNING id`);
        if (!rows.length) throw new WorkflowError('not_found');
      } else
        await tx.execute(sql`
          INSERT INTO workflow_steps (tenant_id, workflow_id, position, title,
            description, anchor, offset_amount, offset_unit, direction, due_time,
            action, statuses, until_anchor, repeat_days, repeat_max)
          VALUES (${tenantId}, ${workflowId}, ${position}, ${values})`);
    }
  }
  async function updateInTransaction(
    tx: Transaction,
    actorId: string,
    id: string,
    input: WorkflowInput & { version: number },
  ) {
    await requireAdministrator(tx, tenantId, actorId);
    // Activation counts from now: events in between stay untouched.
    const { rows } = await tx.execute(sql`
          UPDATE workflows
             SET name = ${input.name.trim()}, trigger = ${input.trigger},
                 event_type_id = ${input.eventTypeId},
                 package_id = ${input.packageId}, state = ${input.state},
                 activated_at = CASE
                   WHEN ${input.state} <> 'active' THEN activated_at
                   WHEN state = 'active' THEN activated_at
                   ELSE now() END,
                 version = version + 1
           WHERE tenant_id = ${tenantId} AND id = ${id}
             AND version = ${input.version}
          RETURNING id`);
    if (!rows.length) {
      const exists = await tx.execute(sql`
            SELECT 1 FROM workflows WHERE tenant_id = ${tenantId} AND id = ${id}`);
      throw new WorkflowError(exists.rows.length ? 'conflict' : 'not_found');
    }
    await writeSteps(tx, id, input.steps);
  }
  async function create(actorId: string, input: WorkflowInput) {
    const id = await db.transaction(async (tx) => {
      await requireAdministrator(tx, tenantId, actorId);
      const { rows } = await tx.execute<{ id: string }>(sql`
        INSERT INTO workflows (tenant_id, name, trigger, event_type_id,
                               package_id, state, activated_at)
        VALUES (${tenantId}, ${input.name.trim()}, ${input.trigger},
                ${input.eventTypeId}, ${input.packageId}, ${input.state},
                CASE WHEN ${input.state} = 'active' THEN now() END)
        RETURNING id`);
      await writeSteps(
        tx,
        rows[0]!.id,
        input.steps.map((step) => ({ ...step, id: undefined })),
      );
      return rows[0]!.id;
    });
    return (await select(sql`w.id = ${id}`))[0]!;
  }
  return {
    create,
    list(eventId?: string) {
      return select(eventId ? sql`w.state <> 'archived'` : sql`true`, eventId);
    },
    async update(
      actorId: string,
      id: string,
      input: WorkflowInput & { version: number },
    ) {
      await db.transaction((tx) => updateInTransaction(tx, actorId, id, input));
      return (await select(sql`w.id = ${id}`))[0]!;
    },
    async preview(
      actorId: string,
      id: string,
      input: WorkflowInput & { version: number },
    ) {
      // Always roll back the exact save and synchronization path. No jobs or
      // external calls occur in either operation.
      class PreviewRollback extends Error {}
      let result:
        | { count: number; examples: { title: string; change: string }[] }
        | undefined;
      try {
        await db.transaction(
          async (tx) => {
            await requireAdministrator(tx, tenantId, actorId);
            const snapshot = async () =>
              (
                await tx.execute<{
                  id: string;
                  title: string;
                  step_id: string | null;
                  due_date: string | null;
                  due_time: string | null;
                  status: string;
                }>(sql`
            SELECT id, title, step_id, due_date::text, due_time::text, status
              FROM tasks WHERE tenant_id = ${tenantId} AND workflow_id = ${id}
                AND status = 'open' ORDER BY id`)
              ).rows;
            const before = await snapshot();
            await updateInTransaction(tx, actorId, id, input);
            await syncWorkflowTasks(tx, tenantId, id);
            const after = new Map(
              (
                await tx.execute<{
                  id: string;
                  step_id: string | null;
                  due_date: string | null;
                  due_time: string | null;
                  status: string;
                }>(sql`
            SELECT id, step_id, due_date::text, due_time::text, status
              FROM tasks WHERE tenant_id = ${tenantId} AND workflow_id = ${id}`)
              ).rows.map((row) => [row.id, row]),
            );
            const formatDue = (date: string | null, time: string | null) => {
              if (!date) return 'ohne Datum';
              const [year, month, day] = date.split('-');
              return `${day}.${month}.${year}${time ? ' ' + time.slice(0, 5) + ' Uhr' : ''}`;
            };
            const changes = before.flatMap((old) => {
              const next = after.get(old.id);
              if (!next) return [];
              const change =
                next.step_id === null && old.step_id !== null
                  ? 'Schritt entfernt, Aufgabe bleibt bestehen'
                  : next.status !== old.status
                    ? 'Aufgabe entfällt'
                    : next.due_date !== old.due_date ||
                        next.due_time !== old.due_time
                      ? `Frist: ${formatDue(old.due_date, old.due_time)} → ${formatDue(next.due_date, next.due_time)}`
                      : '';
              return change ? [{ title: old.title, change }] : [];
            });
            result = { count: changes.length, examples: changes.slice(0, 5) };
            throw new PreviewRollback();
          },
          { isolationLevel: 'repeatable read' },
        );
      } catch (error) {
        if (!(error instanceof PreviewRollback)) throw error;
      }
      return result!;
    },
    async duplicate(actorId: string, id: string) {
      const [source] = await select(sql`w.id = ${id}`);
      if (!source) throw new WorkflowError('not_found');
      const name = `${source.name} (Kopie)`;
      return create(actorId, {
        ...source,
        name: name.length > 120 ? source.name.slice(0, 112) + ' (Kopie)' : name,
        state: 'inactive',
      });
    },
    async apply(actorId: string, eventId: string, workflowId: string) {
      const { rows } = await db.execute(sql`
        SELECT (SELECT count(*) FROM events WHERE tenant_id = ${tenantId}
                  AND id = ${eventId} AND deleted_at IS NULL) AS events,
               (SELECT count(*) FROM workflows WHERE tenant_id = ${tenantId}
                  AND id = ${workflowId} AND state <> 'archived') AS workflows`);
      const found = rows[0] as { events: string; workflows: string };
      if (found.events === '0' || found.workflows === '0')
        throw new WorkflowError('not_found');
      await db.execute(sql`
        INSERT INTO workflow_applications (tenant_id, event_id, workflow_id,
                                           applied_by)
        VALUES (${tenantId}, ${eventId}, ${workflowId}, ${actorId})
        ON CONFLICT DO NOTHING`);
      await syncWorkflowTasks(db, tenantId);
    },
  };
}

const uuid = { type: 'string', format: 'uuid' };
const nullableUuid = { type: ['string', 'null'], format: 'uuid' };
const stepProperties = {
  title: { type: 'string', minLength: 1, maxLength: 200, pattern: '\\S' },
  description: { type: 'string', maxLength: 4000 },
  anchor: { type: 'string', enum: [...workflowAnchors] },
  offsetAmount: { type: 'integer', minimum: 0, maximum: 999 },
  offsetUnit: { type: 'string', enum: ['hours', 'days', 'weeks', 'months'] },
  direction: { type: 'string', enum: ['before', 'after'] },
  dueTime: {
    type: ['string', 'null'],
    pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$',
  },
  action: taskActionSchema,
  statuses: {
    type: 'array',
    maxItems: workflowStatuses.length,
    items: { type: 'string', enum: [...workflowStatuses] },
  },
  untilAnchor: {
    type: ['string', 'null'],
    enum: [...workflowUntilAnchors, null],
  },
  repeatDays: { type: ['integer', 'null'], minimum: 1, maximum: 90 },
  repeatMax: { type: ['integer', 'null'], minimum: 2, maximum: 10 },
};
const stepRequired = [
  'title',
  'description',
  'anchor',
  'offsetAmount',
  'offsetUnit',
  'direction',
  'dueTime',
  'action',
  'statuses',
  'untilAnchor',
  'repeatDays',
  'repeatMax',
];
const inputProperties = {
  name: { type: 'string', minLength: 1, maxLength: 120, pattern: '\\S' },
  trigger: { type: 'string', enum: ['manual', 'inquiry', 'booked'] },
  eventTypeId: nullableUuid,
  packageId: nullableUuid,
  state: { type: 'string', enum: ['active', 'inactive', 'archived'] },
  steps: {
    type: 'array',
    minItems: 1,
    maxItems: 50,
    items: {
      type: 'object',
      additionalProperties: false,
      required: stepRequired,
      properties: { id: uuid, ...stepProperties },
    },
  },
};
const inputRequired = [
  'name',
  'trigger',
  'eventTypeId',
  'packageId',
  'state',
  'steps',
];
const nullableText = { type: ['string', 'null'] };
const workflowSchema = {
  type: 'object',
  additionalProperties: false,
  required: [...inputRequired, 'id', 'version'],
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    trigger: { type: 'string' },
    eventTypeId: nullableText,
    packageId: nullableText,
    state: { type: 'string' },
    version: { type: 'integer' },
    applied: { type: 'boolean' },
    steps: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', ...stepRequired],
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          description: { type: 'string' },
          anchor: { type: 'string' },
          offsetAmount: { type: 'integer' },
          offsetUnit: { type: 'string' },
          direction: { type: 'string' },
          dueTime: nullableText,
          action: taskActionSchema,
          statuses: { type: 'array', items: { type: 'string' } },
          untilAnchor: nullableText,
          repeatDays: { type: ['integer', 'null'] },
          repeatMax: { type: ['integer', 'null'] },
        },
      },
    },
  },
};

export function registerWorkflowRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
) {
  const repo = workflowRepository(pool, tenantId);
  function failure(error: unknown, reply: FastifyReply) {
    if (error instanceof AccessError)
      return reply.code(403).send({ error: 'forbidden' });
    if (error instanceof WorkflowError)
      return reply
        .code(
          error.message === 'conflict'
            ? 409
            : error.message === 'not_found'
              ? 404
              : 400,
        )
        .send({ error: error.message });
    throw error;
  }
  const body = {
    type: 'object',
    additionalProperties: false,
    required: inputRequired,
    properties: inputProperties,
  };
  const params = {
    type: 'object',
    required: ['id'],
    properties: { id: uuid },
  };
  app.get<{ Querystring: { eventId?: string } }>(
    '/api/v1/workflows',
    {
      schema: {
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: { eventId: uuid },
        },
        response: { 200: { type: 'array', items: workflowSchema } },
      },
    },
    (request) => repo.list(request.query.eventId),
  );
  app.post<{ Body: WorkflowInput }>(
    '/api/v1/workflows',
    { schema: { body, response: { 201: workflowSchema } } },
    async (request, reply) => {
      try {
        return reply
          .code(201)
          .send(await repo.create(request.authSession!.userId, request.body));
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.put<{
    Params: { id: string };
    Body: WorkflowInput & { version: number };
  }>(
    '/api/v1/workflows/:id',
    {
      schema: {
        params,
        body: {
          ...body,
          required: [...inputRequired, 'version'],
          properties: {
            ...inputProperties,
            version: { type: 'integer', minimum: 1 },
          },
        },
        response: { 200: workflowSchema },
      },
    },
    async (request, reply) => {
      try {
        return await repo.update(
          request.authSession!.userId,
          request.params.id,
          request.body,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.post<{
    Params: { id: string };
    Body: WorkflowInput & { version: number };
  }>(
    '/api/v1/workflows/:id/preview',
    {
      schema: {
        params,
        body: {
          ...body,
          required: [...inputRequired, 'version'],
          properties: {
            ...inputProperties,
            version: { type: 'integer', minimum: 1 },
          },
        },
        response: {
          200: {
            type: 'object',
            required: ['count', 'examples'],
            properties: {
              count: { type: 'integer' },
              examples: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['title', 'change'],
                  properties: {
                    title: { type: 'string' },
                    change: { type: 'string' },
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
        return await repo.preview(
          request.authSession!.userId,
          request.params.id,
          request.body,
        );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.post<{ Params: { id: string } }>(
    '/api/v1/workflows/:id/duplicate',
    { schema: { params, response: { 201: workflowSchema } } },
    async (request, reply) => {
      try {
        return reply
          .code(201)
          .send(
            await repo.duplicate(
              request.authSession!.userId,
              request.params.id,
            ),
          );
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
  app.post<{ Params: { id: string }; Body: { workflowId: string } }>(
    '/api/v1/events/:id/workflows',
    {
      schema: {
        params,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['workflowId'],
          properties: { workflowId: uuid },
        },
      },
    },
    async (request, reply) => {
      try {
        await repo.apply(
          request.authSession!.userId,
          request.params.id,
          request.body.workflowId,
        );
        return reply.code(204).send();
      } catch (error) {
        return failure(error, reply);
      }
    },
  );
}
