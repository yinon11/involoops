import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { blockedAccountIds } from "@/lib/auth/blocked-accounts";
import type { AlertItem, DailyPoint, HealthItem, Kpi, RangeKey, UsageBreakdown } from "./types";

/**
 * Live numbers for the admin dashboard, alert strip and health card.
 *
 * Conventions shared by every query here:
 *  - Sandbox documents (`sandbox_document`) and soft-deleted documents never
 *    count. ITA submissions count only in the PROD environment.
 *  - "Incoming" means `invoices` rows of type `expense` that weren't
 *    rejected. The same table holds income rows mirroring issued documents.
 *  - Days are Israel days (Asia/Jerusalem). `timestamp` columns without a
 *    time zone hold UTC, so they are read as UTC first.
 *  - "Cost to us" is LLM cost on accounts without their own Claude key. It
 *    uses the account's key setting *now*, not at the time of the call — the
 *    invoice row does not record which key was used.
 *  - MRR counts Stripe-backed active subscriptions at the plan's monthly
 *    price (USD). Admin-granted plans have no Stripe subscription and are
 *    left out. There is no history table, so MRR has no comparison.
 *  - "Customers" are accounts that count as real: not admin, not flagged
 *    "exclude from stats" (Admin > Users, which is how owner and test
 *    accounts stay out), and not in `src/lib/auth/blocked-accounts.ts`.
 *  - Nothing here may throw into a page: the alert strip wraps every admin
 *    page. Entry points catch, log, and return an empty result.
 */

const TZ = "Asia/Jerusalem";
const DAY = 86_400_000;
const RANGES = ["today", "d7", "d30"] as const;

const ts = (d: Date) => sql`${d.toISOString()}::timestamptz`;
/** A UTC `timestamp` (no time zone) column as an instant. */
const utc = (col: string) => sql.raw(`(${col} AT TIME ZONE 'UTC')`);
const tz = (col: string) => sql.raw(col);

type Row = Record<string, unknown>;
async function rows(q: SQL): Promise<Row[]> {
  return (await db.execute(q)) as unknown as Row[];
}
const num = (v: unknown) => (v == null ? 0 : Number(v));
const pl = (n: number, one: string, many: string) => (n === 1 ? one : many);

interface Window {
  from: Date;
  to: Date;
  prevFrom: Date;
  prevTo: Date;
}
type Windows = Record<RangeKey, Window>;

async function windows(now: Date): Promise<Windows> {
  const [r] = await rows(
    sql`SELECT (date_trunc('day', now() AT TIME ZONE ${TZ}) AT TIME ZONE ${TZ}) AS today_start`,
  );
  const todayStart = new Date(r.today_start as string | Date);
  const back = (d: Date, ms: number) => new Date(d.getTime() - ms);
  return {
    // Today so far vs yesterday up to the same time of day.
    today: { from: todayStart, to: now, prevFrom: back(todayStart, DAY), prevTo: back(now, DAY) },
    d7: { from: back(now, 7 * DAY), to: now, prevFrom: back(now, 14 * DAY), prevTo: back(now, 7 * DAY) },
    d30: { from: back(now, 30 * DAY), to: now, prevFrom: back(now, 60 * DAY), prevTo: back(now, 30 * DAY) },
  };
}

/**
 * Six aggregate columns — current and previous window for each range — named
 * `<prefix>_<range>_cur|prev`. `agg` receives the window predicate.
 */
function windowCols(prefix: string, at: SQL, w: Windows, agg: (inWindow: SQL) => SQL): SQL {
  const parts: SQL[] = [];
  for (const k of RANGES) {
    const x = w[k];
    parts.push(sql`${agg(sql`${at} >= ${ts(x.from)} AND ${at} < ${ts(x.to)}`)} AS ${sql.raw(`${prefix}_${k}_cur`)}`);
    parts.push(sql`${agg(sql`${at} >= ${ts(x.prevFrom)} AND ${at} < ${ts(x.prevTo)}`)} AS ${sql.raw(`${prefix}_${k}_prev`)}`);
  }
  return sql.join(parts, sql`, `);
}
const countIf = (cond?: SQL) => (inWindow: SQL) =>
  cond ? sql`count(*) FILTER (WHERE ${inWindow} AND ${cond})` : sql`count(*) FILTER (WHERE ${inWindow})`;

