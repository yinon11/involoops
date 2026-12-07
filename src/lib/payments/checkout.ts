import "server-only";

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  customers,
  paymentAttempts,
  paymentPages,
  paymentProviderConnections,
} from "@/db/schema";
import { credentialsFor, publicOrigin, webhookUrlFor } from "./connection";
import { effectiveStatus } from "./pages";
import { resolvePayer } from "./money";
import { canUsePayments } from "./availability";
import { getPaymentAdapter } from "./provider";
import {
  isPaymentMethodKind,
  type PaymentMethodKind,
  type PaymentProviderId,
} from "./registry";

/**
 * Start a checkout from the public pay page.
 *
 * This is the one place an unauthenticated request causes a real side effect
 * at the provider — every call creates a payment process at Grow — so it is
 * rate-limited by the caller, and everything it needs is re-read here from
 * the database rather than trusted from the form: the amount, the methods,
 * the instalments, and the payer details when a customer is bound.
 *
 * Order matters, and is the reason an abandoned payment is visible:
 *
 *   1. insert the attempt (`created`) with a snapshot of what is being asked
 *   2. ask the provider for a hosted page
 *   3. mark the attempt `redirected` and hand back the URL
 *
 * If step 2 fails the attempt is marked `failed` with the provider's reason,
 * so the seller can see that a client tried and could not get through.
 */

export type StartCheckoutError =
  | "not_found"
  | "not_payable"
  | "provider_unavailable"
  | "payer_invalid"
  | "no_https_origin"
  | "provider_refused";

export interface PayerInput {
  name?: string;
  phone?: string;
  email?: string;
}

/**
 * Grow refuses a single-word full name and anything but an Israeli mobile.
 * Checking here turns its generic refusal into a message the client can act
 * on, on our page, before they ever leave it.
 */
function normalizePayer(input: PayerInput): {
  ok: boolean;
  name: string;
  phone: string;
  email: string | null;
} {
  const name = (input.name ?? "").trim().replace(/\s+/g, " ");
  const phone = (input.phone ?? "").replace(/[\s-]/g, "");
  const email = (input.email ?? "").trim();
  const nameOk = name.split(" ").filter(Boolean).length >= 2 && name.length <= 80;
  // 05X-XXXXXXX, optionally written with the +972 / 972 prefix.
  const phoneOk = /^(?:\+?972|0)5\d{8}$/.test(phone);
  const emailOk = !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  return {
    ok: nameOk && phoneOk && emailOk,
    name,
    phone: phone.replace(/^\+?972/, "0"),
    email: email || null,
  };
}

export async function startCheckout(params: {
  slug: string;
  payer: PayerInput;
}): Promise<
  | { ok: true; redirectUrl: string }
  | { ok: false; error: StartCheckoutError; detail?: string }
