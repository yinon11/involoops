import Link from "next/link";
import { AlertTriangle, ArrowRight, Infinity as InfinityIcon, Link2, Plus, Repeat1 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireGeneratorAccess } from "@/lib/features/require-generator-access";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { format } from "@/lib/i18n/format";
import { getBusinessEntityForUserOrNull } from "@/lib/rbac/current-business-entity";
import { getIssuanceReadiness } from "@/lib/payments/readiness";
import { IssuanceReadinessCard } from "@/components/settings/payments/issuance-readiness-card";
import { pickChargingConnection } from "@/lib/payments/connection";
import { listPaymentPages } from "@/lib/payments/pages";
import { PageStatusPill } from "@/features/generator/components/payment-links/status-badges";

export const metadata = {
  title: "Payment links",
  robots: { index: false, follow: false },
};

/**
 * Every link the business has made.
 *
 * The column that matters differs by kind, so the row says it: a one-time
 * link's headline is whether it was paid; a reusable link is "active"
 * forever, so its headline is how many times it has been paid.
 */
export default async function PaymentLinksPage() {
  const session = await requireGeneratorAccess();

  const [dict, locale] = await Promise.all([getDictionary(), getLocale()]);
  const L = dict.paymentLinks;
  const entity = await getBusinessEntityForUserOrNull(session.user.id);

  const [connection, links, readiness] = await Promise.all([
    entity ? pickChargingConnection(entity.id) : null,
    entity ? listPaymentPages(entity.id) : [],
    getIssuanceReadiness(session.user.id),
  ]);
  const waiting = links.reduce((n, l) => n + l.documentProblems, 0);

  const money = (amount: string, currency: string) =>
    new Intl.NumberFormat(locale === "he" ? "he-IL" : "en-IL", {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
    }).format(Number(amount));

  const date = (iso: string) =>
    new Date(iso).toLocaleDateString(locale === "he" ? "he-IL" : "en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
            <Link2 className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{L.pageTitle}</h1>
            <p className="text-sm text-slate-500">{L.pageSubtitle}</p>
          </div>
        </div>
        {connection && (
          <Link href="/outbound/payment-links/new">
            <Button className="gap-2">
              <Plus className="h-4 w-4" />
              {L.newLink}
            </Button>
          </Link>
        )}
      </header>

      {/* Money received with no invoice is the state this page exists to
          make impossible to miss. Red, at the top, counted. */}
      {waiting > 0 && (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">
              {waiting === 1 ? L.documentProblemsOne : format(L.documentProblemsMany, { n: waiting })}
            </p>
            <p className="mt-0.5">{L.documentProblemsBody}</p>
          </div>
        </div>
      )}

      {/* Say it before the first sale, not after: what would stop a payment
          from producing its invoice, with a link to fix each. */}
      {connection && readiness.blocking && (
        <IssuanceReadinessCard readiness={readiness} dict={dict} />
      )}

      {!connection ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{L.noConnectionTitle}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-slate-600">{L.noConnectionBody}</p>
            <Link href="/settings/payments">
              <Button className="gap-2">
                {L.noConnectionCta}
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              </Button>
            </Link>
          </CardContent>
        </Card>
      ) : links.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="space-y-4 py-12 text-center">
            <Link2 className="mx-auto h-8 w-8 text-slate-300" />
            <div>
              <p className="font-medium text-slate-900">{L.emptyTitle}</p>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">{L.emptyBody}</p>
            </div>
            <Link href="/outbound/payment-links/new">
              <Button className="gap-2">
                <Plus className="h-4 w-4" />
                {L.newLink}
              </Button>
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2.5 text-start font-medium">{L.columns.title}</th>
                <th className="px-4 py-2.5 text-start font-medium">{L.columns.customer}</th>
                <th className="px-4 py-2.5 text-end font-medium">{L.columns.amount}</th>
                <th className="px-4 py-2.5 text-start font-medium">{L.columns.status}</th>
                <th className="px-4 py-2.5 text-start font-medium">{L.columns.created}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {links.map((link) => (
                <tr key={link.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <Link href={`/outbound/payment-links/${link.id}`} className="flex items-center gap-2 font-medium text-slate-900 hover:text-indigo-700">
                      {link.kind === "reusable" ? (
                        <InfinityIcon className="h-4 w-4 shrink-0 text-indigo-500" aria-label={L.kind.reusable} />
                      ) : (
                        <Repeat1 className="h-4 w-4 shrink-0 text-slate-400" aria-label={L.kind.one_time} />
                      )}
                      {link.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {link.kind === "reusable" ? (
                      <span className="text-slate-400">{L.kind.reusable}</span>
                    ) : (
                      link.customerName ?? "—"
                    )}
                  </td>
                  <td className="px-4 py-3 text-end font-medium text-slate-900" dir="ltr">
                    {money(link.amount, link.currency)}
                    {link.maxInstallments > 1 && (
                      <span className="ms-1 text-xs font-normal text-slate-500">≤{link.maxInstallments}×</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <PageStatusPill status={link.status} label={L.status[link.status]} />
                      {link.kind === "reusable" && link.paidCount > 0 && (
                        <span className="text-xs text-slate-600">
                          {link.paidCount === 1
                            ? L.paidCountOne
                            : format(L.paidCountMany, { n: link.paidCount })}
                        </span>
                      )}
                      {link.documentProblems > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800 ring-1 ring-inset ring-red-200">
                          <AlertTriangle className="h-3 w-3" />
                          {link.documentProblems === 1
                            ? L.documentProblemsOne
                            : format(L.documentProblemsMany, { n: link.documentProblems })}
                        </span>
                      )}
                      {link.needsAttention > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800 ring-1 ring-inset ring-red-200">
                          <AlertTriangle className="h-3 w-3" />
                          {L.needsAttention}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-500">{date(link.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
