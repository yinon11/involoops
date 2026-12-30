import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { CustomerAvatar } from "@/components/customer-avatar";
import { Icon } from "@/components/icons";
import { ListRow, RowGroup, Screen } from "@/components/ui";
import { fill, strings } from "@/constants/copy";
import { newDocumentHref } from "@/documents/doc-kinds";
import { useCustomers } from "@/hooks/use-customers";
import { useOutbound } from "@/hooks/use-outbound";
import { useSession } from "@/hooks/use-session";
import { formatMoney } from "@/utils/format";
import { color, font, radius, space, text } from "@/theme";

/**
 * The people this business bills. About half of all documents go to a
 * customer billed before, so every row carries its own "Bill" button.
 */
export default function CustomersTab() {
  const router = useRouter();
  const { session } = useSession();
  const locale = session?.user.locale ?? "he";
  const t = strings(locale);
  const { customers, error, reload } = useCustomers();
  const outbound = useOutbound(200);
  const [query, setQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  /** Documents and total billed per customer, from the issued documents we have. */
  const stats = useMemo(() => {
    const map = new Map<string, { count: number; total: number; currency: string; last: number }>();
    for (const row of outbound.rows ?? []) {
      if (row.status === "draft" || row.status === "voided") continue;
      const key = row.customer_id ?? row.customer_name;
      if (!key) continue;
      const entry = map.get(key) ?? { count: 0, total: 0, currency: row.currency ?? "ILS", last: 0 };
      entry.count += 1;
      entry.total += Number(row.total) || 0;
      entry.last = Math.max(entry.last, row.created_at ? Date.parse(row.created_at) : 0);
      map.set(key, entry);
    }
    return map;
  }, [outbound.rows]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = (customers ?? []).filter(
      (row) => !needle || row.name.toLowerCase().includes(needle) || (row.email ?? "").toLowerCase().includes(needle),
    );
    const statFor = (row: { id: string; name: string }) => stats.get(row.id) ?? stats.get(row.name);
    // Most recently billed first; never-billed customers after, by name.
    return list.sort((a, b) => {
      const diff = (statFor(b)?.last ?? 0) - (statFor(a)?.last ?? 0);
      return diff !== 0 ? diff : a.name.localeCompare(b.name, locale);
    });
  }, [customers, locale, query, stats]);

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void Promise.all([reload(), outbound.reload()]).finally(() => setRefreshing(false));
      }}
      gap={space.gap}
    >
      <StatusBar style="dark" />
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", height: 44 }}>
        <Text style={[text.screenTitle, { flex: 1 }]}>{t.tabCustomers}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.otherDocument}
          onPress={() => router.push(newDocumentHref() as Href)}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            borderRadius: radius.pill,
            backgroundColor: color.deep,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.8 : 1,
          })}
        >
          <Icon name="plus" size={20} color={color.accent} strokeWidth={2.4} />
        </Pressable>
      </View>

      <View
        style={{
          height: 44,
          borderRadius: 14,
          backgroundColor: color.surface,
          borderWidth: 1,
          borderColor: color.border,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: 14,
        }}
      >
        <Icon name="search" size={18} color={color.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t.searchCustomers}
          placeholderTextColor={color.muted}
          accessibilityLabel={t.searchCustomers}
          style={{ flex: 1, fontFamily: font.bodyMedium, fontSize: 15, color: color.ink, textAlign: locale === "he" ? "right" : "left" }}
        />
      </View>

      {error ? (
        <Text selectable style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.danger }}>
          {error}
        </Text>
      ) : null}
      {customers === null ? <ActivityIndicator color={color.deep} /> : null}
      {customers?.length === 0 ? <Text style={[text.caption, { lineHeight: 20 }]}>{t.noCustomers}</Text> : null}

      {rows.length > 0 ? (
        <RowGroup>
          {rows.map((row) => {
            const stat = stats.get(row.id) ?? stats.get(row.name);
            return (
              <ListRow
                key={row.id}
                height={60}
                leading={<CustomerAvatar name={row.name} size={42} />}
                title={row.name}
                subtitle={
                  stat
                    ? fill(
                        stat.count === 1 ? t.oneDocAndAmount : t.docsAndAmount,
                        { count: stat.count, amount: formatMoney(stat.total, stat.currency, locale) },
                        locale,
                      )
                    : row.email
                }
                trailing={
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${t.bill} ${row.name}`}
                    onPress={() => router.push(newDocumentHref(row.id) as Href)}
                    style={({ pressed }) => ({
                      height: 34,
                      paddingHorizontal: 14,
                      borderRadius: radius.pill,
                      backgroundColor: color.accentSoft,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                      opacity: pressed ? 0.7 : 1,
                    })}
                  >
                    <Icon name="plus" size={14} color={color.deep} strokeWidth={2.6} />
                    <Text style={{ fontFamily: font.bodySemi, fontSize: 13, color: color.deep }}>{t.bill}</Text>
                  </Pressable>
                }
              />
            );
          })}
        </RowGroup>
      ) : null}
    </Screen>
  );
}
