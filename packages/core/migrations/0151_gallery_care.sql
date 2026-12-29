-- PORTAL-12: the customer hides single photos from the guests; the original
-- and the customer's own page keep them. And where happy customers may write
-- a review and guests find the business; empty shows nothing.
ALTER TABLE photo_delivery_files ADD COLUMN hidden_at timestamptz;
ALTER TABLE portal_settings
  ADD COLUMN review_url text NOT NULL DEFAULT ''
    CHECK (review_url = '' OR (review_url ~ '^https://\S+$' AND length(review_url) <= 520)),
  ADD COLUMN website_url text NOT NULL DEFAULT ''
    CHECK (website_url = '' OR (website_url ~ '^https://\S+$' AND length(website_url) <= 520));
