ALTER TABLE document_layouts
  ADD COLUMN bank_account text NOT NULL DEFAULT '',
  ADD CONSTRAINT document_layouts_bank_account_length
    CHECK (char_length(bank_account) <= 198);
