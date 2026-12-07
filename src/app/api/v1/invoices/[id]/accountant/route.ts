import type { NextRequest } from "next/server";
import { z } from "zod";
import { runApiRoute } from "@/lib/api/handler";
import { apiErrors } from "@/lib/api/errors";
import { setExpenseSharedWithAccountant } from "@/lib/invoices/api-ops";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  shared: z.boolean(),
});

type Ctx = { params: Promise<{ id: string }> };

/** POST /api/v1/invoices/:id/accountant — mark the document handed over, or not. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return runApiRoute(
    req,
    { scopes: ["invoices:write"], body: bodySchema },
    async ({ ctx, body }) => {
      const row = await setExpenseSharedWithAccountant(ctx.user.id, id, body.shared);
      if (!row) throw apiErrors.notFound("Invoice");
      return { status: 200, body: row };
    },
  );
}
