import { useCallback, useState } from "react";
import { ActivityIndicator, Switch, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { StackHeader } from "@/components/stack-header";
import { ListRow, RowGroup, Screen } from "@/components/ui";
import { strings, type Locale } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import { ApiProblem, apiJson } from "@/utils/api";
import { formatMoney } from "@/utils/format";
import { color, font, text } from "@/theme";

interface InvoiceRow {
  id: string;
  vendor_name: string | null;
  amount: string;
  currency: string | null;
  sent_to_accountant: boolean;
}

export default function AccountantScreen() {
  const { session } = useSession();
  const locale: Locale = session?.user.locale ?? "en";
  const t = strings(locale);
  const [rows, setRows] = useState<InvoiceRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const page = await apiJson<{ data: InvoiceRow[] }>("/api/v1/invoices?limit=50");
      setRows(page.data);
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
      setRows((current) => current ?? []);
    }
  }, [t.error]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function toggle(row: InvoiceRow, shared: boolean) {
    setBusyId(row.id);
    setRows((current) =>
      current?.map((item) => (item.id === row.id ? { ...item, sent_to_accountant: shared } : item)) ?? current,
    );
    try {
      const saved = await apiJson<InvoiceRow>(`/api/v1/invoices/${row.id}/accountant`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ shared }),
      });
      setRows((current) =>
        current?.map((item) => (item.id === row.id ? { ...item, sent_to_accountant: saved.sent_to_accountant } : item)) ??
        current,
      );
    } catch (err) {
      setRows((current) =>
        current?.map((item) =>
          item.id === row.id ? { ...item, sent_to_accountant: row.sent_to_accountant } : item,
        ) ?? current,
      );
      setError(err instanceof ApiProblem ? err.message : t.error);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <StatusBar style="dark" />
      <StackHeader title={t.shareWithAccountant} backLabel={t.close} />
      <Screen withTabBar={false} style={{ paddingTop: 0 }}>
        <Text style={[text.caption, { lineHeight: 20 }]}>{t.accountantHint}</Text>
        {error ? (
          <Text selectable style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.danger }}>
            {error}
          </Text>
        ) : null}
        {rows === null ? <ActivityIndicator color={color.deep} /> : null}
        {rows?.length === 0 ? (
          <Text style={[text.caption, { lineHeight: 20 }]}>{t.accountantEmpty}</Text>
        ) : null}
        {rows && rows.length > 0 ? (
          <RowGroup>
            {rows.map((row) => {
              const amount = Number(row.amount);
              const money = Number.isFinite(amount)
                ? formatMoney(amount, row.currency || "ILS", locale)
                : row.amount;
              return (
                <ListRow
                  key={row.id}
                  height={56}
                  title={row.vendor_name || t.shareWithAccountant}
                  subtitle={money}
                  trailing={
                    busyId === row.id ? (
                      <ActivityIndicator color={color.deep} />
                    ) : (
                      <Switch
                        value={row.sent_to_accountant}
                        accessibilityLabel={t.shareWithAccountant}
                        onValueChange={(next) => void toggle(row, next)}
                        trackColor={{ true: color.deep }}
                        thumbColor={color.surface}
                      />
                    )
                  }
                />
              );
            })}
          </RowGroup>
        ) : null}
      </Screen>
    </View>
  );
}
