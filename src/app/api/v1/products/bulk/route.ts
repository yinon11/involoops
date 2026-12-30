import type { NextRequest } from "next/server";
import { runApiRoute } from "@/lib/api/handler";
import { productBulkSchema } from "@/lib/api/schemas";
import { runProductBulk } from "@/lib/products/bulk-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/v1/products/bulk — create up to 500 saved items in one call.
 * Counts as one request against the rate limit. Idempotency-Key required.
 * Always 200 when the envelope is valid; per-item outcomes are in `data`.
 */
export async function POST(req: NextRequest) {
  return runApiRoute(
    req,
    { scopes: ["products:write"], body: productBulkSchema, idempotency: "required" },
    async ({ ctx, body }) => ({
      status: 200,
      body: await runProductBulk(ctx.user.id, body.products, body.on_duplicate),
    }),
  );
}
