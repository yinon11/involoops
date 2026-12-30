ALTER TABLE "document_links" ADD COLUMN "credit_key_hash" text;
--> statement-breakpoint
ALTER TABLE "document_links" ADD COLUMN "credit_fingerprint" text;
--> statement-breakpoint
CREATE UNIQUE INDEX "document_links_credit_key_unique"
  ON "document_links" ("business_entity_id", "credit_key_hash")
  WHERE "credit_key_hash" IS NOT NULL;
