-- PORTAL-01: customer links published by the core. The gateway stores only
-- the hash of a link's token and content sealed with a key derived from the
-- token itself; without the link nothing here can be read. A revoked or
-- expired link is deleted together with its files.
ALTER TABLE ak_gateway_operations DROP CONSTRAINT ak_gateway_operations_check;
ALTER TABLE ak_gateway_operations ADD CONSTRAINT ak_gateway_operations_check
  CHECK ((direction = 'core-to-gateway' AND kind IN ('inquiries.pull', 'inquiries.ack', 'forms.publish', 'portal.publish', 'portal.file'))
    OR (direction = 'gateway-to-core' AND kind IN ('inquiries.batch', 'inquiries.receipt')));
CREATE TABLE ak_gateway_portals (
  tenant_id uuid NOT NULL,
  link_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz NOT NULL,
  iv bytea NOT NULL CHECK (octet_length(iv) = 12),
  tag bytea NOT NULL CHECK (octet_length(tag) = 16),
  data bytea NOT NULL CHECK (octet_length(data) <= 65536),
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, link_id)
);
CREATE TABLE ak_gateway_portal_files (
  tenant_id uuid NOT NULL,
  link_id uuid NOT NULL,
  file_id uuid NOT NULL,
  content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  iv bytea NOT NULL CHECK (octet_length(iv) = 12),
  tag bytea NOT NULL CHECK (octet_length(tag) = 16),
  data bytea NOT NULL CHECK (octet_length(data) <= 6291456),
  PRIMARY KEY (tenant_id, link_id, file_id),
  FOREIGN KEY (tenant_id, link_id) REFERENCES ak_gateway_portals (tenant_id, link_id) ON DELETE CASCADE
);
