import { useCallback, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Icon } from "@/components/icons";
import { CaptureRow } from "@/components/capture-row";
import { LogoMark } from "@/components/logo";
import {
  Card,
  IconTile,
  Pill,
  ProgressRing,
  RoundButton,
  RowGroup,
  Screen,
  TextButton,
} from "@/components/ui";
import { fill, strings } from "@/constants/copy";
import { useBooks, type Capture } from "@/hooks/use-books";
import { useBooksSummary } from "@/hooks/use-books-summary";
import { useBusiness } from "@/hooks/use-business";
import { useDashboard } from "@/hooks/use-dashboard";
import { useSession } from "@/hooks/use-session";
import { ApiProblem, apiJson, idempotencyKey } from "@/utils/api";
import {
  dropOutboxItem,
  readOutbox,
  uploadExpenseFile,
  type OutboxItem,
} from "@/utils/expenses";
import {
  currentMonthKey,
  firstName,
  formatMoney,
  formatMonthName,
} from "@/utils/format";
import { color, font, radius, space, text } from "@/theme";

export default function HomeScreen() {
  const router = useRouter();
  const { session } = useSession();
  const locale = session?.user.locale ?? "en";
  const t = strings(locale);
  const { books, error, refreshing, refresh, reload } = useBooks();
  const { summary, refresh: refreshSummary, reload: reloadSummary } = useBooksSummary();
  const { dash } = useDashboard();
  const { entity } = useBusiness();
  const [addingAll, setAddingAll] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const [retrying, setRetrying] = useState(false);

  // Photos whose upload failed are kept on the device; offer them back.
  useFocusEffect(
    useCallback(() => {
      void readOutbox().then(setOutbox);
    }, []),
  );

  async function retryOutbox() {
    if (retrying || outbox.length === 0) return;
    setRetrying(true);
    setAddError(null);
    try {
      for (const item of outbox) {
        await uploadExpenseFile(item);
        await dropOutboxItem(item.id);
      }
      setOutbox(await readOutbox());
      await Promise.all([reload(), reloadSummary()]);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : t.error);
    } finally {
      setRetrying(false);
    }
  }

  const month = formatMonthName(dash?.month ?? currentMonthKey(), locale);
  const currency = dash?.currency ?? summary?.currency ?? books?.currency ?? "ILS";
  const name = firstName(session?.user.name) || firstName(entity?.legal_name);
  const businessName = entity?.legal_name ?? session?.user.name ?? t.appName;

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return t.goodMorning;
    if (hour < 18) return t.goodAfternoon;
    return t.goodEvening;
  }, [t]);

  /**
   * Invoices the Gmail intake brought in that nobody has looked at yet.
   * TODO(backend): a real "detected in your inbox" feed would let us show
   * them before they are imported, which is what the design describes.
   * `source` is now a real field on the record, so this no longer guesses.
   */
  const fromInbox = useMemo(
    () => (books?.rows ?? []).filter((row) => row.source === "email" && row.needsReview),
    [books],
  );

  async function addAll() {
    if (addingAll || fromInbox.length === 0) return;
    setAddingAll(true);
    setAddError(null);
    try {
      for (const row of fromInbox) {
        if (!row.complete && row.status === "pending") {
          await apiJson(`/api/v1/invoices/${row.id}/approve`, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "idempotency-key": idempotencyKey(),
            },
            body: JSON.stringify({ vendor_name: row.vendor ?? undefined }),
          });
        }
      }
      await Promise.all([reload(), reloadSummary()]);
    } catch (err) {
      setAddError(err instanceof ApiProblem ? err.message : t.error);
    } finally {
      setAddingAll(false);
    }
  }

  const empty = books !== null && books.rows.length === 0;

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => void Promise.all([refresh(), refreshSummary()])}
      gap={space.gapWide}
    >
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
          accessibilityLabel={t.switchBusiness}
          onPress={() => router.push("/(app)/(tabs)/account")}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            minHeight: 44,
            flex: 1,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: radius.logo,
              borderCurve: "continuous",
              backgroundColor: color.deep,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <LogoMark size={24} tone="accent" />
          </View>
          <Text
            numberOfLines={1}
            style={{ flexShrink: 1, fontFamily: font.bodySemi, fontSize: 15, color: color.ink }}
          >
            {businessName}
          </Text>
          <Icon name="chevronDown" size={16} color={color.muted} strokeWidth={2} />
        </Pressable>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {summary && summary.capture_streak_days > 0 ? (
            <Pill
              label={String(summary.capture_streak_days)}
              tone="outline"
              height={32}
              fontSize={13}
              icon={<Icon name="flame" size={15} color={color.danger} strokeWidth={2} />}
              style={{ gap: 4 }}
            />
          ) : null}
          <RoundButton
            icon="bell"
            accessibilityLabel={t.notifications}
            badge={Boolean(summary && summary.needs_review_count > 0)}
            onPress={() => router.push("/(app)/(tabs)/invoices")}
          />
        </View>
      </View>

      <View>
        <Text style={text.caption}>{name ? `${greeting}, ${name}` : greeting}</Text>
        <Text style={[text.screenTitle, { marginTop: 2, lineHeight: 33 }]}>
          {fill(t.letsClose, { month }, locale)}
        </Text>
      </View>

      {error ? (
        <Text selectable style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.danger }}>
          {error}
        </Text>
      ) : null}

      <HeroCard
        empty={empty}
        monthLabel={fill(t.monthBooks, { month }, locale)}
        percent={summary?.readiness_percent ?? 0}
        vat={formatMoney(summary?.vat_reclaimable ?? 0, currency, locale)}
        toGo={summary?.documents_to_go ?? 0}
        t={t}
        locale={locale}
      />

      {fromInbox.length > 0 ? (
        <Card radius={radius.cardTight} padding={space.card}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <IconTile name="mail" />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.ink }}>
                {fromInbox.length === 1
                  ? t.inboxFoundOne
                  : fill(t.inboxFound, { count: fromInbox.length }, locale)}
              </Text>
              <Text numberOfLines={1} style={[text.caption, { marginTop: 2 }]}>
                {vendorSummary(fromInbox, locale)}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.addAll}
              disabled={addingAll}
              onPress={() => void addAll()}
              style={({ pressed }) => ({
                height: 36,
                paddingHorizontal: 14,
                borderRadius: radius.pill,
                backgroundColor: color.ink,
                alignItems: "center",
                justifyContent: "center",
                opacity: addingAll ? 0.5 : pressed ? 0.8 : 1,
              })}
            >
              <Text style={{ fontFamily: font.bodySemi, fontSize: 13, color: color.surface }}>
                {addingAll ? t.loading : t.addAll}
              </Text>
            </Pressable>
          </View>
          {addError ? (
            <Text selectable style={[text.captionSmall, { color: color.danger, marginTop: 8 }]}>
              {addError}
            </Text>
          ) : null}
        </Card>
      ) : null}

      {outbox.length > 0 ? (
        <Card radius={radius.cardTight} padding={space.card}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <IconTile name="clock" />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.ink }}>
                {t.outbox}
              </Text>
              <Text numberOfLines={1} style={[text.caption, { marginTop: 2 }]}>
                {outbox.map((item) => item.name).join(", ")}
              </Text>
            </View>
            <TextButton
              label={retrying ? t.loading : t.retry}
              disabled={retrying}
              onPress={() => void retryOutbox()}
              size={13}
            />
          </View>
        </Card>
      ) : null}

      {dash && dash.duplicate_count > 0 ? (
        <Card radius={radius.cardTight} padding={space.card}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <IconTile name="copy" />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.ink }}>
                {fill(t.duplicatesFound, { count: dash.duplicate_count }, locale)}
              </Text>
              <Text numberOfLines={1} style={[text.caption, { marginTop: 2 }]}>
                {t.duplicatesHintShort}
              </Text>
            </View>
            <TextButton label={t.reviewDuplicates} onPress={() => router.push("/duplicates")} size={13} />
          </View>
        </Card>
      ) : null}

      {books && books.recent.length > 0 ? (
        <View>
          <View
            style={{
              flexDirection: "row",
              alignItems: "baseline",
              justifyContent: "space-between",
              marginBottom: 8,
            }}
          >
            <Text style={{ fontFamily: font.bodySemi, fontSize: 16, color: color.ink }}>
              {t.recentCaptures}
            </Text>
            <TextButton
              label={t.seeAll}
              size={13}
              onPress={() => router.push("/(app)/(tabs)/invoices")}
            />
          </View>
          <RowGroup>
            {books.recent.map((row) => (
              <CaptureRow
                key={row.id}
                row={row}
                locale={locale}
                onPress={() => router.push(`/expense/${row.id}`)}
              />
            ))}
          </RowGroup>
        </View>
      ) : null}
    </Screen>
  );
}

