-- When the home "Get started" card stopped showing for this account: the
-- owner hid it, or every setup step was found done. NULL means still showing.
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "get_started_hidden_at" timestamp;
