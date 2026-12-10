-- PORTAL-03: a customer's booking confirmation waits here, sealed with the
-- link's token, until the core fetches it; at most one per link.
CREATE TABLE ak_gateway_portal_confirmations (
  tenant_id uuid NOT NULL,
  confirmation_id uuid NOT NULL,
  link_id uuid NOT NULL,
  received_at timestamptz NOT NULL,
  iv bytea NOT NULL CHECK (octet_length(iv) = 12),
  tag bytea NOT NULL CHECK (octet_length(tag) = 16),
  data bytea NOT NULL CHECK (octet_length(data) <= 8192),
  PRIMARY KEY (tenant_id, confirmation_id),
  UNIQUE (tenant_id, link_id),
  FOREIGN KEY (tenant_id, link_id) REFERENCES ak_gateway_portals (tenant_id, link_id) ON DELETE CASCADE
);
