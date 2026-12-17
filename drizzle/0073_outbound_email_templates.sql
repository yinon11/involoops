-- A business's own subject and body for the email that carries an issued
-- document to its customer, one row per account per language. No row means
-- the app's default text. See src/db/schema/outbound-email-templates.ts.
CREATE TABLE IF NOT EXISTS "outbound_email_templates" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
  "locale" varchar(8) NOT NULL,
  "subject" varchar(200) NOT NULL,
  "body" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "outbound_email_templates_user_locale_idx" ON "outbound_email_templates" ("user_id", "locale");