type PerRange = Record<RangeKey, { cur: number; prev: number }>;
function perRange(r: Row, prefix: string): PerRange {
  const out = {} as PerRange;
  for (const k of RANGES) out[k] = { cur: num(r[`${prefix}_${k}_cur`]), prev: num(r[`${prefix}_${k}_prev`]) };
  return out;
}
const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

/** `AND id NOT IN (<blocked ids>)`, or nothing when no account is blocked. */
function notBlocked(col = "id"): SQL {
  const ids = blockedAccountIds();
  if (ids.length === 0) return sql``;
  return sql`AND ${sql.raw(col)}::text NOT IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})`;
}

/* ------------------------------- Dashboard ------------------------------- */

export interface DashboardData {
  kpis: Record<RangeKey, Kpi[]>;
  daily: DailyPoint[];
  dailyAiCost: number[];
  aiSplit: { own: number; platform: number };
}

export async function getDashboard(now = new Date()): Promise<DashboardData> {
  const w = await windows(now);
  // Every KPI query is bounded to the widest window it can need.
  const since = ts(new Date(now.getTime() - 61 * DAY));

  const [users, active, issued, read, ita, email, cost, mrr, daily, split, customers] = await Promise.all([
    rows(sql`SELECT ${windowCols("n", utc("created_at"), w, countIf())}
             FROM users WHERE ${utc("created_at")} >= ${since}`),

    rows(sql`
      WITH activity AS (
        SELECT user_id, ${utc("created_at")} AS at FROM outbound_invoices
         WHERE status <> 'draft' AND deleted_at IS NULL AND NOT sandbox_document AND ${utc("created_at")} >= ${since}
        UNION ALL
        -- Expense rows only: the table also holds income rows that mirror
        -- issued documents (src/lib/outbound/income-mirror.ts).
        SELECT user_id, ${utc("created_at")} AS at FROM invoices
         WHERE type = 'expense' AND status <> 'rejected' AND ${utc("created_at")} >= ${since}
      )
      SELECT ${windowCols("n", sql`at`, w, (f) => sql`count(DISTINCT user_id) FILTER (WHERE ${f})`)} FROM activity`),

    rows(sql`SELECT ${windowCols("n", tz("issued_at"), w, countIf())}
             FROM outbound_invoices
             WHERE issued_at >= ${since} AND status <> 'draft' AND NOT sandbox_document AND deleted_at IS NULL`),

    rows(sql`SELECT ${windowCols("n", utc("created_at"), w, countIf())}
             FROM invoices WHERE ${utc("created_at")} >= ${since} AND llm_input_tokens > 0`),

    // Approval rate over documents the ITA has decided on (or we gave up on).
    rows(sql`SELECT
               ${windowCols("ok", tz("shaam_submitted_at"), w, countIf(sql`shaam_status = 'APPROVED'`))},
               ${windowCols("all", tz("shaam_submitted_at"), w, countIf(sql`shaam_status IN ('APPROVED','REJECTED','UNRESOLVED','ISSUED_WITHOUT_ALLOCATION','CANCELLED_AFTER_REJECTION')`))}
             FROM outbound_invoices
             WHERE shaam_submitted_at >= ${since} AND NOT sandbox_document AND deleted_at IS NULL`),

    // Delivery rate = 1 − (bounced + complained + failed) / attempted.
    rows(sql`SELECT
               ${windowCols("bad", utc("sent_at"), w, countIf(sql`status IN ('bounced','complained','failed')`))},
               ${windowCols("all", utc("sent_at"), w, countIf(sql`status IN ('sent','delivered','bounced','complained','failed')`))}
             FROM email_logs WHERE ${utc("sent_at")} >= ${since}`),

    rows(sql`SELECT ${windowCols("usd", utc("i.created_at"), w, (f) => sql`coalesce(sum(i.llm_cost_usd) FILTER (WHERE ${f}), 0)`)}
             FROM invoices i JOIN users u ON u.id = i.user_id
             WHERE ${utc("i.created_at")} >= ${since} AND u.anthropic_api_key_ciphertext IS NULL`),

    rows(sql`SELECT coalesce(sum(t.price_monthly), 0) AS usd
             FROM user_subscriptions s JOIN pricing_tiers t ON t.id = s.pricing_tier_id
             WHERE s.status = 'active' AND s.stripe_subscription_id IS NOT NULL`),

    rows(sql`
      WITH days AS (
        SELECT generate_series((now() AT TIME ZONE ${TZ})::date - 29, (now() AT TIME ZONE ${TZ})::date, interval '1 day')::date AS d
      ),
      o AS (
        SELECT (issued_at AT TIME ZONE ${TZ})::date AS d, count(*) AS n FROM outbound_invoices
         WHERE issued_at >= now() - interval '31 days' AND status <> 'draft' AND NOT sandbox_document AND deleted_at IS NULL
         GROUP BY 1
      ),
      i AS (
        SELECT (${utc("i.created_at")} AT TIME ZONE ${TZ})::date AS d,
               count(*) FILTER (WHERE i.type = 'expense' AND i.status <> 'rejected') AS n,
               coalesce(sum(i.llm_cost_usd) FILTER (WHERE u.anthropic_api_key_ciphertext IS NULL), 0) AS usd
          FROM invoices i JOIN users u ON u.id = i.user_id
         WHERE ${utc("i.created_at")} >= now() - interval '31 days'
         GROUP BY 1
      ),
      s AS (
        SELECT (${utc("created_at")} AT TIME ZONE ${TZ})::date AS d, count(*) AS n FROM users
         WHERE ${utc("created_at")} >= now() - interval '31 days' GROUP BY 1
      ),
      -- Customers (same filter as the Customers tile) at the end of each day.
      c AS (
        SELECT days.d, count(u.id) AS n
          FROM days LEFT JOIN users u
            ON (${utc("u.created_at")} AT TIME ZONE ${TZ})::date <= days.d
           AND NOT u.exclude_from_stats AND NOT u.is_admin ${notBlocked("u.id")}
         GROUP BY days.d
      )
      SELECT days.d, coalesce(o.n, 0) AS outgoing, coalesce(i.n, 0) AS incoming,
             coalesce(s.n, 0) AS signups, coalesce(i.usd, 0) AS usd, coalesce(c.n, 0) AS customers
        FROM days LEFT JOIN o ON o.d = days.d LEFT JOIN i ON i.d = days.d LEFT JOIN s ON s.d = days.d
             LEFT JOIN c ON c.d = days.d
       ORDER BY days.d`),

    rows(sql`SELECT
               count(*) FILTER (WHERE u.anthropic_api_key_ciphertext IS NOT NULL) AS own,
               count(*) FILTER (WHERE u.anthropic_api_key_ciphertext IS NULL) AS platform
             FROM invoices i JOIN users u ON u.id = i.user_id
             WHERE i.llm_input_tokens > 0 AND ${utc("i.created_at")} >= ${ts(new Date(now.getTime() - 30 * DAY))}`),

    // Total now, and the total as it stood when each window began.
    rows(sql`SELECT count(*) AS now,
               ${sql.join(
                 RANGES.map((k) => sql`count(*) FILTER (WHERE ${utc("created_at")} < ${ts(w[k].from)}) AS ${sql.raw(`at_${k}`)}`),
                 sql`, `,
               )}
             FROM users
             WHERE NOT exclude_from_stats AND NOT is_admin ${notBlocked()}`),
  ]);

  const dailyPoints: DailyPoint[] = daily.map((r) => ({
    // Noon UTC of the Israel date: stable label in any viewer time zone.
    date: Date.parse(`${String(r.d instanceof Date ? r.d.toISOString().slice(0, 10) : r.d).slice(0, 10)}T12:00:00Z`),
    outgoing: num(r.outgoing),
    incoming: num(r.incoming),
    signups: num(r.signups),
    customers: num(r.customers),
  }));
  const dailyAiCost = daily.map((r) => num(r.usd));

  const u = perRange(users[0], "n");
  const a = perRange(active[0], "n");
  const is = perRange(issued[0], "n");
  const rd = perRange(read[0], "n");
  const itaOk = perRange(ita[0], "ok");
  const itaAll = perRange(ita[0], "all");
  const emBad = perRange(email[0], "bad");
  const emAll = perRange(email[0], "all");
  const usd = perRange(cost[0], "usd");
  const mrrUsd = num(mrr[0]?.usd);
  const customersNow = num(customers[0]?.now);

  const spark = (k: RangeKey, pick: (p: DailyPoint) => number) =>
    dailyPoints.slice(k === "d30" ? -30 : -7).map(pick);
  const deliveryRate = (bad: number, all: number) => (all > 0 ? 1 - bad / all : null);

  const kpis = {} as Record<RangeKey, Kpi[]>;
  for (const k of RANGES) {
    kpis[k] = [
      { key: "customers", value: customersNow, previous: num(customers[0]?.[`at_${k}`]), format: "int" },
      { key: "signups", value: u[k].cur, previous: u[k].prev, format: "int", spark: spark(k, (p) => p.signups) },
      { key: "activeBusinesses", value: a[k].cur, previous: a[k].prev, format: "int", spark: spark(k, (p) => p.outgoing + p.incoming) },
      { key: "invoicesIssued", value: is[k].cur, previous: is[k].prev, format: "int", spark: spark(k, (p) => p.outgoing) },
      { key: "invoicesRead", value: rd[k].cur, previous: rd[k].prev, format: "int", spark: spark(k, (p) => p.incoming) },
      { key: "itaSuccess", value: ratio(itaOk[k].cur, itaAll[k].cur), previous: ratio(itaOk[k].prev, itaAll[k].prev), format: "pct" },
      { key: "emailDelivery", value: deliveryRate(emBad[k].cur, emAll[k].cur), previous: deliveryRate(emBad[k].prev, emAll[k].prev), format: "pct" },
      { key: "aiCost", value: usd[k].cur, previous: usd[k].prev, format: "money", invert: true, spark: dailyAiCost.slice(k === "d30" ? -30 : -7) },
      { key: "mrr", value: mrrUsd, previous: null, format: "money" },
    ];
  }

  return {
    kpis,
    daily: dailyPoints,
    dailyAiCost,
    aiSplit: { own: num(split[0]?.own), platform: num(split[0]?.platform) },
  };
}

