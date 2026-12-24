-- AVAIL-02: the widget settings, the valid embed key and the allowed domains
-- the core published with the newest snapshot. NULL marks a snapshot from a
-- core that did not send them yet.
ALTER TABLE ak_gateway_availability
  ADD COLUMN widget jsonb
  CHECK (widget IS NULL OR (jsonb_typeof(widget) = 'object' AND octet_length(widget::text) <= 32768));
