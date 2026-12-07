import { Clock } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import type { Dictionary } from "@/lib/i18n/dictionaries";

/**
 * Rendered in place of every payments page while `paymentsReleased()` is
 * off (see `src/lib/payments/availability.ts`).
 */
export function PaymentsComingSoon({ dict }: { dict: Dictionary }) {
  const L = dict.paymentLinks;
  return (
    <div className="mx-auto max-w-2xl">
      <Card className="border-dashed">
        <CardContent className="space-y-4 py-12 text-center">
          <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
            <Clock className="h-5 w-5" />
          </span>
          <span className="inline-block rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
            {L.comingSoonPill}
          </span>
          <div>
            <p className="text-lg font-semibold text-slate-900">{L.comingSoonTitle}</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">{L.comingSoonBody}</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
