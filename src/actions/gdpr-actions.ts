"use server";

import { auth, signOut } from "@/auth";
import { db } from "@/db";
import { users, accounts } from "@/db/schema";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { getDictionary } from "@/lib/i18n/server";

/**
 * GDPR "right to erasure" with a 30-day grace period.
 *
 * Flow:
 *   1. User confirms via the two-step dialog (password + typing DELETE).
 *   2. `requestAccountDeletion` stamps `deletion_requested_at` (now) and
 *      `deletion_scheduled_for` (now + 30d). The user row is NOT deleted —
 *      the user can still sign in, but the app shows a persistent warning
 *      banner and offers a "Cancel deletion" button everywhere.
 *   3. At any time before the scheduled date, `cancelAccountDeletion`
 *      clears both columns.
 *   4. A cron job at `/api/cron/purge-scheduled-deletions` runs daily and
 *      is the ONLY writer that actually removes user rows (and their S3
 *      files). Everything else is cascade-handled by the FK constraints.
 *
 * Erasure is split, because bookkeeping law outlives it. Deleting the user row
 * cascades to their issued invoices, receipts, signatures and SHAAM
 * submissions — records Israeli law requires the business to keep for seven
 * years. So `purgeUserNow` erases the identity immediately and defers
 * destroying the documents until retention expires. See
 * `src/lib/documents/retention.ts`.
 */

const GRACE_PERIOD_DAYS = 30;

export type RequestDeletionResult =
  | { ok: true; scheduledFor: Date }
  | {
      ok: false;
      code:
        | "unauthorized"
        | "invalid_password"
        | "invalid_confirmation"
        | "already_scheduled"
        | "failed";
      error: string;
    };

export async function requestAccountDeletion(
  formData: FormData
): Promise<RequestDeletionResult> {
  const dict = await getDictionary();
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { ok: false, code: "unauthorized", error: dict.errors.mustBeSignedIn };
  }

  const password = (formData.get("password") as string | null) ?? "";
  const confirmation = (formData.get("confirmation") as string | null) ?? "";

  if (confirmation !== "DELETE") {
    return {
      ok: false,
      code: "invalid_confirmation",
      error: 'Type "DELETE" exactly to confirm.',
    };
  }

  const user = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: {
      id: true,
      passwordHash: true,
      deletionRequestedAt: true,
    },
  });

  if (!user) {
    return { ok: false, code: "unauthorized", error: dict.errors.accountNotFound };
  }

  if (user.deletionRequestedAt) {
    return {
      ok: false,
      code: "already_scheduled",
      error: dict.errors.deletionAlreadyScheduled,
    };
  }

  if (user.passwordHash) {
    if (!password) {
      return {
        ok: false,
        code: "invalid_password",
        error: dict.errors.enterPasswordToContinue,
      };
    }
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      return {
        ok: false,
        code: "invalid_password",
        error: dict.errors.passwordIncorrect,
      };
    }
  } else {
    // OAuth-only user — verify at least one provider link exists so we know
    // the session actually belongs to this user.
    const linked = await db.query.accounts.findFirst({
      where: eq(accounts.userId, userId),
      columns: { id: true },
    });
    if (!linked) {
      return {
        ok: false,
        code: "unauthorized",
        error: dict.errors.cannotVerifyOwnership,
      };
    }
  }

  const now = new Date();
  const scheduledFor = new Date(
    now.getTime() + GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000
  );

  try {
    await db
      .update(users)
      .set({
        deletionRequestedAt: now,
        deletionScheduledFor: scheduledFor,
      })
      .where(eq(users.id, userId));
  } catch (err) {
    console.error("[gdpr] Failed to schedule deletion", err);
    return {
      ok: false,
      code: "failed",
      error: dict.errors.deletionScheduleFailed,
    };
  }

  return { ok: true, scheduledFor };
}

export type CancelDeletionResult =
  | { ok: true }
  | { ok: false; error: string };

export async function cancelAccountDeletion(): Promise<CancelDeletionResult> {
  const dict = await getDictionary();
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { ok: false, error: dict.errors.mustBeSignedIn };
  }

  try {
    await db
      .update(users)
      .set({ deletionRequestedAt: null, deletionScheduledFor: null })
      .where(eq(users.id, userId));
    return { ok: true };
  } catch (err) {
    console.error("[gdpr] Failed to cancel deletion", err);
    return { ok: false, error: dict.errors.deletionCancelFailed };
  }
}

export type DeletionStatus =
  | { requested: false }
  | {
      requested: true;
      requestedAt: Date;
      scheduledFor: Date;
      daysRemaining: number;
    };

export async function getDeletionStatus(): Promise<DeletionStatus> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { requested: false };

  const row = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { deletionRequestedAt: true, deletionScheduledFor: true },
  });

  if (!row?.deletionRequestedAt || !row.deletionScheduledFor) {
    return { requested: false };
  }

  const msRemaining = row.deletionScheduledFor.getTime() - Date.now();
  const daysRemaining = Math.max(
    0,
    Math.ceil(msRemaining / (1000 * 60 * 60 * 24))
  );

  return {
    requested: true,
    requestedAt: row.deletionRequestedAt,
    scheduledFor: row.deletionScheduledFor,
    daysRemaining,
  };
}

/**
 * Sign the current user out. Used by the client after a deletion request
 * succeeds — not strictly required (the user can keep using the app during
 * the grace period), but if they want to log out immediately we offer it.
 */
export async function signOutAfterRequest(): Promise<void> {
  await signOut({ redirect: false });
}
