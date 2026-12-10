-- PORTAL-02: files a customer sends through a portal link wait here until
-- the core fetches them, then they are deleted. Names, notes and bytes are
-- sealed with the link's token; only size and area stay readable for the
-- quota. An upload is written in one transaction, so it is whole or absent.
ALTER TABLE ak_gateway_operations DROP CONSTRAINT ak_gateway_operations_check;
ALTER TABLE ak_gateway_operations ADD CONSTRAINT ak_gateway_operations_check
  CHECK ((direction = 'core-to-gateway' AND kind IN ('inquiries.pull', 'inquiries.ack', 'forms.publish',
           'portal.publish', 'portal.file', 'portal.uploads.pull', 'portal.upload.chunk', 'portal.uploads.ack'))
    OR (direction = 'gateway-to-core' AND kind IN ('inquiries.batch', 'inquiries.receipt')));
CREATE TABLE ak_gateway_portal_uploads (
  tenant_id uuid NOT NULL,
  upload_id uuid NOT NULL,
  link_id uuid NOT NULL,
  area text NOT NULL CHECK (area IN ('layout', 'other')),
  size_bytes bigint NOT NULL CHECK (size_bytes BETWEEN 0 AND 52428800),
  chunk_count integer NOT NULL CHECK (chunk_count BETWEEN 0 AND 13),
  received_at timestamptz NOT NULL,
  iv bytea NOT NULL CHECK (octet_length(iv) = 12),
  tag bytea NOT NULL CHECK (octet_length(tag) = 16),
  meta bytea NOT NULL CHECK (octet_length(meta) <= 8192),
  PRIMARY KEY (tenant_id, upload_id),
  FOREIGN KEY (tenant_id, link_id) REFERENCES ak_gateway_portals (tenant_id, link_id) ON DELETE CASCADE
);
CREATE INDEX ak_gateway_portal_uploads_link ON ak_gateway_portal_uploads (tenant_id, link_id);
CREATE TABLE ak_gateway_portal_upload_chunks (
  tenant_id uuid NOT NULL,
  upload_id uuid NOT NULL,
  index integer NOT NULL CHECK (index BETWEEN 0 AND 12),
  iv bytea NOT NULL CHECK (octet_length(iv) = 12),
  tag bytea NOT NULL CHECK (octet_length(tag) = 16),
  data bytea NOT NULL CHECK (octet_length(data) <= 4194304),
  PRIMARY KEY (tenant_id, upload_id, index),
  FOREIGN KEY (tenant_id, upload_id) REFERENCES ak_gateway_portal_uploads (tenant_id, upload_id) ON DELETE CASCADE
);
