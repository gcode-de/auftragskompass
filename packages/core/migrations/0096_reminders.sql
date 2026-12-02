-- ER-01..ER-03: reminders are derived from events, mails and offers on read,
-- so they always match the record. Only the configurable periods and the
-- operator's decisions (done or dismissed) are stored. Deleting a decision
-- reopens the reminder while its condition still holds.
CREATE TABLE reminder_settings (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id),
  inquiry_days integer NOT NULL DEFAULT 2 CHECK (inquiry_days BETWEEN 1 AND 60),
  offer_days integer NOT NULL DEFAULT 7 CHECK (offer_days BETWEEN 1 AND 90),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0)
);

CREATE TABLE reminder_resolutions (
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  kind text NOT NULL CHECK (kind IN ('inquiry', 'offer')),
  subject_id uuid NOT NULL,
  state text NOT NULL CHECK (state IN ('done', 'dismissed')),
  resolved_at timestamptz NOT NULL DEFAULT now(),
  resolved_by uuid NOT NULL,
  PRIMARY KEY (tenant_id, kind, subject_id),
  FOREIGN KEY (tenant_id, resolved_by) REFERENCES users(tenant_id, id)
);
