import type {
  PaymentAttemptStatus,
  PaymentDocumentState,
  PaymentPageStatus,
} from "@/db/schema/payment-pages";

/**
 * Status pills for links and attempts.
 *
 * Colour carries the urgency and the word carries the meaning, so nothing is
 * conveyed by colour alone. The two red states are the ones where money was
 * taken and a human has to act; everything else is informational.
 */

const PAGE_TONE: Record<PaymentPageStatus, string> = {
  active: "bg-green-50 text-green-800 ring-green-200",
  paid: "bg-indigo-50 text-indigo-800 ring-indigo-200",
  inactive: "bg-slate-100 text-slate-700 ring-slate-200",
  expired: "bg-slate-100 text-slate-600 ring-slate-200",
  archived: "bg-slate-100 text-slate-500 ring-slate-200",
};

const ATTEMPT_TONE: Record<PaymentAttemptStatus, string> = {
  created: "bg-slate-100 text-slate-600 ring-slate-200",
  redirected: "bg-amber-50 text-amber-800 ring-amber-200",
  paid: "bg-green-50 text-green-800 ring-green-200",
  failed: "bg-slate-100 text-slate-600 ring-slate-200",
  expired: "bg-slate-100 text-slate-500 ring-slate-200",
  amount_mismatch: "bg-red-50 text-red-800 ring-red-200",
  superseded: "bg-red-50 text-red-800 ring-red-200",
};

const DOCUMENT_TONE: Record<PaymentDocumentState, string> = {
  pending: "bg-amber-50 text-amber-800 ring-amber-200",
  issued: "bg-green-50 text-green-800 ring-green-200",
  failed: "bg-red-50 text-red-800 ring-red-200",
  blocked: "bg-red-50 text-red-800 ring-red-200",
  skipped: "bg-slate-100 text-slate-500 ring-slate-200",
};

function Pill({ tone, children }: { tone: string; children: React.ReactNode }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${tone}`}
    >
      {children}
    </span>
  );
}

export function PageStatusPill({ status, label }: { status: PaymentPageStatus; label: string }) {
  return <Pill tone={PAGE_TONE[status]}>{label}</Pill>;
}

export function AttemptStatusPill({ status, label }: { status: PaymentAttemptStatus; label: string }) {
  return <Pill tone={ATTEMPT_TONE[status]}>{label}</Pill>;
}

export function DocumentStatePill({ state, label }: { state: PaymentDocumentState; label: string }) {
  return <Pill tone={DOCUMENT_TONE[state]}>{label}</Pill>;
}
