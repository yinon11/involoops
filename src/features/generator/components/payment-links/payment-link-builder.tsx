"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ChevronDown, Infinity as InfinityIcon, Loader2, Lock, Repeat1 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { approxInstallment, splitVatInclusive } from "@/lib/payments/money";
import { STATUTORY_VAT_RATE } from "@/lib/documents/vat";
import {
  createPaymentLink,
  updatePaymentLink,
} from "@/features/generator/actions/payment-link-actions";
import type { PaymentPageKind } from "@/db/schema/payment-pages";

export interface BuilderCustomer {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
}

export interface BuilderValues {
  kind: PaymentPageKind;
  title: string;
  description: string;
  amount: string;
  vatInclusive: boolean;
  maxInstallments: number;
  customerId: string;
  autoIssueDocument: boolean;
  enabledMethods: string[];
  expiresOn: string;
  locale: "he" | "en";
  thankYouNote: string;
  internalNote: string;
}

/**
 * The payment-link builder.
 *
 * Field order follows how a seller actually thinks about a sale — kind, what,
 * how much, in how many payments, for whom — which is also the order Sasha
 * described doing it in Invoice4U. The summary under the price is live:
 * Israeli sellers price in gross, the invoice needs net and VAT, and showing
 * the split as they type is what prevents "why does my invoice say 1,000?".
 */
