import "server-only";

import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { accountInvitations } from "@/db/schema";

/**
 * Every invitation an owner has sent, newest first. The rows include the
 * accept token, so this lives outside the "use server" actions file, where
 * any export is a callable endpoint, and callers pass only the signed-in
 * user's own id.
 */
export async function listOwnerInvitations(ownerUserId: string) {
  return db
    .select()
    .from(accountInvitations)
    .where(eq(accountInvitations.ownerUserId, ownerUserId))
    .orderBy(desc(accountInvitations.createdAt));
}
