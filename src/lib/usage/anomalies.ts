import "server-only";

import { sql } from "drizzle-orm";
import { db } from "@/db";
import { isBlockedAccount } from "@/lib/auth/blocked-accounts";

/**
 * Usage anomaly detection for the owner (`/api/cron/usage-anomalies`).
 *
 * Looks at the last 24 hours per account and flags anything far outside what
 * real accounts do. It only reports; it never blocks. The per-customer daily
 * cap (`src/lib/outbound/customer-daily-limit.ts`) does not see an account
 * spreading documents across many customers, or issuing with no customer at
 * all, so this is the net under that.
 *
 * Accounts with `exclude_from_stats` or `is_admin`, and blocked accounts, are
 * skipped.
 */
export const USAGE_ANOMALY_RULES = {
  /** Issued outbound documents in 24h, any account. */
  issuedPerDay: 30,
  /** Issued outbound documents in 24h, account younger than `newAccountDays`. */
  issuedPerDayNewAccount: 20,
  newAccountDays: 7,
  /** Issued outbound documents with no customer in 24h (the cap skips these). */
  issuedNoCustomerPerDay: 20,
  /** Inbound invoices added in 24h. */
  inboundPerDay: 150,
} as const;

export interface UsageAnomaly {
  userId: string;
  email: string;
  accountAgeDays: number;
  issued24h: number;
  issuedNoCustomer24h: number;
  customers24h: number;
  inbound24h: number;
  topClient: string | null;
  reasons: string[];
}

type Row = {
  user_id: string;
  email: string;
  age_days: number | string;
  issued: number | string;
  no_customer: number | string;
  customers: number | string;
  inbound: number | string;
  top_client: string | null;
};

export async function findUsageAnomalies(): Promise<UsageAnomaly[]> {
  const r = USAGE_ANOMALY_RULES;
  const rows = await db.execute<Row>(sql`
    WITH o AS (
      SELECT user_id,
             count(*) AS issued,
             count(*) FILTER (WHERE customer_id IS NULL) AS no_customer,
             count(DISTINCT customer_id) AS customers,
             mode() WITHIN GROUP (ORDER BY created_client) AS top_client
      FROM outbound_invoices
      WHERE issued_at >= now() - interval '24 hours'
        AND status <> 'draft' AND deleted_at IS NULL
      GROUP BY user_id
    ), i AS (
      SELECT user_id, count(*) AS inbound
      FROM invoices
      WHERE created_at >= now() - interval '24 hours'
      GROUP BY user_id
    )
    SELECT u.id AS user_id, u.email,
           floor(extract(epoch FROM now() - u.created_at) / 86400) AS age_days,
           coalesce(o.issued, 0) AS issued,
           coalesce(o.no_customer, 0) AS no_customer,
           coalesce(o.customers, 0) AS customers,
           coalesce(i.inbound, 0) AS inbound,
           o.top_client
    FROM users u
    LEFT JOIN o ON o.user_id = u.id
    LEFT JOIN i ON i.user_id = u.id
    WHERE NOT u.exclude_from_stats AND NOT u.is_admin
      AND (o.user_id IS NOT NULL OR i.user_id IS NOT NULL)
  `);

  const out: UsageAnomaly[] = [];
  for (const row of rows) {
    // Already suspended: nothing new to learn from an alert.
    if (isBlockedAccount(row.user_id)) continue;
    const a: UsageAnomaly = {
      userId: row.user_id,
      email: row.email,
      accountAgeDays: Number(row.age_days),
      issued24h: Number(row.issued),
      issuedNoCustomer24h: Number(row.no_customer),
      customers24h: Number(row.customers),
      inbound24h: Number(row.inbound),
      topClient: row.top_client,
      reasons: [],
    };
    if (a.issued24h >= r.issuedPerDay) {
      a.reasons.push(`${a.issued24h} documents issued in 24h`);
    } else if (
      a.accountAgeDays < r.newAccountDays &&
      a.issued24h >= r.issuedPerDayNewAccount
    ) {
      a.reasons.push(
        `${a.issued24h} documents issued in 24h by a ${a.accountAgeDays}-day-old account`,
      );
    }
    if (a.issuedNoCustomer24h >= r.issuedNoCustomerPerDay) {
      a.reasons.push(
        `${a.issuedNoCustomer24h} documents with no customer in 24h (not covered by the daily cap)`,
      );
    }
    if (a.inbound24h >= r.inboundPerDay) {
      a.reasons.push(`${a.inbound24h} inbound invoices added in 24h`);
    }
    if (a.reasons.length > 0) out.push(a);
  }
  return out;
}
