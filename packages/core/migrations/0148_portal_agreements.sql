-- PORTAL-09: the agreement on starting at once. Each saved version is kept
-- unchanged under the SHA-256 of its text and file, so a booking proof can
-- always name exactly what the customer agreed to.
CREATE TABLE portal_agreements (
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  hash text NOT NULL CHECK (hash ~ '^[0-9a-f]{64}$'),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
  body text NOT NULL CHECK (length(body) <= 20000),
  library_file_id uuid,
  file_name text,
  file_sha256 text CHECK (file_sha256 ~ '^[0-9a-f]{64}$'),
  file_key text,
  file_bytes bigint CHECK (file_bytes BETWEEN 1 AND 5242880),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, hash),
  FOREIGN KEY (tenant_id, library_file_id) REFERENCES library_files (tenant_id, id),
  CHECK (num_nonnulls(library_file_id, file_name, file_sha256, file_key, file_bytes) IN (0, 5)),
  CHECK (length(trim(body)) > 0 OR library_file_id IS NOT NULL)
);
CREATE TRIGGER portal_agreements_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON portal_agreements
  FOR EACH STATEMENT EXECUTE FUNCTION reject_access_audit_mutation();
ALTER TABLE portal_settings
  ADD COLUMN consent_mode text NOT NULL DEFAULT 'required'
    CHECK (consent_mode IN ('required', 'optional', 'off')),
  ADD COLUMN agreement_hash text,
  ADD FOREIGN KEY (tenant_id, agreement_hash) REFERENCES portal_agreements (tenant_id, hash);
