import "server-only";

import { and, eq, inArray, isNotNull, isNull, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  invoices,
  outboundInvoices,
  shaamAuthorizations,
  users,
} from "@/db/schema";
import { getBusinessEntityForUserOrNull } from "@/lib/rbac/current-business-entity";
import { getShaamConfig } from "@/lib/shaam/client";

export type GetStartedStepKey =
  | "businessDetails"
  | "taxAuthority"
  | "firstDocument"
  | "firstExpense";

export interface GetStartedStep {
  key: GetStartedStepKey;
  href: string;
  done: boolean;
}

/**
 * The first-week setup a new business needs, read from what already exists
 * rather than from a separate progress table: a step is done when its result
 * is in the database, so a step finished anywhere else in the app ticks here
 * too, and nothing can drift out of sync.
 *
 * The Tax Authority step is left out for an Osek Patur. They issue no tax
 * invoices, so they never need an allocation number, and showing them a step
 * they cannot finish would keep the card on screen forever.
 */
export async function getStartedSteps(userId: string): Promise<GetStartedStep[]> {
  const [entity, issued, expense] = await Promise.all([
    getBusinessEntityForUserOrNull(userId),
    db
      .select({ id: outboundInvoices.id })
      .from(outboundInvoices)
      .where(
        and(
          eq(outboundInvoices.userId, userId),
          ne(outboundInvoices.status, "draft"),
          isNull(outboundInvoices.deletedAt),
        ),
      )
      .limit(1),
    db
      .select({ id: invoices.id })
      .from(invoices)
      // An upload still extracting, or one that was rejected, is not yet an
      // expense in the books.
      .where(
        and(
          eq(invoices.userId, userId),
          inArray(invoices.status, ["pending", "approved"]),
        ),
      )
      .limit(1),
  ]);

  const needsTaxAuthority = entity?.entityType !== "OSEK_PATUR";
  // "Has ever authorized", not "is live now": this is a first-week checklist,
  // and an expired or failing connection months later is a different problem
  // with its own warning (the ITA settings page and the issue form). Reading
  // the live state would bring the onboarding card back for an established
  // business.
  const taxAuthorityAuthorized =
    entity && needsTaxAuthority
      ? await db
          .select({ id: shaamAuthorizations.id })
          .from(shaamAuthorizations)
          .where(
            and(
              eq(shaamAuthorizations.businessEntityId, entity.id),
              eq(shaamAuthorizations.environment, getShaamConfig().environment),
              isNotNull(shaamAuthorizations.authorizedAt),
            ),
          )
          .limit(1)
          .then((rows) => rows.length > 0)
          .catch(() => false)
      : false;

  const steps: GetStartedStep[] = [
    { key: "businessDetails", href: "/creator/business-details", done: entity !== null },
  ];
  if (needsTaxAuthority) {
    steps.push({
      key: "taxAuthority",
      href: "/settings/ita-integration",
      done: taxAuthorityAuthorized,
    });
  }
  steps.push(
    { key: "firstDocument", href: "/outbound/new", done: issued.length > 0 },
    { key: "firstExpense", href: "/invoices/upload", done: expense.length > 0 },
  );
  return steps;
}

/** Whether the card has already stopped showing for this account for good. */
export async function isGetStartedHidden(userId: string): Promise<boolean> {
  const row = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { getStartedHiddenAt: true },
  });
  return row?.getStartedHiddenAt != null;
}

/**
 * Stop showing the card for this account. Idempotent: the first timestamp
 * wins, so the column records when it was first hidden.
 */
export async function markGetStartedHidden(userId: string): Promise<void> {
  await db
    .update(users)
    .set({ getStartedHiddenAt: new Date() })
    .where(and(eq(users.id, userId), isNull(users.getStartedHiddenAt)));
}
