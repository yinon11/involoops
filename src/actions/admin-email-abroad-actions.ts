"use server";

import { z } from "zod";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { isUserAdmin } from "@/lib/is-user-admin";
import { db } from "@/db";
import { auditLog, userFeatureGrants, users } from "@/db/schema";
import { FEATURES, type Feature } from "@/lib/features/registry";
import {
  REQUESTED_ISSUING_TIERS,
  isIssuingTierId,
  type IssuingTierId,
} from "@/lib/outbound/issuing-tiers";

const schema = z.object({
  targetUserId: z.string().uuid("Invalid target user id"),
  allow: z.boolean(),
});

/** Admin-only: let an account send email from outside Israel, or stop it. */
export async function setUserEmailAbroadAction(
  targetUserId: string,
  allow: boolean,
): Promise<{ error?: string }> {
  return setUserFeatureGrant(
    FEATURES.EMAIL_OUTSIDE_ISRAEL,
    "admin_set_email_outside_israel",
    targetUserId,
    allow,
  );
}

/**
 * Admin-only: set an account's daily document limit to one of the tiers it
 * asked for, or back to "auto" (by account age). See
 * `src/lib/outbound/issuing-tiers.ts`.
 */
export async function setUserIssuingTierAction(
  targetUserId: string,
  tier: IssuingTierId,
): Promise<{ error?: string }> {
  if (!isIssuingTierId(tier)) return { error: "Unknown tier" };
  const parsed = z.string().uuid().safeParse(targetUserId);
  if (!parsed.success) return { error: "Invalid target user id" };

  const session = await auth();
  const adminId = session?.user?.id;
  if (!adminId) return { error: "Not signed in" };
  if (!(await isUserAdmin(adminId))) return { error: "Not allowed" };

  const [target] = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(eq(users.id, parsed.data))
    .limit(1);
  if (!target) return { error: "User not found" };

  const chosen = REQUESTED_ISSUING_TIERS.find((t) => t.id === tier);
  await db.transaction(async (tx) => {
    await tx
      .update(userFeatureGrants)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(userFeatureGrants.userId, target.id),
          inArray(
            userFeatureGrants.feature,
            REQUESTED_ISSUING_TIERS.map((t) => t.feature),
          ),
          isNull(userFeatureGrants.revokedAt),
        ),
      );
    if (chosen) {
      await tx.insert(userFeatureGrants).values({
        userId: target.id,
        feature: chosen.feature,
        grantedBy: adminId,
        reason: "Admin console",
      });
    }
  });

  try {
    await db.insert(auditLog).values({
      userId: adminId,
      action: "admin_set_issuing_tier",
      details: { targetUserId: target.id, targetEmail: target.email, tier },
    });
  } catch (err) {
    console.error("[admin_set_issuing_tier] audit log write failed", err);
  }

  revalidatePath("/admin/users");
  return {};
}

async function setUserFeatureGrant(
  feature: Feature,
  auditAction: string,
  targetUserId: string,
  allow: boolean,
): Promise<{ error?: string }> {
  const validated = schema.safeParse({ targetUserId, allow });
  if (!validated.success) {
    return { error: validated.error.issues[0].message };
  }

  const session = await auth();
  const adminId = session?.user?.id;
  if (!adminId) return { error: "Not signed in" };
  if (!(await isUserAdmin(adminId))) return { error: "Not allowed" };

  const [target] = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(eq(users.id, validated.data.targetUserId))
    .limit(1);
  if (!target) return { error: "User not found" };

  const active = and(
    eq(userFeatureGrants.userId, target.id),
    eq(userFeatureGrants.feature, feature),
    isNull(userFeatureGrants.revokedAt),
  );

  // Any earlier row is closed first, so an expired grant cannot block a new one.
  await db.transaction(async (tx) => {
    await tx
      .update(userFeatureGrants)
      .set({ revokedAt: new Date() })
      .where(active);
    if (validated.data.allow) {
      await tx.insert(userFeatureGrants).values({
        userId: target.id,
        feature,
        grantedBy: adminId,
        reason: "Admin console",
      });
    }
  });

  try {
    await db.insert(auditLog).values({
      userId: adminId,
      action: auditAction,
      details: {
        targetUserId: target.id,
        targetEmail: target.email,
        allow: validated.data.allow,
      },
    });
  } catch (err) {
    console.error(`[${auditAction}] audit log write failed`, err);
  }

  revalidatePath("/admin/users");
  return {};
}
