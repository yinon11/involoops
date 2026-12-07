-- Price quotes (הצעת מחיר) — a pre-sale offer, not an Israeli tax
-- document. Deliberately separate from `outbound_invoices`: a quote is
-- not in the ITA document catalogue, so it must stay out of the
-- `document_type` enum that SHAAM submission, the Uniform Structure
-- export, signing and the compliance archive all key off.
--
-- Branding is not duplicated here. A quote reads the logo, contact lines
-- and accent colour from the user's existing `invoice_templates` row;
-- `quote_templates` holds only layout, numbering prefix and boilerplate.
CREATE TABLE IF NOT EXISTS "quote_templates" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "name" varchar(255) DEFAULT 'Default' NOT NULL,
  "layout_id" text DEFAULT 'classic' NOT NULL,
  "accent_color_override" varchar(7),
  "number_prefix" varchar(8) DEFAULT 'Q' NOT NULL,
  "default_validity_days" integer DEFAULT 30 NOT NULL,
  "default_sections" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "default_vat_note" text,
  "footer_note" text,
  "show_logo" boolean DEFAULT true NOT NULL,
  "is_default" boolean DEFAULT true NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "quote_templates"
    ADD CONSTRAINT "quote_templates_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE NO ACTION;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "quote_templates_user_id_idx"
  ON "quote_templates" ("user_id");
--> statement-breakpoint
-- Per-(business entity, tax year) counter. Separate from
-- `document_number_sequences` because that table is keyed on the fiscal
-- `document_type` enum. A gap here is harmless — no auditor counts
-- quote numbers.
CREATE TABLE IF NOT EXISTS "quote_number_sequences" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "business_entity_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "tax_year" integer NOT NULL,
  "current_number" bigint DEFAULT 0 NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "quote_number_sequences_entity_year_unique"
    UNIQUE ("business_entity_id", "tax_year")
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "quote_number_sequences"
    ADD CONSTRAINT "quote_number_sequences_business_entity_id_fk"
    FOREIGN KEY ("business_entity_id") REFERENCES "business_entities"("id")
    ON DELETE CASCADE ON UPDATE NO ACTION;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "quote_number_sequences"
    ADD CONSTRAINT "quote_number_sequences_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE NO ACTION;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "quote_number_sequences_user_id_idx"
  ON "quote_number_sequences" ("user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "quotes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "business_entity_id" uuid NOT NULL,
  "quote_template_id" uuid,
  "customer_id" uuid,
  "customer_name" varchar(255) NOT NULL,
  "customer_email" varchar(255),
  "customer_contact" varchar(255),
  "customer_tax_id" varchar(100),
  "customer_address" text,
  "tax_year" integer NOT NULL,
  "sequence_number" bigint,
  "formatted_number" text,
  "title" text NOT NULL,
  "intro" text,
  "sections" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "currency" varchar(3) DEFAULT 'ILS' NOT NULL,
  "language" varchar(5) DEFAULT 'he' NOT NULL,
  "issue_date" date NOT NULL,
  "valid_until" date,
  "status" text DEFAULT 'draft' NOT NULL,
  "estimated_total" numeric(12, 2),
  "vat_note" text,
  "pdf_url" varchar(1024),
  "share_token_version" integer DEFAULT 1 NOT NULL,
  "sent_at" timestamp with time zone,
  "viewed_at" timestamp with time zone,
  "responded_at" timestamp with time zone,
  "notes" text,
  "deleted_at" timestamp with time zone,
  "deleted_by" uuid,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "quotes_entity_year_seq_unique"
    UNIQUE ("business_entity_id", "tax_year", "sequence_number")
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "quotes"
    ADD CONSTRAINT "quotes_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE NO ACTION;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "quotes"
    ADD CONSTRAINT "quotes_business_entity_id_business_entities_id_fk"
    FOREIGN KEY ("business_entity_id") REFERENCES "business_entities"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "quotes"
    ADD CONSTRAINT "quotes_quote_template_id_quote_templates_id_fk"
    FOREIGN KEY ("quote_template_id") REFERENCES "quote_templates"("id")
    ON DELETE SET NULL ON UPDATE NO ACTION;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "quotes"
    ADD CONSTRAINT "quotes_customer_id_customers_id_fk"
    FOREIGN KEY ("customer_id") REFERENCES "customers"("id")
    ON DELETE SET NULL ON UPDATE NO ACTION;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "quotes"
    ADD CONSTRAINT "quotes_deleted_by_users_id_fk"
    FOREIGN KEY ("deleted_by") REFERENCES "users"("id")
    ON DELETE SET NULL ON UPDATE NO ACTION;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
-- Every quote query filters on `business_entity_id`, never on `user_id`,
-- and `listQuotesOp` orders by `issue_date DESC`. A composite led by
-- `business_entity_id` serves both the filter and the sort, and subsumes a
-- standalone index on that column for equality lookups.
CREATE INDEX IF NOT EXISTS "quotes_business_entity_id_issue_date_idx"
  ON "quotes" ("business_entity_id", "issue_date" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "quotes_customer_id_idx"
  ON "quotes" ("customer_id");
