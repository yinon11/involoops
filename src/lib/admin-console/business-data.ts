import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { isBlockedAccount } from "@/lib/auth/blocked-accounts";

/**
 * Live data for the admin console's Businesses list and business detail.
 *
 * A "business" is an account (`users`) plus its business entity — the schema
 * says entities are 1:1 with a user today. Accounts without an entity (expense
 * only) are businesses too; they just have no tax ID or ITA connection.
 *
 * Counting rules, shared with the rest of the app:
 *  - Outgoing = `outbound_invoices`, never drafts, sandbox or deleted rows.
 *  - Money issued follows `src/lib/outbound/income-mirror.ts`: tax invoices
 *    and invoice-receipts count, credit invoices subtract, status issued /
 *    sent / paid. An Osek Patur may not issue tax invoices, so its receipts
 *    count instead.
 *  - Incoming = `invoices` of type `expense`, not rejected. The same table
 *    also holds income rows that mirror issued documents (`source = 'issued'`)
 *    — those are not incoming.
 *  - Times in `timestamp` columns without a time zone are UTC.
 */

type Row = Record<string, unknown>;
async function rows(q: SQL): Promise<Row[]> {
  return (await db.execute(q)) as unknown as Row[];
}
const num = (v: unknown) => (v == null ? 0 : Number(v));
const str = (v: unknown) => (v == null ? null : String(v));
const ms = (v: unknown) => (v == null ? null : new Date(v as string | Date).getTime());

const utc = (col: string) => sql.raw(`(${col} AT TIME ZONE 'UTC')`);

const OUT_COUNTED = sql.raw(`o.status <> 'draft' AND NOT o.sandbox_document AND o.deleted_at IS NULL`);
const IN_COUNTED = sql.raw(`i.type = 'expense' AND i.status <> 'rejected'`);

export type ItaConnection = "connected" | "expired" | "error" | "pending" | "notConnected" | "notApplicable";
export type SubStatus = "active" | "past_due" | "canceled" | "free" | string;

export interface BusinessRow {
  id: string;
  name: string;
  ownerName: string | null;
  ownerEmail: string;
  taxId: string | null;
  entityType: string | null;
  country: string | null;
  plan: string | null;
  subStatus: SubStatus;
  signupAt: number | null;
  lastActiveAt: number | null;
  outgoingCount: number;
  incomingCount: number;
  ita: ItaConnection;
  keyMode: "own" | "platform";
  deletionScheduledFor: number | null;
  /** Documents per day (issued + received), last 30 Israel days, oldest first. */
  activity: number[];
  /** Second half of the 30 days is under half of the first half (and the first half had ≥ 5). */
  atRisk: boolean;
  /** Listed in `src/lib/auth/blocked-accounts.ts`: cannot sign in, use the API or send email. */
  suspended: boolean;
}

/**
 * Base rows for every account, or one. ITA state uses the PROD authorization
 * when one exists; an ACTIVE authorization whose refresh token has expired is
 * reported as expired.
 */
