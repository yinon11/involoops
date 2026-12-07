-- Table behind reportError() and the daily error-digest cron
-- (src/db/schema/error-events.ts). The schema existed but no migration ever
-- created it, so every reported error failed to insert and no alert or
-- digest email was sent.
CREATE TABLE IF NOT EXISTS "error_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"fingerprint" text NOT NULL,
	"message" text NOT NULL,
	"stack" text,
	"context" jsonb,
	"policy" text NOT NULL,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "error_events_pending_idx" ON "error_events" USING btree ("sent_at","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "error_events_fingerprint_idx" ON "error_events" USING btree ("fingerprint","created_at");
