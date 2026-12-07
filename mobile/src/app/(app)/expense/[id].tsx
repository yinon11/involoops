import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/icons";
import { FieldSheet } from "@/components/field-sheet";
import { InvoicePreview } from "@/components/invoice-preview";
import { PickerSheet } from "@/components/picker-sheet";
import { captureStatus } from "@/components/capture-row";
import {
  Card,
  IconTile,
  Pill,
  PrimaryButton,
  RowGroup,
  ListRow,
  SecondaryButton,
} from "@/components/ui";
import { fill, strings, type Copy } from "@/constants/copy";
import type { Capture, ExpenseRecord } from "@/hooks/use-books";
import { useSession } from "@/hooks/use-session";
import { ApiProblem, apiJson, idempotencyKey } from "@/utils/api";
import {
  CATEGORY_ICONS,
  CATEGORY_KEYS,
  asCategoryKey,
  categoryLabel,
  type CategoryKey,
} from "@/utils/categories";
import { formatDateMedium, formatMoneyPrecise } from "@/utils/format";
import { color, font, radius, space, text } from "@/theme";

type EditField = "vendor" | "number" | "date" | "amount" | "vat" | null;

interface Draft {
  vendor: string;
  number: string;
  date: string;
  amount: string;
  vat: string;
}

/** One captured invoice: what was read, what still needs a decision. */
export default function ExpenseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session } = useSession();
  const locale = session?.user.locale ?? "en";
  const t = strings(locale);
  const insets = useSafeAreaInsets();

  const [record, setRecord] = useState<ExpenseRecord | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [category, setCategory] = useState<CategoryKey | null>(null);
  const [editing, setEditing] = useState<EditField>(null);
  const [pickingCategory, setPickingCategory] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    try {
      const row = await apiJson<ExpenseRecord>(`/api/v1/invoices/${id}`);
      setRecord(row);
      setDraft({
        vendor: row.vendor_name || row.suggested_vendor_name || "",
        number: row.invoice_number ?? "",
        date: row.invoice_date ?? "",
        amount: row.amount ?? "",
        vat: row.vat_amount ?? "",
      });
      setCategory(asCategoryKey(row.expense_category_key));
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    }
  }, [id, t.error]);

  useEffect(() => {
    void load();
  }, [load]);

  const editable = record?.status === "pending";
  const currency = record?.currency ?? "ILS";

  const vatRate = useMemo(() => {
    const net = Number(record?.amount_without_vat);
    const vat = Number(record?.vat_amount);
    if (!Number.isFinite(net) || !Number.isFinite(vat) || net <= 0) return null;
    return Math.round((vat / net) * 100);
  }, [record]);

  const status = useMemo(() => {
    if (!record || !draft) return null;
    const pseudo: Capture = {
      id: record.id,
      vendor: draft.vendor || null,
      amount: Number(draft.amount),
      currency,
      vat: draft.vat ? Number(draft.vat) : null,
      status: record.status,
      date: new Date(),
      createdAt: new Date(record.created_at),
      category,
      source: record.source,
      processing: record.status === "processing",
      needsReview: false,
      complete:
        record.status === "approved" && Boolean(draft.vat) && category !== null && Boolean(draft.date),
      previewUrl: record.preview_url,
    };
    return captureStatus(pseudo, t);
  }, [category, currency, draft, record, t]);

  /**
   * Persist the category on its own, so it survives leaving the screen
   * without approving. Pending rows only — the API refuses the rest, and
   * the picker is not offered on them.
   */
  async function saveCategory(next: CategoryKey) {
    if (!id || record?.status !== "pending") return;
    setError(null);
    try {
      await apiJson(`/api/v1/invoices/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json", "idempotency-key": idempotencyKey() },
        body: JSON.stringify({ expense_category: next }),
      });
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    }
  }

  async function act(action: "approve" | "reject", reason?: string) {
    if (!draft || pending || !id) return;
    setPending(true);
    setError(null);
    try {
      if (record?.status === "pending") {
        const body: Record<string, string | null> = {
          vendor_name: draft.vendor,
          invoice_number: draft.number || null,
          amount: draft.amount,
          currency: currency.toUpperCase(),
          vat_amount: draft.vat || null,
          expense_category: category,
        };
        if (/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) body.invoice_date = draft.date;
        await apiJson(`/api/v1/invoices/${id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json", "idempotency-key": idempotencyKey() },
          body: JSON.stringify(body),
        });
      }
      if (action === "approve") {
        await apiJson(`/api/v1/invoices/${id}/approve`, {
          method: "POST",
          headers: { "content-type": "application/json", "idempotency-key": idempotencyKey() },
          body: JSON.stringify({ vendor_name: draft.vendor || undefined }),
        });
      } else {
        await apiJson(`/api/v1/invoices/${id}/reject`, {
          method: "POST",
          headers: { "content-type": "application/json", "idempotency-key": idempotencyKey() },
          body: JSON.stringify({ reason: reason?.trim() || t.reject }),
        });
      }
      router.back();
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    } finally {
      setPending(false);
    }
  }

  if (!record && !error) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: color.bg }}>
        <ActivityIndicator color={color.deep} />
      </View>
    );
  }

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
          justifyContent: "space-between",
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
        <Text style={{ fontFamily: font.bodySemi, fontSize: 16, color: color.ink }}>{t.vendor}</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: space.screenTight,
          paddingBottom: (editable ? 120 : 32) + insets.bottom,
          gap: space.gap,
        }}
        showsVerticalScrollIndicator={false}
      >
        {record?.preview_url ? (
          <Card radius={radius.card} padding={8}>
            <InvoicePreview url={record.preview_url} failedLabel={t.previewFailed} />
          </Card>
        ) : null}

        <Card radius={radius.card} padding={space.screenTight} style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
              <IconTile
                name={category ? CATEGORY_ICONS[category] : "invoice"}
                size={26}
                iconSize={15}
                radius={8}
              />
              <Text numberOfLines={1} style={{ flex: 1, fontFamily: font.bodySemi, fontSize: 15, color: color.ink }}>
                {draft?.vendor || t.vendor}
              </Text>
            </View>
            {status ? (
              <Pill
                label={status.label}
                tone={status.color === color.success ? "success" : "warn"}
                height={24}
              />
            ) : null}
          </View>

          <RowGroup padding={0}>
            <DetailRow
              label={t.invoiceNo}
              value={draft?.number}
              editable={editable}
              onPress={() => setEditing("number")}
            />
            <DetailRow
              label={t.date}
              value={draft?.date ? formatDateMedium(new Date(`${draft.date}T00:00:00`), locale) : ""}
              editable={editable}
              onPress={() => setEditing("date")}
            />
            <DetailRow
              label={vatRate === null ? t.vat : fill(t.vatRate, { rate: vatRate }, locale)}
              value={draft?.vat ? formatMoneyPrecise(Number(draft.vat), currency, locale) : ""}
              editable={editable}
              onPress={() => setEditing("vat")}
            />
            <ListRow
              height={52}
              title={t.category}
              trailing={
                <Text
                  style={{
                    fontFamily: font.bodySemi,
                    fontSize: 14,
                    color: category ? color.ink : color.muted,
                  }}
                >
                  {category ? categoryLabel(category, t) : editable ? t.pickCategory : "—"}
                </Text>
              }
              chevron={Boolean(editable)}
              onPress={editable ? () => setPickingCategory(true) : undefined}
            />
          </RowGroup>

          <View style={{ height: 1, backgroundColor: color.divider }} />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t.total}${editable ? `, ${t.edit}` : ""}`}
            disabled={!editable}
            onPress={() => setEditing("amount")}
            style={({ pressed }) => ({ opacity: pressed && editable ? 0.6 : 1 })}
          >
            <Text style={text.captionSmall}>{t.total}</Text>
            <Text style={[text.amountLarge, { color: color.ink }]}>
              {formatMoneyPrecise(Number(draft?.amount ?? 0), currency, locale)}
            </Text>
          </Pressable>

          {error ? (
            <Text selectable style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.danger }}>
              {error}
            </Text>
          ) : null}
        </Card>

        {record?.rejection_reason ? (
          <Card radius={radius.cardTight} padding={space.card} style={{ backgroundColor: color.warnBg, borderWidth: 0 }}>
            <Text style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.warnChip, lineHeight: 19 }}>
              {record.rejection_reason}
            </Text>
          </Card>
        ) : null}
      </ScrollView>

      {editable ? (
        <View
          style={{
            position: "absolute",
            start: 0,
            end: 0,
            bottom: 0,
            paddingTop: 14,
            paddingHorizontal: space.screenTight,
            paddingBottom: Math.max(insets.bottom, 16) + 14,
            backgroundColor: color.bg,
            borderTopWidth: 1,
            borderTopColor: color.border,
            gap: 8,
          }}
        >
          <View style={{ flexDirection: "row", gap: 10 }}>
            <SecondaryButton
              label={t.reject}
              onPress={() => setRejecting(true)}
              disabled={pending}
              style={{ flex: 1 }}
            />
            <PrimaryButton
              label={pending ? t.loading : t.approve}
              icon="check"
              disabled={pending}
              onPress={() => void act("approve")}
              style={{ flex: 1.4 }}
            />
          </View>
        </View>
      ) : null}

      <FieldSheet
        open={editing !== null}
        label={fieldLabel(editing, t)}
        value={fieldValue(editing, draft)}
        keyboardType={editing === "amount" || editing === "vat" ? "decimal-pad" : "default"}
        placeholder={editing === "date" ? t.datePlaceholder : undefined}
        onCancel={() => setEditing(null)}
        onSave={(next) => {
          setDraft((current) => (current && editing ? { ...current, [editing]: next } : current));
          setEditing(null);
        }}
      />

      <FieldSheet
        open={rejecting}
        label={t.rejectReason}
        value=""
        onCancel={() => setRejecting(false)}
        onSave={(reason) => {
          setRejecting(false);
          void act("reject", reason);
        }}
      />

      <PickerSheet<CategoryKey>
        open={pickingCategory}
        title={t.pickCategory}
        value={category}
        choices={CATEGORY_KEYS.map((key) => ({ value: key, label: categoryLabel(key, t) }))}
        onClose={() => setPickingCategory(false)}
        onPick={(next) => {
          setCategory(next);
          setPickingCategory(false);
          void saveCategory(next);
        }}
      />
    </View>
  );
}

function fieldLabel(field: EditField, t: Copy): string {
  switch (field) {
    case "vendor":
      return t.vendor;
    case "number":
      return t.invoiceNo;
    case "date":
      return t.date;
    case "amount":
      return t.total;
    case "vat":
      return t.vat;
    default:
      return "";
  }
}

function fieldValue(field: EditField, draft: Draft | null): string {
  if (!draft || !field) return "";
  return draft[field] ?? "";
}

function DetailRow({
  label,
  value,
  editable,
  onPress,
}: {
  label: string;
  value: string | undefined;
  editable: boolean | undefined;
  onPress: () => void;
}) {
  return (
    <ListRow
      height={52}
      title={label}
      trailing={
        <Text
          style={{
            fontFamily: font.bodySemi,
            fontSize: 14,
            color: value ? color.ink : color.muted,
            fontVariant: ["tabular-nums"],
          }}
        >
          {value || "—"}
        </Text>
      }
      chevron={Boolean(editable)}
      onPress={editable ? onPress : undefined}
      accessibilityLabel={`${label}${value ? `, ${value}` : ""}`}
    />
  );
}
