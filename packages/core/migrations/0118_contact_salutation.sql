-- SAL-01: the greeting of a mail follows the contact. A contact knows how it
-- is addressed (Frau/Herr or nothing), whether the tenant says "Sie" or "Du",
-- and may carry a free greeting line that replaces the generated one. The
-- tenant chooses the greeting word and the closing for each address form.
ALTER TABLE contacts
  ADD COLUMN salutation text NOT NULL DEFAULT ''
    CHECK (salutation IN ('', 'ms', 'mr')),
  ADD COLUMN address_form text NOT NULL DEFAULT 'formal'
    CHECK (address_form IN ('formal', 'informal')),
  ADD COLUMN greeting text NOT NULL DEFAULT ''
    CHECK (length(greeting) <= 200 AND greeting = trim(greeting));

-- One row per tenant; until it exists the defaults apply.
CREATE TABLE mail_salutation_settings (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id),
  greeting_formal text NOT NULL DEFAULT 'Hallo'
    CHECK (length(greeting_formal) BETWEEN 1 AND 60
           AND greeting_formal = trim(greeting_formal)),
  greeting_informal text NOT NULL DEFAULT 'Hallo'
    CHECK (length(greeting_informal) BETWEEN 1 AND 60
           AND greeting_informal = trim(greeting_informal)),
  closing_formal text NOT NULL DEFAULT 'Mit freundlichen Grüßen'
    CHECK (length(closing_formal) BETWEEN 1 AND 300),
  closing_informal text NOT NULL DEFAULT 'Viele Grüße'
    CHECK (length(closing_informal) BETWEEN 1 AND 300),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0)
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
 'mail.salutation_saved'
));
