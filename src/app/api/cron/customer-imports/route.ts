import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { purgeExpiredImports, resumeStaleImports } from "@/lib/customers/import/job";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * POST /api/cron/customer-imports
 *
 * Safety net for bulk customer imports. The commit route starts each job
 * in `after()`; this picks up jobs whose worker never ran or died (lease
 * expired), and deletes imports — source file, failed-rows file and the
 * job row — 7 days after upload. Same Bearer CRON_SECRET pattern as the
 * other cron routes; safe to run concurrently (the job lease decides who
 * works).
 */
function verifyCronSecret(authHeader: string | null): boolean {
  const expected = process.env.CRON_SECRET;
  if (!expected) return false;
  if (!authHeader?.startsWith("Bearer ")) return false;
  const a = Buffer.from(authHeader.slice("Bearer ".length));
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

async function handle(req: NextRequest) {
  if (!verifyCronSecret(req.headers.get("authorization"))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const resumed = await resumeStaleImports();
  const purged = await purgeExpiredImports();
  return NextResponse.json({ ok: true, resumed, purged });
}

export const POST = handle;
export const GET = handle;
