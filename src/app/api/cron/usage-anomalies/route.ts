import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { alertUsageAnomaly } from "@/lib/email/limit-alert";
import { findUsageAnomalies } from "@/lib/usage/anomalies";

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
 * POST /api/cron/usage-anomalies
 *
 * Hourly. Finds accounts whose last-24h usage is far outside normal and
 * alerts the owner by Telegram and admin email, at most once per account per
 * day (`alertOnce` in `limit-alert.ts`). Reports only; blocks nothing.
 *
 * Auth: `Authorization: Bearer ${CRON_SECRET}`.
 */
export async function POST(request: Request) {
  if (!verifyCronSecret(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const anomalies = await findUsageAnomalies();
    await Promise.all(anomalies.map((a) => alertUsageAnomaly(a)));
    return NextResponse.json({ anomalies: anomalies.length });
  } catch (err) {
    console.error("[cron usage-anomalies] fatal:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
