"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { getBusinessEntityForUserOrNull } from "@/lib/rbac/current-business-entity";
import { canUsePayments } from "@/lib/payments/availability";
import { requirePermission } from "@/lib/rbac/authorize";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { getDictionary } from "@/lib/i18n/server";
import { pickChargingConnection } from "@/lib/payments/connection";
import {
  archivePaymentPage,
  getOwnedPaymentPage,
  insertPaymentPage,
  setPaymentPageActive,
  updatePaymentPage,
  validatePageInput,
  type PaymentPageInput,
} from "@/lib/payments/pages";
import {
  issueDocumentForAttempt,
  requeueAttempt,
  sellerRetryPort,
} from "@/lib/outbound/payment-link-issuance";
import type { ActionResult, ActionResultWith } from "@/types/action-result";

/**
 * Server actions behind the payment-link builder.
 *
 * Permission is `DOCUMENT_CREATE_DRAFT`, not `PAYMENTS_MANAGE`, on purpose.
 * Making a link is making a sale — the bookkeeper who issues documents all
 * day should be able to do it. Deciding *which account the money lands in*
 * is the owner's call, and that stays behind `PAYMENTS_MANAGE` on the connect
 * page. A link can only charge through a connection the owner already made.
 */

const LIST_PATH = "/outbound/payment-links";

async function requireCaller(): Promise<
  | { ok: true; userId: string; businessEntityId: string }
  | { ok: false; error: string }
> {
  const dict = await getDictionary();

  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Unauthorized" };

  if (!(await canUsePayments(userId))) {
    return { ok: false, error: dict.paymentLinks.comingSoonTitle };
  }

  const entity = await getBusinessEntityForUserOrNull(userId);
  if (!entity) return { ok: false, error: dict.payments.noEntityTitle };

  await requirePermission({
    userId,
    businessEntityId: entity.id,
    permission: PERMISSIONS.DOCUMENT_CREATE_DRAFT,
    route: "payment-link-actions",
  });
  return { ok: true, userId, businessEntityId: entity.id };
}

async function errorText(code: string): Promise<string> {
  const dict = await getDictionary();
  const E = dict.paymentLinks.errors as Record<string, string>;
  return E[code] ?? E.generic;
}

export async function createPaymentLink(
  input: PaymentPageInput,
): Promise<ActionResultWith<{ id: string }>> {
  const gate = await requireCaller();
  if (!gate.ok) return { success: false, error: gate.error };

  const connection = await pickChargingConnection(gate.businessEntityId);
  if (!connection) {
    return { success: false, error: await errorText("no_connection") };
  }

  const v = await validatePageInput(gate.userId, input);
  if (!v.ok) return { success: false, error: await errorText(v.error) };

  const row = await insertPaymentPage({
    businessEntityId: gate.businessEntityId,
    userId: gate.userId,
    connectionId: connection.id,
    input: v.normalized,
  });

  revalidatePath(LIST_PATH);
  return { success: true, id: row.id };
}

export async function updatePaymentLink(
  pageId: string,
  input: PaymentPageInput,
): Promise<ActionResult> {
  const gate = await requireCaller();
  if (!gate.ok) return { success: false, error: gate.error };

  const page = await getOwnedPaymentPage(gate.businessEntityId, pageId);
  if (!page) return { success: false, error: await errorText("not_found") };

  // The kind is fixed at creation; validate against the stored one so the
  // reusable-has-no-customer rule holds whatever the form sent.
  const v = await validatePageInput(gate.userId, { ...input, kind: page.kind });
  if (!v.ok) return { success: false, error: await errorText(v.error) };

  await updatePaymentPage(
    pageId,
    gate.businessEntityId,
    v.normalized,
    page.kind === "one_time" && page.paidAttemptId !== null,
  );

  revalidatePath(LIST_PATH);
  revalidatePath(`${LIST_PATH}/${pageId}`);
  return { success: true };
}

export async function setPaymentLinkActive(
  pageId: string,
  active: boolean,
): Promise<ActionResult> {
  const gate = await requireCaller();
  if (!gate.ok) return { success: false, error: gate.error };

  const changed = await setPaymentPageActive(
    pageId,
    gate.businessEntityId,
    active,
  );
  if (!changed) return { success: false, error: await errorText("generic") };

  revalidatePath(LIST_PATH);
  revalidatePath(`${LIST_PATH}/${pageId}`);
  return { success: true };
}

export async function archivePaymentLink(pageId: string): Promise<ActionResult> {
  const gate = await requireCaller();
  if (!gate.ok) return { success: false, error: gate.error };

  const page = await getOwnedPaymentPage(gate.businessEntityId, pageId);
  if (!page) return { success: false, error: await errorText("not_found") };

  await archivePaymentPage(pageId, gate.businessEntityId);
  revalidatePath(LIST_PATH);
  return { success: true };
}

/**
 * Retry the document for a payment whose issuance was blocked or failed.
 *
 * The seller presses this after fixing whatever blocked it — completing the
 * business details, connecting the Tax Authority — so it runs now, inline,
 * and answers with the result rather than leaving them to wait for the cron.
 * Needs `DOCUMENT_ISSUE` on top of what making links needs: pressing it
 * issues a tax document.
 */
export async function retryPaymentDocument(
  attemptId: string,
): Promise<ActionResultWith<{ issued: boolean; message: string }>> {
  const gate = await requireCaller();
  if (!gate.ok) return { success: false, error: gate.error };
  await requirePermission({
    userId: gate.userId,
    businessEntityId: gate.businessEntityId,
    permission: PERMISSIONS.DOCUMENT_ISSUE,
    route: "retryPaymentDocument",
  });

  const dict = await getDictionary();
  const D = dict.paymentLinks.detail;

  // Scoped to the caller's business: a forged id from another one requeues
  // nothing, and so issues nothing.
  if (!(await requeueAttempt(attemptId, gate.businessEntityId))) {
    return { success: false, error: await errorText("not_found") };
  }

  const outcome = await issueDocumentForAttempt(attemptId, sellerRetryPort);
  revalidatePath(LIST_PATH, "layout");

  if (outcome.kind === "issued") {
    return { success: true, issued: true, message: D.retryIssued };
  }
  // The code, not `outcome.reason`: that is the operation's own English
  // message, kept for logs; the seller reads it in their language.
  const reason =
    outcome.kind === "blocked" || outcome.kind === "failed"
      ? dict.paymentLinks.reasons[outcome.code]
      : dict.paymentLinks.errors.generic;
  return { success: true, issued: false, message: D.retryStillBlocked.replace("{reason}", reason) };
}

