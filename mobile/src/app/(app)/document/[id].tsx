import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { strings, type Copy } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import { ApiProblem, apiJson } from "@/utils/api";
import { formatMoneyPrecise } from "@/utils/format";
import { Icon } from "@/components/icons";
import { InvoicePreview } from "@/components/invoice-preview";
import { SectionCard } from "@/components/section-card";
import { SendEmailCard } from "@/components/send-email-card";
import { StatusPill } from "@/components/status-pill";
import { Card, PrimaryButton, SecondaryButton } from "@/components/ui";
import { color, font, radius, space, text } from "@/theme";

interface DocumentDetail {
  id: string;
  formatted_number: string | null;
  draft_reference: string | null;
  document_type: string;
  customer_id: string | null;
  invoice_date: string;
  due_date: string | null;
  items: { description: string; quantity: number; unitPrice: number; total: number }[];
  subtotal: string | null;
  vat_rate: string | null;
  vat_amount: string | null;
  total: string | null;
  currency: string | null;
  notes: string | null;
  status: string;
  allocation_number: string | null;
  /** What a receipt for this tax invoice may still cover; null when none can be issued. */
  receipt_outstanding?: string | null;
}

function docTypeLabel(type: string, t: Copy): string {
  switch (type) {
    case "TAX_INVOICE":
      return t.docTaxInvoice;
    case "TAX_INVOICE_RECEIPT":
      return t.docTaxInvoiceReceipt;
    case "RECEIPT":
      return t.docReceipt;
    case "PROFORMA":
      return t.docProforma;
    case "DELIVERY_NOTE":
      return t.docDeliveryNote;
    case "CREDIT_INVOICE":
      return t.docCreditInvoice;
    default:
      return type;
  }
}

