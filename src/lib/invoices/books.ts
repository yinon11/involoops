/**
 * The "how are my books doing this month" numbers.
 *
 * The phone app used to fetch 100 invoice rows and derive all of this on the
 * device, which made every figure a function of the first page: a user with
 * 140 documents this month got a readiness percentage over the 100 rows that
 * happened to come back. Everything here is computed over the whole month in
 * Postgres instead.
 *
 * Definitions, where they differ from that client-side pass (see
 * `docs/api/04-endpoints.md` for the contract):
 *
 *   - Only the expense side counts. Income rows, and the mirror rows of
 *     documents this business issued itself, have nothing to reclaim and no
 *     category to fill in.
 *   - Rejected documents are out of the denominator entirely. Counting them
 *     capped readiness below 100% forever: a rejected row can never become
 *     complete, so the month could not be finished.
 *   - Reclaimable VAT applies `vat_credit_percent` (private-vehicle fuel is
 *     66%, not 100%) and converts to the user's display currency, rather
 *     than adding up mixed-currency VAT and labelling the total with
 *     whichever currency the first row happened to carry.
 *   - "This month" buckets by document date, falling back to the capture
 *     date when the extractor never found one — the same rule the client
 *     used, so the month does not silently change shape.
 *
 * Calendar days are Israel civil days (see `src/lib/datetime/today.ts`):
 * these are Israeli tax documents, and a UTC day boundary puts anything
 * captured between midnight and 02:00/03:00 local on the wrong day — which
 * for a capture streak means breaking it on exactly the night someone stayed
 * up to do their bookkeeping.
 */

