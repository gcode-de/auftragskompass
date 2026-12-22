-- C030.1: the availability projection travels from the core to the public
-- gateway through its own outbox (WK-15, WK-17). Each row is one push with a
-- stable operation id, so a retry is recognised at the gateway and stored
-- once. A two minute lease resumes a crashed worker's push, retries are
-- spaced with the mail queue's 15 s doubling, and a final error stays
-- visible in the row (state 'failed', last_error_code).
CREATE TABLE availability_push_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  operation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  sequence integer NOT NULL CHECK (sequence > 0),
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object' AND octet_length(snapshot::text) <= 131072),
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','sending','delivered','failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  locked_at timestamptz,
  last_error_code text CHECK (last_error_code IS NULL OR last_error_code IN ('delivery','receipt')),
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, sequence),
  CHECK (delivered_at IS NULL OR state = 'delivered')
);

CREATE INDEX availability_push_outbox_due
  ON availability_push_outbox (tenant_id, next_attempt_at)
  WHERE state IN ('pending','sending');