export default function DocumentScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const { session } = useSession();
  const locale = session?.user.locale ?? "he";
  const t = strings(locale);
  const [doc, setDoc] = useState<DocumentDetail | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [customerEmail, setCustomerEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const detail = await apiJson<DocumentDetail>(`/api/v1/outbound-invoices/${id}`);
      setDoc(detail);
      // Drafts have no PDF yet — the 404 is expected, not an error.
      apiJson<{ url: string }>(`/api/v1/outbound-invoices/${id}/pdf`)
        .then((link) => setPdfUrl(`${link.url}&preview=1`))
        .catch(() => setPdfUrl(null));
      if (detail.customer_id) {
        apiJson<{ email: string | null }>(`/api/v1/customers/${detail.customer_id}`)
          .then((customer) => setCustomerEmail(customer.email ?? ""))
          .catch(() => undefined);
      }
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    }
  }, [id, t.error]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function share() {
    if (!doc || sharing) return;
    setSharing(true);
    try {
      // Mint a fresh link — the preview's one may have expired (5 min TTL).
      const link = await apiJson<{ url: string }>(`/api/v1/outbound-invoices/${doc.id}/pdf`);
      const file = await File.downloadFileAsync(link.url, new File(Paths.cache, `${doc.id}.pdf`), {
        idempotent: true,
      });
      await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" });
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    } finally {
      setSharing(false);
    }
  }

  if (doc === null && !error) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: color.bg }}>
        <ActivityIndicator color={color.deep} />
      </View>
    );
  }

  const currency = doc?.currency ?? "ILS";
  const money = (value: string | number | null) =>
    value == null ? "—" : formatMoneyPrecise(Number(value), currency, locale);
  const number = doc?.formatted_number ?? doc?.draft_reference ?? "";
  const canEmail = doc != null && doc.status !== "draft" && doc.status !== "voided";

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
        <Text style={{ fontFamily: font.bodySemi, fontSize: 16, color: color.ink }}>
          {t.documents}
        </Text>
        <View style={{ width: 44 }} />
      </View>
    <ScrollView
      contentContainerStyle={{
        paddingHorizontal: space.screenTight,
        paddingBottom: insets.bottom + 32,
        gap: space.gap,
      }}
      showsVerticalScrollIndicator={false}
    >
      {error ? (
        <Text selectable style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.danger }}>
          {error}
        </Text>
      ) : null}
      {doc ? (
        <>
          <Card tone="deep" radius={radius.card} padding={space.cardWide} style={{ gap: 6 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <Text
                selectable
                style={[text.amountMedium, { color: color.surface, flexShrink: 1 }]}
              >
                {number}
              </Text>
              <StatusPill status={doc.status} />
            </View>
            <Text style={{ fontFamily: font.bodyMedium, fontSize: 14, color: color.onDeepSoft }}>
              {docTypeLabel(doc.document_type, t)}
              {name ? ` \u00b7 ${name}` : ""}
            </Text>
            <Text style={{ fontFamily: font.body, fontSize: 13, color: color.onDeepMuted }}>
              {doc.invoice_date}
              {doc.due_date ? ` \u00b7 ${t.dueBy}: ${doc.due_date}` : ""}
            </Text>
            {doc.allocation_number ? (
              <Text
                selectable
                style={{ fontFamily: font.body, fontSize: 13, color: color.onDeepMuted }}
              >
                {t.allocationNumber}: {doc.allocation_number}
              </Text>
            ) : null}
            <Text style={[text.amountLarge, { color: color.accent, marginTop: 6 }]}>
              {money(doc.total)}
            </Text>
          </Card>

          <SectionCard title={t.lines}>
            {doc.items.map((item, index) => (
              <View
                key={index}
                style={{
                  flexDirection: "row",
                  gap: 12,
                  paddingTop: index === 0 ? 0 : 10,
                  borderTopWidth: index === 0 ? 0 : 1,
                  borderTopColor: color.border,
                }}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.ink }}>
                    {item.description}
                  </Text>
                  <Text
                    style={{
                      fontFamily: font.body,
                      fontSize: 13,
                      color: color.muted,
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {item.quantity} \u00d7 {money(item.unitPrice)}
                  </Text>
                </View>
                <Text
                  selectable
                  style={{
                    fontFamily: font.bodySemi,
                    fontSize: 14,
                    color: color.ink,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {money(item.total)}
                </Text>
              </View>
            ))}
          </SectionCard>

          <SectionCard title={t.total}>
            <TotalRow label={t.subtotal} value={money(doc.subtotal)} />
            <TotalRow label={`${t.vat} (${doc.vat_rate ?? 0}%)`} value={money(doc.vat_amount ?? 0)} />
            <TotalRow label={t.total} value={money(doc.total)} bold />
          </SectionCard>

          {doc.notes ? (
            <SectionCard title={t.notesTitle}>
              <Text
                selectable
                style={{ fontFamily: font.bodyMedium, fontSize: 14, color: color.ink, lineHeight: 20 }}
              >
                {doc.notes}
              </Text>
            </SectionCard>
          ) : null}

          {pdfUrl ? (
            <Card radius={radius.card} padding={8}>
              <InvoicePreview url={pdfUrl} failedLabel={t.previewFailed} />
            </Card>
          ) : null}
          {pdfUrl ? (
            <PrimaryButton
              label={sharing ? t.loading : t.share}
              icon="share"
              disabled={sharing}
              onPress={() => void share()}
            />
          ) : null}
          {doc.document_type === "TAX_INVOICE" && Number(doc.receipt_outstanding ?? 0) > 0 ? (
            <SecondaryButton
              label={t.receiptForThisInvoice}
              onPress={() =>
                router.push({
                  pathname: "/invoice/new",
                  params: {
                    type: "RECEIPT",
                    forInvoice: doc.id,
                    ...(doc.customer_id ? { customer: doc.customer_id } : {}),
                  },
                })
              }
            />
          ) : null}
          {canEmail ? (
            <SendEmailCard invoiceId={doc.id} number={doc.formatted_number ?? ""} defaultRecipient={customerEmail} />
          ) : null}
        </>
      ) : null}
    </ScrollView>
    </View>
  );
}

function TotalRow({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
      <Text
        style={{
          fontFamily: bold ? font.bodySemi : font.bodyMedium,
          fontSize: 14,
          color: bold ? color.ink : color.muted,
        }}
      >
        {label}
      </Text>
      {bold ? (
        <Text selectable style={[text.amountLarge, { color: color.ink }]}>
          {value}
        </Text>
      ) : (
        <Text
          selectable
          style={{
            fontFamily: font.bodyMedium,
            fontSize: 14,
            color: color.muted,
            fontVariant: ["tabular-nums"],
          }}
        >
          {value}
        </Text>
      )}
    </View>
  );
}