async function businessRows(onlyUserId?: string): Promise<BusinessRow[]> {
  const only = onlyUserId ? sql`AND u.id = ${onlyUserId}::uuid` : sql``;
  const base = await rows(sql`
    WITH ent AS (
      SELECT DISTINCT ON (owner_user_id) id, owner_user_id, legal_name, osek_murshe, entity_type, address
        FROM business_entities ORDER BY owner_user_id, created_at
    ),
    auth AS (
      SELECT DISTINCT ON (business_entity_id) business_entity_id, status, refresh_token_expires_at
        FROM shaam_authorizations
       ORDER BY business_entity_id, (environment = 'PROD') DESC, updated_at DESC
    ),
    sub AS (
      SELECT DISTINCT ON (s.user_id) s.user_id, s.status, t.name AS plan
        FROM user_subscriptions s LEFT JOIN pricing_tiers t ON t.id = s.pricing_tier_id
       ORDER BY s.user_id, s.updated_at DESC NULLS LAST
    ),
    outs AS (
      SELECT o.user_id, count(*) AS n, max(${utc("o.created_at")}) AS last_at
        FROM outbound_invoices o WHERE ${OUT_COUNTED} GROUP BY o.user_id
    ),
    ins AS (
      SELECT i.user_id, count(*) FILTER (WHERE ${IN_COUNTED}) AS n, max(${utc("i.created_at")}) AS last_at
        FROM invoices i GROUP BY i.user_id
    )
    SELECT u.id, u.email, u.name, u.company_name,
           ${utc("u.created_at")} AS signup_at,
           u.deletion_scheduled_for,
           (u.anthropic_api_key_ciphertext IS NOT NULL) AS own_key,
           ent.id AS entity_id, ent.legal_name, ent.osek_murshe, ent.entity_type, ent.address->>'country' AS country,
           auth.status AS auth_status, auth.refresh_token_expires_at,
           sub.status AS sub_status, sub.plan,
           coalesce(outs.n, 0) AS out_n, coalesce(ins.n, 0) AS in_n,
           greatest(outs.last_at, ins.last_at) AS last_at
      FROM users u
      LEFT JOIN ent ON ent.owner_user_id = u.id
      LEFT JOIN auth ON auth.business_entity_id = ent.id
      LEFT JOIN sub ON sub.user_id = u.id
      LEFT JOIN outs ON outs.user_id = u.id
      LEFT JOIN ins ON ins.user_id = u.id
     WHERE TRUE ${only}
     ORDER BY greatest(outs.last_at, ins.last_at) DESC NULLS LAST, u.created_at DESC`);

  const daily = await rows(sql`
    WITH ev AS (
      SELECT o.user_id, ${utc("o.created_at")} AS at FROM outbound_invoices o
       WHERE ${OUT_COUNTED} AND ${utc("o.created_at")} >= now() - interval '31 days'
      UNION ALL
      SELECT i.user_id, ${utc("i.created_at")} FROM invoices i
       WHERE ${IN_COUNTED} AND ${utc("i.created_at")} >= now() - interval '31 days'
    )
    SELECT ev.user_id,
           ((now() AT TIME ZONE 'Asia/Jerusalem')::date - (ev.at AT TIME ZONE 'Asia/Jerusalem')::date) AS days_ago,
           count(*) AS n
      FROM ev ${onlyUserId ? sql`WHERE ev.user_id = ${onlyUserId}::uuid` : sql``}
     GROUP BY 1, 2`);

  const activity = new Map<string, number[]>();
  for (const r of daily) {
    const ago = num(r.days_ago);
    if (ago < 0 || ago > 29) continue;
    const id = String(r.user_id);
    const arr = activity.get(id) ?? new Array(30).fill(0);
    arr[29 - ago] += num(r.n);
    activity.set(id, arr);
  }

  const now = Date.now();
  return base.map((r) => {
    const id = String(r.id);
    const act = activity.get(id) ?? new Array(30).fill(0);
    const firstHalf = act.slice(0, 15).reduce((a, b) => a + b, 0);
    const secondHalf = act.slice(15).reduce((a, b) => a + b, 0);
    const authStatus = str(r.auth_status);
    const refreshExp = ms(r.refresh_token_expires_at);
    let ita: ItaConnection;
    if (!r.entity_id) ita = "notApplicable";
    else if (!authStatus) ita = "notConnected";
    else if (authStatus === "ACTIVE") ita = refreshExp != null && refreshExp < now ? "expired" : "connected";
    else if (authStatus === "EXPIRED" || authStatus === "REVOKED") ita = "expired";
    else if (authStatus === "ERROR") ita = "error";
    else ita = "pending";
    return {
      id,
      name: str(r.legal_name) ?? str(r.company_name) ?? str(r.name) ?? String(r.email),
      ownerName: str(r.name),
      ownerEmail: String(r.email),
      taxId: str(r.osek_murshe),
      entityType: str(r.entity_type),
      country: str(r.country),
      plan: str(r.plan),
      subStatus: str(r.sub_status) ?? "free",
      signupAt: ms(r.signup_at),
      lastActiveAt: ms(r.last_at),
      outgoingCount: num(r.out_n),
      incomingCount: num(r.in_n),
      ita,
      keyMode: r.own_key ? "own" : "platform",
      deletionScheduledFor: ms(r.deletion_scheduled_for),
      activity: act,
      atRisk: firstHalf >= 5 && secondHalf < firstHalf / 2,
      suspended: isBlockedAccount(id),
    };
  });
}

