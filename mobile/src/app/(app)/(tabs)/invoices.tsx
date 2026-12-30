import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/icons";
import { InvoiceListRow } from "@/components/capture-row";
import {
  AmountStatus,
  Card,
  ListRow,
  RoundButton,
  RowGroup,
  SectionLabel,
  SegmentedControl,
} from "@/components/ui";
import { StatusPill } from "@/components/status-pill";
import { fill, strings } from "@/constants/copy";
import { useBooks, type Capture } from "@/hooks/use-books";
import { useBooksSummary } from "@/hooks/use-books-summary";
import { useOutbound, type OutboundRow } from "@/hooks/use-outbound";
import { useSession } from "@/hooks/use-session";
import { docTypeLabel } from "@/documents/doc-kinds";
import { CATEGORY_KEYS, categoryLabel, type CategoryKey } from "@/utils/categories";
import {
  currentMonthKey,
  formatMoney,
  formatMoneyPrecise,
  formatMonthName,
  relativeDay,
} from "@/utils/format";
import { color, font, radius, space, tabBar, text } from "@/theme";

type Side = "expenses" | "income";
type Filter = "all" | "review" | CategoryKey;

export default function InvoicesScreen() {
  const router = useRouter();
  const { session } = useSession();
  const locale = session?.user.locale ?? "he";
  const t = strings(locale);
  const insets = useSafeAreaInsets();
  const { books, error, refreshing, refresh, loadMore, loadingMore, hasMore } = useBooks(50);
  const { summary, refresh: refreshSummary } = useBooksSummary();
  const outbound = useOutbound();

  const params = useLocalSearchParams<{ side?: string }>();
  // Issuing is the main job, so the list opens on what this business issued.
  const [side, setSide] = useState<Side>(params.side === "expenses" ? "expenses" : "income");
  useEffect(() => {
    if (params.side === "expenses" || params.side === "income") setSide(params.side);
  }, [params.side]);
  const [filter, setFilter] = useState<Filter>("all");
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");

  const month = formatMonthName(currentMonthKey(), locale);
  const currency = summary?.currency ?? books?.currency ?? "ILS";

  const expenseRows = useMemo(() => {
    let rows = books?.rows ?? [];
    if (filter === "review") rows = rows.filter((row) => row.needsReview);
    else if (filter !== "all") rows = rows.filter((row) => row.category === filter);
    const needle = query.trim().toLowerCase();
    if (needle) {
      rows = rows.filter((row) => (row.vendor ?? "").toLowerCase().includes(needle));
    }
    return rows;
  }, [books, filter, query]);

  const incomeRows = useMemo(() => {
    const rows = outbound.rows ?? [];
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter(
      (row) =>
        (row.customer_name ?? "").toLowerCase().includes(needle) ||
        (row.formatted_number ?? row.draft_reference ?? "").toLowerCase().includes(needle),
    );
  }, [outbound.rows, query]);

  /** Categories that actually appear, so the chip row stays honest. */
  const usedCategories = useMemo(() => {
    const present = new Set((books?.rows ?? []).map((row) => row.category));
    return CATEGORY_KEYS.filter((key) => present.has(key));
  }, [books]);

  const groups = useMemo(
    () => (side === "expenses" ? groupByDay(expenseRows, locale, t) : []),
    [expenseRows, locale, side, t],
  );

  const incomeTotals = useMemo(() => {
    const now = new Date();
    const inMonth = (outbound.rows ?? []).filter((row) => {
      const date = new Date(`${row.invoice_date}T00:00:00`);
      return (
        date.getFullYear() === now.getFullYear() &&
        date.getMonth() === now.getMonth() &&
        row.status !== "draft" &&
        row.status !== "voided"
      );
    });
    const total = inMonth.reduce((sum, row) => sum + Number(row.total ?? 0), 0);
    // Statutory VAT is already inside the issued total.
    return { total, vat: total - total / 1.18 };
  }, [outbound.rows]);

  const header = (
    <View style={{ gap: 14, paddingBottom: 14 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          height: 44,
          gap: 8,
        }}
      >
        {searching ? (
          <TextInput
            autoFocus
            value={query}
            onChangeText={setQuery}
            placeholder={t.searchInvoices}
            placeholderTextColor={color.muted}
            accessibilityLabel={t.searchInvoices}
            onBlur={() => {
              if (!query.trim()) setSearching(false);
            }}
            style={{
              flex: 1,
              height: 44,
              paddingHorizontal: 14,
              borderRadius: radius.pill,
              backgroundColor: color.surface,
              borderWidth: 1,
              borderColor: color.border,
              fontFamily: font.bodyMedium,
              fontSize: 15,
              color: color.ink,
            }}
          />
        ) : (
          <Text style={[text.screenTitle, { flex: 1 }]}>{t.tabDocuments}</Text>
        )}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <RoundButton
            icon={searching ? "close" : "search"}
            accessibilityLabel={searching ? t.close : t.searchInvoices}
            onPress={() => {
              setQuery("");
              setSearching((current) => !current);
            }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.otherDocument}
            onPress={() => router.push("/new-document" as Href)}
            style={({ pressed }) => ({
              height: 44,
              paddingHorizontal: 16,
              borderRadius: radius.pill,
              backgroundColor: color.deep,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              opacity: pressed ? 0.8 : 1,
            })}
          >
            <Icon name="plus" size={16} color={color.accent} strokeWidth={2.4} />
            <Text style={{ fontFamily: font.bodySemi, fontSize: 14, color: color.surface }}>
              {t.bill}
            </Text>
          </Pressable>
        </View>
      </View>

      <SegmentedControl
        accessibilityLabel={t.invoiceDirection}
        value={side}
        onChange={setSide}
        segments={[
          { value: "income", label: fill(t.incomeTab, { count: outbound.rows?.length ?? 0 }, locale) },
          { value: "expenses", label: fill(t.expensesTab, { count: books?.rows.length ?? 0 }, locale) },
        ]}
      />

      <Card radius={radius.cardTight} padding={0} style={{ paddingVertical: 12, paddingHorizontal: 14 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View>
            <Text style={text.captionSmall}>
              {fill(side === "expenses" ? t.monthExpenses : t.monthIncome, { month }, locale)}
            </Text>
            <Text style={[text.amountMedium, { color: color.ink }]}>
              {formatMoney(
                side === "expenses" ? (summary?.month_expenses ?? 0) : incomeTotals.total,
                currency,
                locale,
              )}
            </Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={text.captionSmall}>
              {side === "expenses" ? t.vatToReclaim : t.vatCollected}
            </Text>
            <Text
              style={{
                fontFamily: font.bodySemi,
                fontSize: 16,
                color: color.deep,
                fontVariant: ["tabular-nums"],
              }}
            >
              {formatMoney(
                side === "expenses" ? (summary?.vat_reclaimable ?? 0) : incomeTotals.vat,
                currency,
                locale,
              )}
            </Text>
          </View>
        </View>
      </Card>

      {side === "expenses" ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingEnd: space.screen }}
        >
          <Chip
            label={t.filterAll}
            tone="ink"
            selected={filter === "all"}
            onPress={() => setFilter("all")}
          />
          {summary && summary.needs_review_count > 0 ? (
            <Chip
              label={fill(t.filterNeedsReview, { count: summary.needs_review_count }, locale)}
              tone="warn"
              selected={filter === "review"}
              onPress={() => setFilter("review")}
            />
          ) : null}
          {usedCategories.map((key) => (
            <Chip
              key={key}
              label={categoryLabel(key, t)}
              tone="plain"
              selected={filter === key}
              onPress={() => setFilter(key)}
            />
          ))}
        </ScrollView>
      ) : null}

      {error ? (
        <Text selectable style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.danger }}>
          {error}
        </Text>
      ) : null}
    </View>
  );

  if (side === "income") {
    return (
      <View style={{ flex: 1, backgroundColor: color.bg }}>
        <StatusBar style="dark" />
        <FlatList
          data={incomeRows}
          keyExtractor={(row) => row.id}
          ListHeaderComponent={header}
          contentContainerStyle={{
            paddingTop: insets.top + 18,
            paddingHorizontal: space.screen,
            paddingBottom: tabBar.height + insets.bottom + 24,
          }}
          showsVerticalScrollIndicator={false}
          onEndReachedThreshold={0.4}
          onEndReached={() => void outbound.loadMore()}
          refreshControl={
            <RefreshControl
              refreshing={false}
              onRefresh={() => void outbound.reload()}
              tintColor={color.deep}
              colors={[color.deep]}
            />
          }
          renderItem={({ item, index }) => (
            <View
              style={{
                backgroundColor: color.surface,
                borderStartWidth: 1,
                borderEndWidth: 1,
                borderColor: color.border,
                borderTopWidth: index === 0 ? 1 : 0,
                borderBottomWidth: index === incomeRows.length - 1 ? 1 : 0,
                borderTopStartRadius: index === 0 ? radius.cardTight : 0,
                borderTopEndRadius: index === 0 ? radius.cardTight : 0,
                borderBottomStartRadius: index === incomeRows.length - 1 ? radius.cardTight : 0,
                borderBottomEndRadius: index === incomeRows.length - 1 ? radius.cardTight : 0,
                paddingHorizontal: space.card,
              }}
            >
              <IncomeRow row={item} locale={locale} onPress={() => router.push(`/document/${item.id}`)} />
              {index < incomeRows.length - 1 ? (
                <View style={{ height: 1, backgroundColor: color.divider }} />
              ) : null}
            </View>
          )}
          ListEmptyComponent={
            outbound.rows === null ? (
              <ActivityIndicator color={color.deep} />
            ) : (
              <Text style={[text.caption, { lineHeight: 20 }]}>{t.noIncomeYet}</Text>
            )
          }
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <StatusBar style="dark" />
      <FlatList
        data={groups}
        keyExtractor={(group) => group.label}
        ListHeaderComponent={header}
        contentContainerStyle={{
          paddingTop: insets.top + 18,
          paddingHorizontal: space.screen,
          paddingBottom: tabBar.height + insets.bottom + 24,
        }}
        showsVerticalScrollIndicator={false}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (hasMore) void loadMore();
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void Promise.all([refresh(), refreshSummary()])}
            tintColor={color.deep}
            colors={[color.deep]}
          />
        }
        renderItem={({ item }) => (
          <View style={{ gap: 6, marginBottom: 14 }}>
            <SectionLabel>{item.label}</SectionLabel>
            <RowGroup>
              {item.rows.map((row) => (
                <InvoiceListRow
                  key={row.id}
                  row={row}
                  locale={locale}
                  onPress={() => router.push(`/expense/${row.id}`)}
                />
              ))}
            </RowGroup>
          </View>
        )}
        ListFooterComponent={
          loadingMore ? <ActivityIndicator color={color.deep} style={{ marginTop: 12 }} /> : null
        }
        ListEmptyComponent={
          books === null ? (
            <ActivityIndicator color={color.deep} />
          ) : (
            <Text style={[text.caption, { lineHeight: 20 }]}>{t.noInvoicesYet}</Text>
          )
        }
      />
    </View>
  );
}

