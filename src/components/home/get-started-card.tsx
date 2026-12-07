import Link from "next/link";
import {
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  Landmark,
  Upload,
  type LucideIcon,
} from "lucide-react";
import { format } from "@/lib/i18n";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import type { GetStartedStep, GetStartedStepKey } from "@/lib/dashboard/get-started";
import { GetStartedDismiss } from "./get-started-dismiss";

const ICONS: Record<GetStartedStepKey, LucideIcon> = {
  businessDetails: Building2,
  taxAuthority: Landmark,
  firstDocument: FilePlus2,
  firstExpense: Upload,
};

/**
 * "Get started" — the first thing a brand-new business sees on Home.
 *
 * An empty dashboard of zeroes answers "how is my business doing?" with
 * nothing, and the setup that makes the numbers possible (business details,
 * the Tax Authority connection) is otherwise three clicks deep in Settings
 * and Taxes. This lists those steps in the order they unblock each other,
 * ticks them from real data, and goes away once all are done or on Hide.
 */
export function GetStartedCard({
  steps,
  labels,
  isRtl,
}: {
  steps: GetStartedStep[];
  labels: Dictionary["homeDash"]["getStarted"];
  isRtl: boolean;
}) {
  const done = steps.filter((s) => s.done).length;
  const total = steps.length;
  const pct = Math.round((done / total) * 100);
  // The first open step is the one to do now; it gets the filled button.
  const nextKey = steps.find((s) => !s.done)?.key;
  const Chevron = isRtl ? ChevronLeft : ChevronRight;

  return (
    <section
      aria-labelledby="get-started-title"
      className="rounded-2xl border border-violet-200/70 bg-gradient-to-br from-violet-50 via-white to-white p-5 shadow-sm sm:p-6"
      data-highlight="home-get-started"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2
            id="get-started-title"
            className="text-lg font-semibold tracking-tight text-slate-900"
          >
            {labels.title}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{labels.subtitle}</p>
        </div>
        <GetStartedDismiss label={labels.dismiss} ariaLabel={labels.dismissAria} />
      </div>

      <div className="mt-4 flex items-center gap-3">
        <div
          className="h-2 flex-1 overflow-hidden rounded-full bg-violet-100"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          aria-label={format(labels.progress, { done, total })}
        >
          <div
            className="h-full rounded-full bg-violet-600 transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="shrink-0 text-xs font-medium text-slate-600 tabular-nums">
          {format(labels.progress, { done, total })}
        </span>
      </div>

      <ol className="mt-4 grid gap-3 sm:grid-cols-2">
        {steps.map((step, i) => {
          const Icon = ICONS[step.key];
          const copy = labels.items[step.key];
          const isNext = step.key === nextKey;
          return (
            <li
              key={step.key}
              className={`flex items-start gap-3 rounded-xl border p-4 transition-colors ${
                step.done
                  ? "border-emerald-100 bg-emerald-50/40"
                  : isNext
                    ? "border-violet-300 bg-white shadow-sm"
                    : "border-slate-200 bg-white"
              }`}
            >
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                  step.done
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-violet-100 text-violet-700"
                }`}
                aria-hidden="true"
              >
                {step.done ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
              </span>
              <div className="min-w-0 flex-1">
                <p
                  className={`text-sm font-semibold ${
                    step.done ? "text-slate-500 line-through decoration-slate-300" : "text-slate-900"
                  }`}
                >
                  <span className="sr-only">{i + 1}. </span>
                  {copy.title}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{copy.body}</p>
                {step.done ? (
                  <p className="mt-2 text-xs font-medium text-emerald-700">{labels.done}</p>
                ) : (
                  <Link
                    href={step.href}
                    data-highlight={`get-started-${step.key}`}
                    className={`mt-2 inline-flex h-8 items-center gap-1 rounded-lg px-3 text-xs font-semibold transition-colors ${
                      isNext
                        ? "bg-violet-600 text-white hover:bg-violet-700"
                        : "border border-slate-200 text-slate-700 hover:border-violet-200 hover:text-violet-700"
                    }`}
                  >
                    {copy.cta}
                    <Chevron className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
