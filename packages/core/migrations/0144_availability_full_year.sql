-- AVAIL-07: weddings are asked for about a year ahead, so a new tenant starts
-- with the full year. Stored rows keep the operator's own value.
ALTER TABLE availability_settings ALTER COLUMN horizon_days SET DEFAULT 365;
