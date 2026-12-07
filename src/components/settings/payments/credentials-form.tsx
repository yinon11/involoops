"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n/client";
import { savePaymentConnection } from "@/features/generator/actions/payment-connection-actions";
import type { CredentialFieldDescriptor } from "@/lib/payments/registry";
import type { PaymentEnvironment } from "@/db/schema/payment-provider-connections";

/**
 * The credentials step.
 *
 * Saving and verifying are one button on purpose: a saved-but-unverified
 * connection looks like progress and does nothing, so the business always
 * learns the provider's answer in the same click. The refusal is shown
 * verbatim — "Grow refused the pageCode" is the entire value of the error,
 * and a generic "something went wrong" sends them hunting in the wrong place.
 */
export function CredentialsForm({
  provider,
  environment,
  fields,
  hint,
  onCancel,
}: {
  provider: string;
  environment: PaymentEnvironment;
  fields: CredentialFieldDescriptor[];
  /** Masked values already on file, shown as placeholders. */
  hint: Record<string, string>;
  /** Rendered when the form is an edit of an existing connection. */
  onCancel?: () => void;
}) {
  const { dict } = useI18n();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [values, setValues] = useState<Record<string, string>>({});
  const [label, setLabel] = useState("");
  const [error, setError] = useState<string | null>(null);

  const L = dict.payments.wizard.credentials;
  const F = dict.payments.fields as Record<string, string>;

  const missingRequired = fields.some(
    (f) => f.required && !values[f.key]?.trim(),
  );

  function submit() {
    setError(null);
    startTransition(async () => {
      const result = await savePaymentConnection({
        provider,
        environment,
        label: label.trim() || null,
        credentials: values,
      });
      if (!result.success) {
        setError(result.error);
        return;
      }
      // Credentials saved. A refusal from the provider is not a form error —
      // the credentials are stored either way — so it is surfaced by the
      // connection panel the refresh reveals, next to the retry button.
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-slate-600">{L.description}</p>

      <div className="space-y-4">
        {fields.map((field) => {
          const labelText = F[field.labelKey] ?? field.key;
          const helpText = F[`${field.labelKey}Help`];
          return (
            <div key={field.key} className="space-y-1.5">
              <Label htmlFor={`cred-${field.key}`}>
                {labelText}
                {!field.required && (
                  <span className="ms-1 text-xs font-normal text-slate-400">
                    ({F.optional})
                  </span>
                )}
              </Label>
              <Input
                id={`cred-${field.key}`}
                dir="ltr"
                type={field.secret ? "password" : "text"}
                autoComplete="off"
                spellCheck={false}
                maxLength={field.maxLength}
                placeholder={hint[field.key] ?? ""}
                value={values[field.key] ?? ""}
                onChange={(e) =>
                  setValues((v) => ({ ...v, [field.key]: e.target.value }))
                }
              />
              {helpText && (
                <p className="text-xs text-slate-500">{helpText}</p>
              )}
            </div>
          );
        })}

        <div className="space-y-1.5">
          <Label htmlFor="cred-label">{F.label}</Label>
          <Input
            id="cred-label"
            maxLength={120}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
          <p className="text-xs text-slate-500">{F.labelHelp}</p>
        </div>
      </div>

      <p className="flex items-start gap-2 text-xs text-slate-500">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {L.secretNote}
      </p>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={submit} disabled={isPending || missingRequired}>
          {isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
          {isPending ? L.saving : L.save}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel} disabled={isPending}>
            {dict.common.cancel}
          </Button>
        )}
      </div>
    </div>
  );
}
