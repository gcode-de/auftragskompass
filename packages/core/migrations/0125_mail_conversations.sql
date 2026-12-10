-- MAIL-THREAD-01: every mail gets the key of its conversation. A mail that
-- answers a known mail (In-Reply-To, then References from the newest) joins
-- that mail's conversation; otherwise it starts its own. The inbox groups by
-- event first and by this key for mail without an event.
CREATE FUNCTION mail_thread_key(
  p_tenant uuid, p_in_reply_to text, p_references text,
  p_message_id text, p_id uuid
) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT coalesce(
    (SELECT coalesce(p.thread_key, p.message_id, p.id::text)
       FROM mail_messages p
       JOIN (SELECT p_in_reply_to AS ref, 0::bigint AS rank
             UNION ALL
             SELECT u.ref, -u.n
               FROM unnest(regexp_split_to_array(btrim(p_references), '\s+'))
                    WITH ORDINALITY AS u(ref, n)) r
         ON p.message_id = r.ref
      WHERE p.tenant_id = p_tenant AND r.ref <> '' AND p.id <> p_id
      ORDER BY r.rank DESC, p.created_at
      LIMIT 1),
    p_message_id,
    p_id::text)
$$;

CREATE FUNCTION mail_messages_thread_key() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.thread_key IS NULL THEN
    NEW.thread_key := mail_thread_key(NEW.tenant_id, NEW.in_reply_to,
      NEW.reference_ids, NEW.message_id, NEW.id);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER mail_messages_thread_key BEFORE INSERT ON mail_messages
  FOR EACH ROW EXECUTE FUNCTION mail_messages_thread_key();

-- Existing mail, oldest first, so an answer finds its original's key.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT tenant_id, id, in_reply_to, reference_ids, message_id
             FROM mail_messages WHERE thread_key IS NULL
            ORDER BY created_at, id LOOP
    UPDATE mail_messages
       SET thread_key = mail_thread_key(r.tenant_id, r.in_reply_to,
             r.reference_ids, r.message_id, r.id)
     WHERE tenant_id = r.tenant_id AND id = r.id;
  END LOOP;
END $$;
