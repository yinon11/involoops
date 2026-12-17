/**
 * Rules for a business's own invoice email text. Pure — imported by the
 * settings card (client) and by the save action and resolver (server).
 */
import { findOutsideLink } from "../email/send-limits";

export const INVOICE_EMAIL_LOCALES = ["he", "en"] as const;
export type InvoiceEmailLocale = (typeof INVOICE_EMAIL_LOCALES)[number];

/** The only `{placeholders}` a template may use. */
export const INVOICE_EMAIL_PLACEHOLDERS = ["number", "business", "customer"] as const;

export const INVOICE_EMAIL_SUBJECT_MAX = 200;
export const INVOICE_EMAIL_BODY_MAX = 2000;

export type InvoiceEmailCopy = { subject: string; body: string };
export type SavedInvoiceEmailTemplates = Partial<
  Record<InvoiceEmailLocale, InvoiceEmailCopy>
>;

export type InvoiceEmailTemplateError =
  | { code: "locale" }
  | { code: "subject_required" }
  | { code: "body_required" }
  | { code: "subject_too_long" }
  | { code: "body_too_long" }
  | { code: "unknown_placeholder"; detail: string }
  | { code: "outside_link"; detail: string };

export function isInvoiceEmailLocale(value: unknown): value is InvoiceEmailLocale {
  return value === "he" || value === "en";
}

/** The document language a template is looked up by; anything but "en" is Hebrew. */
export function invoiceEmailLocaleFor(language: string | null | undefined): InvoiceEmailLocale {
  return language === "en" ? "en" : "he";
}

/** Trim, and keep the subject on one line (it becomes a mail header). */
export function normalizeInvoiceEmailCopy(subject: unknown, body: unknown): InvoiceEmailCopy {
  return {
    subject: (typeof subject === "string" ? subject : "").replace(/\s+/g, " ").trim(),
    body: (typeof body === "string" ? body : "").replace(/\r\n?/g, "\n").trim(),
  };
}

/**
 * Whether a template may be saved. Auto-send mails this text with nobody
 * reading it first, so an outside link is refused here and again by
 * `guardUserEmailSend` on the rendered text at send time.
 */
export function validateInvoiceEmailTemplate(
  copy: InvoiceEmailCopy,
  appUrl?: string | null,
): InvoiceEmailTemplateError | null {
  if (!copy.subject) return { code: "subject_required" };
  if (!copy.body) return { code: "body_required" };
  if (copy.subject.length > INVOICE_EMAIL_SUBJECT_MAX) return { code: "subject_too_long" };
  if (copy.body.length > INVOICE_EMAIL_BODY_MAX) return { code: "body_too_long" };

  const allowed = new Set<string>(INVOICE_EMAIL_PLACEHOLDERS);
  for (const match of `${copy.subject}\n${copy.body}`.matchAll(/\{(\w+)\}/g)) {
    if (!allowed.has(match[1])) return { code: "unknown_placeholder", detail: match[0] };
  }

  const link = findOutsideLink(`${copy.subject}\n${copy.body}`, appUrl);
  if (link) return { code: "outside_link", detail: link.slice(0, 80) };
  return null;
}
