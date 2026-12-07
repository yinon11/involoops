/**
 * Pure money arithmetic for payment pages.
 *
 * Its own module, free of `server-only`, because the link builder shows the
 * net/VAT split live as the seller types, and the server uses the same
 * functions at checkout and issuance. One implementation means the number the
 * seller saw in the builder is the number that ends up on the invoice.
 */

/**
 * Split a VAT-inclusive gross into net + VAT, in integer cents.
 *
 * Israeli sellers price in gross — Sasha types 1,180 and means "the client
 * pays 1,180". The invoice needs net and VAT. Working in cents keeps the two
 * summing exactly to the gross, which `validatePayments()` will insist on at
 * issuance anyway: the VAT is the remainder, so rounding can never leave an
 * agora unaccounted for.
 */
export function splitVatInclusive(
  gross: string | number,
  vatRate: string | number,
): { net: string; vat: string; gross: string } {
  const grossCents = Math.round(Number(gross) * 100);
  const rate = Number(vatRate);
  if (!Number.isFinite(grossCents) || !Number.isFinite(rate) || rate < 0) {
    throw new Error(`splitVatInclusive: bad input ${gross} @ ${vatRate}%`);
  }
  const netCents = Math.round((grossCents * 100) / (100 + rate));
  const vatCents = grossCents - netCents;
  const fmt = (c: number) => (c / 100).toFixed(2);
  return { net: fmt(netCents), vat: fmt(vatCents), gross: fmt(grossCents) };
}

/**
 * What one instalment comes to, for display only.
 *
 * The provider owns the real schedule (which payment absorbs the odd agora is
 * its call), so this is shown as an approximation — "≈ ₪393.33" — and never
 * persisted or used to compare anything.
 */
export function approxInstallment(gross: string, count: number): string {
  if (!Number.isInteger(count) || count < 1) return gross;
  return (Math.round((Number(gross) * 100) / count) / 100).toFixed(2);
}

/**
 * Whether a bound customer's saved details can stand in for the payer.
 *
 * Grow demands a two-word full name and a phone number. A customer missing
 * either cannot pre-fill the provider's form, so the public page must ask the
 * client instead — and checkout must then use what the client typed.
 *
 * Both sides call this one function. When they disagreed, a customer saved
 * with a single-word name got the name field shown on the page, while
 * checkout silently swapped the typed name back for the saved one: every
 * attempt failed validation, and the client could never pay.
 */
export function canPrefillPayer(
  name: string | null | undefined,
  phone: string | null | undefined,
): boolean {
  return Boolean(name?.trim().includes(" ") && phone?.trim());
}

/**
 * Pick the payer details checkout sends to the provider.
 *
 * All-or-nothing on name and phone: either the customer's record satisfies the
 * provider and is used whole (the page rendered no fields, so typed values are
 * not ours), or the client's own input is used whole. Mixing them is how a
 * stale saved name overrode a correct typed one. Email is the exception — it
 * is optional to the provider, so a blank on one side falls back to the other.
 */
export function resolvePayer(
  customer: { name: string | null; phone: string | null; email: string | null } | null,
  typed: { name?: string; phone?: string; email?: string },
): { name?: string; phone?: string; email?: string } {
  if (customer && canPrefillPayer(customer.name, customer.phone)) {
    return {
      name: customer.name ?? undefined,
      phone: customer.phone ?? undefined,
      email: customer.email || typed.email || undefined,
    };
  }
  return {
    name: typed.name,
    phone: typed.phone,
    email: typed.email || customer?.email || undefined,
  };
}

