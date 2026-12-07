-- How each outgoing document was created: channel (web, mobile_app, api,
-- mcp, help_agent, payment_link) and the device / OS / browser of the
-- request. Admin analytics only. Older rows stay NULL; payment-link
-- documents are backfilled because the link row says so.
ALTER TABLE "outbound_invoices" ADD COLUMN IF NOT EXISTS "created_via" varchar(16);--> statement-breakpoint
ALTER TABLE "outbound_invoices" ADD COLUMN IF NOT EXISTS "created_device" varchar(16);--> statement-breakpoint
ALTER TABLE "outbound_invoices" ADD COLUMN IF NOT EXISTS "created_os" varchar(32);--> statement-breakpoint
ALTER TABLE "outbound_invoices" ADD COLUMN IF NOT EXISTS "created_browser" varchar(32);--> statement-breakpoint
ALTER TABLE "outbound_invoices" ADD COLUMN IF NOT EXISTS "created_client" varchar(64);--> statement-breakpoint
UPDATE "outbound_invoices" o SET "created_via" = 'payment_link'
  FROM "payment_attempts" a
 WHERE a."outbound_invoice_id" = o."id" AND o."created_via" IS NULL;