/* ------------------------- Attention and alerts -------------------------- */

/**
 * Things a person should act on, most severe first. Feeds the dashboard's
 * "Needs attention" card and the alert strip on every admin page.
 */
export async function getAttention(): Promise<AlertItem[]> {
  try {
    const [r] = await rows(sql`
      SELECT
        (SELECT count(*) FROM shaam_submissions
          WHERE environment = 'PROD' AND submitted_at >= now() - interval '1 hour'
            AND response_status IN ('TIMEOUT','NETWORK_ERROR')) AS ita_transport_1h,
        (SELECT count(*) FROM shaam_submissions
          WHERE environment = 'PROD' AND submitted_at >= now() - interval '24 hours'
            AND response_status = 'REJECTED') AS ita_rejected_24h,
        (SELECT count(*) FROM outbound_invoices
          WHERE shaam_status = 'UNRESOLVED' AND NOT sandbox_document AND deleted_at IS NULL) AS ita_unresolved,
        (SELECT count(*) FROM email_logs
          WHERE status = 'complained' AND (sent_at AT TIME ZONE 'UTC') >= now() - interval '24 hours') AS complaints_24h,
        (SELECT count(*) FILTER (WHERE status = 'bounced') FROM email_logs
          WHERE (sent_at AT TIME ZONE 'UTC') >= now() - interval '24 hours') AS bounced_24h,
        (SELECT count(*) FILTER (WHERE status IN ('sent','delivered','bounced','complained','failed')) FROM email_logs
          WHERE (sent_at AT TIME ZONE 'UTC') >= now() - interval '24 hours') AS sent_24h,
        (SELECT count(*) FROM user_subscriptions WHERE status = 'past_due') AS past_due
    `);
    const n = (k: string) => num(r[k]);
    const out: AlertItem[] = [];

    if (n("ita_transport_1h") > 0) {
      out.push({
        id: "ita-transport",
        severity: "danger",
        area: "ita",
        title: {
          en: `${n("ita_transport_1h")} ${pl(n("ita_transport_1h"), "ITA submission", "ITA submissions")} timed out or could not connect in the last hour`,
          he: `${n("ita_transport_1h")} שליחות לרשות המסים נכשלו בחיבור או בזמן תגובה בשעה האחרונה`,
        },
        href: "/admin/shaam",
      });
    }
    if (n("ita_unresolved") > 0) {
      out.push({
        id: "ita-unresolved",
        severity: "warning",
        area: "ita",
        title: {
          en: `${n("ita_unresolved")} ${pl(n("ita_unresolved"), "document", "documents")} ran out of ITA retries without an answer`,
          he: `${n("ita_unresolved")} מסמכים מיצו את ניסיונות השליחה לרשות המסים בלי תשובה`,
        },
        href: "/admin/shaam",
      });
    }
    if (n("ita_rejected_24h") > 0) {
      out.push({
        id: "ita-rejected",
        severity: "warning",
        area: "ita",
        title: {
          en: `${n("ita_rejected_24h")} ITA ${pl(n("ita_rejected_24h"), "rejection", "rejections")} in the last 24 hours`,
          he: `${n("ita_rejected_24h")} דחיות מרשות המסים ב-24 השעות האחרונות`,
        },
        href: "/admin/shaam",
      });
    }
    const sent = n("sent_24h");
    const bounceRate = sent > 0 ? n("bounced_24h") / sent : 0;
    // SES puts an account under review at 5% bounces; warn well before.
    if (sent >= 20 && bounceRate >= 0.03) {
      out.push({
        id: "email-bounce",
        severity: bounceRate >= 0.05 ? "danger" : "warning",
        area: "email",
        title: {
          en: `Bounce rate ${(bounceRate * 100).toFixed(1)}% in the last 24 hours — SES reviews accounts at 5%`,
          he: `שיעור החזרות ${(bounceRate * 100).toFixed(1)}% ב-24 השעות האחרונות — SES בודק חשבונות מ-5%`,
        },
        href: "/admin/sent-emails",
      });
    }
    if (n("complaints_24h") > 0) {
      out.push({
        id: "email-complaints",
        severity: "warning",
        area: "email",
        title: {
          en: `${n("complaints_24h")} spam ${pl(n("complaints_24h"), "complaint", "complaints")} in the last 24 hours`,
          he: `${n("complaints_24h")} סימוני ספאם ב-24 השעות האחרונות`,
        },
        href: "/admin/sent-emails",
      });
    }
    if (n("past_due") > 0) {
      out.push({
        id: "past-due",
        severity: "warning",
        area: "billing",
        title: {
          en: `${n("past_due")} ${pl(n("past_due"), "subscription is", "subscriptions are")} past due after a failed payment`,
          he: `${n("past_due")} מנויים בפיגור לאחר תשלום שנכשל`,
        },
        href: "/admin/businesses?status=past_due",
      });
    }
    return out.sort((x, y) => (x.severity === y.severity ? 0 : x.severity === "danger" ? -1 : 1));
  } catch (err) {
    console.error("[admin-console] attention query failed", err);
    return [];
  }
}

