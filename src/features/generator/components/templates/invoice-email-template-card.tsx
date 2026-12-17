"use client";

import { useRef, useState, useTransition } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import {
  resetInvoiceEmailTemplate,
  saveInvoiceEmailTemplate,
  type InvoiceEmailTemplateActionResult,
} from "@/features/generator/actions/invoice-email-template-actions";
import {
  INVOICE_EMAIL_BODY_MAX,
  INVOICE_EMAIL_LOCALES,
  INVOICE_EMAIL_PLACEHOLDERS,
  INVOICE_EMAIL_SUBJECT_MAX,
  type InvoiceEmailCopy,
  type InvoiceEmailLocale,
  type SavedInvoiceEmailTemplates,
} from "@/lib/outbound/invoice-email-template-rules";

type Field = "subject" | "body";
type Message = { type: "success" | "error"; text: string };

interface Props {
  /** What the business has saved, per document language. */
  saved: SavedInvoiceEmailTemplates;
  /** The app's default text per language, shown until something is saved. */
  defaults: Record<InvoiceEmailLocale, InvoiceEmailCopy>;
  /** Shown in the preview in place of {business}; falls back to a sample. */
  businessName: string;
  initialLocale: InvoiceEmailLocale;
}

/**
 * Editor for the business's own invoice email text, one tab per document
 * language. Validation lives in the save action; this only reports it.
 */
export function InvoiceEmailTemplateCard({ saved, defaults, businessName, initialLocale }: Props) {
  const { dict } = useI18n();
  const t = dict.shell.creator.emailTemplate;

  const [locale, setLocale] = useState<InvoiceEmailLocale>(initialLocale);
  const [drafts, setDrafts] = useState<Record<InvoiceEmailLocale, InvoiceEmailCopy>>({
    he: saved.he ?? defaults.he,
    en: saved.en ?? defaults.en,
  });
  const [custom, setCustom] = useState<Record<InvoiceEmailLocale, boolean>>({
    he: Boolean(saved.he),
    en: Boolean(saved.en),
  });
  const [message, setMessage] = useState<Message | null>(null);
  const [isPending, startTransition] = useTransition();

  // Where a placeholder chip inserts: the field and caret last used.
  const lastField = useRef<Field>("body");
  const subjectRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const draft = drafts[locale];

  function setField(field: Field, value: string) {
    setDrafts((d) => ({ ...d, [locale]: { ...d[locale], [field]: value } }));
    setMessage(null);
  }

  function insertPlaceholder(name: string) {
    const field = lastField.current;
    const el = field === "subject" ? subjectRef.current : bodyRef.current;
    const token = `{${name}}`;
    const value = draft[field];
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    setField(field, value.slice(0, start) + token + value.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  }

  function errorText(result: Extract<InvoiceEmailTemplateActionResult, { ok: false }>): string {
    const template = t.errors[result.error.code] ?? t.errors.generic;
    return format(template, { detail: "detail" in result.error ? result.error.detail : "" });
  }

  function handleSave() {
    startTransition(async () => {
      try {
        const result = await saveInvoiceEmailTemplate({ locale, ...draft });
        if (!result.ok) {
          setMessage({ type: "error", text: errorText(result) });
          return;
        }
        setCustom((c) => ({ ...c, [locale]: true }));
        setMessage({ type: "success", text: t.saved });
      } catch {
        setMessage({ type: "error", text: t.errors.generic });
      }
    });
  }

  function handleReset() {
    startTransition(async () => {
      try {
        const result = await resetInvoiceEmailTemplate(locale);
        if (!result.ok) {
          setMessage({ type: "error", text: errorText(result) });
          return;
        }
        setDrafts((d) => ({ ...d, [locale]: defaults[locale] }));
        setCustom((c) => ({ ...c, [locale]: false }));
        setMessage({ type: "success", text: t.resetDone });
      } catch {
        setMessage({ type: "error", text: t.errors.generic });
      }
    });
  }

  const placeholderLabels: Record<(typeof INVOICE_EMAIL_PLACEHOLDERS)[number], string> = {
    number: t.placeholderNumber,
    business: t.placeholderBusiness,
    customer: t.placeholderCustomer,
  };
  const sample = {
    number: t.sampleNumber,
    business: businessName.trim() || t.sampleBusiness,
    customer: t.sampleCustomer,
  };
  const dir = locale === "he" ? "rtl" : "ltr";

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.cardTitle}</CardTitle>
        <CardDescription>{t.cardDescription}</CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs
          value={locale}
          onValueChange={(v) => {
            setLocale(v === "en" ? "en" : "he");
            setMessage(null);
          }}
        >
          <TabsList className="grid w-full max-w-md grid-cols-2">
            <TabsTrigger value="he">{t.tabHe}</TabsTrigger>
            <TabsTrigger value="en">{t.tabEn}</TabsTrigger>
          </TabsList>
          {INVOICE_EMAIL_LOCALES.map((tab) => (
            <TabsContent key={tab} value={tab} className="pt-4">
              <div className="grid gap-6 lg:grid-cols-2">
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor={`invoice-email-subject-${tab}`}>{t.subjectLabel}</Label>
                    <Input
                      id={`invoice-email-subject-${tab}`}
                      ref={tab === locale ? subjectRef : undefined}
                      dir={dir}
                      value={drafts[tab].subject}
                      maxLength={INVOICE_EMAIL_SUBJECT_MAX}
                      onFocus={() => (lastField.current = "subject")}
                      onChange={(e) => setField("subject", e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`invoice-email-body-${tab}`}>{t.bodyLabel}</Label>
                    <Textarea
                      id={`invoice-email-body-${tab}`}
                      ref={tab === locale ? bodyRef : undefined}
                      dir={dir}
                      rows={9}
                      value={drafts[tab].body}
                      maxLength={INVOICE_EMAIL_BODY_MAX}
                      onFocus={() => (lastField.current = "body")}
                      onChange={(e) => setField("body", e.target.value)}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-slate-500">{t.placeholdersLabel}</span>
                    {INVOICE_EMAIL_PLACEHOLDERS.map((name) => (
                      <Button
                        key={name}
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => insertPlaceholder(name)}
                      >
                        {placeholderLabels[name]}
                      </Button>
                    ))}
                  </div>
                  <p className="text-xs text-slate-500">{t.noLinksHint}</p>
                </div>

                <div className="space-y-2">
                  <Label>{t.previewLabel}</Label>
                  <div
                    dir={dir}
                    className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800"
                  >
                    <p className="font-semibold break-words">
                      {format(drafts[tab].subject, sample)}
                    </p>
                    <hr className="my-3 border-slate-200" />
                    <p className="whitespace-pre-wrap break-words">
                      {format(drafts[tab].body, sample)}
                    </p>
                  </div>
                  <p className="text-xs text-slate-500">
                    {custom[tab] ? t.usingCustom : t.usingDefault}
                  </p>
                </div>
              </div>
            </TabsContent>
          ))}
        </Tabs>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button type="button" onClick={handleSave} disabled={isPending}>
            {isPending ? t.saving : t.save}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleReset}
            disabled={isPending || !custom[locale]}
          >
            {t.reset}
          </Button>
          {message && (
            <span
              role="status"
              className={
                message.type === "success" ? "text-sm text-emerald-600" : "text-sm text-red-600"
              }
            >
              {message.text}
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
