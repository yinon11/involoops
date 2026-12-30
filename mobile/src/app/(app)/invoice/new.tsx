import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Share,
  Switch,
  Text,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/icons";
import { FieldSheet } from "@/components/field-sheet";
import { PickerSheet, type Choice } from "@/components/picker-sheet";
import { SendEmailCard } from "@/components/send-email-card";
import { TextField } from "@/components/text-field";
import {
  Card,
  ListRow,
  Pill,
  PrimaryButton,
  RowGroup,
  SecondaryButton,
  SectionLabel,
  TextButton,
} from "@/components/ui";
import { fill, strings } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import { ApiProblem, apiJson, idempotencyKey } from "@/utils/api";
import { formatMoneyPrecise } from "@/utils/format";
import { cashCeilingExceeded } from "@/documents/cash-ceiling";
import {
  allowedDocTypes,
  docTypeLabel,
  isPhoneDocType,
  newDocLabel,
  type PhoneDocType,
} from "@/documents/doc-kinds";
import { color, font, radius, space, text } from "@/theme";

const MAX_LINES = 50;
const MAX_DESCRIPTION = 500;
const MAX_NOTES = 4000;
const NEW_CUSTOMER = "__new__";
const STATUTORY_VAT = 18;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface Customer {
  id: string;
  name: string;
  email: string | null;
  tax_id?: string | null;
}

interface BusinessEntity {
  default_vat_inclusive: boolean;
  entity_type?: string;
}

interface Template {
  id: string;
  name: string;
  is_default?: boolean;
}

interface IssuedInvoice {
  id: string;
  formatted_number: string | null;
}

interface RcStatus {
  reverse_charge: boolean;
  seller_acknowledgement: string;
  consent: {
    state: "pending" | "signed" | "expired" | "revoked" | "stale";
    recipient_email: string;
    expires_at: string;
    signed_at: string | null;
    signer_name: string | null;
  } | null;
}

/**
 * The phone issues the everyday documents, including the payment request
 * (proforma) an Osek Patur sends. Delivery notes and credit notes stay on
 * the web, where the fuller form lives.
 */
type DocType = PhoneDocType;
type PayMethod = "cash" | "check" | "card" | "bank_transfer" | "other";
type DueTerms = "none" | "15" | "30" | "60";

interface Line {
  key: number;
  description: string;
  quantity: string;
  unitPrice: string;
}

