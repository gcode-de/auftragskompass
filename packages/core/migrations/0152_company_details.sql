-- COMPANY-01: how the business is reached, once for the whole app. Name,
-- address, tax number and bank details stay in document_layouts, where the
-- printed documents read them. The four columns of the same meaning in
-- portal_settings are kept for a rollback but no longer read or written.
CREATE TABLE company_details (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id),
  email text NOT NULL DEFAULT '' CHECK (length(email) <= 254),
  phone text NOT NULL DEFAULT '' CHECK (length(phone) <= 40),
  website_url text NOT NULL DEFAULT ''
    CHECK (website_url = '' OR (website_url ~ '^https://\S+$' AND length(website_url) <= 520)),
  review_url text NOT NULL DEFAULT ''
    CHECK (review_url = '' OR (review_url ~ '^https://\S+$' AND length(review_url) <= 520)),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO company_details (tenant_id, email, phone, website_url, review_url)
SELECT tenant_id, contact_email, contact_phone, website_url, review_url
  FROM portal_settings
 WHERE contact_email <> '' OR contact_phone <> '' OR website_url <> '' OR review_url <> '';
