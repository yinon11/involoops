"use server";

import { headers } from "next/headers";
import { enforceRateLimit } from "@/lib/rate-limit";
import { startCheckout, type StartCheckoutError } from "@/lib/payments/checkout";

async function getClientIp(): Promise<string> {
  const h = await headers();
  const xff = h.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return h.get("x-real-ip")?.trim() || "unknown";
}

/**
 * The client pressing Pay on the public `/pay/[slug]` page.
 *
 * Unauthenticated by design — the payer has no account — so the slug is the
 * only thing identifying the sale. What makes this action different from the
 * other public ones is that **every call creates a real payment process at
 * the provider**, so it is braked twice:
 *
 *   - per IP, so one client cannot hammer the provider from one machine;
 *   - per slug, so a link posted somewhere public cannot be used to create
 *     unbounded payment processes from many machines.
 *
 * The amount, instalments and methods are not parameters. They are re-read
 * from the page server-side; the form only carries the payer's own details,
 * and only when no customer is bound to the link.
 */
export async function startPaymentAction(params: {
  slug: string;
  name?: string;
  phone?: string;
  email?: string;
}): Promise<
  | { ok: true; redirectUrl: string }
  | { ok: false; error: StartCheckoutError | "rate_limited" }
> {
  const slug = typeof params.slug === "string" ? params.slug : "";
  if (!/^[a-z2-9]{12}$/.test(slug)) return { ok: false, error: "not_found" };

  const ip = await getClientIp();
  const byIp = await enforceRateLimit(`pay:ip:${ip}`, 10, 10 * 60);
  if (!byIp.ok) return { ok: false, error: "rate_limited" };
  const bySlug = await enforceRateLimit(`pay:slug:${slug}`, 30, 10 * 60);
  if (!bySlug.ok) return { ok: false, error: "rate_limited" };

  const result = await startCheckout({
    slug,
    payer: { name: params.name, phone: params.phone, email: params.email },
  });
  // The provider's own refusal text stays server-side, on the attempt row,
  // where the seller can read it. The payer gets a code the page translates.
  if (!result.ok) return { ok: false, error: result.error };
  return result;
}
