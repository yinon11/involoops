-- How an invoice reached the account.
--
-- The phone app was guessing this from the stored file name ("looks like
-- our own camera upload, so it was scanned; anything else came from
-- email"), which is wrong for any user who forwards a photo or uploads a
-- file their vendor named sensibly. Record it at intake instead.
--
-- Values: mobile | web | email | api | issued. NULL means unknown — the
-- column is deliberately nullable rather than defaulted, because a default
-- would assert something about historical rows that we cannot know.

ALTER TABLE "invoices"
  ADD COLUMN IF NOT EXISTS "source" text;

-- Backfill from the three places that can prove where a row came from.
-- Everything else stays NULL: the API reports those as "unknown" rather
-- than guessing, since the guess is exactly what this column replaces.

-- 1. Gmail intake. `inbound_email_log.invoice_ids` is the array of rows one
--    accepted message produced (several, for a ZIP or multi-attachment mail).
UPDATE "invoices" AS i
SET "source" = 'email'
WHERE i."source" IS NULL
  AND EXISTS (
    SELECT 1
    FROM "inbound_email_log" AS l
    WHERE i."id" = ANY (l."invoice_ids")
  );

-- 2. The public API's async upload queue. A device session (the phone app)
--    cannot be stored in `api_key_id` — that column references `api_keys` —
--    so a NULL there on a finished job means the upload was authenticated
--    with a phone access token.
UPDATE "invoices" AS i
SET "source" = CASE WHEN j."api_key_id" IS NULL THEN 'mobile' ELSE 'api' END
FROM "upload_jobs" AS j
WHERE j."invoice_id" = i."id"
  AND i."source" IS NULL;

-- 3. Income mirrors of documents this business issued itself.
UPDATE "invoices"
SET "source" = 'issued'
WHERE "source" IS NULL
  AND "outbound_invoice_id" IS NOT NULL;

-- Listing by source ("show me what came in by email this month") is a
-- per-user query, so index it with the tenant key in front.
CREATE INDEX IF NOT EXISTS "invoices_user_id_source_idx"
  ON "invoices" ("user_id", "source");
