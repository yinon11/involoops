-- Accounts left out of admin usage stats: our own and test accounts. Only
-- the admin analytics read it; it changes nothing the account can do.
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "exclude_from_stats" boolean DEFAULT false NOT NULL;
