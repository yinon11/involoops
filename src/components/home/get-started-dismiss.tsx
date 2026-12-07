"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { hideGetStartedChecklist } from "@/actions/onboarding-actions";

export function GetStartedDismiss({
  label,
  ariaLabel,
}: {
  label: string;
  ariaLabel: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          // A failure (most often an expired session) must not throw inside
          // the transition, or the error boundary replaces the whole page.
          // A refresh lets the proxy send an expired session to /login and
          // otherwise just leaves the card where it was.
          const result = await hideGetStartedChecklist().catch(() => ({ ok: false }));
          if (!result.ok) router.refresh();
        })
      }
      className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"
    >
      <X className="h-3.5 w-3.5" />
      {label}
    </button>
  );
}
