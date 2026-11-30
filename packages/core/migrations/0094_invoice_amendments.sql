CREATE TABLE invoice_amendments (
  tenant_id uuid NOT NULL,
  document_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  request_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  created_at timestamptz NOT NULL,
  changes jsonb NOT NULL CHECK (jsonb_typeof(changes) = 'object' AND changes <> '{}'::jsonb),
  pdf_hash text NOT NULL CHECK (pdf_hash ~ '^[0-9a-f]{64}$'),
  PRIMARY KEY (tenant_id, document_id, revision),
  UNIQUE (tenant_id, document_id, request_id),
  FOREIGN KEY (tenant_id, document_id) REFERENCES documents(tenant_id, id),
  FOREIGN KEY (tenant_id, actor_id) REFERENCES users(tenant_id, id)
);

CREATE TRIGGER invoice_amendments_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON invoice_amendments
  FOR EACH STATEMENT EXECUTE FUNCTION reject_access_audit_mutation();
