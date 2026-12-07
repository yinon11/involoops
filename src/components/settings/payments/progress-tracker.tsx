"use client";

import { CheckCircle2, Circle } from "lucide-react";
import { useI18n } from "@/lib/i18n/client";

/**
 * Four-step tracker for a clearing connection.
 *
 * Same shape and vocabulary as the ITA integration tracker next door, on
 * purpose: a business that has already been through that page should
 * recognise this one without reading it.
 *
 * The honest part is step 3. Nobody outside the provider can verify that
 * support switched callbacks on, so "callback URL" is marked done only once
 * a callback has actually arrived — the heartbeat, not a promise.
 */
export function PaymentsProgressTracker({
  checklist,
}: {
  checklist: {
    prerequisites: boolean;
    credentialsSaved: boolean;
    webhookSeen: boolean;
    verified: boolean;
  };
}) {
  const { dict } = useI18n();
  const L = dict.payments.wizard.progress;

  const steps = [
    { key: "step1", label: L.step1, done: checklist.prerequisites },
    { key: "step2", label: L.step2, done: checklist.credentialsSaved },
    { key: "step3", label: L.step3, done: checklist.webhookSeen },
    { key: "step4", label: L.step4, done: checklist.verified },
  ];

  const firstIncompleteIdx = steps.findIndex((s) => !s.done);

  return (
    <ol className="flex flex-wrap items-center gap-4">
      {steps.map((step, idx) => {
        const current = idx === firstIncompleteIdx;
        return (
          <li key={step.key} className="flex items-center gap-2 text-sm">
            {step.done ? (
              <CheckCircle2 className="h-5 w-5 text-green-700" />
            ) : current ? (
              <span className="relative flex h-5 w-5 items-center justify-center">
                <span className="absolute h-full w-full animate-ping rounded-full bg-indigo-400 opacity-50" />
                <Circle className="h-5 w-5 text-indigo-600" />
              </span>
            ) : (
              <Circle className="h-5 w-5 text-gray-300" />
            )}
            <span
              className={
                step.done
                  ? "text-green-700"
                  : current
                    ? "font-medium text-indigo-700"
                    : "text-gray-500"
              }
            >
              {step.label}
            </span>
            {idx < steps.length - 1 && (
              <span className="hidden text-gray-300 sm:inline">→</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
