import "server-only";

import { db } from "@/db";
import { users, invoices, accounts, outboundInvoices } from "@/db/schema";
import { eq, and, isNotNull, ne, sql } from "drizzle-orm";
import {
  BOOKKEEPING_RETENTION_YEARS,
  retentionExpiresAfterTaxYear,
} from "@/lib/documents/retention";
import { deleteFile } from "@/lib/storage";
import { resolveStorageKeyFromFileUrl } from "@/lib/storage-key";
import { deleteImportsForUser } from "@/lib/customers/import/job";

/**
 * Hard-delete a single user. Used by:
 *   * The scheduled purge cron for users whose grace period has elapsed.
 *
 * Best-effort deletes all S3 objects referenced by the user's invoices
 * (orphans in S3 are safer than blocking the DB delete); then removes the
 * user row and relies on FK cascades for everything else. The audit_log
 * table uses ON DELETE SET NULL so its rows survive anonymized.
 *
 * Lives outside `src/actions/` on purpose: every export of a "use server"
 * file is a callable endpoint, and this one takes any user id. Only the
 * scheduled-deletion cron calls it.
 */
/**
 * The latest tax year for which this user holds records that bookkeeping law
 * requires keeping, or null when they hold none.
 *
 * Two sources count: the business's own issued documents (anything past
 * `draft`, including `voided` — a voided document is still part of the audit
 * trail), and inbound invoices, which are the expense documentation behind the
 * same books. Inbound rows without an invoice date fall back to when they were
 * captured, which is the conservative choice: it can only extend retention.
 */
async function latestStatutoryTaxYear(userId: string): Promise<number | null> {
  const [outbound] = await db
    .select({ maxTaxYear: sql<number | null>`max(${outboundInvoices.taxYear})` })
    .from(outboundInvoices)
    .where(
      and(
        eq(outboundInvoices.userId, userId),
        ne(outboundInvoices.status, "draft"),
      ),
    );

  const [inbound] = await db
    .select({
      maxTaxYear: sql<number | null>`max(extract(year from coalesce(${invoices.invoiceDate}, ${invoices.createdAt})))`,
    })
    .from(invoices)
    .where(eq(invoices.userId, userId));

  const years = [outbound?.maxTaxYear, inbound?.maxTaxYear]
    .map((y) => (y == null ? null : Number(y)))
    .filter((y): y is number => y != null && Number.isFinite(y));

  return years.length > 0 ? Math.max(...years) : null;
}

/**
 * Strip every identifying field from the account while leaving the documents
 * intact. The row has to survive because the records hang off it by foreign
 * key, but nothing on it should still point at a person.
 *
 * `email` is unique and NOT NULL, so it becomes a per-user tombstone on the
 * reserved `.invalid` TLD, which can never receive mail.
 */
async function anonymiseUser(userId: string, retainUntil: Date): Promise<void> {
  await db
    .update(users)
    .set({
      email: `deleted-${userId}@deleted.invalid`,
      name: null,
      companyName: null,
      passwordHash: null,
      image: null,
      emailVerified: null,
      displayCurrency: null,
      preferredLocale: null,
      // Keep the request timestamp — it is the evidence that erasure was asked
      // for — and move the schedule out to the end of the retention window so
      // the same cron finishes the job then.
      deletionScheduledFor: retainUntil,
    })
    .where(eq(users.id, userId));

  // Federated sign-in links are identifying in themselves.
  await db.delete(accounts).where(eq(accounts.userId, userId));
}

export type PurgeOutcome =
  /** User row and files gone. */
  | "purged"
  /** Identity erased; documents kept until `retainedUntil`. */
  | "anonymised_pending_retention"
  | "failed";

export async function purgeUserNow(
  userId: string,
  now: Date = new Date(),
): Promise<{
  outcome: PurgeOutcome;
  deletedFiles: number;
  deletedUserRow: boolean;
  retainedUntil?: Date;
}> {
  // Decide first, because a hard delete is unrecoverable and the files are the
  // records themselves.
  let latestTaxYear: number | null = null;
  try {
    latestTaxYear = await latestStatutoryTaxYear(userId);
  } catch (err) {
    // Never destroy records because a retention check failed.
    console.error("[gdpr] Retention check failed; refusing to purge", userId, err);
    return { outcome: "failed", deletedFiles: 0, deletedUserRow: false };
  }

  if (latestTaxYear !== null) {
    const retainUntil = retentionExpiresAfterTaxYear(latestTaxYear);
    if (now < retainUntil) {
      try {
        await anonymiseUser(userId, retainUntil);
      } catch (err) {
        console.error("[gdpr] Failed to anonymise user", userId, err);
        return { outcome: "failed", deletedFiles: 0, deletedUserRow: false };
      }
      console.info(
        `[gdpr] Anonymised ${userId}; documents retained until ${retainUntil.toISOString()} ` +
          `(tax year ${latestTaxYear} + ${BOOKKEEPING_RETENTION_YEARS}y)`,
      );
      return {
        outcome: "anonymised_pending_retention",
        deletedFiles: 0,
        deletedUserRow: false,
        retainedUntil: retainUntil,
      };
    }
  }

  // Either the user holds no statutory records, or retention has expired.
  let deletedFiles = 0;

  try {
    const rows = await db
      .select({ fileUrl: invoices.fileUrl })
      .from(invoices)
      .where(and(eq(invoices.userId, userId), isNotNull(invoices.fileUrl)));

    for (const row of rows) {
      if (!row.fileUrl?.trim()) continue;
      const key = resolveStorageKeyFromFileUrl(row.fileUrl);
      if (!key) continue;
      try {
        await deleteFile(key);
        deletedFiles++;
      } catch (err) {
        console.error("[gdpr] Failed to delete S3 object", key, err);
      }
    }
  } catch (err) {
    console.error("[gdpr] Failed to enumerate invoice files", err);
  }

  // Customer-import files (uploaded customer lists, failed-rows files) are
  // keyed only by job rows that the user delete cascades away, so a file
  // left behind now could never be found again. Keep the user row and let
  // the scheduled-deletion cron retry instead.
  try {
    if (!(await deleteImportsForUser(userId))) {
      console.error("[gdpr] Some customer-import files could not be deleted; will retry", userId);
      return { outcome: "failed", deletedFiles, deletedUserRow: false };
    }
  } catch (err) {
    console.error("[gdpr] Failed to delete customer-import files; will retry", userId, err);
    return { outcome: "failed", deletedFiles, deletedUserRow: false };
  }

  try {
    await db.delete(users).where(eq(users.id, userId));
  } catch (err) {
    console.error("[gdpr] Failed to delete user row", userId, err);
    return { outcome: "failed", deletedFiles, deletedUserRow: false };
  }

  return { outcome: "purged", deletedFiles, deletedUserRow: true };
}
