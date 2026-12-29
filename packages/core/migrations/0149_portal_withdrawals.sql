-- PORTAL-10: a contract concluded in the portal can be withdrawn there
-- (§ 356a BGB). Off until the operator has had it checked. The declaration is
-- kept unchanged; what follows from it, the operator decides.
ALTER TABLE portal_settings
  ADD COLUMN withdrawal_form boolean NOT NULL DEFAULT false;
CREATE TABLE portal_withdrawals (
  tenant_id uuid NOT NULL,
  id uuid NOT NULL,
  event_id uuid NOT NULL,
  link_id uuid NOT NULL,
  signer_name text NOT NULL CHECK (length(trim(signer_name)) BETWEEN 3 AND 120),
  email text NOT NULL CHECK (length(email) BETWEEN 3 AND 254),
  document_number text NOT NULL CHECK (length(document_number) BETWEEN 1 AND 80),
  declared_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, link_id),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events (tenant_id, id)
);
CREATE INDEX portal_withdrawals_event ON portal_withdrawals (tenant_id, event_id);
CREATE TRIGGER portal_withdrawals_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON portal_withdrawals
  FOR EACH STATEMENT EXECUTE FUNCTION reject_access_audit_mutation();
ALTER TABLE portal_notices DROP CONSTRAINT portal_notices_kind_check;
ALTER TABLE portal_notices ADD CONSTRAINT portal_notices_kind_check CHECK (kind IN (
  'booking_confirmed','booking_review','withdrawal','files','photos_extended',
  'layout_approved','layout_changes'));
