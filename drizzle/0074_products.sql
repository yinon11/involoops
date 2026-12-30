-- Saved items ("פריטים") for outbound documents. See
-- src/db/schema/products.ts. Additive only: document lines keep a copy of
-- the product's text and price inside outbound_invoices.items (JSONB), so
-- no existing table changes.
CREATE TABLE IF NOT EXISTS "products" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
  "name" varchar(255) NOT NULL,
  "description" text,
  "sku" varchar(20),
  "barcode" varchar(14),
  "unit_price" numeric(12, 2),
  "price_includes_vat" boolean DEFAULT false NOT NULL,
  "currency" varchar(3) DEFAULT 'ILS' NOT NULL,
  "unit" varchar(20),
  "kind" varchar(16) DEFAULT 'service' NOT NULL,
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "products_user_id_sku_idx" ON "products" ("user_id", lower("sku")) WHERE "sku" IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "products_user_id_barcode_idx" ON "products" ("user_id", "barcode") WHERE "barcode" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "products_user_id_name_idx" ON "products" ("user_id", "name");
