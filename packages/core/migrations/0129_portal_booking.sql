-- PORTAL-03: online booking confirmation. The administration offers one
-- finalized offer, order confirmation or invoice for confirmation; the
-- customer confirms it in the portal with the terms and the express request
-- to start early (binding reservation of the date). The confirmation is an
-- immutable proof with a SHA-256 over exactly what the customer saw.
CREATE TABLE portal_settings (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id),
  intro_text text NOT NULL CHECK (length(intro_text) <= 2000),
  terms_label text NOT NULL CHECK (length(trim(terms_label)) BETWEEN 1 AND 500),
  terms_url text NOT NULL CHECK (terms_url = '' OR (terms_url ~ '^https://\S+$' AND length(terms_url) <= 520)),
  consent_text text NOT NULL CHECK (length(trim(consent_text)) BETWEEN 1 AND 2000),
  withdrawal_url text NOT NULL CHECK (withdrawal_url = '' OR (withdrawal_url ~ '^https://\S+$' AND length(withdrawal_url) <= 520)),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE portal_booking_requests (
  tenant_id uuid NOT NULL,
  event_id uuid NOT NULL,
  document_id uuid NOT NULL,
  requested_at timestamptz NOT NULL,
  requested_by uuid NOT NULL,
  PRIMARY KEY (tenant_id, event_id),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events (tenant_id, id),
  FOREIGN KEY (tenant_id, document_id) REFERENCES documents (tenant_id, id)
);
CREATE TABLE portal_confirmations (
  tenant_id uuid NOT NULL,
  id uuid NOT NULL,
  event_id uuid NOT NULL,
  link_id uuid NOT NULL,
  document_id uuid NOT NULL,
  signer_name text NOT NULL CHECK (length(trim(signer_name)) BETWEEN 3 AND 120),
  confirmed_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  proof jsonb NOT NULL,
  proof_hash text NOT NULL CHECK (proof_hash ~ '^[0-9a-f]{64}$'),
  booking_state text NOT NULL CHECK (booking_state IN ('booked', 'already_booked', 'needs_review')),
  booking_problem text CHECK (booking_problem IS NULL OR length(booking_problem) <= 80),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events (tenant_id, id),
  CHECK ((booking_state = 'needs_review') = (booking_problem IS NOT NULL))
);
CREATE UNIQUE INDEX portal_confirmations_link ON portal_confirmations (tenant_id, link_id);
CREATE INDEX portal_confirmations_event ON portal_confirmations (tenant_id, event_id, confirmed_at);
CREATE TRIGGER portal_confirmations_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON portal_confirmations
  FOR EACH STATEMENT EXECUTE FUNCTION reject_access_audit_mutation();
ALTER TABLE audit_events DROP CONSTRAINT audit_events_action_check;
ALTER TABLE audit_events ADD CONSTRAINT audit_events_action_check CHECK(action IN (
 'login.succeeded','login.denied','login.failed','logout','master_data.created','master_data.updated',
 'resource.created','resource.updated','product.created','product.updated','product.deleted','contact.created','contact.updated','contact.deleted',
 'location.created','location.updated','event.created','event.updated','reservation.created','reservation.updated','reservation.expired',
 'import.created','import.updated','import.reviewed','password.changed','password.change_denied','password.reset',
 'feed.created','feed.rotated','feed.revoked',
 'document_template.created','document_template.updated',
 'document_number.updated','document_layout.updated',
 'document.created','document.updated','document.finalized',
 'document.sent','document.accepted','document.withdrawn','document.acceptance_corrected',
 'file.uploaded','file.archived','payment.recorded','file.event_linked','file.event_unlinked',
 'event.removed','event.restored',
 'mail.message_created','mail.message_edited','mail.message_moved','mail.message_assigned','mail.message_done','mail.send_rescheduled','mail.send_scheduled',
 'mail.sent','mail.send_retry',
 'mail.document_send_scheduled','mail.account_saved',
 'mail.template_saved','mail.signature_saved',
 'event_note.created','event_note.removed',
 'mail.send_cancelled',
 'event_note.updated',
 'resource_category.created','resource_category.updated','resource_category.deleted',
 'resource_settings.updated',
 'inquiry_form.created','inquiry_form.updated','inquiry_form.published',
 'inquiry_form.archived','inquiry_form.restored',
 'mail.salutation_saved',
 'event_state.created','event_state.updated','event_state.deleted',
 'event_field.created','event_field.updated','event_field.deleted','event.fields_updated',
 'portal.created','portal.revoked','portal.document_released','portal.document_withdrawn',
 'portal.upload_received','portal.booking_requested','portal.booking_withdrawn','portal.booking_confirmed',
 'portal.settings_updated'
));