/** What the console shell needs on every admin page. */
export async function getShellData(): Promise<{ now: number; alerts: AlertItem[] }> {
  return { now: Date.now(), alerts: await getAttention() };
}

/* --------------------------------- Usage -------------------------------- */

/**
 * How outgoing documents were created over the last 30 days: channel,
 * device class and OS (`outbound_invoices.created_*`). Drafts count: the
 * question is how people work, not what they issued. Rows from before the
 * columns existed are counted in `total` only.
 */
export async function getUsage(): Promise<UsageBreakdown> {
  const empty: UsageBreakdown = { total: 0, tracked: 0, via: [], device: [], os: [] };
  try {
    const r = await rows(sql`
      WITH base AS (
        SELECT created_via, created_device, created_os FROM outbound_invoices
         WHERE ${utc("created_at")} >= now() - interval '30 days' AND NOT sandbox_document AND deleted_at IS NULL
      )
      SELECT 'total' AS dim, NULL AS k, count(*) AS n FROM base
      UNION ALL SELECT 'via', created_via, count(*) FROM base WHERE created_via IS NOT NULL GROUP BY 2
      UNION ALL SELECT 'device', created_device, count(*) FROM base WHERE created_device IS NOT NULL GROUP BY 2
      UNION ALL SELECT 'os', created_os, count(*) FROM base WHERE created_os IS NOT NULL GROUP BY 2
    `);
    const out = { ...empty, via: [] as UsageBreakdown["via"], device: [] as UsageBreakdown["device"], os: [] as UsageBreakdown["os"] };
    for (const x of r) {
      const n = num(x.n);
      if (x.dim === "total") out.total = n;
      else if (x.dim === "via" || x.dim === "device" || x.dim === "os") out[x.dim].push({ key: String(x.k), n });
    }
    for (const list of [out.via, out.device, out.os]) list.sort((a, b) => b.n - a.n);
    out.tracked = out.via.reduce((a, b) => a + b.n, 0);
    return out;
  } catch (err) {
    console.error("[admin-console] usage query failed", err);
    return empty;
  }
}

