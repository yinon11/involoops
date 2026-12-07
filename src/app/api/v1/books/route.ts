import type { NextRequest } from "next/server";
import { runApiRoute } from "@/lib/api/handler";
import { booksSummaryForUser } from "@/lib/invoices/books";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/v1/books — how close this month's bookkeeping is to done.
 *
 * Separate from `/dashboard` on purpose: that endpoint answers "what did the
 * business earn and spend", this one answers "what is still missing from the
 * paperwork". They share no field and would otherwise be one response that
 * changes shape for two unrelated reasons.
 */
export async function GET(req: NextRequest) {
  return runApiRoute(req, { scopes: ["invoices:read"] }, async ({ ctx }) => {
    const body = await booksSummaryForUser(ctx.user.id);
    return { status: 200, body };
  });
}
