import type { AdminConsoleDict } from "@/lib/admin-console/i18n";
import type { ItaConnection } from "@/lib/admin-console/business-data";

/**
 * Database values → status badge (tone key + label). The tone key must be
 * one `StatusBadge` knows; the label is what staff read.
 */
type Badge = { status: string; label: string };

export function subBadge(status: string, t: AdminConsoleDict): Badge {
  switch (status) {
    case "active":
      return { status: "active", label: t.status.active };
    case "trialing":
      return { status: "trial", label: t.status.trial };
    case "past_due":
      return { status: "pastDue", label: t.status.pastDue };
    case "canceled":
      return { status: "churned", label: t.status.canceled };
    case "free":
      return { status: "notRequired", label: t.status.free };
    default:
      return { status: "pending", label: status };
  }
}

export function itaBadge(ita: ItaConnection, t: AdminConsoleDict): Badge {
  switch (ita) {
    case "connected":
      return { status: "connected", label: t.status.connected };
    case "expired":
      return { status: "expired", label: t.status.expired };
    case "error":
      return { status: "failed", label: t.status.failed };
    case "pending":
      return { status: "pending", label: t.status.pending };
    case "notConnected":
      return { status: "notConnected", label: t.status.notConnected };
    case "notApplicable":
      return { status: "notRequired", label: t.status.notApplicable };
  }
}

/** Outgoing document status (outbound_invoices.status). */
export function outStatusBadge(status: string, t: AdminConsoleDict): Badge {
  switch (status) {
    case "issued":
      return { status: "issued", label: t.status.issued };
    case "sent":
      return { status: "sent", label: t.status.sent };
    case "paid":
      return { status: "paid", label: t.status.paid };
    case "voided":
      return { status: "voided", label: t.status.voided };
    default:
      return { status: "draft", label: status };
  }
}

/** ITA status of an outgoing document (outbound_invoices.shaam_status). */
export function shaamBadge(s: string, t: AdminConsoleDict): Badge {
  switch (s) {
    case "APPROVED":
      return { status: "approved", label: t.status.approved };
    case "PENDING":
      return { status: "pending", label: t.status.pending };
    case "HELD":
      return { status: "review", label: t.status.held };
    case "REJECTED":
      return { status: "rejected", label: t.status.rejected };
    case "UNRESOLVED":
      return { status: "failed", label: t.status.unresolved };
    case "OUTAGE_ISSUED":
      return { status: "review", label: t.status.outageIssued };
    case "ISSUED_WITHOUT_ALLOCATION":
      return { status: "review", label: t.status.withoutAllocation };
    case "CANCELLED_AFTER_REJECTION":
      return { status: "voided", label: t.status.cancelledAfterRejection };
    default:
      // NOT_APPLICABLE / NOT_REQUIRED: below the allocation threshold, or not Israeli.
      return { status: "notRequired", label: t.status.notRequired };
  }
}

/** Incoming document status (invoices.status). */
export function inStatusBadge(status: string, t: AdminConsoleDict): Badge {
  switch (status) {
    case "approved":
      return { status: "approved", label: t.status.approved };
    case "pending":
      return { status: "review", label: t.status.review };
    case "processing":
      return { status: "processing", label: t.status.processing };
    case "rejected":
      return { status: "rejected", label: t.status.rejected };
    default:
      return { status: "pending", label: status };
  }
}
