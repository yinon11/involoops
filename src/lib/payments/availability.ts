import "server-only";
import { isUserAdmin } from "@/lib/is-user-admin";

/**
 * Release switch for payments (clearing connections + payment links).
 *
 * A release flag, so it is `process.env` and not a `FEATURES` entry (see
 * `src/lib/features/registry.ts`). Off unless `PAYMENTS_ENABLED=1`: until
 * then every user sees "coming soon", and only platform admins can connect a
 * provider, make links, and have those links take money — so the flow can be
 * tested on production without anyone else reaching it.
 *
 * Webhooks and the reconcile cron are deliberately NOT gated: a payment that
 * was already started must still land and issue its document.
 */
export function paymentsReleased(): boolean {
  return process.env.PAYMENTS_ENABLED === "1";
}

/** Whether this user (a seller, never the payer) may use payments. */
export async function canUsePayments(userId: string): Promise<boolean> {
  return paymentsReleased() || (await isUserAdmin(userId));
}
