import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  ShieldAlert,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { ConnectionView } from "@/lib/payments/connection";
import type { PaymentProviderMeta } from "@/lib/payments/registry";
import type { PaymentEnvironment } from "@/db/schema/payment-provider-connections";

/**
 * One provider in the catalogue.
 *
 * Four states, each said out loud rather than implied by a colour alone:
 * not connected, awaiting verification, connected, and refused. A business
 * reading this card should be able to tell what to do next without opening
 * anything.
 *
 * Server component: it renders state and links, and holds no interaction —
 * everything that acts lives inside the wizard.
 */
export function ProviderCard({
  meta,
  connection,
  environment,
  dict,
}: {
  meta: PaymentProviderMeta;
  connection: ConnectionView | null;
  environment: PaymentEnvironment;
  dict: Dictionary;
}) {
  const P = dict.payments;
  const status = connection?.status ?? null;

  const tone =
    status === "connected"
      ? "border-green-200 bg-green-50/40"
      : status === "verification_failed"
        ? "border-amber-300 bg-amber-50/50"
        : status === "disabled"
          ? "border-slate-200 bg-slate-50"
          : "";

  const statusLabel =
    status === "connected"
      ? P.status.connected
      : status === "verification_failed"
        ? P.status.verificationFailed
        : status === "pending"
          ? P.status.pending
          : status === "disabled"
            ? P.status.disabled
            : P.status.notConnected;

  const statusIcon =
    status === "connected" ? (
      <CheckCircle2 className="h-4 w-4 text-green-700" />
    ) : status === "verification_failed" ? (
      <ShieldAlert className="h-4 w-4 text-amber-700" />
    ) : status === "pending" ? (
      <Clock className="h-4 w-4 text-slate-500" />
    ) : null;

  const href = `/settings/payments/${meta.id}?env=${environment}`;

  return (
    <Card className={tone}>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-indigo-600 ring-1 ring-slate-200">
              <CreditCard className="h-5 w-5" />
            </span>
            <div>
              <CardTitle className="text-base">{meta.displayName}</CardTitle>
              {connection?.label && (
                <p className="text-sm text-slate-500">{connection.label}</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-sm text-slate-600">
            {statusIcon}
            {statusLabel}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {connection && status !== "disabled" && (
          <dl className="space-y-1.5 text-sm">
            {Object.entries(connection.hint).length > 0 && (
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-slate-500">{P.card.account}</dt>
                <dd className="font-mono text-slate-800" dir="ltr">
                  {Object.values(connection.hint).join(" · ")}
                </dd>
              </div>
            )}
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-slate-500">{P.env.heading}</dt>
              <dd>
                <Badge variant="outline" className="font-normal">
                  {connection.environment === "sandbox"
                    ? P.env.sandbox
                    : P.env.production}
                </Badge>
              </dd>
            </div>
            {connection.enabledMethods.length > 0 && (
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-slate-500">{P.methods.heading}</dt>
                <dd className="text-slate-800">
                  {connection.enabledMethods
                    .map(
                      (m) => (P.methods as Record<string, string>)[m] ?? m,
                    )
                    .join(" · ")}
                </dd>
              </div>
            )}
          </dl>
        )}

        {/*
          The refusal, verbatim, on the card itself. Hiding it behind a
          click would mean a business sees "verification failed" and has to
          hunt for why.
        */}
        {status === "verification_failed" && connection?.lastVerifyError && (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {connection.lastVerifyError}
          </p>
        )}

        {status === "connected" && !connection?.webhookLastSeenAt && (
          <p className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {P.card.noCallbackWarning}
          </p>
        )}

        {status === "disabled" && (
          <p className="text-sm text-slate-600">{P.card.disabledNote}</p>
        )}

        <div className="pt-1">
          <Link href={href}>
            <Button variant={status === "connected" ? "outline" : "default"}>
              {status === "connected"
                ? P.card.manage
                : status === "disabled"
                  ? P.card.reenable
                  : status
                    ? P.card.continueSetup
                    : P.card.connect}
            </Button>
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * A provider with no adapter yet.
 *
 * Deliberately inert: a Connect button that cannot work is worse than no
 * button, and a card that says "coming soon" is a roadmap the business can
 * read. Wiring these to the existing feature-interest vote is a small
 * follow-up — it needs a teaser config entry per provider.
 */
export function UpcomingProviderCard({
  meta,
  dict,
}: {
  meta: PaymentProviderMeta;
  dict: Dictionary;
}) {
  return (
    <Card className="border-dashed bg-slate-50/60">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-slate-400 ring-1 ring-slate-200">
              <CreditCard className="h-5 w-5" />
            </span>
            <CardTitle className="text-base text-slate-600">
              {meta.displayName}
            </CardTitle>
          </div>
          <Badge variant="secondary" className="font-normal">
            {dict.payments.catalogue.comingSoon}
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        <a
          href={meta.signupUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm text-slate-500 hover:underline"
          dir="ltr"
        >
          {new URL(meta.signupUrl).host}
        </a>
      </CardContent>
    </Card>
  );
}
