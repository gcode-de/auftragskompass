-- PORTAL-10: what a customer answers in the portal besides files and the
-- booking: a withdrawal, the word on a print layout, a hidden photo. Sealed
-- with the link's token until the core fetches it. Deliberately without a
-- reference to the link: an answer outlives a link that is blocked meanwhile.
CREATE TABLE ak_gateway_portal_answers (
  tenant_id uuid NOT NULL,
  answer_id uuid NOT NULL,
  link_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('withdrawal', 'layout', 'photos')),
  received_at timestamptz NOT NULL,
  iv bytea NOT NULL CHECK (octet_length(iv) = 12),
  tag bytea NOT NULL CHECK (octet_length(tag) = 16),
  data bytea NOT NULL CHECK (octet_length(data) <= 8192),
  PRIMARY KEY (tenant_id, answer_id)
);
CREATE INDEX ak_gateway_portal_answers_link ON ak_gateway_portal_answers (tenant_id, link_id, kind);
