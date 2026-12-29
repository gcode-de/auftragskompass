-- PORTAL-07: how customers reach the business from their portal page. Empty
-- means: the address of the first active mail account, and no phone number.
ALTER TABLE portal_settings
 ADD COLUMN contact_email text NOT NULL DEFAULT ''
  CHECK(length(contact_email) <= 254),
 ADD COLUMN contact_phone text NOT NULL DEFAULT ''
  CHECK(length(contact_phone) <= 40);
