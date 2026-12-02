-- TASKS-02 (TD-04..TD-10): a workflow template holds steps due a number of
-- hours, days, weeks or months before or after an anchor of the event. It
-- applies by hand or, while active, by itself to events that arrive or are
-- booked after its activation (never retroactively to old events). Applied
-- steps become ordinary tasks; open ones follow their anchor until the
-- operator sets a due date by hand (`due_pinned`).
CREATE TABLE workflows (
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (name = btrim(name) AND length(name) BETWEEN 1 AND 120),
  trigger text NOT NULL CHECK (trigger IN ('manual', 'inquiry', 'booked')),
  event_type_id uuid,
  package_id uuid,
  event_type_kind text GENERATED ALWAYS AS ('event_type'::text) STORED,
  package_kind text GENERATED ALWAYS AS ('package'::text) STORED,
  state text NOT NULL DEFAULT 'inactive'
    CHECK (state IN ('active', 'inactive', 'archived')),
  activated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, event_type_id, event_type_kind)
    REFERENCES master_data(tenant_id, id, kind),
  FOREIGN KEY (tenant_id, package_id, package_kind)
    REFERENCES master_data(tenant_id, id, kind),
  CHECK (state <> 'active' OR activated_at IS NOT NULL)
);
CREATE TABLE workflow_steps (
  tenant_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  workflow_id uuid NOT NULL,
  position integer NOT NULL CHECK (position >= 0),
  title text NOT NULL CHECK (title = btrim(title) AND length(title) BETWEEN 1 AND 200),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 4000),
  anchor text NOT NULL CHECK (anchor IN (
    'created', 'inquiry_received', 'first_reply', 'last_mail',
    'option', 'booked', 'cancelled', 'offer_sent', 'offer_accepted',
    'order_confirmation_sent', 'deposit_invoice_sent', 'deposit_invoice_paid',
    'invoice_sent', 'invoice_paid', 'event_start', 'event_end')),
  offset_amount integer NOT NULL CHECK (offset_amount BETWEEN 0 AND 999),
  offset_unit text NOT NULL
    CHECK (offset_unit IN ('hours', 'days', 'weeks', 'months')),
  direction text NOT NULL CHECK (direction IN ('before', 'after')),
  -- A clock time only for whole days; an hour offset carries its own time.
  due_time time CHECK (
    due_time IS NULL
    OR (offset_unit <> 'hours' AND due_time = date_trunc('minute', due_time))),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, workflow_id, position) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (tenant_id, workflow_id) REFERENCES workflows(tenant_id, id)
);
CREATE TABLE workflow_applications (
  tenant_id uuid NOT NULL,
  event_id uuid NOT NULL,
  workflow_id uuid NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now(),
  -- NULL: applied by itself on arrival or booking.
  applied_by uuid,
  PRIMARY KEY (tenant_id, event_id, workflow_id),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events(tenant_id, id),
  FOREIGN KEY (tenant_id, workflow_id) REFERENCES workflows(tenant_id, id),
  FOREIGN KEY (tenant_id, applied_by) REFERENCES users(tenant_id, id)
);
ALTER TABLE tasks
  ALTER COLUMN created_by DROP NOT NULL,
  ADD COLUMN workflow_id uuid,
  ADD COLUMN step_id uuid,
  ADD COLUMN due_pinned boolean NOT NULL DEFAULT false,
  ADD FOREIGN KEY (tenant_id, workflow_id) REFERENCES workflows(tenant_id, id),
  -- A removed step leaves its tasks in place, no longer moving.
  ADD FOREIGN KEY (tenant_id, step_id) REFERENCES workflow_steps(tenant_id, id)
    ON DELETE SET NULL (step_id),
  ADD CHECK (created_by IS NOT NULL OR workflow_id IS NOT NULL),
  ADD CHECK (workflow_id IS NULL OR event_id IS NOT NULL),
  ADD CHECK (step_id IS NULL OR workflow_id IS NOT NULL);
CREATE UNIQUE INDEX tasks_step ON tasks (tenant_id, event_id, step_id)
  WHERE step_id IS NOT NULL;
