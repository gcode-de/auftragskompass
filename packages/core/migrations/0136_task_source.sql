-- DESIGN-58 (Nr. 23): a task created from a note or a message keeps a source
-- pointer so the agreement stays traceable. The pointer is shape-checked here
-- and by the server; a sourced task always belongs to its event. The source
-- itself may be gone later, which the interface says instead of guessing.
ALTER TABLE tasks
  ADD COLUMN source jsonb,
  -- COALESCE keeps a missing key from turning the check into NULL, which
  -- PostgreSQL would silently allow.
  ADD CHECK (source IS NULL OR COALESCE(
    jsonb_typeof(source) = 'object' AND
    source->>'kind' IN ('note', 'mail') AND
    jsonb_typeof(source->'id') = 'string' AND
    length(source->>'id') BETWEEN 1 AND 64, false)),
  ADD CHECK (source IS NULL OR event_id IS NOT NULL);