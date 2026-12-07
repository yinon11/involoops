import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import QRCode from "qrcode";
import { AlertTriangle, ArrowLeft, Infinity as InfinityIcon, Repeat1 } from "lucide-react";
import { db } from "@/db";
import { customers, paymentProviderConnections } from "@/db/schema";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireGeneratorAccess } from "@/lib/features/require-generator-access";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { getBusinessEntityForUserOrNull } from "@/lib/rbac/current-business-entity";
import { getIssuanceReadiness } from "@/lib/payments/readiness";
import { IssuanceReadinessCard } from "@/components/settings/payments/issuance-readiness-card";
import { RetryDocumentButton } from "@/features/generator/components/payment-links/retry-document-button";
import {
  isPaymentDocumentReason,
  type PaymentDocumentReason,
} from "@/lib/outbound/payment-link-issuance";
import { publicOrigin } from "@/lib/payments/connection";
import {
  effectiveStatus,
  getOwnedPaymentPage,
  listAttemptsForPage,
} from "@/lib/payments/pages";
import { isPaymentMethodKind } from "@/lib/payments/registry";
import { israelDateString } from "@/lib/datetime/today";
import { ShareRow } from "@/features/generator/components/payment-links/share-row";
import { LinkStatusActions } from "@/features/generator/components/payment-links/link-status-actions";
import { PaymentLinkBuilder } from "@/features/generator/components/payment-links/payment-link-builder";
import {
  AttemptStatusPill,
  DocumentStatePill,
  PageStatusPill,
} from "@/features/generator/components/payment-links/status-badges";

export const metadata = {
  title: "Payment link",
  robots: { index: false, follow: false },
};

/**
 * One link: send it, watch it, edit it.
 *
 * Reading order is the order of use — the share row first, because the most
 * common reason to open a link is to send it again; then what happened on it;
 * then the editor, which is the least common reason to be here.
 */
