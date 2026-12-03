-- TASKS-05: the daily task summary. One row per tenant; until it exists the
-- defaults apply (off, e-mail, 09:00, every day, only when something is due).
-- `last_sent_on` is the tenant-local day of the last summary run, so a day
-- is summarised at most once however often the worker looks.
CREATE TABLE task_notification_settings (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id),
  enabled boolean NOT NULL DEFAULT false,
  channels text[] NOT NULL DEFAULT '{email}'
    CHECK (channels <@ ARRAY['email', 'telegram']::text[]),
  recipients text NOT NULL DEFAULT '' CHECK (length(recipients) <= 4000),
  send_time time NOT NULL DEFAULT '09:00'
    CHECK (extract(second FROM send_time) = 0),
  weekdays smallint[] NOT NULL DEFAULT '{1,2,3,4,5,6,7}'
    CHECK (cardinality(weekdays) > 0
           AND weekdays <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::smallint[]),
  only_when_due boolean NOT NULL DEFAULT true,
  last_sent_on date,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  CHECK (NOT enabled OR cardinality(channels) > 0),
  CHECK (NOT enabled OR NOT 'email' = ANY (channels)
         OR length(trim(recipients)) >= 3)
);

-- The Telegram summary waits here like an inquiry notification: retried with
-- backoff, cancelled when Telegram is switched off. The text is rendered once,
-- so a retry sends exactly what was due that morning.
CREATE TABLE telegram_digest_jobs (
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  day date NOT NULL,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 4096),
  created_at timestamptz NOT NULL DEFAULT now(),
  available_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  locked_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  PRIMARY KEY (tenant_id, day)
);
CREATE INDEX telegram_digest_jobs_pending_idx
  ON telegram_digest_jobs (available_at, created_at)
  WHERE delivered_at IS NULL AND cancelled_at IS NULL;
