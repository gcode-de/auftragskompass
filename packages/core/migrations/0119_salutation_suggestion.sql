-- SAL-02: a salutation suggestion from the first name (genderize.io). The
-- tenant may switch it off. Answers are cached per first name: a bare first
-- name without any other contact data is no personal record, so the cache is
-- shared and carries no tenant. A failed lookup is never cached.
ALTER TABLE mail_salutation_settings
  ADD COLUMN suggest_salutation boolean NOT NULL DEFAULT true;

CREATE TABLE first_name_genders (
  name text PRIMARY KEY
    CHECK (length(name) BETWEEN 1 AND 50 AND name = lower(name)),
  gender text CHECK (gender IN ('female', 'male')),
  probability numeric(4, 3) NOT NULL CHECK (probability BETWEEN 0 AND 1),
  sample_count integer NOT NULL CHECK (sample_count >= 0),
  fetched_at timestamptz NOT NULL DEFAULT now()
);
