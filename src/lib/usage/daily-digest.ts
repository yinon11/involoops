import "server-only";

import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { blockedAccountIds } from "@/lib/auth/blocked-accounts";
import {
  DEFAULT_MAX_OUTBOUND_DOCS_PER_ACCOUNT_PER_DAY,
  NEW_ACCOUNT_DAYS,
  NEW_ACCOUNT_MAX_OUTBOUND_DOCS_PER_DAY,
} from "@/lib/outbound/customer-daily-limit";
import { REQUESTED_ISSUING_TIERS } from "@/lib/outbound/issuing-tiers";

/**
 * Daily usage digest for the owner (`/api/cron/usage-digest`, 10:00 Israel).
 *
 * The last 24 hours against the daily average of the 7 days before them, for
 * real accounts only. Anything well above that average is listed first.
 * Reports only; changes nothing. Read-only queries.
 */

/** "Above normal": more than twice the prior 7-day daily average, and by at least 3. */
function aboveNormal(n: number, avg: number): boolean {
  return n > Math.max(avg * 2, avg + 3);
}

const list = (values: string[]): SQL =>
  sql.join(
    values.map((v) => sql`${v}`),
    sql`, `,
  );

/**
 * Real accounts: not admin, not blocked, and not flagged "exclude from stats"
 * (Admin > Users). Owner and test accounts are kept out by that flag, not by a
 * list of addresses here: this file is published in the public tree.
 */
function realUsers(): SQL {
  return sql`(SELECT * FROM users
    WHERE NOT exclude_from_stats AND NOT is_admin
      AND id::text NOT IN (${list(blockedAccountIds())}))`;
}

const num = (v: unknown): number => Number(v ?? 0) || 0;
const fmt = (n: number): string =>
  Number.isInteger(n) ? String(n) : n.toFixed(1);
const vs = (n: number, avg: number): string => `${n} (7d avg ${fmt(avg)})`;

async function rows<T extends Record<string, unknown>>(q: SQL): Promise<T[]> {
  return Array.from(await db.execute<T>(q)) as T[];
}

export interface UsageDigest {
  subject: string;
  text: string;
  flags: string[];
}

