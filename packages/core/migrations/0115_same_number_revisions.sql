-- DOC-REV-02: every finalized document kind may open one linked revision draft.
-- Offers keep their numbered successors from before this slice.
ALTER TABLE documents DROP CONSTRAINT documents_revision_predecessor_check;
ALTER TABLE documents ADD CONSTRAINT documents_revision_predecessor_check CHECK (
  predecessor_document_id IS NULL OR (
    predecessor_document_id <> id AND (kind = 'offer' OR state = 'draft')
  )
);
