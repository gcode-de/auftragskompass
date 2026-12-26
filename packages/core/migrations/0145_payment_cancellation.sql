-- PAY-CANCEL-01: a payment entered by mistake is cancelled, never deleted or
-- rewritten. The row keeps day, amount, method and who recorded it; the three
-- new columns say when, by whom and why it no longer counts. Every sum of money
-- reads only rows without `cancelled_at`.
-- DOC-REACTIVATE-01 adds `document.reactivated` to the audit vocabulary.
ALTER TABLE document_payments
 ADD COLUMN cancelled_at timestamptz,
 ADD COLUMN cancelled_by uuid,
 ADD COLUMN cancel_note text,
 ADD CONSTRAINT document_payments_cancelled CHECK(
  (cancelled_at IS NULL) = (cancelled_by IS NULL)
  AND (cancel_note IS NULL OR (cancelled_at IS NOT NULL
   AND cancel_note = btrim(cancel_note) AND length(cancel_note) BETWEEN 1 AND 2000))),
 ADD CONSTRAINT document_payments_cancelled_by FOREIGN KEY(tenant_id,cancelled_by)
  REFERENCES users(tenant_id,id);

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
 'document.sent','document.accepted','document.withdrawn','document.reactivated','document.acceptance_corrected',
 'file.uploaded','file.archived','payment.recorded','payment.cancelled','file.event_linked','file.event_unlinked',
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
 'availability.settings_updated',
 'availability.widget_settings_updated','availability.widget_key_rotated','availability.widget_key_revoked'
));
