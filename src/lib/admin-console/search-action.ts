"use server";

import { auth } from "@/auth";
import { isUserAdmin } from "@/lib/is-user-admin";
import { searchAdmin, type SearchHit } from "./business-data";

/**
 * ⌘K record search. A server action is reachable by any signed-in client,
 * so the admin check lives here, not only in the page that renders the box.
 */
export async function adminSearchAction(q: string): Promise<{ businesses: SearchHit[]; invoices: SearchHit[] }> {
  const session = await auth();
  if (!session?.user?.id || !(await isUserAdmin(session.user.id))) {
    return { businesses: [], invoices: [] };
  }
  try {
    return await searchAdmin(String(q ?? "").slice(0, 100));
  } catch (err) {
    console.error("[admin-console] search failed", err);
    return { businesses: [], invoices: [] };
  }
}
