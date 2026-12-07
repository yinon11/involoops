import type { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { runApiRoute } from "@/lib/api/handler";
import { apiErrors } from "@/lib/api/errors";
import { claimInvoiceAliasForUser } from "@/features/expenses/actions/invoice-alias-actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function domain(): string {
  return process.env.INVOICE_DOMAIN ?? "involoops.com";
}

function body(alias: string | null) {
  return {
    object: "invoice_inbox" as const,
    alias,
    address: alias ? `${alias}@${domain()}` : null,
  };
}

/** GET /api/v1/invoice-inbox — the forwarding address, if one was claimed. */
export async function GET(req: NextRequest) {
  return runApiRoute(req, { scopes: ["me:read"] }, async ({ ctx }) => {
    const [row] = await db
      .select({ alias: users.invoiceAlias })
      .from(users)
      .where(eq(users.id, ctx.user.id))
      .limit(1);
    return { status: 200, body: body(row?.alias ?? null) };
  });
}

/** POST /api/v1/invoice-inbox — claim the address. Returns the existing one if set. */
export async function POST(req: NextRequest) {
  return runApiRoute(req, { scopes: ["me:read"] }, async ({ ctx }) => {
    const result = await claimInvoiceAliasForUser(ctx.user.id);
    if (!result.ok) {
      throw apiErrors.internal();
    }
    return { status: 200, body: body(result.alias) };
  });
}