export async function listBusinesses(): Promise<BusinessRow[]> {
  return businessRows();
}

/* ------------------------------ Detail ---------------------------------- */

export interface Money {
  currency: string;
  amount: number;
}

export interface InvoiceRow {
  id: string;
  direction: "out" | "in";
  number: string | null;
  counterparty: string | null;
  date: number | null;
  amount: number;
  currency: string;
  status: string;
  // outgoing
  documentType?: string;
  ita?: string;
  allocation?: string | null;
  sentAt?: number | null;
  /** How it was created (`src/lib/usage/client-info.ts`); null before tracking. */
  createdVia?: string | null;
  createdDevice?: string | null;
  createdOs?: string | null;
  createdBrowser?: string | null;
  createdClient?: string | null;
  // incoming
  source?: string | null;
  confidence?: number | null;
  aiCostUsd?: number;
}

export interface BusinessDetailData {
  business: BusinessRow;
  entity: { legalName: string; type: string; email: string | null; phone: string | null; city: string | null } | null;
  subscription: {
    plan: string | null;
    priceMonthly: number | null;
    status: string;
    periodEnd: number | null;
    canceledAt: number | null;
    stripeCustomerId: string | null;
    stripeSubscriptionId: string | null;
  } | null;
  totals: {
    issued: Money[];
    received: Money[];
    issuedCount: number;
    receivedCount: number;
    issued30: number;
    received30: number;
    dailyOut: number[];
    dailyIn: number[];
  };
  invoices: InvoiceRow[];
  customers: { id: string; name: string; taxId: string | null; invoices: number; totals: Money[]; last: number | null }[];
  members: { name: string | null; email: string; role: string; mfa: boolean; since: number | null; kind: "member" | "manager" }[];
  ownerMfa: boolean;
  email30: { attempted: number; bad: number };
  ai: { calls30: number; tokens30: number; cost30: number; callsAll: number; costAll: number; keyHint: string | null; keyValidatedAt: number | null };
  itaAuths: { environment: string; status: string; authorizedAt: number | null; refreshExpiresAt: number | null; lastRefreshedAt: number | null; lastError: string | null; lastErrorAt: number | null }[];
  itaRate30: { approved: number; decided: number };
  itaProblems: { id: string; number: string | null; status: string; code: string | null; message: string | null; at: number | null }[];
  activity: { at: number; kind: string; detail: string | null }[];
}

/** Money grouped by currency, largest first. */
function moneyList(rs: Row[]): Money[] {
  return rs
    .map((r) => ({ currency: String(r.currency ?? "ILS"), amount: num(r.amount) }))
    .filter((m) => m.amount !== 0)
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
}

const LIST_LIMIT = 200;

