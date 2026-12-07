import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { paymentAttempts, paymentPages } from "@/db/schema";
import type { PaymentProviderConnectionRow } from "@/db/schema/payment-provider-connections";
import type { PaymentAttemptStatus } from "@/db/schema/payment-pages";
import { compareMoney } from "@/lib/money";
import { credentialsFor } from "./connection";
import type {
  ConfirmedPayment,
  NormalizedPaymentEvent,
  PaymentProviderAdapter,
} from "./provider";

/**
 * Turn an authenticated callback into a settled attempt.
 *
 * **Nothing in the callback body is trusted for money.** The provider signs
 * nothing, so the amount, currency and status in the body are inputs an
 * attacker who learned the URL could choose. They are used for exactly two
 * things: finding which attempt the callback is about, and as the id to ask
 * the provider about. The amount that settles the attempt — and, in phase 3,
 * the amount printed on the tax document — is the one `fetchTransaction()`
 * reads back from the provider itself.
 *
 * Outcomes, each written once:
 *
 *   paid             re-read amount equals the snapshot — and, on a one-time
 *                    page, this attempt won the update that consumes it. On a
 *                    reusable page every confirmed payment is simply paid:
 *                    many payments is the point, not a double charge
 *   superseded       one-time only: re-read fine, but the page was already
 *                    consumed by a different attempt — the client paid twice
 *   amount_mismatch  the provider confirmed a different amount than the page
 *                    asked for
 *
 * The last two never produce a document. They are money with no clean answer,
 * and the seller has to look.
 */

export type SettleOutcome =
  | { kind: "no_attempt" }
  | { kind: "already_settled"; attemptId: string }
  | { kind: "settled"; attemptId: string; status: PaymentAttemptStatus }
  | { kind: "unconfirmed"; attemptId: string; reason: string };

