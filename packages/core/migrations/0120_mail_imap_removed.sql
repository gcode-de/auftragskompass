-- MAIL-SYNC-01: an incoming mail that left the IMAP INBOX (archived, moved or
-- deleted in the mail program) is marked once; the pass sets it "erledigt"
-- then and never again, so reopening it in the app sticks.
ALTER TABLE mail_messages ADD COLUMN imap_removed_at timestamptz;
