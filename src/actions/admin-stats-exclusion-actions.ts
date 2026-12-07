"use server";

import { z } from "zod";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { isUserAdmin } from "@/lib/is-user-admin";
import { db } from "@/db";
import { auditLog, users } from "@/db/schema";

const schema = z.object({
  targetUserId: z.string().uuid("Invalid target user id"),
  exclude: z.boolean(),
});

/**
 * Admin-only: mark an account as internal so admin usage stats leave it out.
 * Changes nothing about what the account itself can do.
 */
export async function setUserExcludeFromStatsAction(
  targetUserId: string,
  exclude: boolean,
): Promise<{ error?: string }> {
  const validated = schema.safeParse({ targetUserId, exclude });
  if (!validated.success) {
    return { error: validated.error.issues[0].message };
  }

  const session = await auth();
  const adminId = session?.user?.id;
  if (!adminId) return { error: "Not signed in" };
  if (!(await isUserAdmin(adminId))) return { error: "Not allowed" };

  const [updated] = await db
    .update(users)
    .set({ excludeFromStats: validated.data.exclude })
    .where(eq(users.id, validated.data.targetUserId))
    .returning({ id: users.id, email: users.email });
  if (!updated) return { error: "User not found" };

  try {
    await db.insert(auditLog).values({
      userId: adminId,
      action: "admin_set_exclude_from_stats",
      details: {
        targetUserId: updated.id,
        targetEmail: updated.email,
        exclude: validated.data.exclude,
      },
    });
  } catch (err) {
    console.error("[admin-stats-exclusion] audit log write failed", err);
  }

  revalidatePath("/admin/users");
  return {};
}