> {
  const [row] = await db
    .select({
      page: paymentPages,
      connection: paymentProviderConnections,
      customerName: customers.name,
      customerPhone: customers.phone,
      customerEmail: customers.email,
    })
    .from(paymentPages)
    .innerJoin(
      paymentProviderConnections,
      eq(paymentProviderConnections.id, paymentPages.connectionId),
    )
    .leftJoin(customers, eq(customers.id, paymentPages.customerId))
    .where(eq(paymentPages.slug, params.slug))
    .limit(1);

  if (!row) return { ok: false, error: "not_found" };
  const { page, connection } = row;

  if (effectiveStatus(page) !== "active" || page.paidAttemptId) {
    return { ok: false, error: "not_payable" };
  }
  if (
    connection.status !== "connected" ||
    !(await canUsePayments(page.userId))
  ) {
    return { ok: false, error: "provider_unavailable" };
  }

  const origin = publicOrigin();
  if (!origin.startsWith("https://")) {
    return { ok: false, error: "no_https_origin" };
  }

  const adapter = await getPaymentAdapter(
    connection.provider as PaymentProviderId,
  );
  if (!adapter) return { ok: false, error: "provider_unavailable" };

  // Whose details count is decided by the same rule the public page used to
  // decide whether to show the fields at all (see `resolvePayer`).
  const payer = normalizePayer(
    resolvePayer(
      row.customerName === null
        ? null
        : {
            name: row.customerName,
            phone: row.customerPhone,
            email: row.customerEmail,
          },
      params.payer,
    ),
  );
  if (!payer.ok) return { ok: false, error: "payer_invalid" };

  // Offer what the page asks for, but never more than the connection allows.
  const connectionMethods = (connection.enabledMethods ?? []).filter(
    isPaymentMethodKind,
  );
  const pageMethods = (page.enabledMethods ?? []).filter(isPaymentMethodKind);
  const methods: PaymentMethodKind[] =
    pageMethods.length > 0
      ? pageMethods.filter((m) => connectionMethods.includes(m))
      : connectionMethods;

  const [attempt] = await db
    .insert(paymentAttempts)
    .values({
      paymentPageId: page.id,
      businessEntityId: page.businessEntityId,
      connectionId: connection.id,
      status: "created",
      expectedAmount: page.amount,
      expectedCurrency: page.currency,
      payerName: payer.name,
      payerPhone: payer.phone,
      payerEmail: payer.email,
      documentState: page.autoIssueDocument ? "pending" : "skipped",
    })
    .returning({ id: paymentAttempts.id });

  const base = `${origin}/pay/${page.slug}`;
  try {
    const session = await adapter.createCheckout({
      context: await credentialsFor(connection),
      amount: page.amount,
      currency: page.currency,
      description: page.title,
      // The attempt id rides back on the client redirect so the done page
      // can show the right attempt's state without trusting anything else.
      successUrl: `${base}/done?a=${attempt.id}`,
      cancelUrl: `${base}?cancelled=1`,
      notifyUrl: webhookUrlFor(connection),
      payer: { name: payer.name, phone: payer.phone, email: payer.email },
      methods,
      maxInstallments: page.maxInstallments,
      reference: { attemptId: attempt.id, pageId: page.id },
    });

    await db
      .update(paymentAttempts)
      .set({
        status: "redirected",
        providerProcessId: session.providerProcessId,
        providerProcessToken: session.providerProcessToken,
        checkoutExpiresAt: session.expiresAt,
        updatedAt: new Date(),
      })
      .where(eq(paymentAttempts.id, attempt.id));

    return { ok: true, redirectUrl: session.redirectUrl };
  } catch (err) {
    const detail =
      err instanceof Error ? err.message.slice(0, 300) : "Provider error";
    await db
      .update(paymentAttempts)
      .set({ status: "failed", documentError: detail, updatedAt: new Date() })
      .where(eq(paymentAttempts.id, attempt.id));
    return { ok: false, error: "provider_refused", detail };
  }
}

/**
 * What the done page may say about one attempt.
 *
 * Scoped by slug AND attempt id, both from the URL, so a guessed attempt id
 * on someone else's page reveals nothing. Returns state only — no payer data.
 */
export async function loadAttemptForDonePage(
  slug: string,
  attemptId: string,
): Promise<{
  status: string;
  documentState: string;
  paidAmount: string | null;
  payerEmailMasked: string | null;
} | null> {
  if (!/^[0-9a-f-]{36}$/i.test(attemptId)) return null;
  const [row] = await db
    .select({
      status: paymentAttempts.status,
      documentState: paymentAttempts.documentState,
      paidAmount: paymentAttempts.paidAmount,
      payerEmail: paymentAttempts.payerEmail,
    })
    .from(paymentAttempts)
    .innerJoin(paymentPages, eq(paymentPages.id, paymentAttempts.paymentPageId))
    .where(
      and(eq(paymentAttempts.id, attemptId), eq(paymentPages.slug, slug)),
    )
    .limit(1);
  if (!row) return null;
  return {
    status: row.status,
    documentState: row.documentState,
    paidAmount: row.paidAmount,
    // "h•••@example.com" — enough for the payer to recognise their own
    // address, not enough to harvest it from a forwarded link.
    payerEmailMasked: row.payerEmail
      ? row.payerEmail.replace(/^(.)[^@]*(@.*)$/, "$1•••$2")
      : null,
  };
}
