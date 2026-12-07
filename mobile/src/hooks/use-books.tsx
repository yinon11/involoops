import { useCallback, useMemo, useState } from "react";
import { useFocusEffect } from "expo-router";
import { strings } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import { ApiProblem, apiJson } from "@/utils/api";
import { asCategoryKey, type CategoryKey } from "@/utils/categories";

/** Cursor-paginated envelope every list endpoint returns. */
export interface Page<T> {
  data: T[];
  page?: { next_cursor: string | null; has_more: boolean };
}

/**
 * How a document reached the account, from the invoice record. The app only
 * draws a distinction between a few of these; `unknown` is rows that predate
 * the field on the server and could not be attributed, which is common on
 * older accounts — never render it as a guess.
 */
export type Source = "mobile" | "web" | "email" | "api" | "issued" | "unknown";

/** One row of `GET /api/v1/invoices`. */
export interface ExpenseRecord {
  id: string;
  status: string;
  vendor_name: string | null;
  suggested_vendor_name: string | null;
  invoice_number: string | null;
  invoice_date: string | null;
  amount: string;
  currency: string | null;
  vat_amount: string | null;
  amount_without_vat: string | null;
  description: string | null;
  /** Free-text label the extractor wrote; null when nothing classified it. */
  expense_category: string | null;
  /** That label folded into the fixed key set. Null exactly when the label is. */
  expense_category_key: string | null;
  source: Source;
  rejection_reason: string | null;
  file_name: string | null;
  preview_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface Capture {
  id: string;
  vendor: string | null;
  amount: number;
  currency: string;
  vat: number | null;
  status: string;
  /** Document date, falling back to when it was added. */
  date: Date;
  createdAt: Date;
  category: CategoryKey | null;
  source: Source;
  /** Still being read by the extraction pipeline. */
  processing: boolean;
  /** Waiting for the user: no category, no VAT, or not approved yet. */
  needsReview: boolean;
  /** Nothing left to do on this one. */
  complete: boolean;
  previewUrl: string | null;
}

function toNumber(value: string | null): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export interface Books {
  rows: Capture[];
  /** Currency of the rows on hand, for formatting this list's amounts. */
  currency: string;
  /** The three newest, for Home's "Recent captures". */
  recent: Capture[];
}

/**
 * The expense invoice list.
 *
 * Month totals, readiness, reclaimable VAT and the capture streak are NOT
 * derived here — they are whole-account figures and this hook only ever
 * holds the pages that have been fetched. `useBooksSummary` asks the server
 * for them instead.
 */
export function useBooks(limit = 100) {
  const { session } = useSession();
  const t = strings(session?.user.locale ?? "en");
  const [records, setRecords] = useState<ExpenseRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const page = await apiJson<Page<ExpenseRecord>>(`/api/v1/invoices?limit=${limit}`);
      setRecords(page.data);
      setCursor(page.page?.next_cursor ?? null);
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
      setRecords((current) => current ?? []);
    }
  }, [limit, t.error]);

  /** Next page, for the Invoices list's infinite scroll. */
  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await apiJson<Page<ExpenseRecord>>(
        `/api/v1/invoices?limit=${limit}&cursor=${encodeURIComponent(cursor)}`,
      );
      setRecords((current) => [...(current ?? []), ...page.data]);
      setCursor(page.page?.next_cursor ?? null);
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, limit, loadingMore, t.error]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  const books = useMemo<Books | null>(() => {
    if (!records) return null;
    const rows = records.map(toCapture);
    return { rows, currency: rows[0]?.currency ?? "ILS", recent: rows.slice(0, 3) };
  }, [records]);

  return {
    books,
    error,
    refreshing,
    refresh,
    reload: load,
    loadMore,
    loadingMore,
    hasMore: cursor !== null,
  };
}

/**
 * One API row as the list renders it.
 *
 * `complete` mirrors the server's own definition (see `GET /books`): approved,
 * with a category, a VAT amount, a document date and a total above zero. It is
 * recomputed here so a row's status pill reacts to an edit without waiting for
 * the summary to be refetched — the summary stays the authority for counts.
 */
export function toCapture(row: ExpenseRecord): Capture {
  const vendor = row.vendor_name || row.suggested_vendor_name || null;
  const vat = row.vat_amount === null ? null : toNumber(row.vat_amount);
  const amount = toNumber(row.amount);
  const processing = row.status === "processing";
  const category = asCategoryKey(row.expense_category_key);
  const dated = row.invoice_date
    ? new Date(`${row.invoice_date}T00:00:00`)
    : new Date(row.created_at);
  const complete =
    row.status === "approved" &&
    vat !== null &&
    category !== null &&
    amount > 0 &&
    Boolean(row.invoice_date);
  return {
    id: row.id,
    vendor,
    amount,
    currency: row.currency ?? "ILS",
    vat,
    status: row.status,
    date: dated,
    createdAt: new Date(row.created_at),
    category,
    source: row.source ?? "unknown",
    processing,
    needsReview: !processing && !complete && row.status !== "rejected",
    complete,
    previewUrl: row.preview_url,
  };
}
