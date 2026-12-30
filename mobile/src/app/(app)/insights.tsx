import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Icon } from "@/components/icons";
import { PickerSheet } from "@/components/picker-sheet";
import { Card, ProgressBar, Screen } from "@/components/ui";
import { fill, strings } from "@/constants/copy";
import { useDashboard, type DashboardMonth } from "@/hooks/use-dashboard";
import { useSession } from "@/hooks/use-session";
import {
  formatMoney,
  formatMoneyCompact,
  formatMonthLong,
  formatMonthShort,
} from "@/utils/format";
import { color, font, radius, space, text } from "@/theme";

const CHART_HEIGHT = 120;

/** Reached from Home's income card and from Account; no longer a tab. */
export default function InsightsScreen() {
  const router = useRouter();
  const { session } = useSession();
  const locale = session?.user.locale ?? "he";
  const t = strings(locale);
  const { dash, error, refreshing, refresh } = useDashboard();
  const [month, setMonth] = useState<string | null>(null);
  const [pickingMonth, setPickingMonth] = useState(false);

  const currency = dash?.currency ?? "ILS";
  const months = dash?.months ?? [];
  const selectedKey = month ?? dash?.month ?? null;
  const selected = useMemo<DashboardMonth | null>(() => {
    if (!dash) return null;
    if (!selectedKey || selectedKey === dash.month) {
      return { month: dash.month, money_in: dash.money_in, money_out: dash.money_out };
    }
    return months.find((row) => row.month === selectedKey) ?? null;
  }, [dash, months, selectedKey]);

  const income = selected?.money_in ?? 0;
  const expenses = selected?.money_out ?? 0;
  const profit = income - expenses;
  const scale = Math.max(income, expenses, 1);

  const chartMax = Math.max(...months.map((row) => row.money_out), 1);
  const chartLabel = fill(
    t.monthlyExpensesA11y,
    {
      values: months
        .map((row) => `${formatMonthShort(row.month, locale)} ${(row.money_out / 1000).toFixed(1)}`)
        .join(", "),
    },
    locale,
  );

  const vendors = dash?.top_vendors ?? [];
  const vendorMax = Math.max(...vendors.map((row) => row.total), 1);

  return (
    <Screen withTabBar={false} refreshing={refreshing} onRefresh={() => void refresh()} gap={space.gap}>
      <StatusBar style="dark" />

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          height: 44,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.close}
          onPress={() => router.back()}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            marginStart: -12,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Icon name={locale === "he" ? "chevronRight" : "chevronLeft"} size={22} color={color.ink} strokeWidth={2} />
        </Pressable>
        <Text style={[text.screenTitle, { flex: 1 }]}>{t.insightsTitle}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={selectedKey ? formatMonthLong(selectedKey, locale) : t.thisMonth}
          onPress={() => setPickingMonth(true)}
          disabled={months.length === 0}
          style={({ pressed }) => ({
            height: 40,
            paddingHorizontal: 14,
            borderRadius: radius.pill,
            backgroundColor: color.surface,
            borderWidth: 1,
            borderColor: color.border,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Text style={{ fontFamily: font.bodySemi, fontSize: 13, color: color.ink }}>
            {selectedKey ? formatMonthLong(selectedKey, locale) : t.thisMonth}
          </Text>
          <Icon name="chevronDown" size={14} color={color.muted} strokeWidth={2} />
        </Pressable>
      </View>

      {error ? (
        <Text selectable style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.danger }}>
          {error}
        </Text>
      ) : null}
      {dash === null && !error ? <ActivityIndicator color={color.deep} /> : null}

      {dash ? (
        <>
          <Card tone="deep" radius={radius.heroTight} padding={space.cardWide}>
            <Text style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.onDeepMuted }}>
              {t.profitThisMonth}
            </Text>
            <Text
              adjustsFontSizeToFit
              numberOfLines={1}
              style={[text.insightNumber, { color: color.surface, marginTop: 2 }]}
            >
              {formatMoney(profit, currency, locale)}
            </Text>
            <View style={{ gap: 8, marginTop: 12 }}>
              <MoneyBar
                label={t.income}
                value={formatMoneyCompact(income, currency, locale)}
                ratio={income / scale}
                fill={color.accent}
                locale={locale}
              />
              <MoneyBar
                label={t.expenses}
                value={formatMoneyCompact(expenses, currency, locale)}
                ratio={expenses / scale}
                fill={color.surface}
                locale={locale}
              />
            </View>
          </Card>

          {months.length > 0 ? (
            <Card radius={radius.card} padding={0} style={{ paddingVertical: 14, paddingHorizontal: 16 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
                <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.ink }}>
                  {t.expensesLastSix}
                </Text>
                <Text style={text.captionSmall}>
                  {currency === "ILS" ? "₪" : currency} {t.thousandsUnit}
                </Text>
              </View>
              <View
                accessibilityRole="image"
                accessibilityLabel={chartLabel}
                style={{
                  flexDirection: "row",
                  alignItems: "flex-end",
                  gap: 10,
                  height: CHART_HEIGHT,
                  marginTop: 10,
                }}
              >
                {months.map((row) => {
                  const current = row.month === dash.month;
                  const barHeight = Math.max(4, (row.money_out / chartMax) * (CHART_HEIGHT - 40));
                  return (
                    <View key={row.month} style={{ flex: 1, alignItems: "center", gap: 4 }}>
                      <Text
                        style={{
                          fontFamily: current ? font.display : font.body,
                          fontSize: 11,
                          color: current ? color.ink : color.muted,
                          fontVariant: ["tabular-nums"],
                        }}
                      >
                        {(row.money_out / 1000).toFixed(1)}
                      </Text>
                      <View
                        style={{
                          width: "100%",
                          height: barHeight,
                          borderRadius: 8,
                          borderCurve: "continuous",
                          backgroundColor: current ? color.deep : color.border,
                        }}
                      />
                      <Text
                        style={{
                          fontFamily: current ? font.bodySemi : font.body,
                          fontSize: 11,
                          color: current ? color.ink : color.muted,
                        }}
                      >
                        {formatMonthShort(row.month, locale)}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </Card>
          ) : null}

          {vendors.length > 0 ? (
            <Card
              radius={radius.card}
              padding={0}
              style={{ paddingVertical: 14, paddingHorizontal: 16, gap: 10 }}
            >
              <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.ink }}>
                {t.topVendors}
              </Text>
              {vendors.map((vendor) => (
                <View key={`${vendor.id ?? vendor.name}`}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
                    <Text
                      numberOfLines={1}
                      style={{ flex: 1, fontFamily: font.bodySemi, fontSize: 13, color: color.ink }}
                    >
                      {vendor.name}
                    </Text>
                    <Text
                      style={{
                        fontFamily: font.bodyMedium,
                        fontSize: 13,
                        color: color.ink,
                        fontVariant: ["tabular-nums"],
                      }}
                    >
                      {formatMoney(vendor.total, currency, locale)}
                    </Text>
                  </View>
                  <View style={{ marginTop: 5 }}>
                    <ProgressBar
                      value={vendor.total / vendorMax}
                      track={color.divider}
                      fill={color.chart}
                      height={6}
                    />
                  </View>
                </View>
              ))}
            </Card>
          ) : null}

          {months.length === 0 && vendors.length === 0 ? (
            <Text style={[text.caption, { lineHeight: 20 }]}>{t.noInsightsYet}</Text>
          ) : null}
        </>
      ) : null}

      <PickerSheet<string>
        open={pickingMonth}
        title={t.thisMonth}
        value={selectedKey}
        choices={[...months].reverse().map((row) => ({
          value: row.month,
          label: formatMonthLong(row.month, locale),
        }))}
        onClose={() => setPickingMonth(false)}
        onPick={(next) => {
          setMonth(next);
          setPickingMonth(false);
        }}
      />
    </Screen>
  );
}

/** Income / Expenses bar inside the profit card. */
function MoneyBar({
  label,
  value,
  ratio,
  fill: barColor,
  locale,
}: {
  label: string;
  value: string;
  ratio: number;
  fill: string;
  locale: "en" | "he";
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Text style={{ width: 64, fontFamily: font.body, fontSize: 12, color: color.onDeepSoft }}>
        {label}
      </Text>
      <View style={{ flex: 1 }}>
        <ProgressBar value={ratio} track={color.deepTrack} fill={barColor} height={8} />
      </View>
      <Text
        style={{
          width: 60,
          textAlign: locale === "he" ? "left" : "right",
          fontFamily: font.body,
          fontSize: 12,
          color: color.surface,
          fontVariant: ["tabular-nums"],
        }}
      >
        {value}
      </Text>
    </View>
  );
}
