-- PORTAL-06b: the customer blocked the guest link in the portal. The old
-- gallery is removed at once; this row waits until the core fetches it and
-- issues a new link. It carries only which customer link asked and when.
CREATE TABLE ak_gateway_gallery_renewals (
  tenant_id uuid NOT NULL,
  link_id uuid NOT NULL,
  received_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id, link_id),
  FOREIGN KEY (tenant_id, link_id) REFERENCES ak_gateway_portals (tenant_id, link_id) ON DELETE CASCADE
);
