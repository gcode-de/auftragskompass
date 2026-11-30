ALTER TABLE documents DROP CONSTRAINT documents_revision_offer_check;
ALTER TABLE documents ADD CONSTRAINT documents_revision_predecessor_check CHECK (
  predecessor_document_id IS NULL OR (
    predecessor_document_id <> id AND (
      kind = 'offer' OR (kind IN ('invoice', 'deposit_invoice') AND state = 'draft')
    )
  )
);

ALTER TABLE invoice_amendments ADD COLUMN full_invoice boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX invoice_amendments_published_draft
  ON invoice_amendments (tenant_id, request_id) WHERE full_invoice;
