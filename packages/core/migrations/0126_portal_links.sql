-- PORTAL-01: one customer link per event. The token stays here because the
-- administration shows and copies the link again; the public gateway only
-- ever receives its hash and content sealed with it. Released documents are
-- chosen per event, so a newly generated link keeps them. The worker
-- publishes a link whenever its content hash differs from the delivered one.
CREATE TABLE portal_links (
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  id uuid NOT NULL,
  event_id uuid NOT NULL,
  token text NOT NULL UNIQUE CHECK (token ~ '^[A-Za-z0-9_-]{43}$'),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by uuid,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  delivered_hash text CHECK (delivered_hash IS NULL OR delivered_hash ~ '^[0-9a-f]{64}$'),
  delivered_at timestamptz,
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events(tenant_id, id)
);
CREATE UNIQUE INDEX portal_links_one_active
  ON portal_links (tenant_id, event_id) WHERE revoked_at IS NULL;
CREATE TABLE portal_documents (
  tenant_id uuid NOT NULL,
  event_id uuid NOT NULL,
  document_id uuid NOT NULL,
  released_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, event_id, document_id),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events(tenant_id, id),
  FOREIGN KEY (tenant_id, document_id) REFERENCES documents(tenant_id, id)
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
 'portal.created','portal.revoked','portal.document_released','portal.document_withdrawn'
));
