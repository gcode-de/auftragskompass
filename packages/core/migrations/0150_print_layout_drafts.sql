-- PORTAL-11: print layouts the business designed, shown to the customer for
-- approval. A version is never replaced: a new draft is a new row, and the
-- customer's word stays with the version it was given for.
CREATE TABLE print_layout_drafts (
  tenant_id uuid NOT NULL,
  id uuid NOT NULL,
  event_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 200),
  media_type text NOT NULL CHECK (media_type IN ('image/png', 'image/jpeg')),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  size_bytes bigint NOT NULL CHECK (size_bytes BETWEEN 1 AND 15728640),
  preview_sha256 text NOT NULL CHECK (preview_sha256 ~ '^[0-9a-f]{64}$'),
  width integer NOT NULL CHECK (width > 0),
  height integer NOT NULL CHECK (height > 0),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 1000),
  created_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  decision text CHECK (decision IN ('approved', 'changes')),
  decision_text text NOT NULL DEFAULT '' CHECK (length(decision_text) <= 2000),
  decided_by text CHECK (length(decided_by) BETWEEN 1 AND 254),
  decided_at timestamptz,
  in_portal boolean NOT NULL DEFAULT false,
  withdrawn_at timestamptz,
  device_checked_at timestamptz,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, event_id, version),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events (tenant_id, id),
  FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id),
  CHECK (num_nonnulls(decision, decided_by, decided_at) IN (0, 3))
);