export async function getBusinessDetail(userId: string): Promise<BusinessDetailData | null> {
  // Reject anything that isn't a UUID before it reaches a ::uuid cast.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) return null;
  const [business] = await businessRows(userId);
  if (!business) return null;
  const id = sql`${userId}::uuid`;

  // Which documents count as money issued (see the file header).
  const issuedMoney = sql.raw(`
    o.status IN ('issued','sent','paid') AND NOT o.sandbox_document AND o.deleted_at IS NULL
    AND (o.document_type IN ('TAX_INVOICE','TAX_INVOICE_RECEIPT','CREDIT_INVOICE')
         OR (o.document_type = 'RECEIPT' AND be.entity_type = 'OSEK_PATUR'))`);
  const signedTotal = sql.raw(`CASE WHEN o.document_type = 'CREDIT_INVOICE' THEN -abs(o.total) ELSE o.total END`);

  const [
    entity, sub, issued, received, counts, dailyOut, dailyIn, outs, ins, customers, members, managers, email, ai, user, auths, rate, problems, activity,
  ] = await Promise.all([
    rows(sql`SELECT legal_name, entity_type, email, phone, address->>'city' AS city
               FROM business_entities WHERE owner_user_id = ${id} ORDER BY created_at LIMIT 1`),
    rows(sql`SELECT t.name AS plan, t.price_monthly, s.status, s.current_period_end, s.canceled_at,
                    s.stripe_customer_id, s.stripe_subscription_id
               FROM user_subscriptions s LEFT JOIN pricing_tiers t ON t.id = s.pricing_tier_id
              WHERE s.user_id = ${id} ORDER BY s.updated_at DESC NULLS LAST LIMIT 1`),
    rows(sql`SELECT coalesce(o.currency, 'ILS') AS currency, sum(${signedTotal}) AS amount
               FROM outbound_invoices o JOIN business_entities be ON be.id = o.business_entity_id
              WHERE o.user_id = ${id} AND ${issuedMoney} GROUP BY 1`),
    rows(sql`SELECT coalesce(i.currency, 'ILS') AS currency, sum(i.amount) AS amount
               FROM invoices i WHERE i.user_id = ${id} AND ${IN_COUNTED} GROUP BY 1`),
    rows(sql`SELECT
               (SELECT count(*) FROM outbound_invoices o WHERE o.user_id = ${id} AND ${OUT_COUNTED}) AS out_all,
               (SELECT count(*) FROM outbound_invoices o WHERE o.user_id = ${id} AND ${OUT_COUNTED}
                   AND ${utc("o.created_at")} >= now() - interval '30 days') AS out_30,
               (SELECT count(*) FROM invoices i WHERE i.user_id = ${id} AND ${IN_COUNTED}) AS in_all,
               (SELECT count(*) FROM invoices i WHERE i.user_id = ${id} AND ${IN_COUNTED}
                   AND ${utc("i.created_at")} >= now() - interval '30 days') AS in_30`),
    rows(sql`SELECT ((now() AT TIME ZONE 'Asia/Jerusalem')::date - (${utc("o.created_at")} AT TIME ZONE 'Asia/Jerusalem')::date) AS ago, count(*) AS n
               FROM outbound_invoices o WHERE o.user_id = ${id} AND ${OUT_COUNTED}
                AND ${utc("o.created_at")} >= now() - interval '31 days' GROUP BY 1`),
    rows(sql`SELECT ((now() AT TIME ZONE 'Asia/Jerusalem')::date - (${utc("i.created_at")} AT TIME ZONE 'Asia/Jerusalem')::date) AS ago, count(*) AS n
               FROM invoices i WHERE i.user_id = ${id} AND ${IN_COUNTED}
                AND ${utc("i.created_at")} >= now() - interval '31 days' GROUP BY 1`),
    rows(sql`SELECT o.id, coalesce(o.formatted_number, o.invoice_number) AS number, c.name AS customer,
                    o.invoice_date, o.total, coalesce(o.currency, 'ILS') AS currency, o.status, o.document_type,
                    o.shaam_status, o.allocation_number, o.sent_at,
                    o.created_via, o.created_device, o.created_os, o.created_browser, o.created_client
               FROM outbound_invoices o LEFT JOIN customers c ON c.id = o.customer_id
              WHERE o.user_id = ${id} AND ${OUT_COUNTED}
              ORDER BY o.invoice_date DESC, o.created_at DESC LIMIT ${LIST_LIMIT}`),
    rows(sql`SELECT i.id, i.invoice_number, coalesce(v.name, i.suggested_vendor_name) AS vendor,
                    i.invoice_date, ${utc("i.created_at")} AS created_at, i.amount, coalesce(i.currency, 'ILS') AS currency,
                    i.status, i.source, i.extraction_confidence, i.llm_cost_usd
               FROM invoices i LEFT JOIN vendors v ON v.id = i.vendor_id
              WHERE i.user_id = ${id} AND i.type = 'expense'
              ORDER BY i.created_at DESC LIMIT ${LIST_LIMIT}`),
    // Count every counted document; total only the money ones, credits negative.
    rows(sql`SELECT c.id, c.name, c.tax_id, count(o.id) AS n, max(o.invoice_date) AS last,
                    coalesce(json_agg(json_build_object('currency', coalesce(o.currency, 'ILS'), 'total', ${signedTotal}))
                             FILTER (WHERE o.id IS NOT NULL AND ${issuedMoney}), '[]') AS docs
               FROM customers c
               LEFT JOIN outbound_invoices o ON o.customer_id = c.id AND ${OUT_COUNTED}
               LEFT JOIN business_entities be ON be.id = o.business_entity_id
              WHERE c.user_id = ${id}
              GROUP BY c.id ORDER BY count(o.id) DESC, c.name LIMIT ${LIST_LIMIT}`),
    rows(sql`SELECT u.name, u.email, m.role, u.mfa_enabled, ${utc("m.created_at")} AS since
               FROM business_entity_members m
               JOIN business_entities be ON be.id = m.business_entity_id
               JOIN users u ON u.id = m.user_id
              WHERE be.owner_user_id = ${id} ORDER BY m.created_at`),
    rows(sql`SELECT u.name, u.email, u.mfa_enabled, ${utc("l.created_at")} AS since
               FROM account_links l JOIN users u ON u.id = l.manager_user_id
              WHERE l.managed_user_id = ${id} ORDER BY l.created_at`),
    rows(sql`SELECT count(*) FILTER (WHERE status IN ('sent','delivered','bounced','complained','failed')) AS attempted,
                    count(*) FILTER (WHERE status IN ('bounced','complained','failed')) AS bad
               FROM email_logs WHERE user_id = ${id} AND ${utc("sent_at")} >= now() - interval '30 days'`),
    rows(sql`SELECT
               count(*) FILTER (WHERE i.llm_input_tokens > 0 AND ${utc("i.created_at")} >= now() - interval '30 days') AS calls30,
               coalesce(sum(i.llm_input_tokens + i.llm_output_tokens) FILTER (WHERE ${utc("i.created_at")} >= now() - interval '30 days'), 0) AS tokens30,
               coalesce(sum(i.llm_cost_usd) FILTER (WHERE ${utc("i.created_at")} >= now() - interval '30 days'), 0) AS cost30,
               count(*) FILTER (WHERE i.llm_input_tokens > 0) AS calls_all,
               coalesce(sum(i.llm_cost_usd), 0) AS cost_all
               FROM invoices i WHERE i.user_id = ${id}`),
    rows(sql`SELECT anthropic_api_key_hint, anthropic_api_key_validated_at, mfa_enabled FROM users WHERE id = ${id}`),
    rows(sql`SELECT a.environment, a.status, a.authorized_at, a.refresh_token_expires_at, a.last_refreshed_at,
                    a.last_error_code, a.last_error_message, a.last_error_at
               FROM shaam_authorizations a JOIN business_entities be ON be.id = a.business_entity_id
              WHERE be.owner_user_id = ${id} ORDER BY (a.environment = 'PROD') DESC, a.updated_at DESC`),
    rows(sql`SELECT count(*) FILTER (WHERE shaam_status = 'APPROVED') AS approved,
                    count(*) FILTER (WHERE shaam_status IN ('APPROVED','REJECTED','UNRESOLVED','ISSUED_WITHOUT_ALLOCATION','CANCELLED_AFTER_REJECTION')) AS decided
               FROM outbound_invoices o
              WHERE o.user_id = ${id} AND NOT o.sandbox_document AND o.deleted_at IS NULL
                AND o.shaam_submitted_at >= now() - interval '30 days'`),
    rows(sql`SELECT o.id, coalesce(o.formatted_number, o.invoice_number) AS number, o.shaam_status,
                    o.shaam_last_error_code, o.shaam_last_error_message,
                    coalesce(o.shaam_response_at, o.shaam_submitted_at) AS at
               FROM outbound_invoices o
              WHERE o.user_id = ${id} AND NOT o.sandbox_document AND o.deleted_at IS NULL
                AND o.shaam_status IN ('REJECTED','UNRESOLVED','HELD','ISSUED_WITHOUT_ALLOCATION','CANCELLED_AFTER_REJECTION')
              ORDER BY coalesce(o.shaam_response_at, o.shaam_submitted_at) DESC NULLS LAST LIMIT 20`),
    rows(sql`
      SELECT * FROM (
        SELECT o.issued_at AS at, 'issued' AS kind, coalesce(o.formatted_number, o.invoice_number) AS detail
          FROM outbound_invoices o WHERE o.user_id = ${id} AND ${OUT_COUNTED} AND o.issued_at IS NOT NULL
        UNION ALL
        SELECT o.sent_at, 'sent', coalesce(o.formatted_number, o.invoice_number)
          FROM outbound_invoices o WHERE o.user_id = ${id} AND ${OUT_COUNTED} AND o.sent_at IS NOT NULL
        UNION ALL
        SELECT ${utc("i.created_at")}, 'received:' || coalesce(i.source, 'unknown'), coalesce(v.name, i.suggested_vendor_name)
          FROM invoices i LEFT JOIN vendors v ON v.id = i.vendor_id
         WHERE i.user_id = ${id} AND i.type = 'expense'
        UNION ALL
        SELECT ${utc("a.created_at")}, 'audit:' || a.action, NULL
          FROM audit_log a WHERE a.user_id = ${id}
        UNION ALL
        SELECT ${utc("u.created_at")}, 'signup', NULL FROM users u WHERE u.id = ${id}
      ) ev WHERE at IS NOT NULL ORDER BY at DESC LIMIT 100`),
  ]);

  const toDaily = (rs: Row[]) => {
    const arr = new Array(30).fill(0);
    for (const r of rs) {
      const ago = num(r.ago);
      if (ago >= 0 && ago <= 29) arr[29 - ago] += num(r.n);
    }
    return arr;
  };
  const dateMs = (v: unknown) => (v == null ? null : Date.parse(`${String(v instanceof Date ? v.toISOString() : v).slice(0, 10)}T12:00:00Z`));

  const invoices: InvoiceRow[] = [
    ...outs.map((r) => ({
      id: String(r.id),
      direction: "out" as const,
      number: str(r.number),
      counterparty: str(r.customer),
      date: dateMs(r.invoice_date),
      amount: num(r.total),
      currency: String(r.currency),
      status: String(r.status),
      documentType: String(r.document_type),
      ita: String(r.shaam_status),
      allocation: str(r.allocation_number),
      sentAt: ms(r.sent_at),
      createdVia: str(r.created_via),
      createdDevice: str(r.created_device),
      createdOs: str(r.created_os),
      createdBrowser: str(r.created_browser),
      createdClient: str(r.created_client),
    })),
    ...ins.map((r) => ({
      id: String(r.id),
      direction: "in" as const,
      number: str(r.invoice_number),
      counterparty: str(r.vendor),
      date: dateMs(r.invoice_date) ?? ms(r.created_at),
      amount: num(r.amount),
      currency: String(r.currency),
      status: String(r.status),
      source: str(r.source),
      confidence: r.extraction_confidence == null ? null : num(r.extraction_confidence),
      aiCostUsd: num(r.llm_cost_usd),
    })),
  ].sort((a, b) => (b.date ?? 0) - (a.date ?? 0));

  const e = entity[0];
  const s = sub[0];
  const c = counts[0];
  return {
    business,
    entity: e
      ? { legalName: String(e.legal_name), type: String(e.entity_type), email: str(e.email), phone: str(e.phone), city: str(e.city) }
      : null,
    subscription: s
      ? {
          plan: str(s.plan),
          priceMonthly: s.price_monthly == null ? null : num(s.price_monthly),
          status: String(s.status),
          periodEnd: ms(s.current_period_end),
          canceledAt: ms(s.canceled_at),
          stripeCustomerId: str(s.stripe_customer_id),
          stripeSubscriptionId: str(s.stripe_subscription_id),
        }
      : null,
    totals: {
      issued: moneyList(issued),
      received: moneyList(received),
      issuedCount: num(c.out_all),
      receivedCount: num(c.in_all),
      issued30: num(c.out_30),
      received30: num(c.in_30),
      dailyOut: toDaily(dailyOut),
      dailyIn: toDaily(dailyIn),
    },
    invoices,
    customers: customers.map((r) => {
      const byCur = new Map<string, number>();
      for (const d of (r.docs as { currency: string | null; total: string | number }[]) ?? []) {
        const k = d.currency ?? "ILS";
        byCur.set(k, (byCur.get(k) ?? 0) + Number(d.total));
      }
      return {
        id: String(r.id),
        name: String(r.name),
        taxId: str(r.tax_id),
        invoices: num(r.n),
        totals: [...byCur].map(([currency, amount]) => ({ currency, amount })).filter((m) => m.amount !== 0).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)),
        last: dateMs(r.last),
      };
    }),
    members: [
      ...members.map((r) => ({ name: str(r.name), email: String(r.email), role: String(r.role), mfa: !!r.mfa_enabled, since: ms(r.since), kind: "member" as const })),
      ...managers.map((r) => ({ name: str(r.name), email: String(r.email), role: "MANAGER", mfa: !!r.mfa_enabled, since: ms(r.since), kind: "manager" as const })),
    ],
    ownerMfa: !!user[0]?.mfa_enabled,
    email30: { attempted: num(email[0]?.attempted), bad: num(email[0]?.bad) },
    ai: {
      calls30: num(ai[0]?.calls30),
      tokens30: num(ai[0]?.tokens30),
      cost30: num(ai[0]?.cost30),
      callsAll: num(ai[0]?.calls_all),
      costAll: num(ai[0]?.cost_all),
      keyHint: str(user[0]?.anthropic_api_key_hint),
      keyValidatedAt: ms(user[0]?.anthropic_api_key_validated_at),
    },
    itaAuths: auths.map((r) => ({
      environment: String(r.environment),
      status: String(r.status),
      authorizedAt: ms(r.authorized_at),
      refreshExpiresAt: ms(r.refresh_token_expires_at),
      lastRefreshedAt: ms(r.last_refreshed_at),
      lastError: r.last_error_code || r.last_error_message ? [str(r.last_error_code), str(r.last_error_message)].filter(Boolean).join(" — ") : null,
      lastErrorAt: ms(r.last_error_at),
    })),
    itaRate30: { approved: num(rate[0]?.approved), decided: num(rate[0]?.decided) },
    itaProblems: problems.map((r) => ({
      id: String(r.id),
      number: str(r.number),
      status: String(r.shaam_status),
      code: str(r.shaam_last_error_code),
      message: str(r.shaam_last_error_message),
      at: ms(r.at),
    })),
    activity: activity.map((r) => ({ at: ms(r.at) ?? 0, kind: String(r.kind), detail: str(r.detail) })),
  };
}

