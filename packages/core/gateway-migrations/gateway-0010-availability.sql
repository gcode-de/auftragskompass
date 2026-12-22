-- C030.1: the gateway holds the newest availability snapshot per tenant and
-- only for the retention window (WK-17); the read-only route serves it to the
-- widget. The push travels as a signed availability.push message and answers
-- with a signed availability.receipt, so both kinds join the operation
-- vocabulary.
CREATE TABLE ak_gateway_availability (
  tenant_id uuid NOT NULL,
  sequence integer NOT NULL CHECK (sequence >= 0),
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object' AND octet_length(snapshot::text) <= 131072),
  received_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id),
  CHECK (expires_at > received_at AND expires_at <= received_at + interval '168 hours')
);

CREATE INDEX ak_gateway_availability_expiry
  ON ak_gateway_availability (expires_at);

ALTER TABLE ak_gateway_operations DROP CONSTRAINT ak_gateway_operations_check;
ALTER TABLE ak_gateway_operations ADD CONSTRAINT ak_gateway_operations_check
  CHECK ((direction = 'core-to-gateway' AND kind IN ('inquiries.pull', 'inquiries.ack', 'forms.publish',
           'portal.publish', 'portal.file', 'portal.uploads.pull', 'portal.upload.chunk', 'portal.uploads.ack',
           'availability.push'))
    OR (direction = 'gateway-to-core' AND kind IN ('inquiries.batch', 'inquiries.receipt', 'availability.receipt')));