function vendorSummary(rows: Capture[], locale: string): string {
  const names = rows.map((row) => row.vendor).filter((name): name is string => Boolean(name));
  const unique = [...new Set(names)];
  if (unique.length === 0) return "";
  if (unique.length <= 2) return unique.join(locale === "he" ? " ו" : " and ");
  const rest = unique.length - 2;
  return `${unique.slice(0, 2).join(", ")} ${locale === "he" ? `ועוד ${rest}` : `and ${rest} more`}`;
}

function HeroCard({
  empty,
  monthLabel,
  percent,
  vat,
  toGo,
  t,
  locale,
}: {
  empty: boolean;
  monthLabel: string;
  /** Whole percent straight from `GET /books`. */
  percent: number;
  vat: string;
  toGo: number;
  t: ReturnType<typeof strings>;
  locale: "en" | "he";
}) {
  const dots = Math.min(Math.max(toGo, 0), 6);

  return (
    <Card tone="deep" radius={radius.hero} padding={space.cardWidest} style={{ gap: space.gapWide }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.onDeepMuted }}>
            {empty ? t.scanFirstTitle : monthLabel}
          </Text>
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={[text.heroNumber, { color: color.surface, marginTop: 6 }]}
          >
            {percent}%
          </Text>
          <Text
            style={{
              fontFamily: font.body,
              fontSize: 14,
              color: color.onDeepSoft,
              marginTop: 4,
            }}
          >
            {empty ? t.scanFirstBody : t.readyForAccountant}
          </Text>
        </View>
        <ProgressRing value={percent / 100} track={color.deepTrack} fill={color.accent}>
          <Icon name="check" size={28} color={color.surface} strokeWidth={3} />
        </ProgressRing>
      </View>

      <View style={{ height: 1, backgroundColor: color.deepDivider }} />

      <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
        <View>
          <Text
            style={{
              fontFamily: font.display,
              fontSize: 24,
              color: color.accent,
              fontVariant: ["tabular-nums"],
            }}
          >
            {vat}
          </Text>
          <Text style={{ fontFamily: font.body, fontSize: 13, color: color.onDeepMuted }}>
            {t.vatReclaim}
          </Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          {dots > 0 ? (
            <View style={{ flexDirection: "row", gap: 4 }}>
              {Array.from({ length: dots }, (_, index) => (
                <View
                  key={index}
                  style={{ width: 18, height: 6, borderRadius: 3, backgroundColor: color.deepDots }}
                />
              ))}
            </View>
          ) : null}
          <Text
            style={{
              fontFamily: font.body,
              fontSize: 13,
              color: color.onDeepSoft,
              marginTop: dots > 0 ? 6 : 0,
            }}
          >
            {toGo <= 0 ? t.allCaughtUp : toGo === 1 ? t.oneInvoiceToGo : fill(t.invoicesToGo, { count: toGo }, locale)}
          </Text>
        </View>
      </View>
    </Card>
  );
}
