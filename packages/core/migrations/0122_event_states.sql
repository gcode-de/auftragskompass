-- STATUS-01: tenant event statuses. Each one rests on one of the five base
-- statuses, which keep steering reservations, deadlines and filters. The five
-- existing labels are seeded as editable rows. An event may name one of them;
-- NULL means the first status (by position) of its base.
CREATE TABLE event_states (
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  base_status text NOT NULL
    CHECK (base_status IN ('inquiry','option','booked','unavailable','cancelled')),
  name text NOT NULL CHECK (name = btrim(name) AND length(name) BETWEEN 1 AND 60),
  emoji text NOT NULL DEFAULT '' CHECK (length(emoji) <= 16),
  position integer NOT NULL CHECK (position BETWEEN 0 AND 9999),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, id, base_status)
);
CREATE UNIQUE INDEX event_states_unique_name ON event_states(tenant_id, lower(name));

CREATE FUNCTION seed_event_states(p_tenant uuid) RETURNS void LANGUAGE sql AS $$
  INSERT INTO event_states(tenant_id, base_status, name, position)
  SELECT p_tenant, v.code, v.name, v.position
    FROM (VALUES ('inquiry','Anfrage',0),('option','Option',1),('booked','Gebucht',2),
                 ('unavailable','Nicht verfügbar',3),('cancelled','Annulliert',4)) v(code,name,position);
$$;
SELECT seed_event_states(id) FROM tenants;
CREATE FUNCTION seed_new_tenant_event_states() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM seed_event_states(NEW.id);
  RETURN NEW;
END;
$$;
CREATE TRIGGER tenant_event_states AFTER INSERT ON tenants FOR EACH ROW EXECUTE FUNCTION seed_new_tenant_event_states();

-- The chosen status must rest on the event's own base status.
ALTER TABLE events ADD COLUMN state_id uuid;
ALTER TABLE events ADD CONSTRAINT events_state_fk
  FOREIGN KEY (tenant_id, state_id, status) REFERENCES event_states(tenant_id, id, base_status);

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
 'event_state.created','event_state.updated','event_state.deleted'
));
