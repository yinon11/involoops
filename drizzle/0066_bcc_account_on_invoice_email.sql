-- BCC the account owner on invoice emails sent to customers.
--
-- Off by default. When on, sendOutboundInvoiceByEmailOp adds the owner's
-- login address as a hidden recipient of the same message, PDF included.
ALTER TABLE "business_entities"
  ADD COLUMN IF NOT EXISTS "bcc_account_on_invoice_email" boolean NOT NULL DEFAULT false;
