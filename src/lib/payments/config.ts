/**
 * Deployment-level settings for the payments feature.
 *
 * Kept separate from `registry.ts` (which Drizzle Kit loads) and free of
 * `server-only` so it can be read anywhere without pulling the adapters in.
 */

/**
 * The amount the "test connection" probe asks Grow for. Nobody is charged
 * unless the business chooses to open the probe link and pay it.
 */
export function paymentsTestAmount(): string {
  const raw = Number(process.env.PAYMENTS_TEST_AMOUNT ?? "1");
  return Number.isFinite(raw) && raw > 0 ? raw.toFixed(2) : "1.00";
}