export async function buildUsageDigest(): Promise<UsageDigest> {
  const ru = realUsers();
  const blocked = blockedAccountIds();
  const tiers = [...REQUESTED_ISSUING_TIERS].sort((a, b) => b.perDay - a.perDay);
  const capCase = sql.join(
    [
      sql`CASE`,
      ...tiers.map(
        (t) =>
          sql`WHEN EXISTS (SELECT 1 FROM user_feature_grants g WHERE g.user_id = u.id AND g.revoked_at IS NULL AND g.feature = ${t.feature}) THEN ${t.perDay}::int`,
      ),
      sql`WHEN u.created_at > now() - make_interval(days => ${NEW_ACCOUNT_DAYS}) THEN ${NEW_ACCOUNT_MAX_OUTBOUND_DOCS_PER_DAY}::int`,
      sql`ELSE ${DEFAULT_MAX_OUTBOUND_DOCS_PER_ACCOUNT_PER_DAY}::int END`,
    ],
    sql` `,
  );

  const [
    signups,
    signupDomains,
    outbound,
    drafts,
    shaam,
    inbound,
    apiKeys,
    top,
    nearCap,
    errors,
    errorsAvg,
    blockedActivity,
    uploadJobs,
  ] = await Promise.all([
    rows<{ s24: unknown; avg7: unknown; verified24: unknown; onboarded24: unknown }>(sql`
      SELECT count(*) FILTER (WHERE created_at > now() - interval '24h') s24,
        count(*) FILTER (WHERE created_at <= now() - interval '24h' AND created_at > now() - interval '8 days') / 7.0 avg7,
        count(*) FILTER (WHERE created_at > now() - interval '24h' AND email_verified IS NOT NULL) verified24,
        count(*) FILTER (WHERE created_at > now() - interval '24h' AND onboarding_completed) onboarded24
      FROM ${ru} r`),
    rows<{ domain: string; n: unknown }>(sql`
      SELECT split_part(lower(email), '@', 2) domain, count(*) n
      FROM ${ru} r WHERE created_at > now() - interval '24h'
      GROUP BY 1 ORDER BY 2 DESC LIMIT 5`),
    rows<{ type: string; via: string; n24: unknown; avg7: unknown; users24: unknown }>(sql`
      SELECT o.document_type::text type, coalesce(o.created_via::text, '?') via,
        count(*) FILTER (WHERE o.issued_at > now() - interval '24h') n24,
        count(*) FILTER (WHERE o.issued_at <= now() - interval '24h') / 7.0 avg7,
        count(DISTINCT o.user_id) FILTER (WHERE o.issued_at > now() - interval '24h') users24
      FROM outbound_invoices o JOIN ${ru} u ON u.id = o.user_id
      WHERE o.deleted_at IS NULL AND o.issued_at > now() - interval '8 days'
      GROUP BY 1, 2 ORDER BY 3 DESC`),
    rows<{ n: unknown; users: unknown }>(sql`
      SELECT count(*) n, count(DISTINCT user_id) users FROM outbound_invoices
      WHERE status = 'draft' AND created_at > now() - interval '24h'
        AND user_id IN (SELECT id FROM ${ru} r)`),
    rows<{ s: string; n: unknown }>(sql`
      SELECT coalesce(shaam_status::text, 'none') s, count(*) n FROM outbound_invoices
      WHERE issued_at > now() - interval '24h' AND deleted_at IS NULL
        AND user_id IN (SELECT id FROM ${ru} r)
      GROUP BY 1 ORDER BY 2 DESC`),
    rows<{ src: string; st: string; n24: unknown; avg7: unknown; users24: unknown; llm24: unknown; llm_avg7: unknown }>(sql`
      SELECT coalesce(i.source::text, '?') src, coalesce(i.status::text, '?') st,
        count(*) FILTER (WHERE i.created_at > now() - interval '24h') n24,
        count(*) FILTER (WHERE i.created_at <= now() - interval '24h') / 7.0 avg7,
        count(DISTINCT i.user_id) FILTER (WHERE i.created_at > now() - interval '24h') users24,
        coalesce(sum(i.llm_cost_usd) FILTER (WHERE i.created_at > now() - interval '24h'), 0) llm24,
        coalesce(sum(i.llm_cost_usd) FILTER (WHERE i.created_at <= now() - interval '24h'), 0) / 7.0 llm_avg7
      FROM invoices i JOIN ${ru} u ON u.id = i.user_id
      WHERE i.created_at > now() - interval '8 days'
      GROUP BY 1, 2 ORDER BY 3 DESC`),
    rows<{ email: string; mode: string; new_key: boolean; used24: boolean; revoked: boolean }>(sql`
      SELECT u.email, k.mode::text mode,
        k.created_at > now() - interval '24h' new_key,
        coalesce(k.last_used_at > now() - interval '24h', false) used24,
        k.revoked_at IS NOT NULL revoked
      FROM api_keys k JOIN ${ru} u ON u.id = k.user_id
      WHERE k.last_used_at > now() - interval '24h' OR k.created_at > now() - interval '24h'
      ORDER BY k.last_used_at DESC NULLS LAST`),
    rows<{ email: string; joined: string; issued24: unknown; api24: unknown; inbound24: unknown }>(sql`
      SELECT * FROM (
        SELECT u.email, to_char(u.created_at, 'YYYY-MM-DD') joined,
          (SELECT count(*) FROM outbound_invoices o WHERE o.user_id = u.id AND o.deleted_at IS NULL AND o.issued_at > now() - interval '24h') issued24,
          (SELECT count(*) FROM outbound_invoices o WHERE o.user_id = u.id AND o.deleted_at IS NULL AND o.issued_at > now() - interval '24h' AND o.created_via = 'api') api24,
          (SELECT count(*) FROM invoices i WHERE i.user_id = u.id AND i.created_at > now() - interval '24h') inbound24
        FROM ${ru} u) t
      WHERE issued24 + inbound24 > 0
      ORDER BY issued24 + inbound24 DESC LIMIT 10`),
    // Issued per Israel day (today and yesterday) at 50% or more of the cap.
    rows<{ email: string; il_day: string; issued: unknown; cap: unknown }>(sql`
      SELECT * FROM (
        SELECT u.email, to_char((o.issued_at AT TIME ZONE 'Asia/Jerusalem')::date, 'YYYY-MM-DD') il_day,
          count(*) issued, ${capCase} cap
        FROM outbound_invoices o JOIN ${ru} u ON u.id = o.user_id
        WHERE o.deleted_at IS NULL
          AND o.issued_at > (date_trunc('day', now() AT TIME ZONE 'Asia/Jerusalem') - interval '1 day') AT TIME ZONE 'Asia/Jerusalem'
        GROUP BY u.id, u.email, u.created_at, 2) t
      WHERE issued >= cap * 0.5
      ORDER BY issued::float / cap DESC LIMIT 15`),
    rows<{ key: string; n: unknown; fps: unknown; sample: string }>(sql`
      SELECT key, count(*) n, count(DISTINCT fingerprint) fps, left(min(message), 100) sample
      FROM error_events WHERE created_at > now() - interval '24h'
      GROUP BY 1 ORDER BY 2 DESC LIMIT 8`),
    rows<{ avg7: unknown }>(sql`
      SELECT count(*) / 7.0 avg7 FROM error_events
      WHERE created_at <= now() - interval '24h' AND created_at > now() - interval '8 days'`),
    rows<{ id: string; email: string; issued24: unknown; inbound24: unknown; key_used24: boolean }>(sql`
      SELECT u.id::text id, u.email,
        (SELECT count(*) FROM outbound_invoices o WHERE o.user_id = u.id AND o.issued_at > now() - interval '24h') issued24,
        (SELECT count(*) FROM invoices i WHERE i.user_id = u.id AND i.created_at > now() - interval '24h') inbound24,
        coalesce((SELECT max(last_used_at) FROM api_keys k WHERE k.user_id = u.id) > now() - interval '24h', false) key_used24
      FROM users u WHERE u.id::text IN (${list(blocked)})`),
    rows<{ status: string; n: unknown }>(sql`
      SELECT status::text status, count(*) n FROM upload_jobs
      WHERE created_at > now() - interval '24h' GROUP BY 1 ORDER BY 2 DESC`),
  ]);

  const flags: string[] = [];
  const out: string[] = [];

  // Signups
  const s = signups[0];
  const s24 = num(s?.s24);
  const sAvg = num(s?.avg7);
  if (aboveNormal(s24, sAvg)) flags.push(`Signups ${vs(s24, sAvg)}`);
  out.push(
    `SIGNUPS: ${vs(s24, sAvg)}, verified ${num(s?.verified24)}, onboarded ${num(s?.onboarded24)}`,
  );
  if (signupDomains.length > 0) {
    out.push(`  ${signupDomains.map((d) => `${d.domain} ${num(d.n)}`).join(", ")}`);
  }

  // Outbound
  const issued24 = outbound.reduce((a, r) => a + num(r.n24), 0);
  const issuedAvg = outbound.reduce((a, r) => a + num(r.avg7), 0);
  if (aboveNormal(issued24, issuedAvg)) {
    flags.push(`Documents issued ${vs(issued24, issuedAvg)}`);
  }
  out.push("");
  out.push(
    `DOCUMENTS ISSUED: ${vs(issued24, issuedAvg)}. Drafts created: ${num(drafts[0]?.n)} by ${num(drafts[0]?.users)} accounts`,
  );
  for (const r of outbound) {
    const n = num(r.n24);
    const avg = num(r.avg7);
    if (n === 0 && avg < 0.5) continue;
    const hot = aboveNormal(n, avg);
    if (hot) flags.push(`${r.type} via ${r.via}: ${vs(n, avg)}`);
    out.push(`  ${hot ? "! " : ""}${r.type} via ${r.via}: ${vs(n, avg)}, ${num(r.users24)} accounts`);
  }
  if (shaam.length > 0) {
    out.push(`  Tax Authority status: ${shaam.map((r) => `${r.s} ${num(r.n)}`).join(", ")}`);
  }

  // Inbound
  const in24 = inbound.reduce((a, r) => a + num(r.n24), 0);
  const inAvg = inbound.reduce((a, r) => a + num(r.avg7), 0);
  const llm24 = inbound.reduce((a, r) => a + num(r.llm24), 0);
  const llmAvg = inbound.reduce((a, r) => a + num(r.llm_avg7), 0);
  if (aboveNormal(in24, inAvg)) flags.push(`Inbound scans ${vs(in24, inAvg)}`);
  if (llm24 > Math.max(llmAvg * 2, llmAvg + 1)) {
    flags.push(`LLM cost $${llm24.toFixed(2)} (7d avg $${llmAvg.toFixed(2)})`);
  }
  out.push("");
  out.push(
    `INBOUND SCANS: ${vs(in24, inAvg)}, LLM cost $${llm24.toFixed(2)} (7d avg $${llmAvg.toFixed(2)})`,
  );
  for (const r of inbound) {
    if (num(r.n24) === 0) continue;
    out.push(`  ${r.src}/${r.st}: ${vs(num(r.n24), num(r.avg7))}, ${num(r.users24)} accounts`);
  }
  if (uploadJobs.length > 0) {
    out.push(`  Upload jobs: ${uploadJobs.map((r) => `${r.status} ${num(r.n)}`).join(", ")}`);
  }

  // API keys
  const usedAccounts = new Set(apiKeys.filter((k) => k.used24).map((k) => k.email));
  const newKeys = apiKeys.filter((k) => k.new_key);
  out.push("");
  out.push(`API KEYS: used by ${usedAccounts.size} accounts, ${newKeys.length} new keys`);
  for (const k of newKeys) {
    out.push(`  new: ${k.email} (${k.mode}${k.revoked ? ", revoked" : ""})`);
  }

  // Top accounts
  if (top.length > 0) {
    out.push("");
    out.push("TOP ACCOUNTS (issued / via API / inbound):");
    for (const t of top) {
      out.push(
        `  ${t.email} (joined ${t.joined}): ${num(t.issued24)} / ${num(t.api24)} / ${num(t.inbound24)}`,
      );
    }
  }

  // Near the daily cap
  out.push("");
  if (nearCap.length === 0) {
    out.push("NEAR DAILY CAP: none");
  } else {
    out.push("NEAR DAILY CAP (Israel day, issued of cap):");
    for (const r of nearCap) {
      const issued = num(r.issued);
      const cap = num(r.cap);
      if (issued >= cap) flags.push(`${r.email} hit the daily cap on ${r.il_day} (${issued}/${cap})`);
      out.push(`  ${issued >= cap ? "! " : ""}${r.email} ${r.il_day}: ${issued}/${cap}`);
    }
  }

  // Errors
  const err24 = errors.reduce((a, r) => a + num(r.n), 0);
  const errAvg = num(errorsAvg[0]?.avg7);
  if (aboveNormal(err24, errAvg)) flags.push(`Errors ${vs(err24, errAvg)}`);
  out.push("");
  out.push(`ERRORS: ${vs(err24, errAvg)}`);
  for (const e of errors) {
    out.push(`  ${e.key}: ${num(e.n)} (${num(e.fps)} kinds). ${e.sample}`);
  }

  // Blocked accounts must stay quiet
  const loud = blockedActivity.filter(
    (b) => num(b.issued24) > 0 || num(b.inbound24) > 0 || b.key_used24,
  );
  out.push("");
  if (loud.length === 0) {
    out.push(`BLOCKED ACCOUNTS: all ${blocked.length} quiet`);
  } else {
    out.push("BLOCKED ACCOUNTS: ACTIVE");
    for (const b of loud) {
      const what = `issued ${num(b.issued24)}, inbound ${num(b.inbound24)}${b.key_used24 ? ", API key used" : ""}`;
      flags.push(`Blocked account ${b.email} was active: ${what}`);
      out.push(`  ! ${b.email} (${b.id}): ${what}`);
    }
  }

  const when = new Date().toLocaleString("en-GB", {
    timeZone: "Asia/Jerusalem",
    dateStyle: "medium",
    timeStyle: "short",
  });
  const head = [
    `InvoLoops daily usage, 24h to ${when} (Israel). Real accounts only.`,
    "",
    flags.length === 0
      ? "Nothing above normal."
      : ["ABOVE NORMAL:", ...flags.map((f) => `- ${f}`)].join("\n"),
    "",
  ];
  const subject =
    flags.length === 0
      ? `InvoLoops daily usage: ${issued24} issued, ${in24} scans, ${s24} signups`
      : `InvoLoops daily usage: ${flags.length} above normal`;
  return { subject, text: [...head, ...out].join("\n"), flags };
}
