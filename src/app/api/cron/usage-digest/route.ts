import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { sendOwnerReport } from "@/lib/email/limit-alert";
import { buildUsageDigest } from "@/lib/usage/daily-digest";

/** Constant-time bearer-token check; mirrors the other cron routes. */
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

/**
 * POST /api/cron/usage-digest
 *
 * Daily, 10:00 Israel. The last 24h of real-account usage against the prior
 * 7-day average (`src/lib/usage/daily-digest.ts`), to the admin email with a
 * Telegram copy. Reports only.
 *
 * Auth: `Authorization: Bearer ${CRON_SECRET}`.
 */
export async function POST(request: Request) {
  if (!verifyCronSecret(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const digest = await buildUsageDigest();
    const delivered = await sendOwnerReport(digest.subject, digest.text);
    return NextResponse.json({ flags: digest.flags.length, ...delivered });
  } catch (err) {
    console.error("[cron usage-digest] fatal:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
