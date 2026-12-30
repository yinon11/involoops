import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { strings } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import { ApiProblem, apiJson } from "@/utils/api";

export interface CustomerRow {
  id: string;
  name: string;
  email: string | null;
  tax_id?: string | null;
}

/** The business's customers, loaded on focus. */
export function useCustomers(limit = 200) {
  const { session } = useSession();
  const t = strings(session?.user.locale ?? "he");
  const [customers, setCustomers] = useState<CustomerRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const page = await apiJson<{ data: CustomerRow[] }>(`/api/v1/customers?limit=${limit}`);
      setCustomers(page.data);
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
      setCustomers((current) => current ?? []);
    }
  }, [limit, t.error]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return { customers, error, reload: load };
}
