"use server";

import { auth } from "@/auth";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { markGetStartedHidden } from "@/lib/dashboard/get-started";

interface OnboardingStepPayload {
  name?: string;
  businessType?: "freelancer" | "small_business";
}

async function requireUserId(): Promise<string> {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Unauthorized");
  return session.user.id;
}

/**
 * Persist progress through the onboarding wizard (the user's name and
 * business_type live on `users`).
 */
export async function saveOnboardingStep(
  step: number,
  data: OnboardingStepPayload,
): Promise<void> {
  const userId = await requireUserId();

  const update: Partial<typeof users.$inferInsert> = {
    onboardingStep: step,
  };
  if (data.name && data.name.trim()) update.name = data.name.trim();
  if (data.businessType) update.businessType = data.businessType;

  await db.update(users).set(update).where(eq(users.id, userId));
}

export async function completeOnboarding(): Promise<void> {
  const userId = await requireUserId();
  await db
    .update(users)
    .set({ onboardingCompleted: true, onboardingStep: 99 })
    .where(eq(users.id, userId));
  revalidatePath("/");
}

/**
 * Hide the home "Get started" card for this account. Stored on `users`, not
 * in a cookie, so it follows the account to every device and is unaffected
 * by switching accounts in the same browser.
 *
 * Returns rather than throws: the button runs inside a transition, and a
 * thrown error there replaces the whole Home page with the error boundary.
 */
export async function hideGetStartedChecklist(): Promise<{ ok: boolean }> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false };
  try {
    await markGetStartedHidden(userId);
  } catch {
    return { ok: false };
  }
  revalidatePath("/");
  return { ok: true };
}
