-- FR-01: Bookitup's "Fristen" under Einstellungen -> Dokumente ->
-- Dokument-Vorlagen. One row per tenant: how many days a new offer is valid
-- and, optionally, the payment term a new invoice starts with. A tenant without
-- a row keeps the former behaviour - 14 days, no payment term - so the table
-- starts empty and no data changes.
CREATE TABLE document_deadlines (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id),
  offer_validity_days integer NOT NULL DEFAULT 14
    CONSTRAINT document_deadlines_offer_validity_days_check
      CHECK (offer_validity_days BETWEEN 0 AND 365),
  invoice_payment_term_days integer
    CONSTRAINT document_deadlines_invoice_payment_term_days_check
      CHECK (invoice_payment_term_days BETWEEN 0 AND 365),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0)
);

-- No change to `audit_events_action_check`: the deadlines write
-- `document_template.updated`, like the templates page they belong to.
