-- Remove the price-quote feature.
--
-- Quotes (הצעת מחיר) shipped in 0059 and are being withdrawn: two passes at
-- the authoring UX both landed as too complicated, and the shape of a quote
-- turned out not to generalise past the one example it was designed around.
--
-- Nothing pre-existing referenced these tables — they only pointed outward at
-- `users`, `business_entities` and `customers` — so dropping them touches no
-- other data. `quotes` carries the FK to `quote_templates`, so it goes first.
--
-- 0059 is deliberately left in place: production has already run it, and a
-- migration chain is history, not a description of the current schema.
DROP TABLE IF EXISTS "quotes";
--> statement-breakpoint
DROP TABLE IF EXISTS "quote_number_sequences";
--> statement-breakpoint
DROP TABLE IF EXISTS "quote_templates";
