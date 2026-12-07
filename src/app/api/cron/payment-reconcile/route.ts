import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import {
  attemptsDueForIssuance,
  expireAbandonedCheckouts,
  issueDocumentForAttempt,
} from "@/lib/outbound/payment-link-issuance";
import { reportError } from "@/lib/error-reporter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/cron/payment-reconcile
 *
 * The safety net under payment → document issuance. The webhook issues each
 * document from `after()` the moment a payment settles; this catches what
 * that misses:
 *
 *   - a payment still `pending` because the process died before `after()`
 *     ran (a deploy mid-request, an OOM kill);
 *   - a `failed` issuance whose backoff has elapsed;
 *   - checkouts the client abandoned, marked `expired` so the seller's
 *     activity list stops calling them in progress.
 *
 * Safe to overlap with the webhook: issuance takes a lease per payment, so
 * the two can never issue the same document. Runs every five minutes from
 * `docker/cron/crontab`.
 *
 * Auth: Bearer CRON_SECRET (constant-time compared). Matches the other
 * /api/cron/* routes.
 */
function verifyCronSecret(authHeader: string | null): boolean {
  const expected = process.env.CRON_SECRET;
  if (!expected) return false;
  if (!authHeader?.startsWith("Bearer ")) return false;
  const provided = authHeader.slice("Bearer ".length);
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

async function handle(req: NextRequest) {
  if (!verifyCronSecret(req.headers.get("authorization"))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const expired = await expireAbandonedCheckouts();

  // One at a time: each issuance is a SHAAM round trip and a PDF render, and
  // a burst of parallel ones would contend for the same per-entity audit and
  // numbering locks anyway.
  const due = await attemptsDueForIssuance(20);
  const tally = { issued: 0, blocked: 0, failed: 0, notClaimed: 0 };
  for (const attemptId of due) {
    try {
      const outcome = await issueDocumentForAttempt(attemptId);
      if (outcome.kind === "issued") tally.issued++;
      else if (outcome.kind === "blocked") tally.blocked++;
      else if (outcome.kind === "failed") tally.failed++;
      else tally.notClaimed++;
    } catch (err) {
      tally.failed++;
      await reportError("payment_webhook_failure", err, {
        context: { route: "payment-reconcile", attemptId },
      });
    }
  }

  return NextResponse.json({ ok: true, expired, due: due.length, ...tally });
}

export const POST = handle;
export const GET = handle;
