-- NAS-01: one folder per booked event on the operator's NAS. The path is
-- relative to the configured root and kept once created, so later changes to
-- the date or the customer name never move files the operator works with.
CREATE TABLE order_folders (
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  event_id uuid NOT NULL,
  path text NOT NULL CHECK (length(path) BETWEEN 3 AND 200 AND path !~ '(^|/)\.\.?(/|$)'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, event_id),
  UNIQUE (tenant_id, path),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events(tenant_id, id)
);

-- What was copied into the folder, so a file is written once even when the
-- operator later moves or deletes it there.
CREATE TABLE order_folder_files (
  tenant_id uuid NOT NULL,
  event_id uuid NOT NULL,
  source text NOT NULL CHECK (source IN ('document', 'upload')),
  source_id uuid NOT NULL,
  file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 255),
  written_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, event_id, source, source_id),
  FOREIGN KEY (tenant_id, event_id) REFERENCES order_folders(tenant_id, event_id)
);
