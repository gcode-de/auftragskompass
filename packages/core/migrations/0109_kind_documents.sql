-- VA-02: Mahnung, Lieferschein and Packliste become documents of the event
-- file, created from their templates (VA-01). Widening the kind CHECK only; no
-- data changes. They are never payable: every payment and due-day rule keeps
-- naming the invoice kinds explicitly.
ALTER TABLE documents DROP CONSTRAINT documents_kind_check;
ALTER TABLE documents ADD CONSTRAINT documents_kind_check
  CHECK (kind IN ('offer', 'order_confirmation', 'deposit_invoice', 'invoice',
    'correction', 'reminder', 'delivery_note', 'packing_list'));
