-- RES-AUTO-01: resources reserved from confirmed positions. The settings pick
-- the trigger (off, on the customer's yes, or only once the event is booked)
-- and whether a finalized offer already holds a unit. A reservation remembers
-- the document it came from, so a revision or a withdrawal releases only what
-- that document reserved; manual assignments keep a null source.
ALTER TABLE resource_settings
  ADD COLUMN auto_reserve text NOT NULL DEFAULT 'acceptance'
    CHECK (auto_reserve IN ('off', 'acceptance', 'booked')),
  ADD COLUMN offer_hold boolean NOT NULL DEFAULT false;
ALTER TABLE reservations ADD COLUMN source_document_id uuid;
CREATE INDEX reservations_source_document
  ON reservations (tenant_id, source_document_id)
  WHERE source_document_id IS NOT NULL;