/* ------------------------------- Search --------------------------------- */

export interface SearchHit {
  id: string;
  label: string;
  sub?: string;
  href: string;
}

/** ⌘K: accounts by name / email / company / tax ID, outgoing documents by number. */
export async function searchAdmin(q: string): Promise<{ businesses: SearchHit[]; invoices: SearchHit[] }> {
  const needle = q.trim();
  if (needle.length < 2) return { businesses: [], invoices: [] };
  const like = `%${needle.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  const [biz, docs] = await Promise.all([
    rows(sql`SELECT u.id, u.email, coalesce(be.legal_name, u.company_name, u.name, u.email) AS name, be.osek_murshe
               FROM users u LEFT JOIN business_entities be ON be.owner_user_id = u.id
              WHERE u.email ILIKE ${like} OR u.name ILIKE ${like} OR u.company_name ILIKE ${like}
                 OR be.legal_name ILIKE ${like} OR be.osek_murshe ILIKE ${like}
              ORDER BY u.created_at DESC LIMIT 6`),
    rows(sql`SELECT o.id, o.user_id, coalesce(o.formatted_number, o.invoice_number) AS number,
                    coalesce(be.legal_name, u.email) AS business, c.name AS customer
               FROM outbound_invoices o
               JOIN users u ON u.id = o.user_id
               LEFT JOIN business_entities be ON be.id = o.business_entity_id
               LEFT JOIN customers c ON c.id = o.customer_id
              WHERE o.deleted_at IS NULL AND NOT o.sandbox_document
                AND (o.formatted_number ILIKE ${like} OR o.invoice_number ILIKE ${like} OR o.allocation_number = ${needle})
              ORDER BY o.created_at DESC LIMIT 6`),
  ]);
  return {
    businesses: biz.map((r) => ({
      id: String(r.id),
      label: String(r.name),
      sub: [str(r.osek_murshe), String(r.email)].filter(Boolean).join(" · "),
      href: `/admin/businesses/${r.id}`,
    })),
    invoices: docs.map((r) => ({
      id: String(r.id),
      label: `#${str(r.number) ?? "—"}${r.customer ? ` · ${r.customer}` : ""}`,
      sub: String(r.business),
      href: `/admin/businesses/${r.user_id}?tab=invoices&dir=out`,
    })),
  };
}
