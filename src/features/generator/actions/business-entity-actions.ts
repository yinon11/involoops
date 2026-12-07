"use server";

import { auth } from "@/auth";
import {
  getBusinessEntityForUserOrNull,
  type BusinessEntityRow,
} from "@/lib/rbac/current-business-entity";
import {
  updateBusinessEntityForUser,
  type BusinessEntityUpdateInput,
  type UpdateBusinessEntityResult,
} from "@/lib/business-entity/update-for-user";

async function requireUserId(): Promise<string> {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Unauthorized");
  return session.user.id;
}

/**
 * Resolve the caller's business entity, or `null` if they have not
 * yet completed the first-time setup at /creator/business-details.
 *
 * Used to seed the form on `/creator/business-details`. The form is
 * the only path that can transition a user from "no entity" to
 * "entity exists" (via `updateMyBusinessEntity`).
 */
export async function getMyBusinessEntity(): Promise<BusinessEntityRow | null> {
  const userId = await requireUserId();
  return getBusinessEntityForUserOrNull(userId);
}

/**
 * Upsert the caller's business entity.
 *
 *   - First call (no row exists): INSERT a new `business_entities`
 *     row owned by the caller, plus an OWNER membership in the same
 *     transaction. RBAC permission checks are skipped on this branch
 *     because the user is creating the very entity they will own.
 *   - Subsequent calls: UPDATE the existing row, enforcing the
 *     identity lock for `osekMurshe` / `entityType`. Requires
 *     `BUSINESS_ENTITY_EDIT`.
 */
export async function updateMyBusinessEntity(
  input: BusinessEntityUpdateInput,
): Promise<UpdateBusinessEntityResult> {
  const userId = await requireUserId();
  return updateBusinessEntityForUser(userId, input);
}