/* -------------------------------- Health -------------------------------- */

/**
 * Only what this app can actually observe. Services with no signal yet are
 * reported as "not monitored" rather than guessed healthy.
 */
export async function getHealth(now = new Date()): Promise<HealthItem[]> {
  const at = now.getTime();
  const notMonitored = (key: string): HealthItem => ({ key, state: "notMonitored", detail: "", checkedAt: at });

  let dbItem: HealthItem;
  let ita: HealthItem;
  let ses: HealthItem;
  try {
    const t0 = performance.now();
    await rows(sql`SELECT 1`);
    const ms = Math.round(performance.now() - t0);
    dbItem = { key: "db", state: ms < 500 ? "healthy" : "degraded", detail: `${ms} ms`, checkedAt: at };

    const [r] = await rows(sql`
      SELECT
        (SELECT count(*) FROM shaam_submissions
          WHERE environment = 'PROD' AND submitted_at >= now() - interval '1 hour') AS ita_all,
        (SELECT count(*) FROM shaam_submissions
          WHERE environment = 'PROD' AND submitted_at >= now() - interval '1 hour'
            AND response_status IN ('TIMEOUT','NETWORK_ERROR')) AS ita_bad,
        (SELECT count(*) FILTER (WHERE status IN ('sent','delivered','bounced','complained','failed')) FROM email_logs
          WHERE (sent_at AT TIME ZONE 'UTC') >= now() - interval '24 hours') AS em_all,
        (SELECT count(*) FILTER (WHERE status IN ('bounced','complained','failed')) FROM email_logs
          WHERE (sent_at AT TIME ZONE 'UTC') >= now() - interval '24 hours') AS em_bad
    `);
    const itaAll = num(r.ita_all);
    const itaBad = num(r.ita_bad);
    ita = {
      key: "ita",
      state: itaBad === 0 ? "healthy" : itaAll >= 3 && itaBad === itaAll ? "down" : "degraded",
      detail: itaAll === 0 ? "0 / 1h" : `${itaBad} failed / ${itaAll} · 1h`,
      checkedAt: at,
    };
    const emAll = num(r.em_all);
    const emBad = num(r.em_bad);
    const emRate = emAll > 0 ? emBad / emAll : 0;
    ses = {
      key: "ses",
      state: emAll >= 20 && emRate >= 0.05 ? "degraded" : "healthy",
      detail: emAll === 0 ? "0 / 24h" : `${(emRate * 100).toFixed(1)}% not delivered · 24h`,
      checkedAt: at,
    };
  } catch (err) {
    console.error("[admin-console] health query failed", err);
    dbItem = { key: "db", state: "down", detail: "query failed", checkedAt: at };
    ita = notMonitored("ita");
    ses = notMonitored("ses");
  }

  return [
    // This page rendered, so the app server is up.
    { key: "app", state: "healthy", detail: "", checkedAt: at },
    dbItem,
    ses,
    ita,
    notMonitored("stripe"),
    notMonitored("anthropic"),
    notMonitored("s3"),
    notMonitored("backup"),
  ];
}
