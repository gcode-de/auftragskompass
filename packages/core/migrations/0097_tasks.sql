-- TASKS-01 (TD-01..TD-03, TD-11, TD-13): a task belongs to one event or
-- stands alone. It is due on a local calendar day, optionally at a local
-- clock time, so a moved time zone never shifts the day. Closing records who
-- and when; reopening clears both. No assignee: the MVP serves one operator.
CREATE TABLE tasks (
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  event_id uuid,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 4000),
  due_date date NOT NULL,
  due_time time CHECK (due_time = date_trunc('minute', due_time)),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'done', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL,
  resolved_at timestamptz,
  resolved_by uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events(tenant_id, id),
  FOREIGN KEY (tenant_id, created_by) REFERENCES users(tenant_id, id),
  FOREIGN KEY (tenant_id, resolved_by) REFERENCES users(tenant_id, id),
  CHECK ((status = 'open') = (resolved_at IS NULL)),
  CHECK ((resolved_at IS NULL) = (resolved_by IS NULL))
);
CREATE INDEX tasks_open_due ON tasks (tenant_id, due_date) WHERE status = 'open';
CREATE INDEX tasks_event ON tasks (tenant_id, event_id) WHERE event_id IS NOT NULL;
