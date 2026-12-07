"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useI18n } from "@/lib/i18n/client";
import { CopyField } from "./copy-field";
import {
  disablePaymentConnection,
  rotatePaymentWebhookToken,
  updatePaymentMethods,
  verifyPaymentConnection,
} from "@/features/generator/actions/payment-connection-actions";
import type { ConnectionView } from "@/lib/payments/connection";

/**
 * Everything that happens after credentials are saved: the callback URL,
 * the verify button, which methods to offer, and the two destructive
 * actions.
 *
 * One component serves both the "not verified yet" and "connected" states
 * because the controls are the same controls — what changes is which of them
 * the business needs right now, not where they live. Splitting them would
 * mean two places to keep in sync and a layout that jumps when a connection
 * goes green.
 */
export function ConnectionPanel({
  connection,
  onEditCredentials,
}: {
  connection: ConnectionView;
  onEditCredentials: () => void;
}) {
  const { dict, locale } = useI18n();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  // Deliberately not seeded from the save: a probe link that came back on
  // every page load would read as a live charge sitting there waiting.
  const [probeUrl, setProbeUrl] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(
    connection.lastVerifyError,
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [methods, setMethods] = useState<string[]>(connection.enabledMethods);

  const P = dict.payments;
  const V = P.wizard.verify;
  const C = P.card;
  const verified = connection.status === "connected";

  function formatWhen(iso: string | null): string | null {
    if (!iso) return null;
    return new Date(iso).toLocaleString(locale === "he" ? "he-IL" : "en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  }

  function runVerify() {
    setActionError(null);
    setNotice(null);
    startTransition(async () => {
      const result = await verifyPaymentConnection(connection.id);
      if (!result.success) {
        setActionError(result.error);
        return;
      }
      setVerifyError(result.verifyError);
      setProbeUrl(result.probeCheckoutUrl);
      router.refresh();
    });
  }

  function toggleMethod(method: string, on: boolean) {
    const next = on
      ? [...methods, method]
      : methods.filter((m) => m !== method);
    setMethods(next);
    setActionError(null);
    startTransition(async () => {
      const result = await updatePaymentMethods(connection.id, next);
      if (!result.success) {
        // Put the checkbox back: the server refused, so the UI must not
        // keep showing a state the account is not actually in.
        setMethods(methods);
        setActionError(result.error);
        return;
      }
      setNotice(P.methods.saved);
    });
  }

  function rotate() {
    setActionError(null);
    startTransition(async () => {
      const result = await rotatePaymentWebhookToken(connection.id);
      if (!result.success) {
        setActionError(result.error);
        return;
      }
      setNotice(C.rotated);
      router.refresh();
    });
  }

  function disable() {
    if (!window.confirm(C.disableConfirm)) return;
    setActionError(null);
    startTransition(async () => {
      const result = await disablePaymentConnection(connection.id);
      if (!result.success) {
        setActionError(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {/* ── Callback URL ─────────────────────────────────────────────── */}
      <CopyField
        label={C.webhookLabel}
        value={connection.webhookUrl}
        help={C.webhookHelp}
      />

      {/*
        The heartbeat. A connection whose callback has never arrived is the
        single most common way this feature fails silently, so it gets a
        warning rather than a quiet empty field.
      */}
      {connection.webhookLastSeenAt ? (
        <p className="flex items-center gap-2 text-sm text-green-800">
          <CheckCircle2 className="h-4 w-4" />
          {C.lastCallback}: {formatWhen(connection.webhookLastSeenAt)}
        </p>
      ) : (
        <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong className="font-medium">{C.neverCallback}.</strong>{" "}
            {C.noCallbackWarning}
          </span>
        </div>
      )}

      {/* ── Verify ───────────────────────────────────────────────────── */}
      <div className="space-y-3 border-t pt-5">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{V.title}</h3>
          <p className="text-sm text-slate-600">{V.description}</p>
        </div>

        {verifyError && (
          <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong className="font-medium">{V.failTitle}:</strong>{" "}
              {verifyError}
            </span>
          </div>
        )}

        {verified && !verifyError && (
          <div className="flex items-start gap-2 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong className="font-medium">{V.okTitle}.</strong> {V.okBody}
              {connection.verifiedAt && (
                <>
                  {" "}
                  <span className="text-green-800/80">
                    ({C.lastVerified}: {formatWhen(connection.verifiedAt)})
                  </span>
                </>
              )}
            </span>
          </div>
        )}

        <Button variant="outline" onClick={runVerify} disabled={isPending}>
          {isPending ? (
            <Loader2 className="me-2 h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="me-2 h-4 w-4" />
          )}
          {isPending ? V.running : V.run}
        </Button>

        {/*
          The probe link is the only thing that can prove callbacks work.
          It is live for about ten minutes and charges the test amount, so
          it opens in a new tab and says plainly what it is.
        */}
        {probeUrl && (
          <div className="space-y-2 rounded-md border border-indigo-200 bg-indigo-50 px-3 py-3">
            <p className="text-sm font-medium text-indigo-900">
              {V.probeTitle}
            </p>
            <p className="text-sm text-indigo-800">{V.probeBody}</p>
            <a
              href={probeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-700 hover:underline"
            >
              <ExternalLink className="h-4 w-4" />
              {V.openProbe}
            </a>
          </div>
        )}
      </div>

      {/* ── Methods ──────────────────────────────────────────────────── */}
      {connection.detectedMethods.length > 0 && (
        <div className="space-y-3 border-t pt-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {P.methods.heading}
            </h3>
            <p className="text-sm text-slate-600">{P.methods.help}</p>
          </div>
          <div className="flex flex-wrap gap-4">
            {connection.detectedMethods.map((method) => (
              <label
                key={method}
                className="flex cursor-pointer items-center gap-2 text-sm text-slate-800"
              >
                <Checkbox
                  checked={methods.includes(method)}
                  disabled={isPending}
                  onCheckedChange={(on) => toggleMethod(method, on === true)}
                />
                {(P.methods as Record<string, string>)[method] ?? method}
              </label>
            ))}
          </div>
        </div>
      )}

      {notice && (
        <p className="text-sm text-green-800">{notice}</p>
      )}
      {actionError && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
          {actionError}
        </div>
      )}

      {/* ── Credentials and teardown ─────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2 border-t pt-5">
        <Button
          variant="outline"
          onClick={onEditCredentials}
          disabled={isPending}
        >
          {C.edit}
        </Button>
        <Button variant="ghost" onClick={rotate} disabled={isPending}>
          {C.rotate}
        </Button>
        <Button
          variant="ghost"
          onClick={disable}
          disabled={isPending}
          className="text-red-700 hover:bg-red-50 hover:text-red-800"
        >
          <Trash2 className="me-2 h-4 w-4" />
          {C.disable}
        </Button>
      </div>
      <p className="text-xs text-slate-500">{C.rotateHelp}</p>
    </div>
  );
}