import { and, eq, gte, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { invoices } from "@/db/schema";
import { getUserDisplayCurrency } from "@/lib/display-currency";
import { sqlAmountInDisplayCurrency } from "@/lib/fx";
import { israelDateString, startOfIsraelDay } from "@/lib/datetime/today";

/** Days of history the streak scan looks back over. */
const STREAK_WINDOW_DAYS = 400;
/** Days in the capture strip the phone's home screen draws. */
const CAPTURE_STRIP_DAYS = 7;

export interface BooksCaptureDay {
  /** `YYYY-MM-DD`, Israel civil day. */
  date: string;
  /** Documents captured that day. */
  count: number;
}

export interface BooksSummary {
  object: "books_summary";
  /** The user's display currency; every money field below is in it. */
  currency: string;
  /** `YYYY-MM` — the month every `documents_*`, `vat_*` and expense figure covers. */
  month: string;
  /**
   * Share of this month's documents that need nothing more, as a whole
   * percentage. 100 only when `documents_to_go` is 0; the counts are the
   * authoritative figures.
   */
  readiness_percent: number;
  /** Documents dated in this month, rejected ones excluded. */
  documents_total: number;
  /** Of those, the ones that are approved and have category, VAT and a date. */
  documents_complete: number;
  /** `documents_total - documents_complete`. */
  documents_to_go: number;
  /** Input VAT on this month's documents, after `vat_credit_percent`. */
  vat_reclaimable: number;
  /** This month's expenses in any status — not the dashboard's approved-only figure. */
  month_expenses: number;
  /** Documents in ANY month still waiting on the user. Not month-scoped. */
  needs_review_count: number;
  /** Consecutive days up to today with at least one capture. */
  capture_streak_days: number;
  /** The last 7 Israel days, oldest first, including days with no captures. */
  capture_days: BooksCaptureDay[];
}

/**
 * Rows this summary is about: the expense side, excluding the mirrors of
 * documents this business issued itself.
 */
function expenseScope(userId: string) {
  return [
    eq(invoices.userId, userId),
    eq(invoices.type, "expense"),
    isNull(invoices.outboundInvoiceId),
  ];
}

/** Nothing left to do on this document. */
const isComplete = sql`(
  ${invoices.status} = 'approved'
  AND ${invoices.expenseCategory} IS NOT NULL
  AND ${invoices.vatAmount} IS NOT NULL
  AND ${invoices.invoiceDate} IS NOT NULL
  AND ${invoices.amount}::numeric > 0
)`;

/**
 * `created_at` is `timestamp without time zone` and the app container runs
 * in UTC, so the stored wall clock is UTC; read it back as an Israel day.
 */
const israelCaptureDay = sql<string>`(
  (${invoices.createdAt} AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jerusalem')::date
)`;

export async function booksSummaryForUser(userId: string): Promise<BooksSummary> {
  const now = new Date();
  const today = israelDateString(now);
  const month = today.slice(0, 7);
  const currency = await getUserDisplayCurrency(userId);

  const amountDisplay = sqlAmountInDisplayCurrency(
    sql`${invoices.amount}::numeric`,
    currency,
  );
  // `vat_credit_percent` defaults to 100, but a legacy row can hold NULL.
  const vatDisplay = sqlAmountInDisplayCurrency(
    sql`(${invoices.vatAmount}::numeric * coalesce(${invoices.vatCreditPercent}, 100) / 100.0)`,
    currency,
  );
  // Bucket by the document's own date, falling back to when it was captured.
  const bucketMonth = sql`to_char(
    coalesce(${invoices.invoiceDate}::date, ${israelCaptureDay}),
    'YYYY-MM'
  )`;

  const [monthRow] = await db
    .select({
      total: sql<number>`count(*)::int`,
      complete: sql<number>`count(*) FILTER (WHERE ${isComplete})::int`,
      vatReclaimable: sql<number>`coalesce(
        sum(${vatDisplay}) FILTER (WHERE ${invoices.status} <> 'processing'),
        0
      )::float`,
      expenses: sql<number>`coalesce(sum(${amountDisplay}), 0)::float`,
    })
    .from(invoices)
    .where(
      and(
        ...expenseScope(userId),
        // A rejected document can never become complete, so leaving it in
        // would cap readiness below 100% for the rest of the month.
        ne(invoices.status, "rejected"),
        sql`${bucketMonth} = ${month}`,
      ),
    );

  const [reviewRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(invoices)
    .where(
      and(
        ...expenseScope(userId),
        ne(invoices.status, "rejected"),
        ne(invoices.status, "processing"),
        sql`NOT ${isComplete}`,
      ),
    );

  const captureDays = await loadCaptureDays(userId, now);

  const total = monthRow?.total ?? 0;
  const complete = monthRow?.complete ?? 0;

  return {
    object: "books_summary",
    currency,
    month,
    readiness_percent: readinessPercent(complete, total),
    documents_total: total,
    documents_complete: complete,
    documents_to_go: total - complete,
    vat_reclaimable: roundMoney(monthRow?.vatReclaimable ?? 0),
    month_expenses: roundMoney(monthRow?.expenses ?? 0),
    needs_review_count: reviewRow?.count ?? 0,
    capture_streak_days: captureStreak(captureDays, today),
    capture_days: captureStrip(captureDays, now),
  };
}

/**
 * Captures per Israel day over the streak window, newest first. One row per
 * day the user added something, so at most `STREAK_WINDOW_DAYS` rows.
 *
 * Income uploads count: capturing a receipt is capturing a receipt. The
 * mirrors of issued documents do not — nobody photographed those.
 */
async function loadCaptureDays(
  userId: string,
  now: Date,
): Promise<BooksCaptureDay[]> {
  const windowStart = new Date(
    startOfIsraelDay(now).getTime() - (STREAK_WINDOW_DAYS - 1) * 86_400_000,
  );
  const rows = await db
    .select({
      day: sql<string>`${israelCaptureDay}::text`,
      count: sql<number>`count(*)::int`,
    })
    .from(invoices)
    .where(
      and(
        eq(invoices.userId, userId),
        isNull(invoices.outboundInvoiceId),
        gte(invoices.createdAt, windowStart),
      ),
    )
    .groupBy(israelCaptureDay)
    .orderBy(sql`1 DESC`);
  return rows.map((row) => ({ date: row.day, count: Number(row.count) }));
}

/**
 * Consecutive days up to today with at least one capture.
 *
 * Today being empty does not break a streak that ran through yesterday —
 * the number is a reason to keep going, and zeroing it at midnight would
 * punish the user for not having opened the app yet.
 */
function captureStreak(days: BooksCaptureDay[], today: string): number {
  const captured = new Set(days.map((day) => day.date));
  let streak = 0;
  let cursor = today;
  for (let back = 0; back < STREAK_WINDOW_DAYS; back += 1) {
    if (captured.has(cursor)) {
      streak += 1;
    } else if (back > 0) {
      break;
    }
    cursor = shiftDay(cursor, -1);
  }
  return streak;
}

/** The last 7 Israel days, oldest first, zero-filled. */
function captureStrip(days: BooksCaptureDay[], now: Date): BooksCaptureDay[] {
  const counts = new Map(days.map((day) => [day.date, day.count]));
  const startMs = startOfIsraelDay(now).getTime();
  return Array.from({ length: CAPTURE_STRIP_DAYS }, (_, index) => {
    const date = israelDateString(
      new Date(startMs - (CAPTURE_STRIP_DAYS - 1 - index) * 86_400_000),
    );
    return { date, count: counts.get(date) ?? 0 };
  });
}

/**
 * Calendar arithmetic on the date itself, so a DST transition inside the
 * window cannot drop or repeat a day in the streak.
 */
function shiftDay(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Whole percent, floored, so the ring only reads 100% when the month is
 * actually finished. `documents_to_go` is the figure to trust.
 */
function readinessPercent(complete: number, total: number): number {
  if (total === 0) return 0;
  if (complete >= total) return 100;
  return Math.min(99, Math.max(0, Math.floor((complete / total) * 100)));
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}
