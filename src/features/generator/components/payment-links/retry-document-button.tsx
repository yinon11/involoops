"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RotateCw } from "lucide-react";
import { useI18n } from "@/lib/i18n/client";
import { retryPaymentDocument } from "@/features/generator/actions/payment-link-actions";

/**
 * Retry a payment's invoice, once the seller has fixed what blocked it.
 *
 * The answer is shown right here, in the row, because "still blocked" with
 * the reason is the most useful thing it can say — a retry that silently
 * fails again teaches the seller that the button does nothing.
 */
export function RetryDocumentButton({ attemptId }: { attemptId: string }) {
  const { dict } = useI18n();
  const D = dict.paymentLinks.detail;
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  function retry() {
    setMessage(null);
    startTransition(async () => {
      const result = await retryPaymentDocument(attemptId);
      if (!result.success) {
        setMessage({ ok: false, text: result.error });
        return;
      }
      setMessage({ ok: result.issued, text: result.message });
      router.refresh();
    });
  }

  return (
    <div className="mt-1 space-y-1">
      <button
        type="button"
        onClick={retry}
        disabled={isPending}
        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
      >
        {isPending ? (
          <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" />
        ) : (
          <RotateCw className="h-3 w-3" />
        )}
        {isPending ? D.retrying : D.retry}
      </button>
      {message && (
        <p role="status" className={`text-xs ${message.ok ? "text-green-700" : "text-red-700"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