function todayInIsrael(): string {
  // en-CA renders YYYY-MM-DD; Israel civil day, not UTC.
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function toNumber(value: string): number {
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : 0;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function plusDays(date: string, days: number): string {
  const base = new Date(`${date}T00:00:00`);
  base.setDate(base.getDate() + days);
  return base.toISOString().slice(0, 10);
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() ?? "").join("") || "?";
}

export default function NewInvoiceScreen() {
  const router = useRouter();
  const { session } = useSession();
  const locale = session?.user.locale ?? "he";
  const t = strings(locale);
  const insets = useSafeAreaInsets();

  const [customers, setCustomers] = useState<Customer[] | null>(null);
  const [templates, setTemplates] = useState<Template[]>([]);
  // Home and the "What happened?" sheet open this form already knowing the
  // document and, for "Bill again", the customer.
  const params = useLocalSearchParams<{ type?: string; customer?: string; forInvoice?: string }>();
  // "Issue receipt for this invoice" on a tax invoice: the receipt is linked
  // to it (the server checks the amount against what is still open and marks
  // the invoice paid once the receipt is issued).
  const [forInvoice, setForInvoice] = useState<{ id: string; number: string } | null>(null);
  const [documentType, setDocumentType] = useState<DocType>(
    isPhoneDocType(params.type) ? params.type : "TAX_INVOICE",
  );
  const [entityType, setEntityType] = useState<string | null>(null);
  const [pickingType, setPickingType] = useState(false);
  const [customerId, setCustomerId] = useState<string | null>(params.customer ?? null);
  const [newName, setNewName] = useState("");
  const [newTaxId, setNewTaxId] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [invoiceDate, setInvoiceDate] = useState(todayInIsrael());
  const [dueTerms, setDueTerms] = useState<DueTerms>("none");
  const [currency, setCurrency] = useState("ILS");
  const [language, setLanguage] = useState<"en" | "he">(locale);
  const [chargeVat, setChargeVat] = useState(true);
  const [notes, setNotes] = useState("");
  const [payMethod, setPayMethod] = useState<PayMethod>("bank_transfer");
  const [payReference, setPayReference] = useState("");

  const [moreOpen, setMoreOpen] = useState(false);
  const [pickingCustomer, setPickingCustomer] = useState(false);
  const [pickingTemplate, setPickingTemplate] = useState(false);
  const [pickingTerms, setPickingTerms] = useState(false);
  const [editingLine, setEditingLine] = useState<number | null>(null);
  const [editingNotes, setEditingNotes] = useState(false);
  const [previewing, setPreviewing] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [issued, setIssued] = useState<{
    id: string;
    number: string;
    pdfPath: string;
    email: string;
  } | null>(null);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [rejection, setRejection] = useState<{ message: string; options: string[] } | null>(null);
  const [decisionDone, setDecisionDone] = useState<"hearing" | "cancel" | null>(null);
  const [rc, setRc] = useState<RcStatus | null>(null);
  const [rcAcked, setRcAcked] = useState(false);
  const [rcEmail, setRcEmail] = useState("");
  const [rcLink, setRcLink] = useState<string | null>(null);
  const [rcEmailSent, setRcEmailSent] = useState<boolean | null>(null);
  const [rcBusy, setRcBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiJson<{ data: Customer[] }>("/api/v1/customers?limit=200")
      .then((page) => {
        if (!cancelled) setCustomers(page.data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof ApiProblem ? err.message : t.error);
      });
    // The entity's default decides whether fresh drafts charge VAT (Osek Patur does not).
    apiJson<BusinessEntity>("/api/v1/business-entity")
      .then((entity) => {
        if (cancelled) return;
        setChargeVat(entity.default_vat_inclusive);
        const type = entity.entity_type ?? null;
        setEntityType(type);
        // An Osek Patur may not issue tax invoices: fall back to a receipt.
        setDocumentType((current) => (allowedDocTypes(type).includes(current) ? current : "RECEIPT"));
      })
      .catch(() => undefined);
    if (params.forInvoice) {
      apiJson<{
        id: string;
        formatted_number: string | null;
        customer_id: string | null;
        currency: string | null;
        language: string | null;
        receipt_outstanding?: string | null;
      }>(`/api/v1/outbound-invoices/${params.forInvoice}`)
        .then((parent) => {
          if (cancelled) return;
          const outstanding = Number(parent.receipt_outstanding ?? 0);
          if (!(outstanding > 0)) return;
          const number = parent.formatted_number ?? "";
          setForInvoice({ id: parent.id, number });
          setDocumentType("RECEIPT");
          if (parent.customer_id) setCustomerId(parent.customer_id);
          if (parent.currency) setCurrency(parent.currency);
          if (parent.language === "he" || parent.language === "en") setLanguage(parent.language);
          setLines([
            {
              key: 1,
              description: t.receiptForInvoiceLine.replace("{number}", number),
              quantity: "1",
              unitPrice: outstanding.toFixed(2),
            },
          ]);
        })
        .catch(() => undefined);
    }
    apiJson<{ data: Template[] }>("/api/v1/invoice-templates?limit=20")
      .then((page) => {
        if (cancelled) return;
        setTemplates(page.data);
        setTemplateId(page.data.find((row) => row.is_default)?.id ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [t.error]);

  const paymentsRequired = documentType === "RECEIPT" || documentType === "TAX_INVOICE_RECEIPT";
  // A pure receipt settles a tax invoice that already charged VAT.
  const vatLocked = documentType === "RECEIPT";
  const vatRate = vatLocked ? 0 : chargeVat ? STATUTORY_VAT : 0;
  const dueDate = dueTerms === "none" ? "" : plusDays(invoiceDate, Number(dueTerms));

  const totals = useMemo(() => {
    const lineTotals = lines.map((line) => round2(toNumber(line.quantity) * toNumber(line.unitPrice)));
    const subtotal = round2(lineTotals.reduce((sum, value) => sum + value, 0));
    const vat = round2((subtotal * vatRate) / 100);
    return { lineTotals, subtotal, vat, total: round2(subtotal + vat) };
  }, [lines, vatRate]);

  const money = (amount: number) => formatMoneyPrecise(amount, currency, locale);
  const selectedCustomer = customers?.find((customer) => customer.id === customerId) ?? null;
  const customerName =
    customerId === NEW_CUSTOMER ? newName.trim() : (selectedCustomer?.name ?? "");
  const payable = rc ? totals.subtotal : totals.total;
  const cashOverCeiling =
    paymentsRequired &&
    payMethod === "cash" &&
    cashCeilingExceeded({
      amount: payable,
      currency,
      customerTaxId: customerId === NEW_CUSTOMER ? newTaxId : selectedCustomer?.tax_id,
    });

  const termsLabel =
    dueTerms === "none"
      ? t.dueOnReceipt
      : dueTerms === "15"
        ? t.netFifteen
        : dueTerms === "30"
          ? t.netThirty
          : t.netSixty;
  const templateName =
    templates.find((row) => row.id === templateId)?.name ?? t.defaultTemplate;

  function updateLine(key: number, patch: Partial<Line>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  function addLine() {
    setLines((current) => {
      if (current.length >= MAX_LINES) return current;
      const key = current.length === 0 ? 1 : Math.max(...current.map((line) => line.key)) + 1;
      setEditingLine(key);
      return [...current, { key, description: "", quantity: "1", unitPrice: "" }];
    });
  }

  /** Everything both "Save draft" and "Issue & send" need to agree on. */
  function validate() {
    if (!DATE_RE.test(invoiceDate) || (dueDate && !DATE_RE.test(dueDate))) {
      throw new ApiProblem(t.badDate, 422);
    }
    const validLines = lines.filter(
      (line) =>
        line.description.trim() &&
        toNumber(line.quantity) > 0 &&
        Number.isFinite(toNumber(line.unitPrice)),
    );
    if (validLines.length === 0) throw new ApiProblem(t.needLine, 422);
    if (totals.total <= 0) throw new ApiProblem(t.totalPositive, 422);
    return validLines;
  }

  async function resolveCustomer(): Promise<{ id: string; email: string }> {
    if (customerId && customerId !== NEW_CUSTOMER) {
      return { id: customerId, email: selectedCustomer?.email ?? "" };
    }
    const name = newName.trim();
    if (!name) throw new ApiProblem(t.newCustomer, 422);
    const created = await apiJson<Customer>("/api/v1/customers", {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": idempotencyKey() },
      body: JSON.stringify({
        name,
        tax_id: newTaxId.trim() || null,
        email: newEmail.trim() || null,
      }),
    });
    setCustomers((current) => [...(current ?? []), created]);
    setCustomerId(created.id);
    return { id: created.id, email: newEmail.trim() };
  }

  async function createDraft(validLines: Line[], customer: string) {
    return apiJson<{ id: string }>("/api/v1/outbound-invoices", {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": idempotencyKey() },
      body: JSON.stringify({
        document_type: documentType,
        customer_id: customer,
        ...(templateId ? { template_id: templateId } : {}),
        invoice_date: invoiceDate,
        due_date: dueDate || null,
        language,
        currency,
        items: validLines.map((line) => {
          const quantity = toNumber(line.quantity);
          const unitPrice = toNumber(line.unitPrice);
          return {
            description: line.description.trim(),
            quantity,
            unitPrice,
            total: round2(quantity * unitPrice),
          };
        }),
        subtotal: totals.subtotal.toFixed(2),
        vat_rate: String(vatRate),
        vat_amount: totals.vat.toFixed(2),
        total: totals.total.toFixed(2),
        notes: notes.trim() || null,
        ...(forInvoice && documentType === "RECEIPT"
          ? { references_document_id: forInvoice.id }
          : {}),
        ...(paymentsRequired
          ? {
              payments: [
                {
                  method: payMethod,
                  amount: totals.total,
                  currency,
                  date: invoiceDate,
                  ...(payReference.trim() ? { reference: payReference.trim() } : {}),
                },
              ],
            }
          : {}),
      }),
    });
  }

  async function saveDraft() {
    if (pending) return;
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      const validLines = validate();
      const customer = await resolveCustomer();
      const draft = await createDraft(validLines, customer.id);
      setDraftId(draft.id);
      setNotice(t.draftSaved);
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    } finally {
      setPending(false);
    }
  }

  async function issue() {
    if (pending) return;
    setPending(true);
    setError(null);
    setNotice(null);
    setRejection(null);
    setDecisionDone(null);
    try {
      const validLines = validate();
      const customer = await resolveCustomer();
      const draft = draftId ? { id: draftId } : await createDraft(validLines, customer.id);
      setDraftId(draft.id);
      await finishIssue(draft.id, customer.email);
    } catch (err) {
      handleIssueError(err);
    } finally {
      setPending(false);
    }
  }

  /** Issue the draft (optionally without allocation), then fetch the PDF. */
  async function finishIssue(
    id: string,
    customerEmail: string,
    onRejection?: "issue_without_allocation",
  ) {
    let result: IssuedInvoice;
    try {
      result = await apiJson<IssuedInvoice>(`/api/v1/outbound-invoices/${id}/issue`, {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": idempotencyKey() },
        body: JSON.stringify({
          // The visible 0% toggle is the user's confirmation.
          ...(vatRate === 0 ? { confirm_zero_vat: true } : {}),
          ...(onRejection ? { on_rejection: onRejection } : {}),
        }),
      });
    } catch (err) {
      if (err instanceof ApiProblem && err.code === "ita_approval_required") {
        throw new ApiProblem(t.issuingPaused, err.status, err.code);
      }
      throw err;
    }

    const link = await apiJson<{ url: string }>(`/api/v1/outbound-invoices/${id}/pdf`);
    const file = await File.downloadFileAsync(link.url, new File(Paths.cache, `${id}.pdf`), {
      idempotent: true,
    });
    setRejection(null);
    setIssued({ id, number: result.formatted_number ?? "", pdfPath: file.uri, email: customerEmail });
  }

  function handleIssueError(err: unknown) {
    // SHAAM refused the allocation: surface the statutory options (same
    // choice the browser's rejection dialog presents) instead of a dead end.
    if (err instanceof ApiProblem && (err.code === "shaam_rejected" || err.code === "shaam_held")) {
      const options = Array.isArray(err.meta?.options)
        ? (err.meta.options as string[])
        : ["issue_without_allocation", "hearing", "reverse_charge", "cancel"];
      setRejection({ message: err.message, options });
      return;
    }
    setError(err instanceof ApiProblem ? err.message : err instanceof Error ? err.message : t.error);
  }

  async function issueWithoutAllocation() {
    if (!draftId || pending) return;
    setPending(true);
    setError(null);
    try {
      await finishIssue(draftId, selectedCustomer?.email ?? newEmail.trim(), "issue_without_allocation");
    } catch (err) {
      handleIssueError(err);
    } finally {
      setPending(false);
    }
  }

  async function shaamDecision(decision: "hearing" | "cancel") {
    if (!draftId || pending) return;
    setPending(true);
    setError(null);
    try {
      await apiJson(`/api/v1/outbound-invoices/${draftId}/shaam-decision`, {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": idempotencyKey() },
        body: JSON.stringify({ decision }),
      });
      setDecisionDone(decision);
      if (decision === "cancel") setDraftId(null);
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    } finally {
      setPending(false);
    }
  }

  async function startReverseCharge() {
    if (!draftId || rcBusy) return;
    setRcBusy(true);
    setError(null);
    try {
      const status = await apiJson<RcStatus>(`/api/v1/outbound-invoices/${draftId}/reverse-charge`, {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": idempotencyKey() },
        body: JSON.stringify({ action: "enable" }),
      });
      setRc(status);
      setRcEmail(selectedCustomer?.email ?? newEmail.trim());
      setRejection(null);
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    } finally {
      setRcBusy(false);
    }
  }

  async function refreshRc() {
    if (!draftId || rcBusy) return;
    setRcBusy(true);
    setError(null);
    try {
      setRc(await apiJson<RcStatus>(`/api/v1/outbound-invoices/${draftId}/reverse-charge`));
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    } finally {
      setRcBusy(false);
    }
  }

  async function requestRcConsent() {
    if (!draftId || rcBusy) return;
    setRcBusy(true);
    setError(null);
    try {
      const result = await apiJson<{ link: string; email_sent: boolean; recipient_email: string }>(
        `/api/v1/outbound-invoices/${draftId}/reverse-charge/consent`,
        {
          method: "POST",
          headers: { "content-type": "application/json", "idempotency-key": idempotencyKey() },
          body: JSON.stringify({
            seller_acknowledged: true,
            recipient_email: rcEmail.trim() || undefined,
          }),
        },
      );
      setRcLink(result.link);
      setRcEmailSent(result.email_sent);
      setRcEmail(result.recipient_email);
      setRc(await apiJson<RcStatus>(`/api/v1/outbound-invoices/${draftId}/reverse-charge`));
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    } finally {
      setRcBusy(false);
    }
  }

  async function removeRc() {
    if (!draftId || rcBusy) return;
    setRcBusy(true);
    setError(null);
    try {
      await apiJson(`/api/v1/outbound-invoices/${draftId}/reverse-charge`, {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": idempotencyKey() },
        body: JSON.stringify({ action: "disable" }),
      });
      setRc(null);
      setRcLink(null);
      setRcEmailSent(null);
      setRcAcked(false);
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    } finally {
      setRcBusy(false);
    }
  }

  async function issueReverseCharge() {
    if (!draftId || pending) return;
    setPending(true);
    setError(null);
    try {
      await finishIssue(draftId, rcEmail.trim());
    } catch (err) {
      handleIssueError(err);
    } finally {
      setPending(false);
    }
  }

  function rcStateText(state: NonNullable<RcStatus["consent"]>["state"]): string {
    switch (state) {
      case "pending":
        return t.rcPendingSig;
      case "signed":
        return t.rcSigned;
      case "expired":
        return t.rcExpired;
      case "revoked":
        return t.rcRevoked;
      case "stale":
        return t.rcStale;
    }
  }

  async function share() {
    if (!issued) return;
    await Sharing.shareAsync(issued.pdfPath, { mimeType: "application/pdf", UTI: "com.adobe.pdf" });
  }

  if (customers === null && !error) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: color.bg }}>
        <ActivityIndicator color={color.deep} />
      </View>
    );
  }

  if (issued) {
    return (
      <View style={{ flex: 1, backgroundColor: color.bg }}>
        <StatusBar style="dark" />
        <TopBar
          title={t.issued}
          onClose={() => router.back()}
          closeLabel={t.close}
        />
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            padding: space.screenTight,
            gap: space.gap,
            paddingBottom: insets.bottom + 32,
          }}
        >
          <Card tone="deep" radius={radius.card} padding={space.cardWidest} style={{ alignItems: "center", gap: 6 }}>
            <View
              style={{
                width: 64,
                height: 64,
                borderRadius: radius.pill,
                backgroundColor: color.accent,
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 6,
              }}
            >
              <Icon name="check" size={32} color={color.ink} strokeWidth={2.6} />
            </View>
            <Text style={{ fontFamily: font.bodySemi, fontSize: 16, color: color.surface }}>
              {t.issued}
            </Text>
            {issued.number ? (
              <Text
                selectable
                style={{
                  fontFamily: font.bodyMedium,
                  fontSize: 14,
                  color: color.onDeepMuted,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {issued.number}
              </Text>
            ) : null}
            <Text style={[text.amountLarge, { color: color.accent }]}>{money(totals.total)}</Text>
          </Card>
          <PrimaryButton label={t.share} icon="share" onPress={() => void share()} />
          <SendEmailCard invoiceId={issued.id} number={issued.number} defaultRecipient={issued.email} />
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <StatusBar style="dark" />
      <TopBar
        title={newDocLabel(documentType, t)}
        onClose={() => router.back()}
        closeLabel={t.close}
        action={<TextButton label={t.saveDraft} onPress={() => void saveDraft()} disabled={pending} />}
      />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: space.screenTight,
          paddingBottom: 120 + insets.bottom,
          gap: space.gap,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t.documentType}: ${docTypeLabel(documentType, t)}`}
          onPress={() => setPickingType(true)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            minHeight: 44,
            paddingHorizontal: 4,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Text style={text.captionSmall}>
            {t.documentKind}:{" "}
            <Text style={{ fontFamily: font.bodySemi, color: color.ink }}>{docTypeLabel(documentType, t)}</Text>
          </Text>
          <Text style={{ fontFamily: font.bodySemi, fontSize: 13, color: color.deep }}>{t.change}</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.chooseCustomer}
          onPress={() => setPickingCustomer(true)}
          style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
        >
          <Card radius={radius.cardTight} padding={0} style={{ paddingVertical: 12, paddingHorizontal: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: radius.pill,
                  backgroundColor: color.deep,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontFamily: font.display, fontSize: 14, color: color.accent }}>
                  {customerName ? initials(customerName) : "+"}
                </Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={text.captionSmall}>{t.billTo}</Text>
                <Text
                  numberOfLines={1}
                  style={{ fontFamily: font.bodySemi, fontSize: 15, color: customerName ? color.ink : color.muted }}
                >
                  {customerName || t.chooseCustomer}
                </Text>
              </View>
              <Icon name={locale === "he" ? "chevronLeft" : "chevronRight"} size={18} color={color.muted} strokeWidth={2} />
            </View>
          </Card>
        </Pressable>

        <RowGroup>
          {lines.map((line, index) => (
            <ListRow
              key={line.key}
              height={60}
              title={line.description.trim() || t.itemName}
              subtitle={`${line.quantity || "1"} × ${money(toNumber(line.unitPrice))}`}
              trailing={
                <Text
                  style={{
                    fontFamily: font.bodySemi,
                    fontSize: 14,
                    color: color.ink,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {money(totals.lineTotals[index] ?? 0)}
                </Text>
              }
              onPress={() => setEditingLine(line.key)}
            />
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.addItem}
            disabled={lines.length >= MAX_LINES}
            onPress={addLine}
            style={({ pressed }) => ({
              height: 48,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              opacity: lines.length >= MAX_LINES ? 0.4 : pressed ? 0.6 : 1,
            })}
          >
            <Icon name="plus" size={18} color={color.deep} strokeWidth={2.2} />
            <Text style={{ fontFamily: font.bodySemi, fontSize: 14, color: color.deep }}>
              {t.addItem}
            </Text>
          </Pressable>
        </RowGroup>

        <Card radius={radius.cardTight} padding={space.card} style={{ gap: 8 }}>
          <TotalRow label={t.subtotal} value={money(totals.subtotal)} />
          <TotalRow
            label={fill(t.vatRate, { rate: rc ? 0 : vatRate }, locale)}
            value={money(rc ? 0 : totals.vat)}
          />
          <View style={{ height: 1, backgroundColor: color.divider, marginVertical: 2 }} />
          <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
            <Text style={{ fontFamily: font.bodySemi, fontSize: 14, color: color.ink }}>{t.total}</Text>
            <Text
              style={{
                fontFamily: font.display,
                fontSize: 26,
                letterSpacing: -0.52,
                color: color.ink,
                fontVariant: ["tabular-nums"],
              }}
            >
              {money(rc ? totals.subtotal : totals.total)}
            </Text>
          </View>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.dueTerms}
              onPress={() => setPickingTerms(true)}
            >
              <Pill label={fill(t.due, { terms: termsLabel }, locale)} tone="neutral" height={32} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.templatePick}
              onPress={() => setPickingTemplate(true)}
            >
              <Pill label={fill(t.templateNamed, { name: templateName }, locale)} tone="neutral" height={32} />
            </Pressable>
          </View>
        </Card>

        {paymentsRequired ? (
          <Card radius={radius.cardTight} padding={space.card} style={{ gap: space.gap }}>
            <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.ink }}>{t.paidHow}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {(
                [
                  ["bank_transfer", t.payBankTransfer],
                  ["card", t.payCard],
                  ["cash", t.payCash],
                  ["check", t.payCheck],
                  ["other", t.payOther],
                ] as [PayMethod, string][]
              ).map(([method, label]) => (
                <Pressable
                  key={method}
                  accessibilityRole="button"
                  accessibilityState={{ selected: payMethod === method }}
                  accessibilityLabel={label}
                  onPress={() => setPayMethod(method)}
                  style={({ pressed }) => ({
                    height: 32,
                    paddingHorizontal: 12,
                    borderRadius: radius.pill,
                    backgroundColor: payMethod === method ? color.deep : color.bg,
                    borderWidth: 1,
                    borderColor: payMethod === method ? color.deep : color.border,
                    justifyContent: "center",
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  <Text
                    style={{
                      fontFamily: font.bodySemi,
                      fontSize: 12,
                      color: payMethod === method ? color.surface : color.ink,
                    }}
                  >
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextField
              label={t.paymentReference}
              value={payReference}
              onChangeText={setPayReference}
            />
            <Text style={[text.caption, { lineHeight: 18 }]}>{t.paymentAutoHint}</Text>
            {cashOverCeiling ? (
              <View
                style={{
                  backgroundColor: color.warnBg,
                  borderRadius: radius.tileTight,
                  borderCurve: "continuous",
                  padding: 12,
                }}
              >
                <Text
                  style={{
                    fontFamily: font.bodySemi,
                    fontSize: 14,
                    color: color.warnChip,
                    lineHeight: 20,
                  }}
                >
                  {t.cashCeilingWarning}
                </Text>
              </View>
            ) : null}
          </Card>
        ) : null}

        <Card tone="accentSoft" radius={radius.cardTight} padding={space.card}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Icon name="shieldCheck" size={22} color={color.deep} />
            <Text style={{ flex: 1, fontFamily: font.body, fontSize: 13, color: color.deep, lineHeight: 18 }}>
              <Text style={{ fontFamily: font.bodySemi }}>{t.allocationStrong}</Text>
              {t.allocationRest}
            </Text>
          </View>
        </Card>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: moreOpen }}
          accessibilityLabel={t.moreOptions}
          onPress={() => setMoreOpen((current) => !current)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            minHeight: 44,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <SectionLabel>{t.moreOptions}</SectionLabel>
          <Icon
            name={moreOpen ? "chevronDown" : "chevronRight"}
            size={14}
            color={color.muted}
            strokeWidth={2}
          />
        </Pressable>

        {moreOpen ? (
          <Card radius={radius.cardTight} padding={space.card} style={{ gap: space.gap }}>
            <TextField
              label={t.date}
              value={invoiceDate}
              onChangeText={setInvoiceDate}
              placeholder={t.datePlaceholder}
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.currency}
                onPress={() =>
                  setCurrency((current) => {
                    const codes = ["ILS", "USD", "EUR", "GBP"];
                    return codes[(codes.indexOf(current) + 1) % codes.length] ?? "ILS";
                  })
                }
                style={{ flex: 1 }}
              >
                <Text style={text.captionSmall}>{t.currency}</Text>
                <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.ink, marginTop: 4 }}>
                  {currency}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.language}
                onPress={() => setLanguage((current) => (current === "he" ? "en" : "he"))}
                style={{ flex: 1 }}
              >
                <Text style={text.captionSmall}>{t.language}</Text>
                <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.ink, marginTop: 4 }}>
                  {language === "he" ? "עברית" : "English"}
                </Text>
              </Pressable>
            </View>

            {vatLocked ? (
              <Text style={[text.caption, { lineHeight: 18 }]}>{t.receiptNoVat}</Text>
            ) : (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Text style={{ flex: 1, fontFamily: font.bodySemi, fontSize: 15, color: color.ink }}>
                  {t.chargeVat}
                </Text>
                <Switch
                  value={chargeVat}
                  onValueChange={setChargeVat}
                  trackColor={{ true: color.deep }}
                  thumbColor={color.surface}
                />
              </View>
            )}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.notes}
              onPress={() => setEditingNotes(true)}
            >
              <Text style={text.captionSmall}>{t.notes}</Text>
              <Text
                numberOfLines={2}
                style={{
                  fontFamily: font.bodyMedium,
                  fontSize: 14,
                  color: notes ? color.ink : color.muted,
                  marginTop: 4,
                }}
              >
                {notes || t.notesTitle}
              </Text>
            </Pressable>

          </Card>
        ) : null}

        {forInvoice && documentType === "RECEIPT" ? (
          <Text style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.muted }}>
            {t.receiptLinkedTo.replace("{number}", forInvoice.number)}
          </Text>
        ) : null}
        {notice ? (
          <Text style={{ fontFamily: font.bodySemi, fontSize: 13, color: color.success }}>
            {notice}
          </Text>
        ) : null}
        {error ? (
          <Text selectable style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.danger }}>
            {error}
          </Text>
        ) : null}

        {rejection ? (
          <Card radius={radius.cardTight} padding={space.screenTight} style={{ backgroundColor: color.warnBg, borderWidth: 0, gap: 10 }}>
            <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.warnChip }}>
              {t.shaamRejectedTitle}
            </Text>
            <Text selectable style={{ fontFamily: font.body, fontSize: 13, color: color.warnChip, lineHeight: 19 }}>
              {rejection.message}
            </Text>
            {decisionDone === "cancel" ? (
              <Text style={{ fontFamily: font.bodySemi, fontSize: 14, color: color.ink }}>
                {t.docCancelled}
              </Text>
            ) : (
              <>
                {decisionDone === "hearing" ? (
                  <Text style={{ fontFamily: font.bodySemi, fontSize: 14, color: color.ink }}>
                    {t.hearingRequested}
                  </Text>
                ) : null}
                {rejection.options.includes("issue_without_allocation") ? (
                  <PrimaryButton
                    height={48}
                    label={pending ? t.loading : t.optIssueWithout}
                    disabled={pending}
                    onPress={() => void issueWithoutAllocation()}
                  />
                ) : null}
                {rejection.options.includes("hearing") && decisionDone !== "hearing" ? (
                  <SecondaryButton
                    height={48}
                    label={pending ? t.loading : t.optHearing}
                    disabled={pending}
                    onPress={() => void shaamDecision("hearing")}
                  />
                ) : null}
                {rejection.options.includes("reverse_charge") ? (
                  <SecondaryButton
                    height={48}
                    label={rcBusy ? t.loading : t.rcTitle}
                    disabled={pending || rcBusy}
                    onPress={() => void startReverseCharge()}
                  />
                ) : null}
                {rejection.options.includes("cancel") ? (
                  <TextButton
                    label={pending ? t.loading : t.optCancel}
                    disabled={pending}
                    onPress={() => void shaamDecision("cancel")}
                  />
                ) : null}
              </>
            )}
          </Card>
        ) : null}

        {rc ? (
          <Card radius={radius.cardTight} padding={space.card} style={{ gap: space.gap }}>
            <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.ink }}>{t.rcTitle}</Text>
            <Text style={[text.caption, { lineHeight: 19 }]}>{t.rcExplain}</Text>
            {rc.consent ? (
              <View
                style={{
                  backgroundColor: rc.consent.state === "signed" ? color.successBg : color.warnBg,
                  borderRadius: radius.tileTight,
                  borderCurve: "continuous",
                  padding: 12,
                  gap: 2,
                }}
              >
                <Text
                  style={{
                    fontFamily: font.bodySemi,
                    fontSize: 14,
                    color: rc.consent.state === "signed" ? color.success : color.warnChip,
                  }}
                >
                  {rcStateText(rc.consent.state)}
                </Text>
                <Text
                  selectable
                  style={{
                    fontFamily: font.body,
                    fontSize: 12,
                    color: rc.consent.state === "signed" ? color.success : color.warnChip,
                  }}
                >
                  {rc.consent.recipient_email}
                  {rc.consent.signer_name ? ` · ${rc.consent.signer_name}` : ""}
                </Text>
              </View>
            ) : null}
            {rc.consent?.state === "signed" ? (
              <PrimaryButton
                height={48}
                label={pending ? t.loading : t.issue}
                disabled={pending}
                onPress={() => void issueReverseCharge()}
              />
            ) : (
              <>
                <View
                  style={{
                    backgroundColor: color.bg,
                    borderWidth: 1,
                    borderColor: color.border,
                    borderRadius: radius.tileTight,
                    borderCurve: "continuous",
                    padding: 12,
                  }}
                >
                  <Text selectable style={[text.captionSmall, { lineHeight: 18 }]}>
                    {rc.seller_acknowledgement}
                  </Text>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <Text style={{ flex: 1, fontFamily: font.bodySemi, fontSize: 15, color: color.ink }}>
                    {t.rcAckLabel}
                  </Text>
                  <Switch
                    value={rcAcked}
                    onValueChange={setRcAcked}
                    trackColor={{ true: color.deep }}
                    thumbColor={color.surface}
                  />
                </View>
                <TextField
                  label={t.recipientEmail}
                  value={rcEmail}
                  onChangeText={setRcEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                />
                <PrimaryButton
                  height={48}
                  label={rcBusy ? t.loading : t.rcSendConsent}
                  disabled={rcBusy || !rcAcked || !rcEmail.trim()}
                  onPress={() => void requestRcConsent()}
                />
                {rcEmailSent !== null ? (
                  <Text
                    style={{
                      fontFamily: font.bodySemi,
                      fontSize: 13,
                      color: rcEmailSent ? color.success : color.warn,
                    }}
                  >
                    {rcEmailSent ? t.rcEmailOk : t.rcEmailFail}
                  </Text>
                ) : null}
                {rcLink ? (
                  <View style={{ gap: 6 }}>
                    <Text style={text.captionSmall}>{t.rcLinkLabel}</Text>
                    <Text selectable numberOfLines={2} style={{ fontFamily: font.body, fontSize: 12, color: color.ink }}>
                      {rcLink}
                    </Text>
                    <SecondaryButton
                      height={48}
                      label={t.rcShareLink}
                      onPress={() => {
                        void Share.share({ message: rcLink });
                      }}
                    />
                  </View>
                ) : null}
                <SecondaryButton
                  height={48}
                  label={rcBusy ? t.loading : t.rcCheckStatus}
                  disabled={rcBusy}
                  onPress={() => void refreshRc()}
                />
              </>
            )}
            <TextButton label={rcBusy ? t.loading : t.rcRemove} disabled={rcBusy} onPress={() => void removeRc()} />
          </Card>
        ) : null}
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
        <SecondaryButton label={t.preview} onPress={() => setPreviewing(true)} style={{ flex: 1 }} />
        <PrimaryButton
          label={pending ? t.loading : t.issueAndSend}
          icon="send"
          disabled={pending}
          onPress={() => void issue()}
          style={{ flex: 1.6 }}
        />
      </View>

      <PickerSheet<DocType>
        open={pickingType}
        title={t.documentType}
        value={documentType}
        choices={allowedDocTypes(entityType).map((type) => ({ value: type, label: docTypeLabel(type, t) }))}
        onClose={() => setPickingType(false)}
        onPick={(next) => {
          setDocumentType(next);
          setPickingType(false);
        }}
      />

      <PickerSheet<string>
        open={pickingCustomer}
        title={t.chooseCustomer}
        value={customerId}
        choices={[
          ...(customers ?? []).map((customer) => ({
            value: customer.id,
            label: customer.name,
            hint: customer.email ?? undefined,
          })),
          { value: NEW_CUSTOMER, label: t.newCustomer },
        ]}
        onClose={() => setPickingCustomer(false)}
        onPick={(next) => {
          setCustomerId(next);
          setPickingCustomer(false);
        }}
        footer={
          customerId === NEW_CUSTOMER ? (
            <View style={{ gap: 12, paddingTop: 12 }}>
              <TextField label={t.newCustomer} value={newName} onChangeText={setNewName} />
              <TextField
                label={t.taxId}
                value={newTaxId}
                onChangeText={setNewTaxId}
                keyboardType="number-pad"
              />
              <TextField
                label={t.email}
                value={newEmail}
                onChangeText={setNewEmail}
                autoCapitalize="none"
                keyboardType="email-address"
              />
            </View>
          ) : null
        }
      />

      <PickerSheet<DueTerms>
        open={pickingTerms}
        title={t.dueTerms}
        value={dueTerms}
        choices={[
          { value: "none", label: t.dueOnReceipt },
          { value: "15", label: t.netFifteen },
          { value: "30", label: t.netThirty },
          { value: "60", label: t.netSixty },
        ]}
        onClose={() => setPickingTerms(false)}
        onPick={(next) => {
          setDueTerms(next);
          setPickingTerms(false);
        }}
      />

      <PickerSheet<string>
        open={pickingTemplate}
        title={t.templatePick}
        value={templateId}
        choices={
          templates.length > 0
            ? templates.map<Choice<string>>((row) => ({ value: row.id, label: row.name }))
            : [{ value: "", label: t.defaultTemplate }]
        }
        onClose={() => setPickingTemplate(false)}
        onPick={(next) => {
          setTemplateId(next || null);
          setPickingTemplate(false);
        }}
      />

      <LineSheet
        open={editingLine !== null}
        line={lines.find((line) => line.key === editingLine) ?? null}
        canRemove={lines.length > 1}
        onChange={(patch) => {
          if (editingLine !== null) updateLine(editingLine, patch);
        }}
        onRemove={() => {
          setLines((current) => current.filter((line) => line.key !== editingLine));
          setEditingLine(null);
        }}
        onClose={() => setEditingLine(null)}
      />

      <FieldSheet
        open={editingNotes}
        label={t.notes}
        value={notes}
        onCancel={() => setEditingNotes(false)}
        onSave={(next) => {
          setNotes(next.slice(0, MAX_NOTES));
          setEditingNotes(false);
        }}
      />

      <DocumentPreview
        open={previewing}
        onClose={() => setPreviewing(false)}
        customerName={customerName}
        documentLabel={docTypeLabel(documentType, t)}
        lines={lines.map((line, index) => ({
          description: line.description.trim() || t.itemName,
          detail: `${line.quantity || "1"} × ${money(toNumber(line.unitPrice))}`,
          total: money(totals.lineTotals[index] ?? 0),
        }))}
        subtotal={money(totals.subtotal)}
        vatLabel={fill(t.vatRate, { rate: rc ? 0 : vatRate }, locale)}
        vat={money(rc ? 0 : totals.vat)}
        total={money(rc ? totals.subtotal : totals.total)}
        date={invoiceDate}
      />
    </View>
  );
}

function TopBar({
  title,
  onClose,
  closeLabel,
  action,
}: {
  title: string;
  onClose: () => void;
  closeLabel: string;
  action?: React.ReactNode;
}) {
  const { top } = useSafeAreaInsets();
  return (
    <View
      style={{
        height: 64,
        marginTop: top,
        paddingHorizontal: 12,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={closeLabel}
        onPress={onClose}
        style={({ pressed }) => ({
          width: 44,
          height: 44,
          alignItems: "center",
          justifyContent: "center",
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <Icon name="close" size={22} color={color.ink} strokeWidth={2} />
      </Pressable>
      <Text style={{ fontFamily: font.bodySemi, fontSize: 16, color: color.ink }}>{title}</Text>
      <View style={{ minWidth: 44, alignItems: "flex-end" }}>{action}</View>
    </View>
  );
}

function TotalRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <Text style={{ fontFamily: font.bodyMedium, fontSize: 14, color: color.muted }}>{label}</Text>
      <Text
        style={{
          fontFamily: font.bodyMedium,
          fontSize: 14,
          color: color.muted,
          fontVariant: ["tabular-nums"],
        }}
      >
        {value}
      </Text>
    </View>
  );
}

/** Edits one line item: what it is, how many, at what price. */
function LineSheet({
  open,
  line,
  canRemove,
  onChange,
  onRemove,
  onClose,
}: {
  open: boolean;
  line: Line | null;
  canRemove: boolean;
  onChange: (patch: Partial<Line>) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const { session } = useSession();
  const t = strings(session?.user.locale ?? "he");
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.close}
        onPress={onClose}
        style={{ flex: 1, backgroundColor: "rgba(16, 21, 18, 0.45)" }}
      />
      <View
        style={{
          backgroundColor: color.bg,
          borderTopLeftRadius: radius.hero,
          borderTopRightRadius: radius.hero,
          padding: space.screen,
          paddingBottom: Math.max(insets.bottom, 16) + 16,
          gap: space.gap,
        }}
      >
        <Text style={{ fontFamily: font.bodySemi, fontSize: 16, color: color.ink }}>{t.itemTitle}</Text>
        <TextField
          label={t.description}
          value={line?.description ?? ""}
          maxLength={MAX_DESCRIPTION}
          autoFocus
          onChangeText={(value) => onChange({ description: value.slice(0, MAX_DESCRIPTION) })}
        />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <TextField
              label={t.quantity}
              value={line?.quantity ?? "1"}
              keyboardType="decimal-pad"
              onChangeText={(value) => onChange({ quantity: value })}
            />
          </View>
          <View style={{ flex: 2 }}>
            <TextField
              label={t.unitPrice}
              value={line?.unitPrice ?? ""}
              keyboardType="decimal-pad"
              onChangeText={(value) => onChange({ unitPrice: value })}
            />
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
          {canRemove ? (
            <TextButton label={t.removeItem} onPress={onRemove} style={{ flex: 1 }} />
          ) : (
            <View style={{ flex: 1 }} />
          )}
          <PrimaryButton label={t.done} icon="check" height={48} onPress={onClose} style={{ flex: 1.2 }} />
        </View>
      </View>
    </Modal>
  );
}

/**
 * What the customer will receive, drawn as the page itself.
 *
 * The server only renders a PDF once a document is issued, so this is the
 * last look before that becomes permanent.
 */
function DocumentPreview({
  open,
  onClose,
  customerName,
  documentLabel,
  lines,
  subtotal,
  vatLabel,
  vat,
  total,
  date,
}: {
  open: boolean;
  onClose: () => void;
  customerName: string;
  documentLabel: string;
  lines: { description: string; detail: string; total: string }[];
  subtotal: string;
  vatLabel: string;
  vat: string;
  total: string;
  date: string;
}) {
  const { session } = useSession();
  const t = strings(session?.user.locale ?? "he");
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: color.bg, paddingTop: insets.top }}>
        <TopBar title={t.preview} onClose={onClose} closeLabel={t.close} />
        <ScrollView
          contentContainerStyle={{
            padding: space.screen,
            paddingBottom: insets.bottom + 32,
          }}
        >
          <Card radius={8} padding={space.cardWidest} style={{ gap: 14 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
              <View>
                <Text style={{ fontFamily: font.display, fontSize: 18, color: color.ink }}>
                  {documentLabel.toUpperCase()}
                </Text>
                <Text style={[text.captionSmall, { marginTop: 2 }]}>{date}</Text>
              </View>
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 8,
                  borderCurve: "continuous",
                  backgroundColor: color.deep,
                }}
              />
            </View>
            <View>
              <Text style={text.captionSmall}>{t.billTo}</Text>
              <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.ink, marginTop: 2 }}>
                {customerName || "—"}
              </Text>
            </View>
            <View style={{ height: 1, backgroundColor: color.divider }} />
            {lines.map((line, index) => (
              <View
                key={index}
                style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontFamily: font.bodyMedium, fontSize: 14, color: color.ink }}>
                    {line.description}
                  </Text>
                  <Text style={text.captionSmall}>{line.detail}</Text>
                </View>
                <Text
                  style={{
                    fontFamily: font.bodySemi,
                    fontSize: 14,
                    color: color.ink,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {line.total}
                </Text>
              </View>
            ))}
            <View style={{ height: 1, backgroundColor: color.divider }} />
            <View style={{ gap: 6 }}>
              <TotalRow label={t.subtotal} value={subtotal} />
              <TotalRow label={vatLabel} value={vat} />
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
                <Text style={{ fontFamily: font.bodySemi, fontSize: 14, color: color.ink }}>{t.total}</Text>
                <Text style={[text.amountLarge, { color: color.ink }]}>{total}</Text>
              </View>
            </View>
          </Card>
        </ScrollView>
      </View>
    </Modal>
  );
}
