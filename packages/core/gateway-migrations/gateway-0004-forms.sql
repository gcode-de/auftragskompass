-- FORM-02: the core publishes a contact form's settings (texts and styles,
-- never customer data) as immutable revisions; the public definition serves
-- the newest one.
ALTER TABLE ak_gateway_operations DROP CONSTRAINT ak_gateway_operations_check;
ALTER TABLE ak_gateway_operations ADD CONSTRAINT ak_gateway_operations_check
  CHECK ((direction = 'core-to-gateway' AND kind IN ('inquiries.pull', 'inquiries.ack', 'forms.publish'))
    OR (direction = 'gateway-to-core' AND kind IN ('inquiries.batch', 'inquiries.receipt')));
CREATE TABLE ak_gateway_forms (
  tenant_id uuid NOT NULL,
  form_id text NOT NULL CHECK (form_id ~ '^[a-z0-9][a-z0-9-]{0,62}$'),
  revision integer NOT NULL CHECK (revision > 0),
  settings jsonb NOT NULL CHECK (jsonb_typeof(settings) = 'object' AND octet_length(settings::text) <= 16384),
  received_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, form_id, revision)
);
