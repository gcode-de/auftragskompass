-- DOC-DATE-01: the operator's chosen document day for a draft, tenant-local.
-- NULL keeps the old rule: the day of finalization is the document date.
ALTER TABLE documents ADD COLUMN document_date date;
