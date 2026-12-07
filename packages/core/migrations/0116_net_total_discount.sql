-- DOC-DISCOUNT-NET-01: a fixed document discount on net prices. It lowers the
-- net sum; its gross share is value x gross / net of the document.
ALTER TABLE documents DROP CONSTRAINT documents_total_discount_kind_check;
ALTER TABLE documents ADD CONSTRAINT documents_total_discount_kind_check CHECK (
  total_discount_kind IS NULL
  OR total_discount_kind IN ('percent', 'amount', 'net_amount')
);
