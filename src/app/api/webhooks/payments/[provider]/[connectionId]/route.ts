import { NextResponse, after } from "next/server";
import {
  credentialsFor,
  loadConnectionForCallback,
  recordWebhookSample,
} from "@/lib/payments/connection";
import { getPaymentAdapter } from "@/lib/payments/provider";
import { isPaymentProviderId } from "@/lib/payments/registry";
import { clientIpFromRequest, enforceRateLimit } from "@/lib/rate-limit";
import { reportError } from "@/lib/error-reporter";
import { markAcknowledged, settleFromCallback } from "@/lib/payments/settle";
import { issueDocumentForAttempt } from "@/lib/outbound/payment-link-issuance";

/**
 * Server-to-server payment callback (`notifyUrl`).
 *
 * **What it does.** Authenticates the callback, records the heartbeat so the
 * connect page can say "last callback 11 minutes ago", settles the payment
 * attempt the callback is about (`settleFromCallback`), and acknowledges it so
 * the provider stops resending. A payment that settles as `paid` then has its
 * document issued — after the response, via `after()`, never inside it (see
 * property 2). If this process dies before that runs, the reconcile cron
 * picks the payment up: it is still `document_state = 'pending'`.
 *
 * Three properties matter more than anything else here, and they are the
 * reason this file exists before the feature it serves:
 *
 * 1. **The body is untrusted input.** Grow signs nothing
 *    (`capabilities.webhookSignature === "none"`), so every field in it is
 *    attacker-controlled. The unguessable per-connection token in the URL
 *    is authentication; it is *not* integrity. No amount from this body may
 *    ever cause a tax document — settlement re-reads the transaction from
 *    the provider with `fetchTransaction()` and compares it against the
 *    attempt's snapshot, and only that confirmed amount is stored. Phase 3
 *    must issue from the stored row, never from a body.
 *
 * 2. **Answer fast, and answer 200 for anything we have recorded.** Grow
 *    resends up to five more times when it does not get an acknowledgement.
 *    A slow handler turns one payment into six callbacks.
 *
 * 3. **A failure on our side is not the payer's problem.** The money is
 *    already taken. We log loudly and still return 200 for a callback we
 *    could authenticate, because a 500 only buys four more copies of the
 *    same request.
 */

// Node runtime: credential decryption uses node:crypto, and the adapter
// posts multipart/form-data to the provider.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Parse a callback body.
 *
 * Grow sends `application/x-www-form-urlencoded` (and sometimes
 * `multipart/form-data`) — not JSON, whatever a naive integration assumes.
 * JSON is accepted too so that a provider added later, or a provider that
 * changes, does not need a new route.
 */
async function readBody(req: Request): Promise<Record<string, string>> {
  const contentType = req.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "string" || typeof v === "number") out[k] = String(v);
    }
    return out;
  }

  const form = await req.formData();
  const out: Record<string, string> = {};
  for (const [k, v] of form.entries()) {
    if (typeof v === "string") out[k] = v;
  }
  return out;
}