export default async function PaymentLinkPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireGeneratorAccess();

  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const entity = await getBusinessEntityForUserOrNull(session.user.id);
  if (!entity) notFound();

  const page = await getOwnedPaymentPage(entity.id, id);
  if (!page || page.deletedAt) notFound();

  const [dict, locale, attempts, customerRows, [connection], readiness] = await Promise.all([
    getDictionary(),
    getLocale(),
    listAttemptsForPage(entity.id, page.id),
    db
      .select({
        id: customers.id,
        name: customers.name,
        phone: customers.phone,
        email: customers.email,
      })
      .from(customers)
      .where(eq(customers.userId, session.user.id))
      .orderBy(asc(customers.name)),
    db
      .select({
        environment: paymentProviderConnections.environment,
        enabledMethods: paymentProviderConnections.enabledMethods,
      })
      .from(paymentProviderConnections)
      .where(eq(paymentProviderConnections.id, page.connectionId))
      .limit(1),
    getIssuanceReadiness(session.user.id),
  ]);

  const L = dict.paymentLinks;
  // Typed against the code list: a reason without a translation does not
  // compile, so the seller never sees a raw code or an English stack message.
  const reasonText: Record<PaymentDocumentReason, string> = L.reasons;
  const reasonFor = (code: string | null, raw: string | null) =>
    isPaymentDocumentReason(code) ? reasonText[code] : raw;
  const status = effectiveStatus(page);
  const url = `${publicOrigin()}/pay/${page.slug}`;
  const qrDataUrl = await QRCode.toDataURL(url, {
    errorCorrectionLevel: "M",
    margin: 1,
    width: 384,
  });
  const paidLocked = page.kind === "one_time" && page.paidAttemptId !== null;

  const money = (amount: string | null, currency: string) =>
    amount === null
      ? "—"
      : new Intl.NumberFormat(locale === "he" ? "he-IL" : "en-IL", {
          style: "currency",
          currency,
          minimumFractionDigits: 2,
        }).format(Number(amount));
  const when = (d: Date) =>
    d.toLocaleString(locale === "he" ? "he-IL" : "en-GB", {
      dateStyle: "short",
      timeStyle: "short",
    });

  // A paid one-time link with money that needs a human is the state this page
  // most needs to make impossible to miss.
  const needsAttention = attempts.filter(
    (a) => a.status === "amount_mismatch" || a.status === "superseded",
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link
        href="/outbound/payment-links"
        className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        {L.detail.back}
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">
            {page.kind === "reusable" ? (
              <InfinityIcon className="h-3.5 w-3.5" />
            ) : (
              <Repeat1 className="h-3.5 w-3.5" />
            )}
            {L.kind[page.kind]}
            {connection?.environment === "sandbox" && (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">
                {dict.payments.env.sandbox}
              </span>
            )}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">{page.title}</h1>
          <div className="mt-2 flex items-center gap-2">
            <PageStatusPill status={status} label={L.status[status]} />
            <span className="text-sm font-medium text-slate-700" dir="ltr">
              {money(page.amount, page.currency)}
            </span>
          </div>
        </div>
        <LinkStatusActions pageId={page.id} status={status} />
      </header>

      {needsAttention.length > 0 && (
        <div className="space-y-1 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">
          {needsAttention.map((a) => (
            <p key={a.id} className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                <strong className="font-medium">{L.attempt[a.status]}:</strong> {a.documentError}
              </span>
            </p>
          ))}
        </div>
      )}

      {/* What would stop this link's payments from producing an invoice,
          with a link to fix each — shown only while something does. */}
      {page.autoIssueDocument && readiness.blocking && (
        <IssuanceReadinessCard readiness={readiness} dict={dict} />
      )}

      {/* Nothing to share on a link that can no longer take money. */}
      {status === "active" && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">{L.share.heading}</CardTitle>
          </CardHeader>
          <CardContent>
            <ShareRow url={url} title={page.title} sellerName={entity.legalName} qrDataUrl={qrDataUrl} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{L.detail.activity}</CardTitle>
        </CardHeader>
        <CardContent>
          {attempts.length === 0 ? (
            <p className="text-sm text-slate-500">{L.detail.activityEmpty}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-slate-500">
                  <tr className="border-b border-slate-200">
                    <th className="py-2 pe-3 text-start font-medium">{L.detail.date}</th>
                    <th className="py-2 pe-3 text-start font-medium">{L.detail.payer}</th>
                    <th className="py-2 pe-3 text-end font-medium">{L.detail.amount}</th>
                    <th className="py-2 pe-3 text-start font-medium">{L.detail.method}</th>
                    <th className="py-2 pe-3 text-start font-medium">{L.detail.status}</th>
                    <th className="py-2 text-start font-medium">{L.detail.document}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {attempts.map((a) => {
                    const method = a.methodKind
                      ? (dict.payments.methods as Record<string, string>)[a.methodKind] ?? a.methodKind
                      : "—";
                    return (
                      <tr key={a.id}>
                        <td className="py-2.5 pe-3 text-slate-600">{when(a.createdAt)}</td>
                        <td className="py-2.5 pe-3 text-slate-800">{a.payerName ?? "—"}</td>
                        <td className="py-2.5 pe-3 text-end font-medium" dir="ltr">
                          {money(a.paidAmount ?? a.expectedAmount, a.paidCurrency ?? a.expectedCurrency)}
                          {a.installments && a.installments > 1 ? (
                            <span className="ms-1 text-xs font-normal text-slate-500">{a.installments}×</span>
                          ) : null}
                        </td>
                        <td className="py-2.5 pe-3 text-slate-600">
                          {method}
                          {/* A real space and an isolated run: a margin on an
                              LTR span lands on its own left edge, away from the
                              Hebrew word, and the two ran together. */}
                          {a.cardSuffix && (
                            <>
                              {" "}
                              <bdi dir="ltr" className="text-slate-400">••{a.cardSuffix}</bdi>
                            </>
                          )}
                        </td>
                        <td className="py-2.5 pe-3">
                          <AttemptStatusPill status={a.status} label={L.attempt[a.status]} />
                        </td>
                        <td className="py-2.5">
                          {a.documentState === "issued" && a.outboundInvoiceId ? (
                            // The point of the whole flow: the payment, and
                            // next to it the document it caused.
                            <div>
                              <Link
                                href={`/outbound/${a.outboundInvoiceId}`}
                                className="font-medium text-indigo-700 hover:underline"
                              >
                                {/* Only the number runs left-to-right. Putting
                                    the whole label in LTR scrambles the Hebrew
                                    word around it. */}
                                <DocumentLabel template={L.detail.documentLink} number={a.documentNumber ?? ""} />
                              </Link>
                              {/* Issued, but delivery needs the seller (no
                                  email, a failed send, or queued on SHAAM). */}
                              {a.documentErrorCode && (
                                <p className="mt-0.5 max-w-xs text-xs text-amber-800">
                                  {reasonFor(a.documentErrorCode, a.documentError)}
                                </p>
                              )}
                            </div>
                          ) : a.status === "paid" || a.documentState === "blocked" ? (
                            <div>
                              <DocumentStatePill state={a.documentState} label={L.document[a.documentState]} />
                              {(a.documentState === "blocked" || a.documentState === "failed") && (
                                <>
                                  {(a.documentErrorCode || a.documentError) && (
                                    // dir="auto": a reason with no code falls
                                    // back to the operation's own (English)
                                    // message, which must not inherit RTL.
                                    <p dir="auto" className="mt-1 max-w-xs text-xs text-red-800">
                                      {reasonFor(a.documentErrorCode, a.documentError)}
                                    </p>
                                  )}
                                  {/* Superseded and mismatched payments are
                                      refunds, not invoices: no Retry. */}
                                  {a.status === "paid" && <RetryDocumentButton attemptId={a.id} />}
                                </>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{L.builder.editTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          <PaymentLinkBuilder
            mode="edit"
            pageId={page.id}
            paidLocked={paidLocked}
            customers={customerRows}
            availableMethods={(connection?.enabledMethods ?? []).filter(isPaymentMethodKind)}
            initial={{
              kind: page.kind,
              title: page.title,
              description: page.description ?? "",
              amount: page.amount,
              vatInclusive: Number(page.vatRate) > 0,
              maxInstallments: page.maxInstallments,
              customerId: page.customerId ?? "",
              autoIssueDocument: page.autoIssueDocument,
              enabledMethods: (page.enabledMethods ?? []).filter(isPaymentMethodKind),
              // Back from the stored instant to the "valid through" day the
              // seller picked: the instant is the start of the next Israel day.
              expiresOn: page.expiresAt
                ? israelDateString(new Date(page.expiresAt.getTime() - 1))
                : "",
              locale: page.locale === "en" ? "en" : "he",
              thankYouNote: page.thankYouNote ?? "",
              internalNote: page.internalNote ?? "",
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}

/** "חשבונית {number}" with the number isolated left-to-right. */
function DocumentLabel({ template, number }: { template: string; number: string }) {
  const [before, after = ""] = template.split("{number}");
  return (
    <>
      {before}
      <bdi dir="ltr">{number}</bdi>
      {after}
    </>
  );
}

