import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/icons";
import { ListRow, RowGroup, Screen } from "@/components/ui";
import { strings } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import { ApiProblem, apiJson } from "@/utils/api";
import { color, font, radius, text } from "@/theme";

interface CustomerRow {
  id: string;
  name: string;
  email: string | null;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() ?? "").join("") || "?";
}

/** People this business bills. Reached from Account. */
export default function CustomersScreen() {
  const router = useRouter();
  const { session } = useSession();
  const t = strings(session?.user.locale ?? "en");
  const insets = useSafeAreaInsets();
  const [rows, setRows] = useState<CustomerRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const page = await apiJson<{ data: CustomerRow[] }>("/api/v1/customers?limit=50");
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

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <StatusBar style="dark" />
      <View
        style={{
          height: 64,
          marginTop: insets.top,
          paddingHorizontal: 12,
          flexDirection: "row",
          alignItems: "center",
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.close}
          onPress={() => router.back()}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Icon name="chevronLeft" size={22} color={color.ink} strokeWidth={2} />
        </Pressable>
        <Text style={{ flex: 1, fontFamily: font.bodySemi, fontSize: 16, color: color.ink, textAlign: "center" }}>
          {t.customers}
        </Text>
        <View style={{ width: 44 }} />
      </View>

      <Screen
        withTabBar={false}
        refreshing={refreshing}
        onRefresh={() => {
          setRefreshing(true);
          void load().finally(() => setRefreshing(false));
        }}
        style={{ paddingTop: 0 }}
      >
        {error ? (
          <Text selectable style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.danger }}>
            {error}
          </Text>
        ) : null}
        {rows === null ? <ActivityIndicator color={color.deep} /> : null}
        {rows?.length === 0 ? (
          <Text style={[text.caption, { lineHeight: 20 }]}>{t.noCustomers}</Text>
        ) : null}
        {rows && rows.length > 0 ? (
          <RowGroup>
            {rows.map((row) => (
              <ListRow
                key={row.id}
                height={56}
                leading={
                  <View
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: radius.pill,
                      backgroundColor: color.accentSoft,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text style={{ fontFamily: font.display, fontSize: 13, color: color.deep }}>
                      {initials(row.name)}
                    </Text>
                  </View>
                }
                title={row.name}
                subtitle={row.email}
              />
            ))}
          </RowGroup>
        ) : null}
      </Screen>
    </View>
  );
}
