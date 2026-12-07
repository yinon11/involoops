import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/icons";
import { Card, PrimaryButton, ProgressBar, TextButton } from "@/components/ui";
import { fill, strings } from "@/constants/copy";
import { type ExpenseRecord } from "@/hooks/use-books";
import { useBooksSummary } from "@/hooks/use-books-summary";
import { useSession } from "@/hooks/use-session";
import { apiJson } from "@/utils/api";
import { readReminder, rescheduleReminder } from "@/utils/reminders";
import {
  currentMonthKey,
  formatMoney,
  formatMoneyPrecise,
  formatMonthName,
  weekdayShort,
} from "@/utils/format";
import { color, font, radius, space, text, useReduceMotion } from "@/theme";

export default function SavedScreen() {
  const router = useRouter();
  const { session } = useSession();
  const locale = session?.user.locale ?? "en";
  const t = strings(locale);
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { summary } = useBooksSummary();
  const [row, setRow] = useState<ExpenseRecord | null>(null);

  const pop = useRef(new Animated.Value(reduceMotion ? 1 : 0.6)).current;
  const fade = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;

  useEffect(() => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    // Something was captured today, so push the daily nudge to tomorrow.
    void readReminder().then((settings) =>
      rescheduleReminder({
        settings,
        capturedToday: true,
        title: t.reminderTitle,
        body: t.reminderBody,
      }),
    );
  }, [t.reminderBody, t.reminderTitle]);

  useEffect(() => {
    if (reduceMotion) {
      pop.setValue(1);
      fade.setValue(1);
      return;
    }
    Animated.parallel([
      Animated.sequence([
        Animated.timing(pop, {
          toValue: 1.08,
          duration: 420,
          easing: Easing.bezier(0.2, 0.8, 0.2, 1),
          useNativeDriver: true,
        }),
        Animated.timing(pop, { toValue: 1, duration: 180, useNativeDriver: true }),
      ]),
      Animated.timing(fade, { toValue: 1, duration: 300, useNativeDriver: true }),
    ]).start();
  }, [fade, pop, reduceMotion]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    void apiJson<ExpenseRecord>(`/api/v1/invoices/${id}`)
      .then((found) => {
        if (!cancelled) setRow(found);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [id]);

  const month = formatMonthName(currentMonthKey(), locale);
  const currency = row?.currency ?? summary?.currency ?? "ILS";
  const vendor = row?.vendor_name || row?.suggested_vendor_name || null;
  const total = formatMoneyPrecise(Number(row?.amount ?? 0), currency, locale);
  const vat = Number(row?.vat_amount ?? 0);
  const percent = summary?.readiness_percent ?? 0;
  const toGo = summary?.documents_to_go ?? 0;
  const streak = summary?.capture_streak_days ?? 0;

  return (
    <View style={{ flex: 1, backgroundColor: color.deep }}>
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 48,
          paddingHorizontal: space.screen,
          paddingBottom: insets.bottom + 180,
          alignItems: "center",
        }}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          style={{
            width: 96,
            height: 96,
            borderRadius: radius.pill,
            backgroundColor: color.accent,
            alignItems: "center",
            justifyContent: "center",
            borderWidth: 12,
            borderColor: color.deepTrack,
            transform: [{ scale: pop }],
            opacity: fade,
          }}
        >
          <Icon name="check" size={48} color={color.ink} strokeWidth={2.6} />
        </Animated.View>

        <Text style={[text.savedNumber, { color: color.surface, marginTop: 28 }]}>{t.savedTitle}</Text>
        <Text
          style={{
            fontFamily: font.bodyMedium,
            fontSize: 15,
            color: color.onDeepMuted,
            marginTop: 4,
          }}
        >
          {vendor} {"·"} {total}
        </Text>

        <Card
          tone="deepCard"
          radius={radius.card}
          padding={space.cardWide}
          style={{ width: "100%", marginTop: 28, gap: 14 }}
        >
          <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
            <Text
              style={{
                fontFamily: font.display,
                fontSize: 34,
                color: color.accent,
                fontVariant: ["tabular-nums"],
              }}
            >
              +{formatMoney(vat, currency, locale)}
            </Text>
            <Text
              style={{
                fontFamily: font.body,
                fontSize: 13,
                color: color.onDeepMuted,
                textAlign: locale === "he" ? "left" : "right",
                flexShrink: 1,
              }}
            >
              {fill(t.vatAddedTo, { month }, locale)}
            </Text>
          </View>
          <View style={{ height: 1, backgroundColor: color.deepDivider }} />
          <View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 8 }}>
              <Text style={{ fontFamily: font.bodySemi, fontSize: 13, color: color.surface }}>
                {fill(t.booksReady, { month, percent }, locale)}
              </Text>
              <Text style={{ fontFamily: font.body, fontSize: 13, color: color.onDeepMuted }}>
                {toGo <= 0 ? t.allCaughtUp : fill(t.toGo, { count: toGo }, locale)}
              </Text>
            </View>
            <ProgressBar value={percent / 100} track={color.deep} fill={color.accent} />
          </View>
        </Card>

        {streak > 0 && summary ? (
          <Card
            tone="deepCard"
            radius={radius.card}
            padding={space.cardWide}
            style={{ width: "100%", marginTop: 12 }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Icon name="flame" size={18} color={color.flame} strokeWidth={2} />
              <Text style={{ fontFamily: font.bodySemi, fontSize: 14, color: color.surface }}>
                {fill(t.captureStreak, { count: streak }, locale)}
              </Text>
            </View>
            <View
              accessibilityRole="text"
              accessibilityLabel={fill(t.streakA11y, { count: streak }, locale)}
              style={{ flexDirection: "row", gap: 6, marginTop: 12 }}
            >
              {summary.capture_days.map((day, index) => {
                const done = day.count > 0;
                // The strip is the last 7 days, oldest first, so today is last.
                const today = index === summary.capture_days.length - 1;
                return (
                <View key={day.date} style={{ flex: 1, alignItems: "center" }}>
                  <View
                    style={{
                      width: "100%",
                      height: 30,
                      borderRadius: 9,
                      borderCurve: "continuous",
                      backgroundColor: done ? color.accent : "transparent",
                      borderWidth: done ? 0 : 1.5,
                      borderColor: color.deepDots,
                      borderStyle: done ? "solid" : "dashed",
                      ...(today
                        ? {
                            borderWidth: 2,
                            borderColor: color.accent,
                            borderStyle: "solid",
                          }
                        : null),
                    }}
                  />
                  <Text
                    style={{
                      fontFamily: today ? font.bodySemi : font.body,
                      fontSize: 11,
                      color: today ? color.surface : color.onDeepMuted,
                      marginTop: 4,
                    }}
                  >
                    {weekdayShort(new Date(`${day.date}T00:00:00`), locale)}
                  </Text>
                </View>
                );
              })}
            </View>
          </Card>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={fill(t.insightSpend, { month }, locale)}
          onPress={() => router.replace("/(app)/(tabs)/insights")}
          style={({ pressed }) => ({ width: "100%", marginTop: 12, opacity: pressed ? 0.7 : 1 })}
        >
          <Card tone="outlineDeep" radius={radius.card} padding={space.card}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: radius.tileTight,
                  borderCurve: "continuous",
                  backgroundColor: color.accent,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="trendUp" size={20} color={color.ink} strokeWidth={2} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontFamily: font.body, fontSize: 12, color: color.onDeepMuted }}>
                  {t.newInsight}
                </Text>
                <Text style={{ fontFamily: font.bodySemi, fontSize: 14, color: color.surface }}>
                  {fill(t.insightSpend, { month }, locale)}
                </Text>
              </View>
              <Icon name="chevronRight" size={18} color={color.surface} strokeWidth={2} />
            </View>
          </Card>
        </Pressable>
      </ScrollView>

      <View
        style={{
          position: "absolute",
          start: space.screen,
          end: space.screen,
          bottom: Math.max(insets.bottom, 16) + 14,
          gap: 6,
        }}
      >
        <PrimaryButton
          tone="accent"
          label={t.scanNext}
          icon="scan"
          iconTrailing={false}
          height={58}
          onPress={() => router.replace("/scan")}
        />
        <TextButton
          tone="onDeep"
          label={t.backToDashboard}
          onPress={() => router.replace("/(app)/(tabs)")}
          style={{ height: 48, alignItems: "center" }}
        />
      </View>
    </View>
  );
}
