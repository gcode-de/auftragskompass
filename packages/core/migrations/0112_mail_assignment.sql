-- IMAP-03a: an incoming mail can be thrown away like any other, and it can
-- carry a suggested event when the sender has several open events. The
-- suggestion is never an assignment: event_id stays the operator's decision.
ALTER TABLE mail_messages DROP CONSTRAINT mail_messages_check;
ALTER TABLE mail_messages ADD CONSTRAINT mail_messages_check
  CHECK(direction='out' OR (folder IN ('inbox','trash') AND send_state='none' AND sent_at IS NULL));
ALTER TABLE mail_messages ADD COLUMN suggested_event_id uuid,
  ADD CONSTRAINT mail_messages_suggested_event_fk
    FOREIGN KEY(tenant_id,suggested_event_id) REFERENCES events(tenant_id,id),
  ADD CONSTRAINT mail_messages_suggestion_check
    CHECK(suggested_event_id IS NULL OR event_id IS NULL);
-- "Ohne Eventbezug" lists incoming mail without an event.
CREATE INDEX mail_messages_unassigned_idx ON mail_messages(tenant_id,created_at DESC)
  WHERE direction='in' AND event_id IS NULL;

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
 'mail.message_created','mail.message_edited','mail.message_moved','mail.message_assigned','mail.send_rescheduled','mail.send_scheduled',
 'mail.sent','mail.send_retry',
 'mail.document_send_scheduled','mail.account_saved',
 'mail.template_saved','mail.signature_saved',
 'event_note.created','event_note.removed',
 'mail.send_cancelled',
 'event_note.updated',
 'resource_category.created','resource_category.updated','resource_category.deleted',
 'resource_settings.updated',
 'inquiry_form.created','inquiry_form.updated','inquiry_form.published',
 'inquiry_form.archived','inquiry_form.restored'
));