export async function settleFromCallback(params: {
  connection: PaymentProviderConnectionRow;
  adapter: PaymentProviderAdapter;
  event: NormalizedPaymentEvent;
}): Promise<SettleOutcome> {
  const { connection, adapter, event } = params;

  // ── 1. Which attempt is this about? ──────────────────────────────────────
  // Our own id, echoed back in the provider's custom field, scoped to this
  // connection. A forged body naming another connection's attempt resolves to
  // nothing, because the connection came from the authenticated URL.
  const attemptId = event.ourReference.attemptId;
  if (!attemptId || !/^[0-9a-f-]{36}$/i.test(attemptId)) {
    // No attempt: the connection's own verification probe, or a payment made
    // on a Grow page we did not create. The heartbeat has already been
    // recorded by the route; there is nothing to settle.
    return { kind: "no_attempt" };
  }

  const [attempt] = await db
    .select()
    .from(paymentAttempts)
    .where(
      and(
        eq(paymentAttempts.id, attemptId),
        eq(paymentAttempts.connectionId, connection.id),
      ),
    )
    .limit(1);
  if (!attempt) return { kind: "no_attempt" };

  // ── 2. Idempotency: Grow resends up to five more times ───────────────────
  const terminal: PaymentAttemptStatus[] = [
    "paid",
    "superseded",
    "amount_mismatch",
  ];
  if (terminal.includes(attempt.status)) {
    return { kind: "already_settled", attemptId: attempt.id };
  }

  if (!event.externalTransactionId) {
    return {
      kind: "unconfirmed",
      attemptId: attempt.id,
      reason: "callback carried no transaction id",
    };
  }

  // ── 3. Ask the provider what actually happened ───────────────────────────
  let confirmed: ConfirmedPayment;
  try {
    confirmed = await adapter.fetchTransaction(await credentialsFor(connection), {
      externalTransactionId: event.externalTransactionId,
      providerProcessId: attempt.providerProcessId,
    });
  } catch (err) {
    // Not settled, and not failed either: we could not reach the truth. Leave
    // the attempt as it is so the next retry (or the reconcile sweep) can try
    // again, and record why for the seller.
    const reason = err instanceof Error ? err.message : "fetchTransaction failed";
    await db
      .update(paymentAttempts)
      .set({ documentError: reason.slice(0, 500), updatedAt: new Date() })
      .where(eq(paymentAttempts.id, attempt.id));
    return { kind: "unconfirmed", attemptId: attempt.id, reason };
  }

  // ── 4. Does the money match what the page asked for? ─────────────────────
  // Against the snapshot taken at checkout, not the live page: a seller
  // editing the price mid-checkout must not change what the client agreed to.
  const amountMatches =
    compareMoney(confirmed.amount, attempt.expectedAmount) === 0 &&
    confirmed.currency.toUpperCase() === attempt.expectedCurrency.toUpperCase();

  const now = new Date();
  const confirmedColumns = {
    externalTransactionId: confirmed.externalTransactionId,
    providerReference: confirmed.reference,
    paidAmount: confirmed.amount,
    paidCurrency: confirmed.currency.toUpperCase(),
    paidAt: confirmed.paidAt,
    methodKind: confirmed.methodKind,
    // Defence in depth on top of the adapter: keep at most four digits, so a
    // provider that ever sent more could not land a card number in our table.
    cardSuffix: confirmed.cardSuffix?.replace(/\D/g, "").slice(-4) || null,
    cardBrand: confirmed.cardBrand,
    installments: confirmed.installments,
    // The provider's view of the payer, where it has one, is what the receipt
    // should name — it is who actually paid.
    payerName: confirmed.payer.name ?? attempt.payerName,
    payerPhone: confirmed.payer.phone ?? attempt.payerPhone,
    payerEmail: confirmed.payer.email ?? attempt.payerEmail,
    rawCallback: event.redactedBody,
    updatedAt: now,
  };

  if (!amountMatches) {
    await db
      .update(paymentAttempts)
      .set({
        ...confirmedColumns,
        status: "amount_mismatch",
        documentState: "blocked",
        documentError: `Provider confirmed ${confirmed.amount} ${confirmed.currency}; the page asked for ${attempt.expectedAmount} ${attempt.expectedCurrency}.`,
      })
      .where(eq(paymentAttempts.id, attempt.id));
    return { kind: "settled", attemptId: attempt.id, status: "amount_mismatch" };
  }

  // ── 5. Consume the one-time page, or learn that someone else already did ──
  // The conditional update is the whole race guard: exactly one attempt can
  // move `paid_attempt_id` off NULL, whatever order callbacks arrive in.
  //
  // A reusable page is never consumed, and must not be: the database refuses
  // a reusable page with a `paid_attempt_id` (payment_pages_reusable_is_unbound),
  // so attempting it would throw on every payment after the first.
  let won = true;
  const pageKind = attempt.paymentPageId
    ? (
        await db
          .select({ kind: paymentPages.kind })
          .from(paymentPages)
          .where(eq(paymentPages.id, attempt.paymentPageId))
          .limit(1)
      )[0]?.kind
    : undefined;
  if (attempt.paymentPageId && pageKind === "one_time") {
    const consumed = await db
      .update(paymentPages)
      .set({
        status: "paid",
        paidAt: confirmed.paidAt,
        paidAttemptId: attempt.id,
        updatedAt: now,
      })
      .where(
        and(
          eq(paymentPages.id, attempt.paymentPageId),
          isNull(paymentPages.paidAttemptId),
        ),
      )
      .returning({ id: paymentPages.id });
    won = consumed.length > 0;
  }

  const status: PaymentAttemptStatus = won ? "paid" : "superseded";
  await db
    .update(paymentAttempts)
    .set({
      ...confirmedColumns,
      status,
      // A superseded payment is real money for a sale already paid for. It
      // must not issue a second document; it needs a refund, by a human.
      ...(won
        ? {}
        : {
            documentState: "blocked" as const,
            documentError:
              "This page had already been paid by another checkout. The client was charged twice — refund one of the two.",
          }),
    })
    .where(eq(paymentAttempts.id, attempt.id));

  return { kind: "settled", attemptId: attempt.id, status };
}

/** Record that the provider was told we received its callback. */
export async function markAcknowledged(attemptId: string): Promise<void> {
  await db
    .update(paymentAttempts)
    .set({ acknowledgedAt: new Date(), updatedAt: new Date() })
    .where(eq(paymentAttempts.id, attemptId));
}
