"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, Loader2, Lock, LockOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/client";
import {
  archivePaymentLink,
  setPaymentLinkActive,
} from "@/features/generator/actions/payment-link-actions";
import type { PaymentPageStatus } from "@/db/schema/payment-pages";

/**
 * Close, reopen, archive.
 *
 * A paid one-time link offers none of the first two: it is consumed, and
 * "reopen" on a consumed link would mean charging the same sale twice. The
 * server refuses it too (a conditional update), so this is the UI agreeing
 * with a rule that is enforced elsewhere, not the enforcement.
 */
export function LinkStatusActions({
  pageId,
  status,
}: {
  pageId: string;
  status: PaymentPageStatus;
}) {
  const { dict } = useI18n();
  const D = dict.paymentLinks.detail;
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run(fn: () => Promise<{ success: boolean; error?: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await fn();
      if (!result.success) {
        setError(result.error ?? dict.paymentLinks.errors.generic);
        return;
      }
      router.refresh();
    });
  }

  function archive() {
    if (!window.confirm(D.archiveConfirm)) return;
    run(async () => {
      const r = await archivePaymentLink(pageId);
      if (r.success) router.push("/outbound/payment-links");
      return r;
    });
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {status === "active" && (
          <Button variant="outline" disabled={isPending} onClick={() => run(() => setPaymentLinkActive(pageId, false))}>
            {isPending ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <Lock className="me-2 h-4 w-4" />}
            {D.close}
          </Button>
        )}
        {(status === "inactive" || status === "expired") && (
          <Button variant="outline" disabled={isPending} onClick={() => run(() => setPaymentLinkActive(pageId, true))}>
            {isPending ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <LockOpen className="me-2 h-4 w-4" />}
            {D.reopen}
          </Button>
        )}
        <Button variant="ghost" disabled={isPending} onClick={archive} className="text-slate-600">
          <Archive className="me-2 h-4 w-4" />
          {D.archive}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
