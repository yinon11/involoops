"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { useI18n } from "@/lib/i18n/client";

/**
 * A read-only value with a copy button.
 *
 * Used for the callback URL, which is long, contains a secret token, and
 * has to reach a third party intact. Selecting it by hand is where a
 * truncated paste comes from, so copying is the primary affordance and the
 * input itself is `readOnly` rather than disabled — a disabled input is not
 * selectable by keyboard, and some screen readers skip it.
 *
 * `dir="ltr"` is forced: the value is a URL, and a URL rendered
 * right-to-left reads as a different URL.
 */
export function CopyField({
  label,
  value,
  help,
}: {
  label: string;
  value: string;
  help?: string;
}) {
  const { dict } = useI18n();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access can be refused (insecure context, permissions).
      // The value is on screen and selectable, so there is nothing to
      // recover from — just don't claim it was copied.
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="text-sm font-medium text-slate-900">{label}</div>
      <div className="flex items-stretch gap-2">
        <input
          readOnly
          dir="ltr"
          value={value}
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded-md border border-input bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700"
        />
        <button
          type="button"
          onClick={copy}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
        >
          {copied ? (
            <Check className="h-4 w-4 text-green-700" />
          ) : (
            <Copy className="h-4 w-4" />
          )}
          {copied ? dict.payments.card.copied : dict.payments.card.copy}
        </button>
      </div>
      {help && <p className="text-xs text-slate-500">{help}</p>}
    </div>
  );
}
