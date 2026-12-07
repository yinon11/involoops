import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/icons";
import { AmountStatus, ListRow, RowGroup, Screen, SectionLabel } from "@/components/ui";
import { strings } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import { ApiProblem, apiJson } from "@/utils/api";
import { formatMoneyPrecise } from "@/utils/format";
import { color, font, radius, text } from "@/theme";

interface Member {
  id: string;
  vendor_name: string | null;
  invoice_number: string | null;
  invoice_date: string | null;
  amount: string;
  currency: string | null;
}

interface Group {
  id: string;
  label: string;
  invoices: Member[];
}

/** The same invoice twice. Reached from the nudge card on Home. */
export default function DuplicatesScreen() {
  const router = useRouter();
  const { session } = useSession();
  const locale = session?.user.locale ?? "en";
  const t = strings(locale);
  const insets = useSafeAreaInsets();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const body = await apiJson<{ data: Group[] }>("/api/v1/duplicates");
      setGroups(body.data);
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
      setGroups([]);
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
          {t.duplicates}
        </Text>
        <View style={{ width: 44 }} />
      </View>

      <Screen withTabBar={false} style={{ paddingTop: 0 }}>
        {error ? (
          <Text selectable style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.danger }}>
            {error}
          </Text>
        ) : null}
        {groups === null ? <ActivityIndicator color={color.deep} /> : null}
        {groups?.length === 0 ? (
          <Text style={[text.caption, { lineHeight: 20 }]}>{t.noDuplicates}</Text>
        ) : null}
        {groups?.map((group) => (
          <View key={group.id} style={{ gap: 6 }}>
            <SectionLabel>{group.label}</SectionLabel>
            <RowGroup>
              {group.invoices.map((item) => (
                <ListRow
                  key={item.id}
                  leading={
                    <View
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: radius.tileTight,
                        borderCurve: "continuous",
                        backgroundColor: color.accentSoft,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Icon name="copy" size={18} color={color.deep} />
                    </View>
                  }
                  title={item.vendor_name || item.invoice_number || "—"}
                  subtitle={item.invoice_date}
                  trailing={
                    <AmountStatus
                      amount={formatMoneyPrecise(Number(item.amount), item.currency ?? "ILS", locale)}
                    />
                  }
                  onPress={() => router.push(`/expense/${item.id}`)}
                />
              ))}
            </RowGroup>
          </View>
        ))}
      </Screen>
    </View>
  );
}
