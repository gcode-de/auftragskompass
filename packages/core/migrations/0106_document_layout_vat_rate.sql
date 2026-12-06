-- KU-03: Bookitup's general "MwSt.-Satz" (Einstellungen -> Dokumente ->
-- Mehrwertsteuer). New positions and products start with it; changing it moves
-- every product and template position that still carries the old rate.
-- Additive: 19 % is the rate every editor used until now.
ALTER TABLE document_layouts
  ADD COLUMN vat_basis_points integer NOT NULL DEFAULT 1900
  CONSTRAINT document_layouts_vat_basis_points_check
    CHECK (vat_basis_points BETWEEN 0 AND 10000);

-- No change to `audit_events_action_check`: the VAT settings write
-- `document_layout.updated` like the rest of the layout.