export function PaymentLinkBuilder({
  mode,
  pageId,
  initial,
  customers,
  availableMethods,
  paidLocked,
}: {
  mode: "create" | "edit";
  pageId?: string;
  initial: BuilderValues;
  customers: BuilderCustomer[];
  /** What the connection can offer. The page may narrow this, never widen it. */
  availableMethods: string[];
  /** A one-time link that has been paid: only the internal note is editable. */
  paidLocked: boolean;
}) {
  const { dict, locale } = useI18n();
  const router = useRouter();
  const L = dict.paymentLinks;
  const B = L.builder;
  const M = dict.payments.methods as Record<string, string>;

  const [v, setV] = useState<BuilderValues>(initial);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const set = <K extends keyof BuilderValues>(key: K, value: BuilderValues[K]) =>
    setV((prev) => ({ ...prev, [key]: value }));

  const locked = paidLocked;
  const isReusable = v.kind === "reusable";

  const money = (amount: string) =>
    new Intl.NumberFormat(locale === "he" ? "he-IL" : "en-IL", {
      style: "currency",
      currency: "ILS",
      minimumFractionDigits: 2,
    }).format(Number(amount));

  // Live split. Invalid input shows nothing rather than a wrong number.
  const split = useMemo(() => {
    const n = Number(v.amount);
    if (!v.amount || !Number.isFinite(n) || n <= 0) return null;
    // The same constant the server freezes onto the page at save time, so
    // the split shown here is the split the invoice will carry.
    return splitVatInclusive(n, v.vatInclusive ? STATUTORY_VAT_RATE : 0);
  }, [v.amount, v.vatInclusive]);

  const customer = customers.find((c) => c.id === v.customerId) ?? null;
  const customerCanPrefill = Boolean(
    customer?.name.trim().includes(" ") && customer?.phone?.trim(),
  );

  function chooseKind(kind: PaymentPageKind) {
    // A reusable link is for anyone, so switching to it drops any customer —
    // the server and the database both refuse the combination anyway.
    setV((prev) => ({
      ...prev,
      kind,
      customerId: kind === "reusable" ? "" : prev.customerId,
    }));
  }

  function toggleMethod(method: string, on: boolean) {
    set(
      "enabledMethods",
      on
        ? [...v.enabledMethods, method]
        : v.enabledMethods.filter((m) => m !== method),
    );
  }

  function submit() {
    setError(null);
    const payload = {
      kind: v.kind,
      title: v.title,
      description: v.description || null,
      amount: v.amount,
      vatInclusive: v.vatInclusive,
      maxInstallments: v.maxInstallments,
      customerId: isReusable ? null : v.customerId || null,
      autoIssueDocument: v.autoIssueDocument,
      enabledMethods: v.enabledMethods,
      expiresOn: v.expiresOn || null,
      locale: v.locale,
      thankYouNote: v.thankYouNote || null,
      internalNote: v.internalNote || null,
    };
    startTransition(async () => {
      if (mode === "create") {
        const result = await createPaymentLink(payload);
        if (!result.success) return setError(result.error);
        router.push(`/outbound/payment-links/${result.id}`);
        return;
      }
      const result = await updatePaymentLink(pageId!, payload);
      if (!result.success) return setError(result.error);
      router.refresh();
    });
  }

  const sectionClass = "space-y-2";
  const helpClass = "text-xs text-slate-500";

  return (
    <div className="space-y-6">
      {locked && (
        <p className="flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          {B.paidLocked}
        </p>
      )}

      {/* ── Kind ─────────────────────────────────────────────────────── */}
      <fieldset className={sectionClass} disabled={locked || mode === "edit"}>
        <legend className="text-sm font-medium text-slate-900">{B.kindLabel}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              { kind: "one_time", icon: Repeat1, title: B.kindOneTime, help: B.kindOneTimeHelp },
              { kind: "reusable", icon: InfinityIcon, title: B.kindReusable, help: B.kindReusableHelp },
            ] as const
          ).map((opt) => {
            const selected = v.kind === opt.kind;
            const Icon = opt.icon;
            return (
              <button
                key={opt.kind}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => chooseKind(opt.kind)}
                disabled={locked || mode === "edit"}
                className={`rounded-xl border p-4 text-start transition-colors disabled:cursor-not-allowed ${
                  selected
                    ? "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500"
                    : "border-slate-200 bg-white hover:border-slate-300"
                } ${mode === "edit" && !selected ? "opacity-50" : ""}`}
              >
                <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Icon className="h-4 w-4 text-indigo-600" />
                  {opt.title}
                </span>
                <span className="mt-1 block text-xs text-slate-600">{opt.help}</span>
              </button>
            );
          })}
        </div>
        {mode === "edit" && <p className={helpClass}>{B.kindFixed}</p>}
      </fieldset>

      {/* ── What ─────────────────────────────────────────────────────── */}
      <div className={sectionClass}>
        <Label htmlFor="pl-title">{B.titleLabel}</Label>
        <Input
          id="pl-title"
          maxLength={120}
          value={v.title}
          disabled={locked}
          onChange={(e) => set("title", e.target.value)}
        />
        <p className={helpClass}>{B.titleHelp}</p>
      </div>

      <div className={sectionClass}>
        <Label htmlFor="pl-desc">{B.descriptionLabel}</Label>
        <Textarea
          id="pl-desc"
          rows={2}
          maxLength={500}
          value={v.description}
          disabled={locked}
          onChange={(e) => set("description", e.target.value)}
        />
        <p className={helpClass}>{B.descriptionHelp}</p>
      </div>

      {/* ── How much ─────────────────────────────────────────────────── */}
      <div className={sectionClass}>
        <Label htmlFor="pl-amount">{B.amountLabel}</Label>
        <Input
          id="pl-amount"
          inputMode="decimal"
          dir="ltr"
          className="max-w-[12rem] text-lg"
          value={v.amount}
          disabled={locked}
          onChange={(e) => set("amount", e.target.value.replace(/[^\d.]/g, ""))}
        />
        <p className={helpClass}>{B.amountHelp}</p>

        <label className="flex items-center gap-2.5 pt-1 text-sm text-slate-800">
          <Switch
            checked={v.vatInclusive}
            disabled={locked}
            onCheckedChange={(on) => set("vatInclusive", on)}
          />
          {B.vatInclusive}
        </label>
        {!v.vatInclusive && <p className={helpClass}>{B.vatInclusiveHelp}</p>}

        {split && (
          <dl className="mt-2 grid max-w-sm grid-cols-3 gap-2 rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
            <div>
              <dt className="text-xs text-slate-500">{B.net}</dt>
              <dd className="font-medium text-slate-800" dir="ltr">{money(split.net)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{B.vat}</dt>
              <dd className="font-medium text-slate-800" dir="ltr">{money(split.vat)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{B.total}</dt>
              <dd className="font-semibold text-slate-900" dir="ltr">{money(split.gross)}</dd>
            </div>
          </dl>
        )}
      </div>

      {/* ── In how many payments ─────────────────────────────────────── */}
      <div className={sectionClass}>
        <Label htmlFor="pl-inst">{B.installmentsLabel}</Label>
        <select
          id="pl-inst"
          className="block h-10 w-full max-w-[12rem] rounded-md border border-input bg-background px-3 text-sm"
          value={v.maxInstallments}
          disabled={locked}
          onChange={(e) => set("maxInstallments", Number(e.target.value))}
        >
          {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n === 1 ? B.installmentsOne : format(B.installmentsUpTo, { n })}
            </option>
          ))}
        </select>
        <p className={helpClass}>
          {B.installmentsHelp}
          {split && v.maxInstallments > 1 && (
            <>
              {" "}
              <span className="font-medium text-slate-700">
                ({v.maxInstallments} × {format(B.installmentApprox, {
                  amount: money(approxInstallment(split.gross, v.maxInstallments)),
                })})
              </span>
            </>
          )}
        </p>
      </div>

      {/* ── For whom ─────────────────────────────────────────────────── */}
      <div className={sectionClass}>
        <Label htmlFor="pl-customer">{B.customerLabel}</Label>
        {isReusable ? (
          <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600">
            {B.reusableNoCustomer}
          </p>
        ) : (
          <>
            <select
              id="pl-customer"
              className="block h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={v.customerId}
              disabled={locked}
              onChange={(e) => set("customerId", e.target.value)}
            >
              <option value="">{B.customerNone}</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <p className={helpClass}>{B.customerHelp}</p>
            {customer && !customerCanPrefill && (
              <p className="flex items-start gap-1.5 text-xs text-amber-800">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {B.customerMissingPhone}
              </p>
            )}
            {customer && !customer.email && (
              <p className="flex items-start gap-1.5 text-xs text-amber-800">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {B.customerNoEmail}
              </p>
            )}
          </>
        )}
      </div>

      {/* ── Document ─────────────────────────────────────────────────── */}
      <label className="flex items-start gap-2.5 text-sm text-slate-800">
        <Switch
          className="mt-0.5"
          checked={v.autoIssueDocument}
          disabled={locked}
          onCheckedChange={(on) => set("autoIssueDocument", on)}
        />
        <span>
          <span className="font-medium">{B.autoIssueLabel}</span>
          <span className="block text-xs text-slate-500">{B.autoIssueHelp}</span>
        </span>
      </label>

      {/* ── Methods ──────────────────────────────────────────────────── */}
      {availableMethods.length > 1 && (
        <div className={sectionClass}>
          <p className="text-sm font-medium text-slate-900">{B.methodsLabel}</p>
          <div className="flex flex-wrap gap-4">
            {availableMethods.map((m) => (
              <label key={m} className="flex items-center gap-2 text-sm text-slate-800">
                <Checkbox
                  // Empty means "everything the connection allows".
                  checked={v.enabledMethods.length === 0 || v.enabledMethods.includes(m)}
                  disabled={locked}
                  onCheckedChange={(on) => {
                    if (v.enabledMethods.length === 0) {
                      // Materialise the implicit "all" before narrowing it.
                      set("enabledMethods", availableMethods.filter((x) => x !== m || on === true));
                    } else {
                      toggleMethod(m, on === true);
                    }
                  }}
                />
                {M[m] ?? m}
              </label>
            ))}
          </div>
          <p className={helpClass}>{B.methodsHelp}</p>
        </div>
      )}

      {/* ── Advanced ─────────────────────────────────────────────────── */}
      <div className="rounded-lg border border-slate-200">
        <button
          type="button"
          onClick={() => setShowAdvanced((s) => !s)}
          aria-expanded={showAdvanced}
          className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium text-slate-800"
        >
          {B.advanced}
          <ChevronDown
            className={`h-4 w-4 transition-transform motion-reduce:transition-none ${showAdvanced ? "rotate-180" : ""}`}
          />
        </button>
        {showAdvanced && (
          <div className="space-y-5 border-t border-slate-200 px-4 py-4">
            <div className={sectionClass}>
              <Label htmlFor="pl-exp">{B.expiresLabel}</Label>
              <Input
                id="pl-exp"
                type="date"
                dir="ltr"
                className="max-w-[12rem]"
                value={v.expiresOn}
                disabled={locked}
                onChange={(e) => set("expiresOn", e.target.value)}
              />
              <p className={helpClass}>{B.expiresHelp}</p>
            </div>
            <div className={sectionClass}>
              <Label htmlFor="pl-locale">{B.localeLabel}</Label>
              <select
                id="pl-locale"
                className="block h-10 w-full max-w-[12rem] rounded-md border border-input bg-background px-3 text-sm"
                value={v.locale}
                disabled={locked}
                onChange={(e) => set("locale", e.target.value === "en" ? "en" : "he")}
              >
                <option value="he">עברית</option>
                <option value="en">English</option>
              </select>
            </div>
            <div className={sectionClass}>
              <Label htmlFor="pl-thanks">{B.thankYouLabel}</Label>
              <Textarea
                id="pl-thanks"
                rows={2}
                maxLength={500}
                value={v.thankYouNote}
                disabled={locked}
                onChange={(e) => set("thankYouNote", e.target.value)}
              />
              <p className={helpClass}>{B.thankYouHelp}</p>
            </div>
            <div className={sectionClass}>
              <Label htmlFor="pl-note">{B.internalNoteLabel}</Label>
              <Textarea
                id="pl-note"
                rows={2}
                maxLength={1000}
                value={v.internalNote}
                onChange={(e) => set("internalNote", e.target.value)}
              />
              <p className={helpClass}>{B.internalNoteHelp}</p>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
          {error}
        </div>
      )}

      <Button onClick={submit} disabled={isPending} size="lg">
        {isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
        {isPending ? B.saving : mode === "create" ? B.save : B.saveEdit}
      </Button>
    </div>
  );
}
