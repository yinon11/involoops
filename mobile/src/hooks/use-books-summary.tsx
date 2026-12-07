import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { strings } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import { ApiProblem, apiJson } from "@/utils/api";

export interface CaptureDay {
  /** `YYYY-MM-DD` on the Israel civil calendar, which is what the server counts. */
  date: string;
  count: number;
}

/** `GET /api/v1/books` — see docs/api/04-endpoints.md for the definitions. */
export interface BooksSummary {
  currency: string;
  /** `YYYY-MM`; the month every `documents_*` and money figure covers. */
  month: string;
  /** Whole percent. Reads 100 only when `documents_to_go` is 0. */
  readiness_percent: number;
  documents_total: number;
  documents_complete: number;
  documents_to_go: number;
  /** Input VAT for the month, after each row's VAT credit share. */
  vat_reclaimable: number;
  /** The month's expenses in any status — not the dashboard's approved-only total. */
  month_expenses: number;
  /** Documents in any month still waiting on the user. Not month-scoped. */
  needs_review_count: number;
  capture_streak_days: number;
  /** The last 7 days, oldest first. The last entry is today. */
  capture_days: CaptureDay[];
}

/**
 * The month's bookkeeping figures, computed server-side.
 *
 * These used to be derived from whichever invoice rows the list had fetched,
 * which made every number a function of the first page. Fetched on focus;
 * `refresh` backs pull-to-refresh.
 */
export function useBooksSummary() {
  const { session } = useSession();
  const t = strings(session?.user.locale ?? "en");
  const [summary, setSummary] = useState<BooksSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const body = await apiJson<BooksSummary>("/api/v1/books");
      setSummary({ ...body, capture_days: body.capture_days ?? [] });
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    }
  }, [t.error]);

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

  /** Did anything get captured today? The strip's last entry is today. */
  const capturedToday = (summary?.capture_days.at(-1)?.count ?? 0) > 0;

  return { summary, capturedToday, error, refreshing, refresh, reload: load };
}
