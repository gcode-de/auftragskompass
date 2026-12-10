-- FIELDS-02: the built-in event fields "Fotobox-Paket" and "Anfragequelle"
-- get a tenant label and can be hidden. No row = default label, visible;
-- hiding keeps every stored value.
CREATE TABLE event_builtin_fields (
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  key text NOT NULL CHECK (key IN ('package','source')),
  label text NOT NULL CHECK (label = btrim(label) AND length(label) BETWEEN 1 AND 80),
  hidden boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  PRIMARY KEY (tenant_id, key)
);