function IncomeRow({
  row,
  locale,
  onPress,
}: {
  row: OutboundRow;
  locale: "en" | "he";
  onPress: () => void;
}) {
  const t = strings(locale);
  return (
    <ListRow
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
          <Icon name="send" size={18} color={color.deep} />
        </View>
      }
      title={row.customer_name ?? row.formatted_number ?? row.draft_reference ?? "—"}
      subtitle={[docTypeLabel(row.document_type, t), row.formatted_number ?? row.draft_reference]
        .filter(Boolean)
        .join(" · ")}
      trailing={
        <View style={{ alignItems: "flex-end", gap: 2 }}>
          <AmountStatus
            amount={formatMoneyPrecise(Number(row.total ?? 0), row.currency ?? "ILS", locale)}
          />
          <StatusPill status={row.status} />
        </View>
      }
      onPress={onPress}
    />
  );
}

/** Today / Yesterday / date groups, newest first. */
function groupByDay(
  rows: Capture[],
  locale: "en" | "he",
  t: ReturnType<typeof strings>,
): { label: string; rows: Capture[] }[] {
  const groups = new Map<string, Capture[]>();
  for (const row of rows) {
    const label = relativeDay(row.date, locale, { today: t.today, yesterday: t.yesterday });
    const existing = groups.get(label);
    if (existing) existing.push(row);
    else groups.set(label, [row]);
  }
  return [...groups.entries()].map(([label, grouped]) => ({ label, rows: grouped }));
}

/**
 * Filter chip. The selected one turns ink; the rest keep their own tone —
 * "Needs review" stays amber whether or not it is the active filter.
 */
function Chip({
  label,
  tone,
  selected,
  onPress,
}: {
  label: string;
  tone: "ink" | "warn" | "plain";
  selected: boolean;
  onPress: () => void;
}) {
  const skin = selected
    ? { bg: color.ink, fg: color.surface, border: "transparent" }
    : tone === "warn"
      ? { bg: color.warnBg, fg: color.warnChip, border: "transparent" }
      : { bg: color.surface, fg: color.ink, border: color.border };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        height: 34,
        paddingHorizontal: 14,
        borderRadius: radius.pill,
        backgroundColor: skin.bg,
        borderWidth: skin.border === "transparent" ? 0 : 1,
        borderColor: skin.border,
        alignItems: "center",
        justifyContent: "center",
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text style={{ fontFamily: font.bodySemi, fontSize: 13, color: skin.fg }}>{label}</Text>
    </Pressable>
  );
}
