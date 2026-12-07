import "server-only";

import { sql } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db";
import { isBlockedAccount } from "@/lib/auth/blocked-accounts";
import {
  SEND_LIMITS,
  createSendLedger,
  findOutsideLink,
  reserveSend,
  type SendLedger,
} from "./send-limits";
import { ALLOWED_SENDER_COUNTRY, senderCountry } from "./sender-country";
import { hasFeature } from "@/lib/features/has-feature";
import {
  alertDailyLimitReached,
  alertSharedLimitReached,
} from "./limit-alert";
import { FEATURES } from "@/lib/features/registry";

// On `globalThis` so every server bundle of this process shares one ledger.
const globalStore = globalThis as unknown as { __emailSendLedger?: SendLedger };
function ledger(): SendLedger {
  globalStore.__emailSendLedger ??= createSendLedger();
  return globalStore.__emailSendLedger;
}

type GuardResult = { ok: true } | { ok: false; error: string };

/**
 * Email may be asked for only from Israel, unless an admin opened it for the
 * account. A request whose country cannot be established counts as abroad.
 */
export async function checkSenderCountry(userId: string): Promise<GuardResult> {
  let country: string | null = null;
  try {
    country = senderCountry(await headers());
  } catch {
    // No request to read: treated as unknown.
  }
  if (country === ALLOWED_SENDER_COUNTRY) return { ok: true };
  if (await hasFeature(userId, FEATURES.EMAIL_OUTSIDE_ISRAEL)) {
    return { ok: true };
  }
  console.warn("[email-guard] refused from outside Israel", { userId, country });
  return {
    ok: false,
    error:
      "Sending email is only available from Israel. Contact support if you need to send from another country.",
  };
}

/**
 * Call right before sending an email whose recipient the user chose. On
 * `ok: true` the send is counted, whether or not it then succeeds.
 *
 * Invoice sends survive restarts through `document_audit_log`; attempts since
 * this process started are counted in memory (the app runs as one process).
 * Any database error propagates, so a failed check never lets a send through.
 */
export async function guardUserEmailSend(params: {
  userId: string;
  /** The document being sent, for invoice mail; null for other mail. */
  documentId: string | null;
  /** Text the user wrote that will appear in the email. */
  userText: string[];
  /**
   * Sent by a scheduled job or a payment notice, with no sender in the request.
   * Set by server code only, never from anything a client posted. The country
   * check is skipped; every other limit applies.
   */
  background?: boolean;
}): Promise<GuardResult> {
  if (isBlockedAccount(params.userId)) {
    return {
      ok: false,
      error: "Email sending is disabled for this account. Contact support.",
    };
  }

  // Phishing needs a link; our own mail text has none pointing elsewhere.
  const outsideLink = findOutsideLink(
    params.userText.join("\n"),
    process.env.AUTH_URL,
  );
  if (outsideLink) {
    return {
      ok: false,
      error: `Links to other websites aren't allowed in the email. Remove "${outsideLink.slice(0, 80)}" and send again.`,
    };
  }

  if (!params.background) {
    const from = await checkSenderCountry(params.userId);
    if (!from.ok) return from;
  }

  const state = ledger();
  const bootIso = new Date(state.startedAt).toISOString();

  const days = SEND_LIMITS.newAccountDays;
  const userRows = await db.execute<{
    email: string;
    is_new: boolean;
    abused: boolean;
  }>(sql`
    SELECT
      email,
      coalesce(created_at > now() - make_interval(days => ${days}::int), true)
        AS is_new,
      EXISTS (
        SELECT 1 FROM document_audit_log
        WHERE user_id = ${params.userId}::uuid
          AND created_at > now() - interval '90 days'
          AND event_payload->>'method' = 'email'
        GROUP BY date_trunc('day', created_at)
        HAVING count(*) > ${SEND_LIMITS.abuseSendsInOneDay}::int
      ) AS abused
    FROM users WHERE id = ${params.userId}::uuid
  `);
  const user = userRows[0];
  if (!user || user.abused) {
    console.warn("[email-guard] blocked sender", { userId: params.userId });
    return {
      ok: false,
      error: "Email sending is disabled for this account. Contact support.",
    };
  }
  const fresh = user.is_new;

  const countRows = await db.execute<{
    account_hour: number;
    account_day: number;
    document_day: number;
    pool_day: number;
  }>(sql`
    SELECT
      count(*) FILTER (
        WHERE a.user_id = ${params.userId}::uuid
          AND a.created_at > now() - interval '1 hour'
      )::int AS account_hour,
      count(*) FILTER (
        WHERE a.user_id = ${params.userId}::uuid
      )::int AS account_day,
      count(*) FILTER (
        WHERE a.document_id = ${params.documentId}::uuid
      )::int AS document_day,
      count(*) FILTER (
        WHERE coalesce(
          u.created_at > now() - make_interval(days => ${days}::int), true
        ) = ${fresh}::boolean
      )::int AS pool_day
    FROM document_audit_log a
    JOIN users u ON u.id = a.user_id
    WHERE a.event_payload->>'method' = 'email'
      AND a.created_at > now() - interval '1 day'
      AND a.created_at < ${bootIso}::timestamptz
  `);
  const counts = countRows[0];

  const decision = reserveSend(
    state,
    {
      accountLastHour: counts.account_hour,
      accountLastDay: counts.account_day,
      documentLastDay: counts.document_day,
      poolLastDay: counts.pool_day,
    },
    {
      userId: params.userId,
      documentId: params.documentId,
      isNewAccount: fresh,
    },
  );
  if (decision.dailyMax !== undefined) {
    // Not awaited: the sender does not wait for our alert.
    void alertDailyLimitReached({
      userId: params.userId,
      accountEmail: user.email,
      dailyMax: decision.dailyMax,
      isNewAccount: fresh,
    });
  }
  if (decision.poolMax !== undefined) {
    void alertSharedLimitReached({
      poolMax: decision.poolMax,
      isNewAccount: fresh,
      accountEmail: user.email,
    });
  }
  if (!decision.ok) {
    console.warn("[email-guard] limit reached", {
      userId: params.userId,
      reason: decision.reason,
    });
    return { ok: false, error: decision.error };
  }
  return { ok: true };
}
