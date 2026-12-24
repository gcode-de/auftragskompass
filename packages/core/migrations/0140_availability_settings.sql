-- C029.1: the public availability calendar settings (Lastenheft 6.21,
-- WK-03/WK-04). The projection counts the free photo boxes per day from the
-- configured box categories, the active reservations and the operator's
-- status rules. Additive table beside the existing ones; no existing
-- contract changes.
CREATE TABLE availability_settings (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id),
  reducing_statuses jsonb NOT NULL DEFAULT '["option","booked","unavailable","blocked"]'
    CHECK (jsonb_typeof(reducing_statuses) = 'array'),
  box_categories jsonb NOT NULL DEFAULT '["Fotobox"]'
    CHECK (jsonb_typeof(box_categories) = 'array'),
  horizon_days integer NOT NULL DEFAULT 90 CHECK (horizon_days BETWEEN 1 AND 365),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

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
 'portal.settings_updated','photo.released','photo.settings_updated','photo.retention_updated','photo.extended',
 'feature.settings_updated',
 'availability.settings_updated'
));