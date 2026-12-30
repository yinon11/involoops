import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { strings } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import type { Page } from "@/hooks/use-books";
import { ApiProblem, apiJson } from "@/utils/api";

/** One row of `GET /api/v1/outbound-invoices`. */
export interface OutboundRow {
  id: string;
  formatted_number: string | null;
  draft_reference: string | null;
  document_type: string;
  invoice_date: string;
  total: string;
  currency: string | null;
  status: string;
  /** Absent on servers from before the field shipped. */
  customer_id?: string | null;
  customer_name: string | null;
  created_at: string | null;
}

/** Documents this business issued — the Income side of the Invoices screen. */
export function useOutbound(limit = 50) {
  const { session } = useSession();
  const t = strings(session?.user.locale ?? "he");
  const [rows, setRows] = useState<OutboundRow[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const page = await apiJson<Page<OutboundRow>>(`/api/v1/outbound-invoices?limit=${limit}`);
      setRows(page.data);
      setCursor(page.page?.next_cursor ?? null);
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
      setRows((current) => current ?? []);
    }
  }, [limit, t.error]);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await apiJson<Page<OutboundRow>>(
        `/api/v1/outbound-invoices?limit=${limit}&cursor=${encodeURIComponent(cursor)}`,
      );
      setRows((current) => [...(current ?? []), ...page.data]);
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

  return { rows, error, reload: load, loadMore, loadingMore, hasMore: cursor !== null };
}
