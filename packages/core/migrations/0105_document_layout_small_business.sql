-- KU-01: the small business rule of § 19 UStG (RG-06), like Bookitup's
-- "Klein-Unternehmer-Regelung". One switch and the statement the documents
-- print under their sums while it is on. Additive: every existing layout keeps
-- the rule off and therefore prints exactly as before.
ALTER TABLE document_layouts
  ADD COLUMN small_business boolean NOT NULL DEFAULT false,
  ADD COLUMN small_business_note text NOT NULL DEFAULT
    'Aufgrund des Kleinunternehmerstatus gem. § 19 UStG erheben wir keine Umsatzsteuer und weisen diese daher auch nicht aus.';

ALTER TABLE document_layouts ADD CONSTRAINT document_layouts_small_business_note_check CHECK (
  length(small_business_note) BETWEEN 1 AND 500
  AND small_business_note = btrim(small_business_note)
  -- Line breaks are allowed, every other control character is not.
  AND replace(small_business_note, E'\n', '') !~ '[[:cntrl:]]'
);

-- No change to `audit_events_action_check`: the layout path already writes
-- `document_layout.updated`.
