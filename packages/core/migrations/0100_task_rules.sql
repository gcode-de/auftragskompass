-- TASKS-04: rules of a workflow step. `statuses` limits it to events in one
-- of these states (empty: any); `until_anchor` lets the task lapse once that
-- anchor is reached at or after the step's own anchor; `repeat_days` and
-- `repeat_max` repeat it after each completion, at most `repeat_max` times in
-- all. `customer_reply` is an incoming mail at the event.
ALTER TABLE workflow_steps
  ADD COLUMN statuses text[] NOT NULL DEFAULT '{}'
    CHECK (statuses <@ ARRAY['inquiry', 'option', 'booked', 'unavailable',
                             'cancelled']::text[]),
  ADD COLUMN until_anchor text CHECK (until_anchor IN (
    'created', 'inquiry_received', 'first_reply', 'last_mail', 'option',
    'booked', 'cancelled', 'offer_sent', 'offer_accepted',
    'order_confirmation_sent', 'deposit_invoice_sent', 'deposit_invoice_paid',
    'invoice_sent', 'invoice_paid', 'event_start', 'event_end',
    'customer_reply')),
  ADD COLUMN repeat_days integer CHECK (repeat_days BETWEEN 1 AND 90),
  ADD COLUMN repeat_max integer CHECK (repeat_max BETWEEN 2 AND 10),
  ADD CHECK ((repeat_days IS NULL) = (repeat_max IS NULL));

-- A repeated step creates one task per round. A lapsed task is closed by the
-- system: no person, the reason instead.
ALTER TABLE tasks
  ADD COLUMN occurrence integer NOT NULL DEFAULT 0 CHECK (occurrence >= 0),
  ADD COLUMN resolved_reason text CHECK (resolved_reason = 'lapsed'),
  ADD CHECK (resolved_reason IS NULL OR status = 'dismissed');

DO $$
DECLARE name text;
BEGIN
  SELECT conname INTO STRICT name FROM pg_constraint
   WHERE conrelid = 'tasks'::regclass AND contype = 'c'
     AND pg_get_constraintdef(oid) =
         'CHECK (((resolved_at IS NULL) = (resolved_by IS NULL)))';
  EXECUTE format('ALTER TABLE tasks DROP CONSTRAINT %I', name);
END $$;
ALTER TABLE tasks ADD CHECK (
  (resolved_at IS NULL AND resolved_by IS NULL AND resolved_reason IS NULL)
  OR (resolved_at IS NOT NULL AND
      (resolved_by IS NOT NULL OR resolved_reason IS NOT NULL)));

DROP INDEX tasks_step;
CREATE UNIQUE INDEX tasks_step ON tasks (tenant_id, event_id, step_id, occurrence)
  WHERE step_id IS NOT NULL;
