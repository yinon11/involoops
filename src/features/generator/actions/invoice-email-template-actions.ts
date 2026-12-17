"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { db } from "@/db";
import { outboundEmailTemplates } from "@/db/schema";
import { hasCap } from "@/lib/team/enforce";
import {
  isInvoiceEmailLocale,
  normalizeInvoiceEmailCopy,
  validateInvoiceEmailTemplate,
  type InvoiceEmailTemplateError,
} from "@/lib/outbound/invoice-email-template-rules";

export type InvoiceEmailTemplateActionResult =
  | { ok: true }
  | { ok: false; error: InvoiceEmailTemplateError | { code: "permission" } };

/**
 * The account whose template is being changed. A team member's session
 * carries the owner's id, so the row is the business's, not the member's;
 * the member needs `manage_outbound`, the capability that lets them send.
 */
async function requireEditor(): Promise<string | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;
  if (!(await hasCap("manage_outbound"))) return null;
  return userId;
}

/** Save the business's own invoice email text for one document language. */
export async function saveInvoiceEmailTemplate(input: {
  locale: string;
  subject: string;
  body: string;
}): Promise<InvoiceEmailTemplateActionResult> {
  const userId = await requireEditor();
  if (!userId) return { ok: false, error: { code: "permission" } };

  const locale = input?.locale;
  if (!isInvoiceEmailLocale(locale)) return { ok: false, error: { code: "locale" } };

  const copy = normalizeInvoiceEmailCopy(input.subject, input.body);
  const invalid = validateInvoiceEmailTemplate(copy, process.env.AUTH_URL);
  if (invalid) return { ok: false, error: invalid };

  await db
    .insert(outboundEmailTemplates)
    .values({ userId, locale, subject: copy.subject, body: copy.body })
    .onConflictDoUpdate({
      target: [outboundEmailTemplates.userId, outboundEmailTemplates.locale],
      set: { subject: copy.subject, body: copy.body, updatedAt: new Date() },
    });

  revalidatePath("/creator/template");
  return { ok: true };
}

/** Drop the saved text for one language, returning to the app default. */
export async function resetInvoiceEmailTemplate(
  locale: string,
): Promise<InvoiceEmailTemplateActionResult> {
  const userId = await requireEditor();
  if (!userId) return { ok: false, error: { code: "permission" } };
  if (!isInvoiceEmailLocale(locale)) return { ok: false, error: { code: "locale" } };

  await db
    .delete(outboundEmailTemplates)
    .where(
      and(
        eq(outboundEmailTemplates.userId, userId),
        eq(outboundEmailTemplates.locale, locale),
      ),
    );

  revalidatePath("/creator/template");
  return { ok: true };
}
