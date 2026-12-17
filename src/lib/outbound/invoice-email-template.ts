import "server-only";

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { outboundEmailTemplates } from "@/db/schema";
import { dictionaries } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import {
  isInvoiceEmailLocale,
  type InvoiceEmailCopy,
  type InvoiceEmailLocale,
  type SavedInvoiceEmailTemplates,
} from "./invoice-email-template-rules";

/**
 * The business's own invoice email text (see
 * `src/db/schema/outbound-email-templates.ts`). `userId` is always the
 * account owner's id — the same id invoices and customers are scoped by.
 */
export async function getSavedInvoiceEmailTemplates(
  userId: string,
): Promise<SavedInvoiceEmailTemplates> {
  const rows = await db
    .select({
      locale: outboundEmailTemplates.locale,
      subject: outboundEmailTemplates.subject,
      body: outboundEmailTemplates.body,
    })
    .from(outboundEmailTemplates)
    .where(eq(outboundEmailTemplates.userId, userId));
  const out: SavedInvoiceEmailTemplates = {};
  for (const row of rows) {
    if (isInvoiceEmailLocale(row.locale)) {
      out[row.locale] = { subject: row.subject, body: row.body };
    }
  }
  return out;
}

/**
 * Subject and body for a send nobody edits by hand (auto-send after issue,
 * the document emailed after a payment): the saved template for the
 * document's language, or the app default when there is none.
 */
export async function resolveInvoiceEmailCopy(
  userId: string,
  locale: InvoiceEmailLocale,
  vars: { number: string; business: string; customer: string },
): Promise<InvoiceEmailCopy> {
  const [saved] = await db
    .select({
      subject: outboundEmailTemplates.subject,
      body: outboundEmailTemplates.body,
    })
    .from(outboundEmailTemplates)
    .where(
      and(
        eq(outboundEmailTemplates.userId, userId),
        eq(outboundEmailTemplates.locale, locale),
      ),
    )
    .limit(1);
  const template = saved ?? {
    subject: dictionaries[locale].outbound.sendModal.defaultSubject,
    body: dictionaries[locale].outbound.sendModal.defaultBody,
  };
  return {
    subject: format(template.subject, vars),
    body: format(template.body, vars),
  };
}
