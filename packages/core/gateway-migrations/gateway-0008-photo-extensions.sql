-- PORTAL-05b: a customer's request to keep the portal photos 30 days
-- longer waits here until the core fetches it; at most one per link. It
-- carries no personal data, only which link asked and when.
CREATE TABLE ak_gateway_photo_extensions (
  tenant_id uuid NOT NULL,
  link_id uuid NOT NULL,
  received_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id, link_id),
  FOREIGN KEY (tenant_id, link_id) REFERENCES ak_gateway_portals (tenant_id, link_id) ON DELETE CASCADE
);
