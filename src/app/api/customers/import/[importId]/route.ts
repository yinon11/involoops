import { NextResponse, type NextRequest } from "next/server";
import { withImportAuth } from "@/lib/customers/import/http";
import { getJobForUser, toStatusView } from "@/lib/customers/import/job";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/customers/import/{importId} — status, progress and counters. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ importId: string }> }) {
  const { importId } = await params;
  // Polled every second or two while a job runs: no rate limit here.
  return withImportAuth(
    async (userId) => NextResponse.json(toStatusView(await getJobForUser(userId, importId))),
    { rateLimit: false },
  );
}
