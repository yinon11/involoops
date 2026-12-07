"use client";

import { useState, useTransition } from "react";
import { Loader2, Lock } from "lucide-react";
import { startPaymentAction } from "@/actions/pay-page-actions";
import type { Dictionary } from "@/lib/i18n/dictionaries";

interface Props {
  slug: string;
  /**
   * When a customer is bound and their record can satisfy the provider's
   * mandatory payer fields, the form has nothing to ask: the client sees the
   * amount and one button. That is the whole point of binding a customer.
   */
  payerPrefilled: boolean;
  /** Passed in rather than read from context: the page's language comes from the link. */
  t: Dictionary["payPage"];
  /** Set when the client came back from the provider without paying. */
  cancelled: boolean;
}

export function PayForm({ slug, payerPrefilled, t, cancelled }: Props) {
  const [isPending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(
    cancelled ? t.cancelled : null,
  );

  function pay() {
    setError(null);
    startTransition(async () => {
      const result = await startPaymentAction({
        slug,
        ...(payerPrefilled ? {} : { name, phone, email }),
      });
      if (result.ok) {
        // A full navigation, not a router push: the provider's page is a
        // different origin, and the client must land on it with nothing of
        // ours still running behind it.
        window.location.assign(result.redirectUrl);
        return;
      }
      setError(
        result.error === "payer_invalid"
          ? t.payerInvalid
          : result.error === "rate_limited"
            ? t.tooMany
            : t.providerRefused,
      );
    });
  }

  const inputClass =
    "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200";

  return (
    <div className="space-y-5">
      {!payerPrefilled && (
        <fieldset className="space-y-4" disabled={isPending}>
          <legend className="text-sm font-semibold text-slate-900">
            {t.payerHeading}
          </legend>
          <label className="block text-sm text-slate-700">
            {t.nameLabel}
            <input
              className={inputClass}
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="block text-sm text-slate-700">
            {t.phoneLabel}
            {/*
              The provider requires it; saying so is the difference between a
              client who fills it in and a client who wonders why a payment
              page wants their phone number.
            */}
            <input
              className={inputClass}
              type="tel"
              inputMode="tel"
              dir="ltr"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            <span className="mt-1 block text-xs text-slate-500">
              {t.phoneHint}
            </span>
          </label>
          <label className="block text-sm text-slate-700">
            {t.emailLabel}
            <input
              className={inputClass}
              type="email"
              inputMode="email"
              dir="ltr"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <span className="mt-1 block text-xs text-slate-500">
              {t.emailHint}
            </span>
          </label>
        </fieldset>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"
        >
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={pay}
        disabled={isPending}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3.5 text-base font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:opacity-70 motion-reduce:transition-none"
      >
        {isPending ? (
          <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" />
        ) : (
          <Lock className="h-4 w-4" />
        )}
        {isPending ? t.paying : t.pay}
      </button>

      <p className="flex items-start gap-2 text-xs text-slate-500">
        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {t.secured}
      </p>
    </div>
  );
}
