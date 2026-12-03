-- TASKS-03: one predefined action per task and per workflow step. The action
-- only opens a prefilled editor or a link; it never sends or saves by itself.
-- The server validates the shape (see task-actions.ts); the database keeps
-- the kind closed and the event-bound kinds on tasks that have an event.
ALTER TABLE tasks
  ADD COLUMN action jsonb,
  ADD CHECK (action IS NULL OR (jsonb_typeof(action) = 'object' AND
    action->>'kind' IN ('mail', 'document', 'area', 'status', 'call',
                        'checklist', 'link') AND
    jsonb_typeof(action->'completes') = 'boolean')),
  ADD CHECK (action IS NULL OR event_id IS NOT NULL OR
    action->>'kind' IN ('checklist', 'link'));

ALTER TABLE workflow_steps
  ADD COLUMN action jsonb,
  ADD CHECK (action IS NULL OR (jsonb_typeof(action) = 'object' AND
    action->>'kind' IN ('mail', 'document', 'area', 'status', 'call',
                        'checklist', 'link') AND
    jsonb_typeof(action->'completes') = 'boolean'));
