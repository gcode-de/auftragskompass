-- IMAP-01: Bookitup's "Posteingang einrichten" dialog also stores a blind copy
-- address, a reply address and a note for the operator. Additive only: every
-- existing account keeps sending exactly as before (empty = not used).
ALTER TABLE mail_accounts
  ADD COLUMN bcc_address text NOT NULL DEFAULT '' CHECK(length(bcc_address)<=254),
  ADD COLUMN reply_to_address text NOT NULL DEFAULT '' CHECK(length(reply_to_address)<=254),
  ADD COLUMN description text NOT NULL DEFAULT '' CHECK(length(description)<=200);
