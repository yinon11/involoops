import type { NextRequest } from "next/server";
import { runApiRoute } from "@/lib/api/handler";
import { customerBulkSchema } from "@/lib/api/schemas";
import { runCustomerBulk } from "@/lib/customers/bulk-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/v1/customers/bulk — create up to 500 customers in one call.
 *
 * Counts as one request against the rate limit (the limiter runs once per
 * HTTP request in `requireApiKey`). Idempotency-Key required, like
 * `POST /customers`: a replay returns the stored per-item results.
 * Always 200 when the envelope is valid; per-item outcomes are in `data`.
 */
export async function POST(req: NextRequest) {
  return runApiRoute(
    req,
    {
      scopes: ["customers:write"],
      body: customerBulkSchema,
      idempotency: "required",
    },
    async ({ ctx, body }) => ({
      status: 200,
      body: await runCustomerBulk(ctx.user.id, body.customers, body.on_duplicate),
    }),
  );
}
