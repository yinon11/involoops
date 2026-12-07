import { useCallback, useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/icons";
import { CropSheet } from "@/components/crop-sheet";
import { FieldSheet } from "@/components/field-sheet";
import {
  Card,
  IconTile,
  Pill,
  PrimaryButton,
  SecondaryButton,
  Shimmer,
  SkeletonBar,
} from "@/components/ui";
import { fill, strings, type Copy } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import { ApiProblem, apiJson, idempotencyKey } from "@/utils/api";
import { beginCapture, clearCapture, currentCapture } from "@/utils/capture-flow";
import { imagesToPdf, namePdf, pdfFileName } from "@/utils/pdf";
import {
  CATEGORY_KEYS,
  asCategoryKey,
  categoryLabel,
  type CategoryKey,
} from "@/utils/categories";
import type { ExpenseRecord } from "@/hooks/use-books";
import { formatDateMedium, formatMoneyPrecise } from "@/utils/format";
import { color, font, radius, shadow, space, text } from "@/theme";

const PAGE_WIDTH = 232;
const PAGE_HEIGHT = 300;

interface Draft {
  vendor: string;
  number: string;
  date: string;
  amount: string;
  vat: string;
  category: CategoryKey | null;
}

type EditField = "vendor" | "number" | "date" | "amount" | "vat" | null;

export default function ReviewScreen() {
  const router = useRouter();
  const { session } = useSession();
  const locale = session?.user.locale ?? "en";
  const t = strings(locale);
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id?: string }>();

  const [capture, setCapture] = useState(() => currentCapture());
  const [record, setRecord] = useState<ExpenseRecord | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [readSeconds, setReadSeconds] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<EditField>(null);
  const [pickingCategory, setPickingCategory] = useState(false);
  const [cropping, setCropping] = useState(false);
  const [localUri, setLocalUri] = useState<string | null>(capture?.localUri ?? null);
  const [saving, setSaving] = useState(false);

  const invoiceId = record?.id ?? params.id ?? null;

  const adopt = useCallback((row: ExpenseRecord) => {
    setRecord(row);
    setDraft({
      vendor: row.vendor_name || row.suggested_vendor_name || "",
      number: row.invoice_number ?? "",
      date: row.invoice_date ?? "",
      amount: row.amount ?? "",
      vat: row.vat_amount ?? "",
      category: asCategoryKey(row.expense_category_key),
    });
  }, []);

  // The upload started at the shutter. Wait for the invoice it created, then
  // read the extracted fields.
  useEffect(() => {
    let cancelled = false;

    async function run() {
      try {
        const id = capture ? await capture.result : params.id;
        if (!id) {
          setError(t.error);
          return;
        }
        const row = await apiJson<ExpenseRecord>(`/api/v1/invoices/${id}`);
        if (cancelled) return;
        adopt(row);
        setReadSeconds(capture?.readSeconds ?? null);
      } catch (err) {
        if (!cancelled) setError(err instanceof ApiProblem ? err.message : (err as Error).message);
      }
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, [adopt, capture, params.id, t.error]);

  const missing = useMemo(() => {
    if (!draft) return 0;
    const blank = [draft.vendor, draft.number, draft.date, draft.amount, draft.vat].filter(
      (value) => !value.trim(),
    ).length;
    // The category counts too: it is one of the things the server wants
    // before it calls the document complete.
    return blank + (draft.category === null ? 1 : 0);
  }, [draft]);

  const vatRate = useMemo(() => {
    const net = Number(record?.amount_without_vat);
    const vat = Number(record?.vat_amount);
    if (!Number.isFinite(net) || !Number.isFinite(vat) || net <= 0) return null;
    return Math.round((vat / net) * 100);
  }, [record]);

  const currency = record?.currency ?? "ILS";
  const loading = draft === null && error === null;

  async function save() {
    if (!draft || !invoiceId || saving) return;
    setSaving(true);
    setError(null);
    try {
      const body: Record<string, string | null> = {
        vendor_name: draft.vendor,
        invoice_number: draft.number || null,
        amount: draft.amount,
        currency: currency.toUpperCase(),
        vat_amount: draft.vat || null,
        expense_category: draft.category,
      };
      if (/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) body.invoice_date = draft.date;

      if (record?.status === "pending") {
        await apiJson(`/api/v1/invoices/${invoiceId}`, {
          method: "PATCH",
          headers: { "content-type": "application/json", "idempotency-key": idempotencyKey() },
          body: JSON.stringify(body),
        });
        await apiJson(`/api/v1/invoices/${invoiceId}/approve`, {
          method: "POST",
          headers: { "content-type": "application/json", "idempotency-key": idempotencyKey() },
          body: JSON.stringify({ vendor_name: draft.vendor || undefined }),
        });
      }
      clearCapture();
      router.replace({ pathname: "/saved", params: { id: invoiceId } });
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    } finally {
      setSaving(false);
    }
  }

  const previewUri = localUri ?? record?.preview_url ?? null;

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
          accessibilityLabel={t.retake}
          onPress={() => {
            clearCapture();
            router.replace("/scan");
          }}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            height: 44,
            paddingHorizontal: 8,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Icon name="chevronLeft" size={20} color={color.deep} strokeWidth={2} />
          <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.deep }}>{t.retake}</Text>
        </Pressable>
        <Text style={{ fontFamily: font.bodySemi, fontSize: 16, color: color.ink }}>{t.reviewTitle}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.crop}
          onPress={() => setCropping(true)}
          disabled={!localUri}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            height: 44,
            paddingHorizontal: 10,
            opacity: !localUri ? 0.35 : pressed ? 0.6 : 1,
          })}
        >
          <Icon name="crop" size={18} color={color.deep} strokeWidth={2} />
          <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.deep }}>{t.crop}</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingTop: 16, paddingBottom: 140 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ alignItems: "center" }}>
          <View
            style={[
              {
                width: PAGE_WIDTH,
                height: PAGE_HEIGHT,
                borderRadius: 4,
                backgroundColor: color.surface,
                overflow: "visible",
              },
              shadow.page,
            ]}
          >
            {previewUri ? (
              <Image
                source={{ uri: previewUri }}
                style={{ width: "100%", height: "100%", borderRadius: 4 }}
                contentFit="cover"
                accessibilityLabel={t.reviewTitle}
              />
            ) : (
              <View style={{ flex: 1, padding: 18, gap: 8 }}>
                {[0.6, 1, 0.9, 0.8, 1, 0.7].map((width, index) => (
                  <Shimmer key={index}>
                    <SkeletonBar width={`${width * 100}%`} height={6} />
                  </Shimmer>
                ))}
              </View>
            )}
            <View
              style={{
                position: "absolute",
                top: -12,
                start: 12,
                height: 26,
                paddingHorizontal: 10,
                borderRadius: radius.pill,
                backgroundColor: color.deep,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
              }}
            >
              <Icon name="check" size={13} color={color.accent} strokeWidth={2.4} />
              <Text style={{ fontFamily: font.bodySemi, fontSize: 11, color: color.accent }}>
                {t.autoCropped}
              </Text>
            </View>
          </View>
        </View>

        <Card
          radius={radius.card}
          padding={space.screenTight}
          style={{ marginTop: 24, marginHorizontal: space.screenTight }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 12,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
              <IconTile name="readText" size={26} iconSize={15} radius={8} />
              <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.ink }}>
                {loading
                  ? t.reading
                  : readSeconds
                    ? fill(t.readInSeconds, { seconds: readSeconds.toFixed(1) }, locale)
                    : t.reviewTitle}
              </Text>
            </View>
            {loading ? null : missing === 0 ? (
              <Pill label={t.allFieldsFound} tone="success" height={24} />
            ) : (
              <Pill
                label={missing === 1 ? t.oneFieldToCheck : fill(t.fieldsToCheck, { count: missing }, locale)}
                tone="warn"
                height={24}
              />
            )}
          </View>

          <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 12, columnGap: 14 }}>
            <Field
              label={t.vendor}
              value={draft?.vendor}
              loading={loading}
              onPress={() => setEditing("vendor")}
            />
            <Field
              label={t.invoiceNo}
              value={draft?.number}
              loading={loading}
              onPress={() => setEditing("number")}
            />
            <Field
              label={t.date}
              value={draft?.date ? formatDateMedium(new Date(`${draft.date}T00:00:00`), locale) : ""}
              loading={loading}
              onPress={() => setEditing("date")}
            />
            <Field
              label={vatRate === null ? t.vat : fill(t.vatRate, { rate: vatRate }, locale)}
              value={draft?.vat ? formatMoneyPrecise(Number(draft.vat), currency, locale) : ""}
              loading={loading}
              onPress={() => setEditing("vat")}
            />
          </View>

          <View style={{ height: 1, backgroundColor: color.divider, marginVertical: 14 }} />

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t.total}, ${t.edit}`}
              onPress={() => setEditing("amount")}
              style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
            >
              <Text style={text.captionSmall}>{t.total}</Text>
              {loading ? (
                <Shimmer>
                  <SkeletonBar width={120} height={26} style={{ marginTop: 4 }} />
                </Shimmer>
              ) : (
                <Text style={[text.amountLarge, { color: color.ink }]}>
                  {formatMoneyPrecise(Number(draft?.amount ?? 0), currency, locale)}
                </Text>
              )}
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.pickCategory}
              onPress={() => setPickingCategory(true)}
              style={({ pressed }) => ({
                height: 36,
                paddingHorizontal: 12,
                borderRadius: radius.pill,
                backgroundColor: color.bg,
                borderWidth: 1,
                borderColor: color.border,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <View
                style={{ width: 8, height: 8, borderRadius: radius.pill, backgroundColor: color.deep }}
              />
              <Text style={{ fontFamily: font.bodySemi, fontSize: 13, color: color.ink }}>
                {draft?.category ? categoryLabel(draft.category, t) : t.pickCategory}
              </Text>
              <Icon name="chevronDown" size={14} color={color.muted} strokeWidth={2} />
            </Pressable>
          </View>

          {error ? (
            <Text
              selectable
              style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.danger, marginTop: 12 }}
            >
              {error}
            </Text>
          ) : null}
        </Card>
      </ScrollView>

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
          flexDirection: "row",
          gap: 10,
        }}
      >
        <SecondaryButton
          label={t.scanAnother}
          icon="plus"
          onPress={() => {
            clearCapture();
            router.replace("/scan");
          }}
          style={{ flex: 1 }}
        />
        <PrimaryButton
          tone="ink"
          label={saving ? t.loading : t.saveInvoice}
          icon="check"
          disabled={saving || loading}
          onPress={() => void save()}
          style={{ flex: 1.4 }}
        />
      </View>

      <CropSheet
        open={cropping}
        uri={localUri}
        onCancel={() => setCropping(false)}
        onCropped={(next) => {
          setCropping(false);
          setLocalUri(next);
          // The upload started at the shutter, so a re-crop has to be read
          // again. Drop the first attempt rather than leave it pending.
          if (invoiceId) {
            void apiJson(`/api/v1/invoices/${invoiceId}/reject`, {
              method: "POST",
              headers: { "content-type": "application/json", "idempotency-key": idempotencyKey() },
              body: JSON.stringify({ reason: "Replaced by a re-cropped scan" }),
            }).catch(() => undefined);
          }
          setRecord(null);
          setDraft(null);
          setReadSeconds(null);
          setError(null);
          void (async () => {
            try {
              const fileName = pdfFileName();
              const pdf = await namePdf(await imagesToPdf([next]), fileName);
              setCapture(beginCapture({ uploadUri: pdf, previewUri: next, fileName }));
            } catch {
              setError(t.pdfFailed);
            }
          })();
        }}
      />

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

      <Modal
        visible={pickingCategory}
        transparent
        animationType="slide"
        onRequestClose={() => setPickingCategory(false)}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.close}
          onPress={() => setPickingCategory(false)}
          style={{ flex: 1, backgroundColor: "rgba(16, 21, 18, 0.45)" }}
        />
        <View
          style={{
            backgroundColor: color.bg,
            borderTopLeftRadius: radius.hero,
            borderTopRightRadius: radius.hero,
            padding: space.screen,
            paddingBottom: Math.max(insets.bottom, 16) + 16,
            gap: 8,
          }}
        >
          <Text style={{ fontFamily: font.bodySemi, fontSize: 16, color: color.ink, marginBottom: 4 }}>
            {t.pickCategory}
          </Text>
          {CATEGORY_KEYS.map((key) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityState={{ selected: draft?.category === key }}
              accessibilityLabel={categoryLabel(key, t)}
              onPress={() => {
                setDraft((current) => (current ? { ...current, category: key } : current));
                setPickingCategory(false);
              }}
              style={({ pressed }) => ({
                height: 48,
                paddingHorizontal: 14,
                borderRadius: radius.tileTight,
                backgroundColor: draft?.category === key ? color.accentSoft : color.surface,
                borderWidth: 1,
                borderColor: draft?.category === key ? color.accent : color.border,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.ink }}>
                {categoryLabel(key, t)}
              </Text>
              {draft?.category === key ? (
                <Icon name="check" size={18} color={color.deep} strokeWidth={2.4} />
              ) : null}
            </Pressable>
          ))}
        </View>
      </Modal>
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

/** One cell of the two-column extraction grid, tappable to edit. */
function Field({
  label,
  value,
  loading,
  onPress,
}: {
  label: string;
  value: string | undefined;
  loading: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}${value ? `, ${value}` : ""}`}
      onPress={onPress}
      disabled={loading}
      style={({ pressed }) => ({ width: "47%", opacity: pressed ? 0.6 : 1 })}
    >
      <Text style={text.captionSmall}>{label}</Text>
      {loading ? (
        <Shimmer>
          <SkeletonBar width="80%" height={14} style={{ marginTop: 4 }} />
        </Shimmer>
      ) : (
        <Text
          numberOfLines={1}
          style={{
            fontFamily: font.bodySemi,
            fontSize: 14,
            color: value ? color.ink : color.muted,
            marginTop: 2,
            fontVariant: ["tabular-nums"],
          }}
        >
          {value || "—"}
        </Text>
      )}
    </Pressable>
  );
}
