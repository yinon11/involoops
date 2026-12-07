-- Payment → document issuance (payments, phase 3).
--
-- A settled payment now produces its tax document on its own: a חשבונית מס
-- קבלה (or a קבלה for an Osek Patur), issued in the business's name and
-- emailed to the payer. See `src/lib/outbound/payment-link-issuance.ts`.

-- A lease, not a lock. Issuance is started from two places — the webhook's
-- after() hook the moment a payment settles, and the reconcile cron as the
-- safety net — and the two must never both issue a document for the same
-- payment. Whoever moves this column off NULL (or past an expired lease)
-- with a conditional UPDATE owns the attempt; the other walks away.
-- A lease rather than a row lock because issuing spans several transactions
-- (create, allocate, sign, archive, email) that no single lock can cover.
ALTER TABLE "payment_attempts"
  ADD COLUMN IF NOT EXISTS "document_claimed_at" timestamp with time zone;

-- When the cron may try a failed issuance again. Backoff, so a broken
-- connection to the Tax Authority is not hammered every minute.
ALTER TABLE "payment_attempts"
  ADD COLUMN IF NOT EXISTS "document_next_retry_at" timestamp with time zone;

-- The customer the document was issued to. Resolved once — from the link's
-- bound customer, or found/created from the payer's details — and stored, so
-- a retry after a crash reuses it instead of creating a duplicate customer.
ALTER TABLE "payment_attempts"
  ADD COLUMN IF NOT EXISTS "customer_id" uuid
    REFERENCES "customers" ("id") ON DELETE SET NULL;

-- Why a document is blocked, failed, or issued-but-not-delivered, as a code.
-- `document_error` keeps the operation's own message for logs; the seller's
-- page renders this code in the seller's language. Issuance often runs from
-- the cron, where there is no seller locale to write a sentence in.
ALTER TABLE "payment_attempts"
  ADD COLUMN IF NOT EXISTS "document_error_code" text;

-- What the cron sweeps: owed documents, by state and retry time.
CREATE INDEX IF NOT EXISTS "payment_attempts_document_due_idx"
  ON "payment_attempts" ("document_state", "document_next_retry_at")
  WHERE "status" = 'paid';

-- The tamper-evident record that a payment caused a document: appended to
-- the issued document's hash chain, naming the provider transaction and the
-- payment link. Same approach as 0040/0044: ADD VALUE IF NOT EXISTS.
ALTER TYPE "audit_event_type" ADD VALUE IF NOT EXISTS 'PAYMENT_LINK_DOCUMENT_ISSUED';
