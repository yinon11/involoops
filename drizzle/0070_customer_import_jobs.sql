-- Bulk customer import from CSV / XLSX. See
-- src/db/schema/customer-import-jobs.ts for the state machine and
-- src/lib/customers/import/job.ts for the worker.
--
-- No change to the customers table: the import writes through the same
-- service as the API and the in-app form.
CREATE TABLE IF NOT EXISTS "customer_import_jobs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
  "status" varchar(16) DEFAULT 'draft' NOT NULL,
  "file_key" text,
  "file_name" varchar(512) NOT NULL,
  "file_kind" varchar(8) NOT NULL,
  "size_bytes" integer NOT NULL,
  "sheet_name" varchar(255),
  "has_header" boolean DEFAULT true NOT NULL,
  "mapping" jsonb,
  "duplicate_mode" varchar(8) DEFAULT 'skip' NOT NULL,
  "locale" varchar(8) DEFAULT 'he' NOT NULL,
  "total_rows" integer DEFAULT 0 NOT NULL,
  "processed_rows" integer DEFAULT 0 NOT NULL,
  "created_count" integer DEFAULT 0 NOT NULL,
  "updated_count" integer DEFAULT 0 NOT NULL,
  "skipped_count" integer DEFAULT 0 NOT NULL,
  "failed_count" integer DEFAULT 0 NOT NULL,
  "failed_rows" jsonb,
  "failed_rows_key" text,
  "error_code" varchar(64),
  "locked_until" timestamp with time zone,
  "attempts" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "started_at" timestamp with time zone,
  "finished_at" timestamp with time zone
);

CREATE INDEX IF NOT EXISTS "customer_import_jobs_user_idx"
  ON "customer_import_jobs" ("user_id", "created_at");

-- What the cron sweeps: jobs owed a worker, and old jobs to purge.
CREATE INDEX IF NOT EXISTS "customer_import_jobs_status_idx"
  ON "customer_import_jobs" ("status", "locked_until");