export async function POST(
  req: Request,
  ctx: { params: Promise<{ provider: string; connectionId: string }> },
) {
  const { provider, connectionId } = await ctx.params;

  if (!isPaymentProviderId(provider)) {
    return NextResponse.json({ ok: false }, { status: 404 });
  }

  // Per-IP brake on an unauthenticated endpoint. Generous enough that a
  // provider retrying a burst of real payments is never throttled, tight
  // enough that guessing tokens is not free.
  const ip = clientIpFromRequest(req);
  const limit = await enforceRateLimit(`payments:webhook:${ip}`, 60, 60);
  if (!limit.ok) {
    return NextResponse.json(
      { ok: false },
      { status: 429, headers: { "retry-after": String(limit.retryAfter) } },
    );
  }

  const token = new URL(req.url).searchParams.get("t");
  const connection = await loadConnectionForCallback({
    provider,
    connectionId,
    token,
  });

  // Same answer for an unknown id, a wrong token, a provider mismatch and a
  // disabled connection: a 404 that distinguishes them is an oracle.
  if (!connection) {
    return NextResponse.json({ ok: false }, { status: 404 });
  }

  const adapter = await getPaymentAdapter(provider);
  if (!adapter) {
    return NextResponse.json({ ok: false }, { status: 404 });
  }

  let body: Record<string, string>;
  try {
    body = await readBody(req);
  } catch {
    // Unparseable body on an authenticated URL. 400, not 200: there is
    // nothing recorded, so a retry with a readable body is welcome.
    return NextResponse.json({ ok: false, error: "bad_body" }, { status: 400 });
  }

  const event = await adapter.parseCallback(body);

  // Record the heartbeat before anything that can fail. The connect page's
  // "last callback received" is diagnostic UI: it has to reflect that a
  // callback arrived even when everything after this line goes wrong.
  try {
    await recordWebhookSample(connection.id, {
      receivedAt: new Date().toISOString(),
      externalTransactionId: event.externalTransactionId,
      amount: event.claimedAmount,
      currency: event.claimedCurrency,
      acknowledged: false,
    });
  } catch (err) {
    await reportError("payment_webhook_failure", err, {
      context: {
        route: "payments-webhook",
        stage: "record-sample",
        provider,
        connectionId: connection.id,
      },
    });
  }

  // Settle the attempt. Wrapped, because the payment already happened: a bug
  // here must not turn into a 500, and a failure is reported, not swallowed.
  let outcome: Awaited<ReturnType<typeof settleFromCallback>> = {
    kind: "no_attempt",
  };
  try {
    outcome = await settleFromCallback({ connection, adapter, event });
  } catch (err) {
    await reportError("payment_webhook_failure", err, {
      context: {
        route: "payments-webhook",
        stage: "settle",
        provider,
        connectionId: connection.id,
        attemptId: event.ourReference.attemptId,
      },
    });
    outcome = {
      kind: "unconfirmed",
      attemptId: event.ourReference.attemptId ?? "",
      reason: "settlement threw",
    };
  }

  // Acknowledge, where the provider expects it. Grow's `approveTransaction`
  // is a receipt-of-callback, not an approval — it changes nothing about the
  // payment — but without it the same callback arrives five more times.
  //
  // Withheld when settlement could not confirm the payment. Grow's resend is
  // triggered by the missing acknowledgement, so declining to acknowledge is
  // how a transient failure on our side (Grow's read API down, a DB blip)
  // earns a real retry instead of a payment we never settle. Still 200: the
  // request itself was fine.
  //
  // Issuance hands off from the persisted attempt row, after the response —
  // see below. The order stays "persist → acknowledge → return".
  let acknowledged = false;
  const mayAcknowledge = outcome.kind !== "unconfirmed";
  if (mayAcknowledge && adapter.acknowledge && event.externalTransactionId) {
    try {
      await adapter.acknowledge(await credentialsFor(connection), {
        externalTransactionId: event.externalTransactionId,
      });
      acknowledged = true;
      if (outcome.kind === "settled" || outcome.kind === "already_settled") {
        await markAcknowledged(outcome.attemptId);
      }
      await recordWebhookSample(connection.id, {
        receivedAt: new Date().toISOString(),
        externalTransactionId: event.externalTransactionId,
        amount: event.claimedAmount,
        currency: event.claimedCurrency,
        acknowledged: true,
      });
    } catch (err) {
      // Not fatal: the provider will resend, and the next attempt may
      // acknowledge successfully. Worth reporting, because a connection
      // that never acknowledges will drown in retries.
      await reportError("payment_webhook_failure", err, {
        context: {
          route: "payments-webhook",
          stage: "acknowledge",
          provider,
          connectionId: connection.id,
        },
      });
    }
  }

  // Issue the document once the response is on its way. Issuing means a
  // SHAAM round trip and PDF rendering — seconds Grow should not wait for,
  // or it starts resending. Only a payment that settled as `paid` here; the
  // issuance itself re-checks eligibility under a lease, so a duplicate
  // callback, or the cron arriving at the same moment, cannot issue twice.
  if (outcome.kind === "settled" && outcome.status === "paid") {
    const attemptId = outcome.attemptId;
    after(async () => {
      try {
        await issueDocumentForAttempt(attemptId);
      } catch (err) {
        // Nothing is lost: the attempt is still owed, and the cron retries.
        await reportError("payment_webhook_failure", err, {
          context: { route: "payments-webhook", stage: "issue", attemptId },
        });
      }
    });
  }

  // Deliberately minimal: the provider reads nothing from this body, and the
  // settlement outcome would only help someone probing with a leaked URL.
  return NextResponse.json({ ok: true, acknowledged });
}

/**
 * Some providers probe a configured callback URL with a GET before they will
 * save it. Answer without revealing whether the token was right — the probe
 * only needs to know the endpoint is alive.
 */
export async function GET() {
  return NextResponse.json({ ok: true });
}
