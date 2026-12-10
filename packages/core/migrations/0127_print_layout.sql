-- PRINT-01: whether an event includes an individual print layout. A product
-- marks that it includes one; an event follows its newest finalized offer,
-- order confirmation or invoice ("auto") unless set to yes or no by hand,
-- for business customers whose positions are written freely.
ALTER TABLE products
  ADD COLUMN print_layout boolean NOT NULL DEFAULT false;
ALTER TABLE events
  ADD COLUMN print_layout text NOT NULL DEFAULT 'auto'
    CHECK (print_layout IN ('auto', 'yes', 'no'));
