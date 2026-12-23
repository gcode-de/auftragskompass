-- AVAIL-02: a push carries the widget's settings beside the projection, so a
-- change in the app reaches the website without touching the embed code. NULL
-- marks a push from before this column.
ALTER TABLE availability_push_outbox
  ADD COLUMN widget jsonb
  CHECK (widget IS NULL OR (jsonb_typeof(widget) = 'object' AND octet_length(widget::text) <= 32768));
