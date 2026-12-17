-- DESIGN-60 (Nr. 25): release and device check for the print layout files
-- customers sent through the portal. The uploads stay untouched; this review
-- side records who released which file, when, and whether it was checked on
-- the device. A release only ever comes from an explicit action - no file
-- inherits the release of another version.
CREATE TABLE print_layout_reviews (
  tenant_id uuid NOT NULL,
  upload_id uuid NOT NULL,
  approved_at timestamptz,
  approved_by uuid,
  device_checked_at timestamptz,
  device_checked_by uuid,
  PRIMARY KEY (tenant_id, upload_id),
  FOREIGN KEY (tenant_id, upload_id) REFERENCES portal_uploads (tenant_id, id),
  FOREIGN KEY (tenant_id, approved_by) REFERENCES memberships (tenant_id, user_id),
  FOREIGN KEY (tenant_id, device_checked_by) REFERENCES memberships (tenant_id, user_id)
);