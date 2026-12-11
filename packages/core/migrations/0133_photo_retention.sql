-- PORTAL-05a: how long released photos stay in the portal. The period is
-- set per event (default from the settings); after it a warning offers a
-- one-time extension, a final warning follows and 7 days later the sealed
-- copies are deleted. The NAS folder stays untouched.
ALTER TABLE photo_settings
  ADD COLUMN retention_days integer NOT NULL DEFAULT 30 CHECK (retention_days BETWEEN 1 AND 365),
  ADD COLUMN warning_template_formal uuid,
  ADD COLUMN warning_template_informal uuid,
  ADD COLUMN final_template_formal uuid,
  ADD COLUMN final_template_informal uuid,
  ADD FOREIGN KEY (tenant_id, warning_template_formal) REFERENCES mail_templates(tenant_id, id)
    ON DELETE SET NULL (warning_template_formal),
  ADD FOREIGN KEY (tenant_id, warning_template_informal) REFERENCES mail_templates(tenant_id, id)
    ON DELETE SET NULL (warning_template_informal),
  ADD FOREIGN KEY (tenant_id, final_template_formal) REFERENCES mail_templates(tenant_id, id)
    ON DELETE SET NULL (final_template_formal),
  ADD FOREIGN KEY (tenant_id, final_template_informal) REFERENCES mail_templates(tenant_id, id)
    ON DELETE SET NULL (final_template_informal);

ALTER TABLE photo_deliveries
  ADD COLUMN retention_days integer NOT NULL DEFAULT 30 CHECK (retention_days BETWEEN 1 AND 365),
  ADD COLUMN extended_at timestamptz,
  ADD COLUMN warned_at timestamptz,
  ADD COLUMN final_warned_at timestamptz,
  ADD COLUMN deleted_at timestamptz,
  ADD COLUMN retention_mail_state text
    CHECK (retention_mail_state IS NULL OR retention_mail_state IN
      ('queued', 'no_address', 'no_link', 'no_template', 'no_account', 'incomplete')),
  ADD CHECK (final_warned_at IS NULL OR warned_at IS NOT NULL),
  ADD CHECK (deleted_at IS NULL OR final_warned_at IS NOT NULL);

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
 'portal.settings_updated','photo.released','photo.settings_updated','photo.retention_updated'
));
