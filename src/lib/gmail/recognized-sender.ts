import { db } from "@/db";
import { users, authorizedSenderEmails } from "@/db/schema";
import { and, isNotNull, sql } from "drizzle-orm";

/**
 * The account a From address belongs to: a registered `users.email`, or a
 * VERIFIED additional sender the user added (Settings → Email forwarding).
 * `null` means Involoops does not recognise the address.
 *
 * The owner's own email is checked first so a real account always wins — that
 * ordering is why no signup-time check is needed. See
 * src/db/schema/authorized-sender-emails.ts.
 */
export async function findUserIdBySenderAddress(
  address: string,
): Promise<string | null> {
  // Emails are stored lowercase already at signup, but defend anyway.
  const lower = address.toLowerCase();

  const row = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.email}) = ${lower}`)
    .limit(1);
  if (row[0]?.id) return row[0].id;

  const authorized = await db
    .select({ ownerUserId: authorizedSenderEmails.ownerUserId })
    .from(authorizedSenderEmails)
    .where(
      and(
        sql`lower(${authorizedSenderEmails.email}) = ${lower}`,
        isNotNull(authorizedSenderEmails.verifiedAt),
      ),
    )
    .limit(1);
  return authorized[0]?.ownerUserId ?? null;
}
