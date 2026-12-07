import type { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { accountLinks, users } from "@/db/schema";
import { runApiRoute } from "@/lib/api/handler";
import { apiErrors } from "@/lib/api/errors";
import { issueDeviceSession } from "@/lib/api/device-session";
import { clientIpFromRequest } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const switchSchema = z.object({
  target_user_id: z.string().uuid(),
});

/**
 * POST /api/v1/account-links/switch
 *
 * Issues a fresh device session for a linked account. The link is read
 * from the database in either direction: into an account this user
 * manages, or back to the person who manages this one.
 */
export async function POST(req: NextRequest) {
  return runApiRoute(
    req,
    { scopes: ["me:read"], body: switchSchema },
    async ({ ctx, body, req: request }) => {
      if (body.target_user_id === ctx.user.id) {
        throw apiErrors.notFound("Account");
      }

      const [forward] = await db
        .select({ id: accountLinks.id })
        .from(accountLinks)
        .where(
          and(
            eq(accountLinks.managerUserId, ctx.user.id),
            eq(accountLinks.managedUserId, body.target_user_id),
          ),
        )
        .limit(1);
      const [back] = forward
        ? []
        : await db
            .select({ id: accountLinks.id })
            .from(accountLinks)
            .where(
              and(
                eq(accountLinks.managerUserId, body.target_user_id),
                eq(accountLinks.managedUserId, ctx.user.id),
              ),
            )
            .limit(1);
      if (!forward && !back) throw apiErrors.notFound("Account");

      const [user] = await db
        .select({
          id: users.id,
          email: users.email,
          name: users.name,
          preferredLocale: users.preferredLocale,
        })
        .from(users)
        .where(eq(users.id, body.target_user_id))
        .limit(1);
      if (!user) throw apiErrors.notFound("Account");

      const tokens = await issueDeviceSession({
        userId: user.id,
        deviceName: "InvoLoops phone",
        ip: clientIpFromRequest(request),
      });

      return {
        status: 200,
        body: {
          access_token: tokens.accessToken,
          refresh_token: tokens.refreshToken,
          token_type: "Bearer",
          expires_in: tokens.expiresIn,
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            locale: user.preferredLocale === "he" ? "he" : "en",
          },
        },
      };
    },
  );
}
