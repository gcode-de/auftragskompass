-- PORTAL-02: files and notes a customer sent through the portal link. The
-- worker fetches them from the gateway; the bytes live in document storage
-- as chunks (portal-upload-<id>-<n>), never inline. Deliberately not virus
-- scanned (user decision 10.12.2026): download only, never shown inline.
CREATE TABLE portal_uploads (
  tenant_id uuid NOT NULL,
  id uuid NOT NULL,
  event_id uuid NOT NULL,
  link_id uuid NOT NULL,
  area text NOT NULL CHECK (area IN ('layout', 'other')),
  file_name text CHECK (file_name IS NULL OR length(file_name) BETWEEN 1 AND 255),
  note text CHECK (note IS NULL OR length(note) BETWEEN 1 AND 2000),
  size_bytes bigint NOT NULL CHECK (size_bytes BETWEEN 0 AND 52428800),
  sha256 text CHECK (sha256 IS NULL OR sha256 ~ '^[0-9a-f]{64}$'),
  chunk_count integer NOT NULL CHECK (chunk_count BETWEEN 0 AND 13),
  received_at timestamptz NOT NULL,
  stored_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events (tenant_id, id),
  CHECK (file_name IS NOT NULL OR note IS NOT NULL),
  CHECK ((file_name IS NULL) = (sha256 IS NULL))
);
CREATE INDEX portal_uploads_event ON portal_uploads (tenant_id, event_id, received_at);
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
 'portal.upload_received'
));
