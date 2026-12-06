-- VA-01: Bookitup's further template kinds - Mahnung, Lieferschein and
-- Packliste. Templates and number ranges accept them; documents follow in
-- VA-02. Widening CHECK constraints only; no data changes.
ALTER TABLE document_templates DROP CONSTRAINT document_templates_kind_check;
ALTER TABLE document_templates ADD CONSTRAINT document_templates_kind_check
  CHECK (kind IN ('offer', 'order_confirmation', 'deposit_invoice', 'invoice',
    'correction', 'reminder', 'delivery_note', 'packing_list'));
ALTER TABLE document_number_sequences DROP CONSTRAINT document_number_sequences_kind_check;
ALTER TABLE document_number_sequences ADD CONSTRAINT document_number_sequences_kind_check
  CHECK (kind IN ('offer', 'order_confirmation', 'deposit_invoice', 'invoice',
    'correction', 'reminder', 'delivery_note', 'packing_list'));
