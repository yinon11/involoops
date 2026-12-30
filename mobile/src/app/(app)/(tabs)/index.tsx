import { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useFocusEffect, useRouter, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { CustomerAvatar } from "@/components/customer-avatar";
import { Icon, type IconName } from "@/components/icons";
import { LogoMark } from "@/components/logo";
import { StatusPill } from "@/components/status-pill";
import { Card, IconTile, ListRow, RoundButton, RowGroup, Screen, TextButton } from "@/components/ui";
import { fill, strings, type Locale } from "@/constants/copy";
import {
  askPayType,
  docTypeLabel,
  invoiceFormHref,
  newDocLabel,
  primaryDocType,
  recentCustomers,
  type PhoneDocType,
} from "@/documents/doc-kinds";
import { useBooks, type Capture } from "@/hooks/use-books";
import { useBooksSummary } from "@/hooks/use-books-summary";
import { useBusiness } from "@/hooks/use-business";
import { useCustomers } from "@/hooks/use-customers";
import { useDashboard } from "@/hooks/use-dashboard";
import { useOutbound } from "@/hooks/use-outbound";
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
  formatMoneyPrecise,
  formatMonthName,
} from "@/utils/format";
import { color, font, radius, space, text } from "@/theme";

/**
 * Home is built around issuing, because that is what our businesses do
 * here: in the 90 days to Dec 2026, 45 of 49 active businesses issued
 * documents and receipts led by far. Most issue a couple of documents a
 * quarter, so the screen leads with one obvious button (their own most-used
 * document), then the customers they bill again, then what needs them.
 * Expenses stay one tap away: the Scan button and the Documents tab.
 */
