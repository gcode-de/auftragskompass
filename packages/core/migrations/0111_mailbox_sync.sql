-- IMAP-02: the inbox of a mail account is read through IMAP. One cursor row
-- per account remembers UIDVALIDITY and the highest imported UID; incoming
-- rows keep their IMAP identity and the reply headers IMAP-03 assigns with.
-- Additive only: no existing row changes.
CREATE TABLE mail_mailbox_sync (
 tenant_id uuid NOT NULL,
 account_id uuid NOT NULL,
 uid_validity bigint CHECK(uid_validity IS NULL OR uid_validity>=0),
 last_uid bigint NOT NULL DEFAULT 0 CHECK(last_uid>=0),
 synced_at timestamptz,
 -- A closed, redacted vocabulary: never a server text, address or secret.
 error_code text CHECK(error_code IS NULL OR error_code IN
   ('provider_auth_failed','provider_timeout','provider_unavailable',
    'provider_tls_failed','encryption_unavailable','internal')),
 failed_at timestamptz,
 PRIMARY KEY(tenant_id,account_id),
 FOREIGN KEY(tenant_id,account_id) REFERENCES mail_accounts(tenant_id,id) ON DELETE CASCADE,
 CHECK((error_code IS NULL)=(failed_at IS NULL))
);
ALTER TABLE mail_messages
  ADD COLUMN imap_uid_validity bigint CHECK(imap_uid_validity IS NULL OR imap_uid_validity>=0),
  ADD COLUMN in_reply_to text CHECK(in_reply_to IS NULL OR length(in_reply_to)<=998),
  ADD COLUMN reference_ids text NOT NULL DEFAULT '' CHECK(length(reference_ids)<=8000);
-- The same IMAP message is imported once, also when two passes overlap.
CREATE UNIQUE INDEX mail_messages_imap_identity_idx
  ON mail_messages(tenant_id,account_id,imap_uid_validity,imap_uid)
  WHERE direction='in' AND imap_uid IS NOT NULL;
CREATE INDEX mail_messages_message_id_idx
  ON mail_messages(tenant_id,account_id,message_id) WHERE message_id IS NOT NULL;
