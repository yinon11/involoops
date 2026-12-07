-- Payment pages and payment attempts (payments, phase 2).
--
-- A payment page is one sale behind one link: the seller types a title and a
-- VAT-inclusive price, picks who it is for and how many instalments to allow,
-- and sends the URL. A payment attempt is one checkout started from that page,
-- written BEFORE the client is redirected to the provider, so an abandoned
-- payment is visible rather than invisible.
--
-- See `src/db/schema/payment-pages.ts` and
-- `docs/payments/00-connect-and-payment-links.md` (§4, §6, §12).

-- Two kinds, both how sellers really work:
--   one_time  one client, one debt; consumed by the first payment that
--             SUCCEEDS (a declined card leaves the link payable)
--   reusable  a standing price for a standard service ("פגישת ייעוץ"),
--             sent to client after client and paid any number of times
DO $$ BEGIN
  CREATE TYPE "payment_page_kind" AS ENUM ('one_time', 'reusable');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- `paid` is reachable only by a one_time page.
DO $$ BEGIN
  CREATE TYPE "payment_page_status" AS ENUM (
    'active', 'paid', 'inactive', 'expired', 'archived'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- `amount_mismatch` and `superseded` are the two states where money was taken
-- and a human has to look: the first because the provider confirmed a
-- different amount than the page asked for, the second because the page was
-- already consumed by another attempt. Neither may produce a document.
DO $$ BEGIN
  CREATE TYPE "payment_attempt_status" AS ENUM (
    'created', 'redirected', 'paid', 'failed', 'expired',
    'amount_mismatch', 'superseded'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Separate from the attempt status because the money and the document fail
-- independently. `paid` + `blocked` is the combination this feature exists to
-- surface rather than hide.
DO $$ BEGIN
  CREATE TYPE "payment_document_state" AS ENUM (
    'pending', 'issued', 'failed', 'blocked', 'skipped'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "payment_pages" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "business_entity_id" uuid NOT NULL
    REFERENCES "business_entities" ("id") ON DELETE RESTRICT,
  "user_id" uuid NOT NULL
    REFERENCES "users" ("id") ON DELETE CASCADE,
  -- RESTRICT: disabling a connection is the supported way to stop its pages.
  "connection_id" uuid NOT NULL
    REFERENCES "payment_provider_connections" ("id") ON DELETE RESTRICT,

  -- Random base32, never sequential. A guessable slug would let anyone
  -- enumerate other businesses' sales, amounts and customers.
  "slug" varchar(16) NOT NULL,

  "kind" "payment_page_kind" NOT NULL DEFAULT 'one_time',

  "title" text NOT NULL,
  "description" text,

  -- VAT-inclusive, exactly as the seller typed it. The net/VAT split is
  -- derived from vat_rate at display and at issuance, never stored pre-split.
  "amount" numeric(12, 2) NOT NULL,
  "currency" varchar(3) NOT NULL DEFAULT 'ILS',
  -- Frozen at creation, so a rate change cannot restate an existing page.
  "vat_rate" numeric(5, 2) NOT NULL DEFAULT '18',

  "status" "payment_page_status" NOT NULL DEFAULT 'active',

  -- A ceiling, not a count: the provider lets the payer choose 1..N.
  "max_installments" integer NOT NULL DEFAULT 1,
  "auto_issue_document" boolean NOT NULL DEFAULT true,
  "enabled_methods" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "appearance" jsonb NOT NULL DEFAULT '{"image":"logo"}'::jsonb,

  -- Pre-fills the provider's mandatory payer fields so the client types
  -- nothing. Optional: without it the public page collects them itself.
  "customer_id" uuid
    REFERENCES "customers" ("id") ON DELETE SET NULL,

  "expires_at" timestamp with time zone,

  -- One-time consumption, written by a conditional
  -- UPDATE ... WHERE paid_attempt_id IS NULL so two simultaneous payers
  -- cannot both consume the page.
  "paid_at" timestamp with time zone,
  "paid_attempt_id" uuid,

  "locale" varchar(5) NOT NULL DEFAULT 'he',
  "thank_you_note" text,
  "internal_note" text,

  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  "deleted_at" timestamp with time zone
);

DO $$ BEGIN
  ALTER TABLE "payment_pages"
    ADD CONSTRAINT "payment_pages_slug_unique" UNIQUE ("slug");
EXCEPTION
  WHEN duplicate_table THEN NULL;
  WHEN duplicate_object THEN NULL;
END $$;

-- A reusable page is for anyone: it may never bind one customer (that would
-- pre-fill a stranger's phone for every payer) and is never consumed. Held
-- here, not only in application code, because a page that broke either rule
-- would charge or invoice the wrong person.
DO $$ BEGIN
  ALTER TABLE "payment_pages"
    ADD CONSTRAINT "payment_pages_reusable_is_unbound"
    CHECK ("kind" = 'one_time' OR ("customer_id" IS NULL AND "paid_attempt_id" IS NULL));
EXCEPTION
  WHEN duplicate_table THEN NULL;
  WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "payment_pages_entity_status_idx"
  ON "payment_pages" ("business_entity_id", "status");
CREATE INDEX IF NOT EXISTS "payment_pages_connection_idx"
  ON "payment_pages" ("connection_id");

CREATE TABLE IF NOT EXISTS "payment_attempts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  -- Nullable so the future "pay this already-issued invoice" flow can share
  -- this table without a page behind it.
  "payment_page_id" uuid
    REFERENCES "payment_pages" ("id") ON DELETE RESTRICT,
  "business_entity_id" uuid NOT NULL
    REFERENCES "business_entities" ("id") ON DELETE RESTRICT,
  "connection_id" uuid NOT NULL
    REFERENCES "payment_provider_connections" ("id") ON DELETE RESTRICT,

  "status" "payment_attempt_status" NOT NULL DEFAULT 'created',

  -- What the page asked for when the client pressed Pay. The webhook compares
  -- against this snapshot, not the live page, so a seller editing the price
  -- mid-checkout cannot change what the client agreed to.
  "expected_amount" numeric(12, 2) NOT NULL,
  "expected_currency" varchar(3) NOT NULL,

  -- What the provider confirmed, read back from the provider itself.
  "paid_amount" numeric(12, 2),
  "paid_currency" varchar(3),

  "provider_process_id" text,
  "provider_process_token" text,
  "external_transaction_id" text,
  "provider_reference" text,

  "method_kind" text,
  -- Last four digits only. A full card number must never reach us.
  "card_suffix" varchar(4),
  "card_brand" text,
  "installments" integer,

  "payer_name" text,
  "payer_phone" text,
  "payer_email" text,

  "paid_at" timestamp with time zone,
  "checkout_expires_at" timestamp with time zone,
  "acknowledged_at" timestamp with time zone,

  "document_state" "payment_document_state" NOT NULL DEFAULT 'pending',
  "document_error" text,
  "document_attempts" integer NOT NULL DEFAULT 0,
  "outbound_invoice_id" uuid
    REFERENCES "outbound_invoices" ("id") ON DELETE SET NULL,

  "raw_callback" jsonb,

  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

-- The single most important constraint in the feature. Grow resends a
-- callback up to five more times; without this a retry is indistinguishable
-- from a second payment, and in phase 3 that means a second tax document
-- against one payment. NULLs are distinct in a UNIQUE constraint, so
-- in-flight attempts with no transaction id yet do not collide.
DO $$ BEGIN
  ALTER TABLE "payment_attempts"
    ADD CONSTRAINT "payment_attempts_connection_txn_unique"
    UNIQUE ("connection_id", "external_transaction_id");
EXCEPTION
  WHEN duplicate_table THEN NULL;
  WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "payment_attempts_page_idx"
  ON "payment_attempts" ("payment_page_id");
CREATE INDEX IF NOT EXISTS "payment_attempts_entity_status_idx"
  ON "payment_attempts" ("business_entity_id", "status", "created_at");
CREATE INDEX IF NOT EXISTS "payment_attempts_document_state_idx"
  ON "payment_attempts" ("document_state");
