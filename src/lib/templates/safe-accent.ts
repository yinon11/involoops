/**
 * Accent colours are interpolated into HTML `style` attributes by the PDF
 * renderer — 19 places in `render-invoice-html.ts` — while everything else on
 * those documents goes through `esc()`.
 *
 * That makes the accent the one value on a rendered document that can close
 * its own attribute and add another. It is a stored value the account owner
 * sets for their own documents, so there is no cross-tenant path and this is
 * not a vulnerability. It still matters for two reasons: `invoice_templates`
 * never validated the column on the write path, and Puppeteer executes
 * scripts before it prints, so injected markup would run server-side during
 * PDF generation rather than merely producing broken CSS.
 *
 * Coercing at the point of use rather than only at the boundary means every
 * caller is covered, including ones written later and ones reading rows that
 * predate validation.
 */

/** Six-digit hex, the only form anything in this app stores or offers. */
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export const DEFAULT_ACCENT_FALLBACK = "#6366f1";

/**
 * `value` if it is a hex colour, otherwise `fallback`.
 *
 * Deliberately a whitelist rather than an escape: a colour has exactly one
 * safe shape here, and anything else is either a typo or an attempt, neither
 * of which should reach a `style` attribute. Returning the fallback keeps a
 * malformed row rendering a readable document instead of failing the print.
 */
export function safeAccentColor(
  value: string | null | undefined,
  fallback: string = DEFAULT_ACCENT_FALLBACK,
): string {
  if (typeof value === "string" && HEX_COLOR.test(value.trim())) {
    return value.trim();
  }
  return HEX_COLOR.test(fallback) ? fallback : DEFAULT_ACCENT_FALLBACK;
}
