/**
 * The Tax Authority connection, reduced to what a client needs to render a
 * single "Connected / needs attention" row.
 *
 * `getTenantReadiness` is the richer view — it folds in the gov.il checklist
 * the web onboarding walks the user through, and upserts a self-report row as
 * a side effect. A read-only API call wants neither, so this reads the OAuth
 * authorization directly and says nothing about the checklist.
 */

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { shaamAuthorizations } from "@/db/schema";
import type { ShaamEnvironment } from "@/db/schema/shaam-authorizations";
import { getShaamConfig } from "./client";
import { RENEW_WINDOW_DAYS } from "./tenant-readiness";

export const TAX_AUTHORITY_CONNECTION_STATES = [
  /** Never authorized on this environment. */
  "not_connected",
  /** Authorization was started in the browser and not finished. */
  "pending",
  /** Live, with more than the renewal window left on the refresh token. */
  "connected",
  /** Live, but the refresh token lapses within the renewal window. */
  "expiring_soon",
  /** The refresh token lapsed; the business must re-authorize at gov.il. */
  "expired",
  /** Withdrawn, here or at gov.il. */
  "revoked",
  /** The last token exchange failed; `last_error_code` says how. */
  "error",
] as const;

export type TaxAuthorityConnectionState =
  (typeof TAX_AUTHORITY_CONNECTION_STATES)[number];

export interface TaxAuthorityConnection {
  object: "tax_authority_connection";
  /** True only for `connected` and `expiring_soon` — the states that can submit. */
  connected: boolean;
  state: TaxAuthorityConnectionState;
  /** Which Tax Authority environment this deployment talks to. */
  environment: ShaamEnvironment;
  authorized_at: string | null;
  /** When the refresh token lapses. Re-authorization is manual at gov.il. */
  expires_at: string | null;
  /** Whole days until `expires_at`, floored. Negative once it has passed. */
  days_until_expiry: number | null;
  /** Upstream error code from the last failed exchange, for support. */
  last_error_code: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export async function taxAuthorityConnectionFor(
  businessEntityId: string,
): Promise<TaxAuthorityConnection> {
  const environment = getShaamConfig().environment;
  const row = await db.query.shaamAuthorizations.findFirst({
    where: and(
      eq(shaamAuthorizations.businessEntityId, businessEntityId),
      eq(shaamAuthorizations.environment, environment),
    ),
    columns: {
      status: true,
      authorizedAt: true,
      refreshTokenExpiresAt: true,
      lastErrorCode: true,
    },
  });

  if (!row) {
    return {
      object: "tax_authority_connection",
      connected: false,
      state: "not_connected",
      environment,
      authorized_at: null,
      expires_at: null,
      days_until_expiry: null,
      last_error_code: null,
    };
  }

  const expiresAt = row.refreshTokenExpiresAt;
  const daysUntilExpiry = expiresAt
    ? Math.floor((expiresAt.getTime() - Date.now()) / DAY_MS)
    : null;
  const state = deriveState(row.status, daysUntilExpiry);

  return {
    object: "tax_authority_connection",
    connected: state === "connected" || state === "expiring_soon",
    state,
    environment,
    authorized_at: row.authorizedAt?.toISOString() ?? null,
    expires_at: expiresAt?.toISOString() ?? null,
    days_until_expiry: daysUntilExpiry,
    last_error_code: row.lastErrorCode ?? null,
  };
}

function deriveState(
  status: (typeof shaamAuthorizations.$inferSelect)["status"],
  daysUntilExpiry: number | null,
): TaxAuthorityConnectionState {
  switch (status) {
    case "PENDING":
      return "pending";
    case "REVOKED":
      return "revoked";
    case "ERROR":
      return "error";
    case "EXPIRED":
      return "expired";
    case "ACTIVE":
      // `shaam-expire-scan` flips lapsed rows to EXPIRED once a day, so an
      // ACTIVE row can still be past its refresh token between runs. Report
      // what the dates say rather than what the cron has got around to.
      if (daysUntilExpiry === null) return "connected";
      if (daysUntilExpiry < 0) return "expired";
      return daysUntilExpiry <= RENEW_WINDOW_DAYS ? "expiring_soon" : "connected";
  }
}
