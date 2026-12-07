import type { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { accountLinks, users } from "@/db/schema";
import { runApiRoute } from "@/lib/api/handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/v1/account-links
 *
 * Accounts this device session can switch into. `managed` means the
 * signed-in user runs that account. `manager` means that person runs
 * this one, so the phone can switch back.
 */
export async function GET(req: NextRequest) {
  return runApiRoute(req, { scopes: ["me:read"] }, async ({ ctx }) => {
    const managed = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
      })
      .from(accountLinks)
      .innerJoin(users, eq(users.id, accountLinks.managedUserId))
      .where(eq(accountLinks.managerUserId, ctx.user.id));

    const managers = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
      })
      .from(accountLinks)
      .innerJoin(users, eq(users.id, accountLinks.managerUserId))
      .where(eq(accountLinks.managedUserId, ctx.user.id));

    return {
      status: 200,
      body: {
        object: "list",
        data: [
          ...managed.map((row) => ({ ...row, direction: "managed" as const })),
          ...managers.map((row) => ({ ...row, direction: "manager" as const })),
        ],
      },
    };
  });
}
