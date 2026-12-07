-- Selectable document typeface. See src/lib/templates/document-fonts.ts.
-- Plain text, not a pg enum, so adding a font needs no migration; readers
-- coerce unknown values to Heebo, which every row printed in until now.
ALTER TABLE "invoice_templates" ADD COLUMN IF NOT EXISTS "font_id" text DEFAULT 'heebo' NOT NULL;
