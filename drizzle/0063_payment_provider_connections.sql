-- Clearing-provider connections (payments, phase 1).
--
-- One row per (business entity, provider, environment): the encrypted API
-- credentials InvoLoops uses to create a hosted checkout on behalf of the
-- business. The business clears to its OWN account — InvoLoops never holds
-- funds — so these credentials are the tenant's property and are treated
-- like the SHAAM refresh tokens next door: AES-256-GCM at rest, decrypted
-- only in the Node runtime, never sent to a browser.
--
-- See `src/db/schema/payment-provider-connections.ts` and
-- `docs/payments/00-connect-and-payment-links.md`.

-- Provider ids mirror `PAYMENT_PROVIDER_IDS` in src/lib/payments/registry.ts.
-- Only `grow` has an adapter today; the rest are in the enum so that adding
-- one is a new file plus a registry flag, not a migration.
DO $$ BEGIN
  CREATE TYPE "payment_provider" AS ENUM ('grow', 'cardcom', 'tranzila', 'paypal');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- A business testing in sandbox and clearing in production holds two rows,
-- which is why the environment is part of the key and not a mutable flag.
DO $$ BEGIN
  CREATE TYPE "payment_environment" AS ENUM ('sandbox', 'production');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- pending             credentials saved, never successfully verified
-- connected           the provider accepted them
-- verification_failed the provider refused them; last_verify_error says why
-- disabled            switched off by the business; credentials wiped, row kept
DO $$ BEGIN
  CREATE TYPE "payment_connection_status" AS ENUM (
    'pending', 'connected', 'verification_failed', 'disabled'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "payment_provider_connections" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,

  -- RESTRICT, not CASCADE: a connection is part of the money trail, so an
  -- entity with payment history must not be deletable out from under it.
  "business_entity_id" uuid NOT NULL
    REFERENCES "business_entities" ("id") ON DELETE RESTRICT,
  "user_id" uuid NOT NULL
    REFERENCES "users" ("id") ON DELETE CASCADE,

  "provider" "payment_provider" NOT NULL,
  "environment" "payment_environment" NOT NULL,
  "status" "payment_connection_status" NOT NULL DEFAULT 'pending',
  "label" text,

  -- The whole credential set is one encrypted JSON blob rather than
  -- column-per-field, so a provider with different fields needs no
  -- migration. NULL once the connection is disabled.
  "credentials_ciphertext" text,
  "credentials_iv" text,
  "credentials_tag" text,
  -- Masked, display-only echo, e.g. {"pageCode": "••••3421"}. Safe for the
  -- client: "which account is connected?" has to be answerable without the
  -- business re-pasting a credential to find out.
  "credentials_hint" jsonb,

  -- What the business turned on, and what the last verify said the account
  -- supports. Narrowing only — the UI may never add a method the provider
  -- did not report, or the public page offers one that fails in front of
  -- the paying client.
  "enabled_methods" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "detected_methods" jsonb NOT NULL DEFAULT '[]'::jsonb,

  -- 128 bits of randomness in the callback URL. Grow signs nothing, so this
  -- token plus the mandatory server-side re-read of the transaction is the
  -- whole authenticity story. Rotatable without touching the credentials,
  -- because the URL is what gets pasted into a third party's dashboard.
  "webhook_token" text NOT NULL,
  "webhook_last_seen_at" timestamp with time zone,
  -- Redacted sample of the most recent callback. Not a transaction record
  -- (phase 2's payment_attempts is that) — it exists so the connected card
  -- can say "last callback 11 minutes ago", which is the one thing that
  -- tells a business whether Grow actually enabled webhooks on the account.
  "webhook_last_sample" jsonb,

  "verified_at" timestamp with time zone,
  "last_verify_error" text,
  "last_verify_at" timestamp with time zone,
  "disabled_at" timestamp with time zone,

  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

-- One connection per account per environment. Also the conflict target for
-- the save path's INSERT ... ON CONFLICT DO UPDATE.
--
-- A constraint rather than a bare unique index, because the Drizzle schema
-- declares it with `unique(...)`; the two behave identically for ON CONFLICT
-- but only the constraint matches what drizzle-kit expects to find.
DO $$ BEGIN
  ALTER TABLE "payment_provider_connections"
    ADD CONSTRAINT "payment_provider_connections_entity_provider_env_unique"
    UNIQUE ("business_entity_id", "provider", "environment");
EXCEPTION
  WHEN duplicate_table THEN NULL;
  WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "payment_provider_connections_entity_idx"
  ON "payment_provider_connections" ("business_entity_id");

CREATE INDEX IF NOT EXISTS "payment_provider_connections_user_idx"
  ON "payment_provider_connections" ("user_id");
