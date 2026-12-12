-- PORTAL-06a: a second, shareable link per event that shows only the photos.
-- It lives beside the customer link in portal_links and travels through the
-- same sealed publication; the scope keeps one active link of each kind.
ALTER TABLE portal_links
  ADD COLUMN scope text NOT NULL DEFAULT 'portal'
  CHECK (scope IN ('portal', 'gallery'));
DROP INDEX portal_links_one_active;
CREATE UNIQUE INDEX portal_links_one_active
  ON portal_links (tenant_id, event_id, scope) WHERE revoked_at IS NULL;
