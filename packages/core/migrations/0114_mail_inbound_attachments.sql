-- IMAP-05: attachments of incoming mail. Only PDF, PNG and JPEG - recognised
-- by their bytes, at most 10 MB - are kept in the content-addressed store and
-- offered as a download. Every other attachment stays in quarantine at the
-- provider: its name, declared type and size are listed, its bytes are never
-- stored. Additive only.
CREATE TABLE mail_inbound_attachments (
 tenant_id uuid NOT NULL,
 message_id uuid NOT NULL,
 id uuid NOT NULL,
 position smallint NOT NULL CHECK(position BETWEEN 0 AND 49),
 filename text NOT NULL CHECK(length(filename) BETWEEN 1 AND 200),
 declared_type text NOT NULL DEFAULT '' CHECK(length(declared_type)<=200),
 size_bytes integer NOT NULL CHECK(size_bytes>=0),
 state text NOT NULL CHECK(state IN ('available','blocked_type','blocked_size','unavailable')),
 media_type text CHECK(media_type IS NULL OR media_type IN ('application/pdf','image/png','image/jpeg')),
 storage_key text CHECK(storage_key IS NULL OR storage_key ~ '^[a-z0-9][a-z0-9._-]{0,127}$'),
 sha256 text CHECK(sha256 IS NULL OR sha256 ~ '^[a-f0-9]{64}$'),
 PRIMARY KEY(tenant_id,id),
 UNIQUE(tenant_id,message_id,position),
 FOREIGN KEY(tenant_id,message_id) REFERENCES mail_messages(tenant_id,id) ON DELETE CASCADE,
 CHECK((state='available') = (media_type IS NOT NULL AND storage_key IS NOT NULL AND sha256 IS NOT NULL))
);