export default function HomeScreen() {
  const router = useRouter();
  const { session } = useSession();
  const locale = session?.user.locale ?? "he";
  const t = strings(locale);
  const { books, reload, refresh, refreshing } = useBooks();
  const { summary, refresh: refreshSummary, reload: reloadSummary } = useBooksSummary();
  const { dash, refresh: refreshDash } = useDashboard();
  const { entity } = useBusiness();
  const outbound = useOutbound(50);
  const { customers } = useCustomers();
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
  const currency = dash?.currency ?? "ILS";
  const name = firstName(session?.user.name) || firstName(entity?.legal_name);
  const businessName = entity?.legal_name ?? session?.user.name ?? t.appName;
  const entityType = entity?.entity_type ?? null;

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return t.goodMorning;
    if (hour < 18) return t.goodAfternoon;
    return t.goodEvening;
  }, [t]);

  const primary = primaryDocType(entityType, outbound.rows);
  const secondary: PhoneDocType = askPayType(entityType) === primary ? "RECEIPT" : askPayType(entityType);
  const again = useMemo(() => recentCustomers(outbound.rows, customers), [outbound.rows, customers]);
  const drafts = (outbound.rows ?? []).filter((row) => row.status === "draft");
  const recent = (outbound.rows ?? []).filter((row) => row.status !== "draft").slice(0, 3);

  /** Invoices the Gmail intake brought in that nobody has looked at yet. */
  const fromInbox = useMemo(
    () => (books?.rows ?? []).filter((row) => row.source === "email" && row.needsReview),
    [books],
  );
  const toReview = Math.max((summary?.needs_review_count ?? 0) - fromInbox.length, 0);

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

  const documents = (side: "income" | "expenses") =>
    router.navigate({ pathname: "/(app)/(tabs)/invoices", params: { side } } as Href);

  const hasTodo =
    drafts.length > 0 ||
    fromInbox.length > 0 ||
    toReview > 0 ||
    outbox.length > 0 ||
    Boolean(dash && dash.duplicate_count > 0);

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() =>
        void Promise.all([refresh(), refreshSummary(), refreshDash(), outbound.reload()])
      }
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
          onPress={() => router.push("/switch-business" as Href)}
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
        <RoundButton
          icon="bell"
          accessibilityLabel={t.notifications}
          badge={hasTodo}
          onPress={() => documents("expenses")}
        />
      </View>

      <View>
        <Text style={text.caption}>{name ? `${greeting}, ${name}` : greeting}</Text>
        <Text style={[text.screenTitle, { marginTop: 2, lineHeight: 34 }]}>{t.homeTitle}</Text>
      </View>

      {/* Income is the reward; the button under it is the job. */}
      <Card tone="deep" radius={radius.hero} padding={space.cardWidest} style={{ gap: space.gapWide }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.insightsTitle}
          onPress={() => router.push("/insights" as Href)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "flex-end",
            justifyContent: "space-between",
            opacity: pressed ? 0.8 : 1,
          })}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.onDeepMuted }}>
              {fill(t.incomeOf, { month }, locale)}
            </Text>
            <Text
              adjustsFontSizeToFit
              numberOfLines={1}
              style={[text.insightNumber, { color: color.surface, marginTop: 4 }]}
            >
              {formatMoney(dash?.money_in ?? 0, currency, locale)}
            </Text>
            {dash ? (
              <Text style={{ fontFamily: font.body, fontSize: 13, color: color.onDeepSoft, marginTop: 2 }}>
                {fill(t.lastMonthWas, { amount: formatMoney(dash.previous_money_in, currency, locale) }, locale)}
              </Text>
            ) : null}
          </View>
          <Icon name="bars" size={22} color={color.accent} strokeWidth={2} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={newDocLabel(primary, t)}
          onPress={() => router.push(invoiceFormHref(primary) as Href)}
          style={({ pressed }) => ({
            height: 60,
            borderRadius: radius.button,
            borderCurve: "continuous",
            backgroundColor: color.accent,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <Icon name="plus" size={22} color={color.ink} strokeWidth={2.6} />
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{ fontFamily: font.bodySemi, fontSize: 18, color: color.ink }}
          >
            {newDocLabel(primary, t)}
          </Text>
        </Pressable>

        <View style={{ flexDirection: "row", gap: 8 }}>
          <DeepChip
            icon="send"
            label={docTypeLabel(secondary, t)}
            onPress={() => router.push(invoiceFormHref(secondary) as Href)}
          />
          <DeepChip
            icon="invoice"
            label={t.otherDocument}
            grow={false}
            onPress={() => router.push("/new-document" as Href)}
          />
        </View>
      </Card>

      {again.length > 0 ? (
        <View>
          <SectionHeader
            title={t.billAgain}
            action={t.seeAll}
            onAction={() => router.navigate("/(app)/(tabs)/customers" as Href)}
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginHorizontal: -space.screen }}
            contentContainerStyle={{ gap: 10, paddingHorizontal: space.screen }}
          >
            {again.map((customer) => {
              const type = customer.lastType ?? primary;
              return (
                <Pressable
                  key={customer.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${t.bill} ${customer.name}`}
                  onPress={() => router.push(invoiceFormHref(type, customer.id) as Href)}
                  style={({ pressed }) => ({
                    width: 124,
                    padding: 12,
                    gap: 8,
                    borderRadius: radius.cardTight,
                    borderCurve: "continuous",
                    backgroundColor: color.surface,
                    borderWidth: 1,
                    borderColor: color.border,
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  <CustomerAvatar name={customer.name} size={40} />
                  <View>
                    <Text numberOfLines={1} style={{ fontFamily: font.bodySemi, fontSize: 14, color: color.ink }}>
                      {customer.name}
                    </Text>
                    <Text numberOfLines={1} style={[text.captionSmall, { marginTop: 2 }]}>
                      {docTypeLabel(type, t)}
                    </Text>
                    <Text numberOfLines={1} style={[text.captionSmall, { fontVariant: ["tabular-nums"] }]}>
                      {formatMoney(customer.lastTotal, customer.currency, locale)}
                    </Text>
                  </View>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Icon name="plus" size={14} color={color.deep} strokeWidth={2.4} />
                    <Text style={{ fontFamily: font.bodySemi, fontSize: 13, color: color.deep }}>{t.bill}</Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {dash && dash.unpaid_count > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.waitingPayment}
          onPress={() => documents("income")}
          style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}
        >
          <Card radius={radius.cardTight} padding={space.card} style={{ backgroundColor: color.warnBg, borderWidth: 0 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Icon name="clock" size={22} color={color.warn} strokeWidth={2} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.ink }}>
                  {t.waitingPayment}
                </Text>
                <Text numberOfLines={1} style={[text.caption, { marginTop: 2, color: color.warnChip }]}>
                  {fill(
                    dash.unpaid_count === 1 ? t.oneDocAndAmount : t.docsAndAmount,
                    { count: dash.unpaid_count, amount: formatMoney(dash.unpaid_total, currency, locale) },
                    locale,
                  )}
                </Text>
              </View>
              <Forward locale={locale} />
            </View>
          </Card>
        </Pressable>
      ) : null}

      {hasTodo ? (
        <View>
          <SectionHeader title={t.toDo} />
          <RowGroup>
            {drafts.length > 0 ? (
              <TodoRow
                icon="invoice"
                title={drafts.length === 1 ? t.oneDraftToFinish : fill(t.draftsToFinish, { count: drafts.length }, locale)}
                subtitle={drafts
                  .map((row) => row.customer_name)
                  .filter(Boolean)
                  .slice(0, 2)
                  .join(", ")}
                locale={locale}
                onPress={() => documents("income")}
              />
            ) : null}
            {fromInbox.length > 0 ? (
              <TodoRow
                icon="mail"
                title={fromInbox.length === 1 ? t.inboxFoundOne : fill(t.inboxFound, { count: fromInbox.length }, locale)}
                subtitle={vendorSummary(fromInbox, locale)}
                locale={locale}
                trailing={
                  <TextButton
                    label={addingAll ? t.loading : t.addAll}
                    disabled={addingAll}
                    onPress={() => void addAll()}
                    size={13}
                  />
                }
              />
            ) : null}
            {toReview > 0 ? (
              <TodoRow
                icon="scan"
                title={toReview === 1 ? t.oneExpenseToApprove : fill(t.expensesToApprove, { count: toReview }, locale)}
                locale={locale}
                onPress={() => documents("expenses")}
              />
            ) : null}
            {dash && dash.duplicate_count > 0 ? (
              <TodoRow
                icon="copy"
                title={fill(t.duplicatesFound, { count: dash.duplicate_count }, locale)}
                subtitle={t.duplicatesHintShort}
                locale={locale}
                onPress={() => router.push("/duplicates")}
              />
            ) : null}
            {outbox.length > 0 ? (
              <TodoRow
                icon="clock"
                title={t.outbox}
                subtitle={outbox.map((item) => item.name).join(", ")}
                locale={locale}
                trailing={
                  <TextButton
                    label={retrying ? t.loading : t.retry}
                    disabled={retrying}
                    onPress={() => void retryOutbox()}
                    size={13}
                  />
                }
              />
            ) : null}
          </RowGroup>
          {addError ? (
            <Text selectable style={[text.captionSmall, { color: color.danger, marginTop: 8 }]}>
              {addError}
            </Text>
          ) : null}
        </View>
      ) : null}

      {recent.length > 0 ? (
        <View>
          <SectionHeader title={t.recentDocuments} action={t.seeAll} onAction={() => documents("income")} />
          <RowGroup>
            {recent.map((row) => (
              <ListRow
                key={row.id}
                leading={<CustomerAvatar name={row.customer_name ?? "?"} size={40} />}
                title={row.customer_name ?? row.formatted_number ?? "—"}
                subtitle={[docTypeLabel(row.document_type, t), row.formatted_number].filter(Boolean).join(" · ")}
                trailing={
                  <View style={{ alignItems: "flex-end", gap: 2 }}>
                    <Text style={{ fontFamily: font.bodySemi, fontSize: 14, color: color.ink, fontVariant: ["tabular-nums"] }}>
                      {formatMoneyPrecise(Number(row.total ?? 0), row.currency ?? "ILS", locale)}
                    </Text>
                    <StatusPill status={row.status} />
                  </View>
                }
                onPress={() => router.push(`/document/${row.id}`)}
              />
            ))}
          </RowGroup>
        </View>
      ) : outbound.rows !== null ? (
        <Card radius={radius.cardTight} padding={space.cardWide} style={{ gap: 6 }}>
          <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.ink }}>{t.firstDocTitle}</Text>
          <Text style={[text.caption, { lineHeight: 19 }]}>{t.firstDocBody}</Text>
          <TextButton label={t.whatHappened} onPress={() => router.push("/new-document" as Href)} size={14} />
        </Card>
      ) : null}
    </Screen>
  );
}

function DeepChip({
  icon,
  label,
  onPress,
  grow = true,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  grow?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flexGrow: grow ? 1 : 0,
        height: 40,
        paddingHorizontal: 14,
        borderRadius: radius.pill,
        backgroundColor: color.deepCard,
        borderWidth: 1,
        borderColor: color.deepBorder,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <Icon name={icon} size={16} color={color.onDeepSoft} strokeWidth={2} />
      <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: font.bodySemi, fontSize: 13.5, color: color.onDeepSoft }}>
        {label}
      </Text>
    </Pressable>
  );
}

function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "baseline",
        justifyContent: "space-between",
        marginBottom: 8,
      }}
    >
      <Text style={{ fontFamily: font.bodySemi, fontSize: 16, color: color.ink }}>{title}</Text>
      {action && onAction ? <TextButton label={action} size={13} onPress={onAction} /> : null}
    </View>
  );
}

function Forward({ locale }: { locale: Locale }) {
  return (
    <Icon
      name={locale === "he" ? "chevronLeft" : "chevronRight"}
      size={18}
      color={color.muted}
      strokeWidth={2}
    />
  );
}

function TodoRow({
  icon,
  title,
  subtitle,
  locale,
  onPress,
  trailing,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  locale: Locale;
  onPress?: () => void;
  trailing?: React.ReactNode;
}) {
  return (
    <ListRow
      leading={<IconTile name={icon} size={40} iconSize={20} />}
      title={title}
      subtitle={subtitle || null}
      trailing={trailing ?? (onPress ? <Forward locale={locale} /> : undefined)}
      onPress={onPress}
    />
  );
}

function vendorSummary(rows: Capture[], locale: Locale): string {
  const names = rows.map((row) => row.vendor).filter((name): name is string => Boolean(name));
  const unique = [...new Set(names)];
  if (unique.length === 0) return "";
  if (unique.length <= 2) return unique.join(locale === "he" ? " ו" : " and ");
  const rest = unique.length - 2;
  return `${unique.slice(0, 2).join(", ")} ${locale === "he" ? `ועוד ${rest}` : `and ${rest} more`}`;
}

