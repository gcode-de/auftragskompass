-- IMAP-04: "erledigt" is mirrored to the mail server as \Seen. imap_seen is
-- the flag we last wrote; the worker writes where it differs from edit_state.
ALTER TABLE mail_messages ADD COLUMN imap_seen boolean NOT NULL DEFAULT false;
CREATE INDEX mail_messages_seen_sync_idx ON mail_messages(tenant_id,account_id)
  WHERE direction='in' AND imap_uid IS NOT NULL AND (edit_state='done') <> imap_seen;
-- Open incoming mail for the bell and the "Unerledigt" folder.
CREATE INDEX mail_messages_open_in_idx ON mail_messages(tenant_id,created_at DESC)
  WHERE direction='in' AND folder='inbox' AND edit_state='open';

-- A customer's mail placed at an event appears in its logbook.
ALTER TABLE event_activities DROP CONSTRAINT event_activities_kind_check;
ALTER TABLE event_activities ADD CONSTRAINT event_activities_kind_check
 CHECK(kind IN ('created','updated','status_changed','resources_changed','website_received','mail_received'));
ALTER TABLE event_activities ADD CONSTRAINT event_activities_mail_source_required
 CHECK(kind<>'mail_received' OR (source IS NOT NULL AND length(source)>0));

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
 'inquiry_form.archived','inquiry_form.restored'
));
