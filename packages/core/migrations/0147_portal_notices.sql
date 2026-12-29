-- PORTAL-08: what a customer did in the portal, told to the operator. One row
-- feeds both channels: Telegram (attempts … delivered_at) and the start page,
-- where it stays until it is marked as seen.
CREATE TABLE portal_notices (
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  id uuid NOT NULL,
  event_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN (
    'booking_confirmed','booking_review','files','photos_extended',
    'layout_approved','layout_changes')),
  amount integer NOT NULL DEFAULT 1 CHECK (amount BETWEEN 1 AND 100000),
  detail text NOT NULL DEFAULT '' CHECK (length(detail) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  seen_at timestamptz,
  available_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  locked_at timestamptz,
  delivered_at timestamptz,
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events(tenant_id, id)
);
-- Files of one sending arrive one by one and are told as one message.
CREATE UNIQUE INDEX portal_notices_open_files_idx
  ON portal_notices (tenant_id, event_id)
  WHERE kind = 'files' AND seen_at IS NULL AND delivered_at IS NULL;
CREATE INDEX portal_notices_unseen_idx
  ON portal_notices (tenant_id, created_at) WHERE seen_at IS NULL;
