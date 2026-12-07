"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { db } from "@/db";
import { businessEntities } from "@/db/schema";
import { getBusinessEntityForUserOrNull } from "@/lib/rbac/current-business-entity";
import { requirePermission } from "@/lib/rbac/authorize";
import { PERMISSIONS } from "@/lib/rbac/permissions";

export type InvoiceCopyError = "unauthorized" | "no_entity";

export async function setInvoiceCopyToAccount(
  enabled: boolean,
): Promise<{ ok: true } | { ok: false; error: InvoiceCopyError }> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "unauthorized" };
  const entity = await getBusinessEntityForUserOrNull(userId);
  if (!entity) return { ok: false, error: "no_entity" };
  await requirePermission({
    userId,
    businessEntityId: entity.id,
    permission: PERMISSIONS.BUSINESS_ENTITY_EDIT,
    route: "setInvoiceCopyToAccount",
  });

  await db
    .update(businessEntities)
    .set({ bccAccountOnInvoiceEmail: enabled, updatedAt: new Date() })
    .where(eq(businessEntities.id, entity.id));

  revalidatePath("/creator/business-details");
  return { ok: true };
}
