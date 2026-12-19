-- DESIGN-59 (Nr. 24): the agreed logistics of one event - pickup, delivery
-- and return, each as at most one row. Every detail stays optional until it
-- is agreed and the record marks what is missing; the checklist decides
-- "erledigt", and an empty checklist keeps the manual flag. The rows record
-- agreements only and never move a confirmed reservation.
-- The checklist shape lives in an immutable function: a CHECK expression
-- itself may not contain a subquery.
CREATE FUNCTION logistics_checklist_ok(value jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_typeof(value) = 'array' AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(value) AS item
    WHERE jsonb_typeof(item) <> 'object'
       OR jsonb_typeof(item -> 'label') <> 'string'
       OR length(btrim(item ->> 'label')) NOT BETWEEN 1 AND 120
       OR jsonb_typeof(item -> 'done') <> 'boolean'
       OR (item ? 'id' AND jsonb_typeof(item -> 'id') <> 'string')
  )
$$;
CREATE TABLE event_logistics (
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('pickup', 'delivery', 'return')),
  window_start timestamptz,
  window_end timestamptz,
  location text NOT NULL DEFAULT '' CHECK (length(location) <= 200),
  contact_id uuid,
  checklist jsonb NOT NULL DEFAULT '[]'::jsonb,
  done boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, event_id, kind),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events(tenant_id, id),
  FOREIGN KEY (tenant_id, contact_id) REFERENCES contacts(tenant_id, id),
  CHECK (window_start IS NULL OR window_end IS NULL OR window_start < window_end),
  CHECK (logistics_checklist_ok(checklist))
);