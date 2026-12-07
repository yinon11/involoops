import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { businessEntities, paymentPages } from "@/db/schema";
import { getBusinessEntityForUserOrNull } from "@/lib/rbac/current-business-entity";
import { getMissingIssuerFields } from "@/lib/business-entity/identity";
import { canIssueOutboundDocument } from "@/lib/outbound/ita-issuance-gate";
import { getTenantReadiness } from "@/lib/shaam/tenant-readiness";
import { getShaamConfig } from "@/lib/shaam/client";
import {
  findConnectionRow,
  toConnectionView,
  type ConnectionView,
} from "./connection";
import type { PaymentEnvironment } from "@/db/schema/payment-provider-connections";
import type { PaymentProviderId } from "./registry";

/**
 * Two readiness questions the connect page has to answer, and they are not
 * the same question.
 *
 *   1. Can this business take money?            → `ConnectionSetup`
 *   2. Can InvoLoops issue the document after?  → `IssuanceReadiness`
 *
 * Keeping them apart is the whole point. A business that connects Grow and
 * only discovers at its first sale that no invoice came out will not use the
 * feature again — so the connect page says, before anything is sold, which
 * of the two halves is not ready yet.
 */

/** Where the Grow wizard currently stands. Derived, never stored. */
export type ConnectionSetupStep =
  | { kind: "ENTER_CREDENTIALS" }
  | { kind: "REGISTER_WEBHOOK_AND_VERIFY" }
  | { kind: "CONNECTED" };

export interface ConnectionSetup {
  provider: PaymentProviderId;
  environment: PaymentEnvironment;
  connection: ConnectionView | null;
  step: ConnectionSetupStep;
  /**
   * The four dots on the tracker. `prerequisites` is an assertion we cannot
   * verify — nobody outside Grow knows whether support enabled webhooks —
   * so it is treated as done once credentials exist, and the webhook
   * heartbeat is what actually proves it afterwards.
   */
  checklist: {
    prerequisites: boolean;
    credentialsSaved: boolean;
    webhookSeen: boolean;
    verified: boolean;
  };
}

export async function getConnectionSetup(params: {
  businessEntityId: string;
  provider: PaymentProviderId;
  environment: PaymentEnvironment;
}): Promise<ConnectionSetup> {
  const row = await findConnectionRow(params);
  const connection = row ? toConnectionView(row) : null;

  const credentialsSaved =
    connection !== null &&
    connection.status !== "disabled" &&
    Object.keys(connection.hint).length > 0;
  const webhookSeen = connection?.webhookLastSeenAt !== null &&
    connection?.webhookLastSeenAt !== undefined;
  const verified = connection?.status === "connected";

  const step: ConnectionSetupStep = !credentialsSaved
    ? { kind: "ENTER_CREDENTIALS" }
    : verified
      ? { kind: "CONNECTED" }
      : { kind: "REGISTER_WEBHOOK_AND_VERIFY" };

  return {
    provider: params.provider,
    environment: params.environment,
    connection,
    step,
    checklist: {
      prerequisites: credentialsSaved,
      credentialsSaved,
      webhookSeen,
      verified,
    },
  };
}

/**
 * Whether a successful payment could actually produce a חשבונית מס קבלה
 * today, and if not, which gate is shut.
 *
 * `blocking` is the honest headline: a business can connect Grow and
 * collect money with issuance blocked — the payment is recorded either way
 * — but it must be told, on this page, that the document will wait.
 */
export interface IssuanceReadiness {
  /** Anything on the checklist is open. What the seller's pages surface. */
  blocking: boolean;
  /**
   * A gate that stops every document, whatever its amount: no business, no
   * issuer details, issuing locked. The missing Tax Authority connection is
   * not one — below the allocation threshold a document needs no number, and
   * above it the document is still issued with its email queued. So this,
   * not `blocking`, decides what a paying client may be promised.
   */
  hardBlocking: boolean;
  checklist: {
    businessEntity: boolean;
    issuerFields: boolean;
    itaAuthorized: boolean;
    issuanceUnlocked: boolean;
  };
  /** Field keys from `getMissingIssuerFields`, for a precise message. */
  missingIssuerFields: string[];
}

export async function getIssuanceReadiness(
  userId: string,
): Promise<IssuanceReadiness> {
  const entity = await getBusinessEntityForUserOrNull(userId);

  if (!entity) {
    return {
      blocking: true,
      hardBlocking: true,
      checklist: {
        businessEntity: false,
        issuerFields: false,
        itaAuthorized: false,
        issuanceUnlocked: false,
      },
      missingIssuerFields: [],
    };
  }

  const missing = getMissingIssuerFields({
    legalName: entity.legalName,
    osekMurshe: entity.osekMurshe,
    entityType: entity.entityType,
    address: entity.address,
  });

  const [shaam, issuanceUnlocked] = await Promise.all([
    getTenantReadiness(entity.id, getShaamConfig().environment),
    canIssueOutboundDocument(userId),
  ]);

  const checklist = {
    businessEntity: true,
    issuerFields: missing.length === 0,
    itaAuthorized: shaam.state === "AUTHORIZED",
    issuanceUnlocked,
  };

  return {
    blocking: Object.values(checklist).some((ok) => !ok),
    hardBlocking:
      !checklist.businessEntity || !checklist.issuerFields || !checklist.issuanceUnlocked,
    checklist,
    missingIssuerFields: missing,
  };
}

/**
 * May the public done page tell this payer an invoice is on its way?
 *
 * Only when no hard gate is shut for the business behind the link. The page
 * is public, so this answers yes/no and nothing else — the reasons are the
 * seller's to see, on the seller's pages.
 */
export async function canPromiseInvoiceForPage(slug: string): Promise<boolean> {
  const [row] = await db
    .select({ ownerUserId: businessEntities.ownerUserId })
    .from(paymentPages)
    .innerJoin(businessEntities, eq(businessEntities.id, paymentPages.businessEntityId))
    .where(eq(paymentPages.slug, slug))
    .limit(1);
  if (!row) return false;
  return !(await getIssuanceReadiness(row.ownerUserId)).hardBlocking;
}

