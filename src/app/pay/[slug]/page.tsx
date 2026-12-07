import { CheckCircle2, Clock, CreditCard, XCircle } from "lucide-react";
import { dictionaries, type Dictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import { loadPublicPage, splitVatInclusive } from "@/lib/payments/pages";
import { PayForm } from "./pay-form";
import { LegalLine } from "./legal-line";

export const metadata = {
  title: "Payment",
  robots: { index: false, follow: false },
  // The slug is in the URL, and behind it are an amount and often a
  // customer's name. Nothing here links out, but a referrer is still the one
  // place it could leak from.
  referrer: "no-referrer" as const,
};

// Always render fresh: a link that was paid a second ago must say so now.
export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ cancelled?: string }>;
}

function money(amount: string, currency: string, locale: "he" | "en"): string {
  return new Intl.NumberFormat(locale === "he" ? "he-IL" : "en-IL", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format(Number(amount));
}

/**
 * The page the client opens.
 *
 * One viewport, no app chrome, no navigation: the client came here to do one
 * thing. The language comes from the link — the seller chose it, and the
 * client has no account whose preference could override it.
 *
 * Every non-payable state is a designed page that tells the client what to
 * do next, never a bare 404: "already paid" in particular has to be calm and
 * final, because a client who sees an error on a link they already paid will
 * pay again.
 */
export default async function PayPage({ params, searchParams }: PageProps) {

  const { slug } = await params;
  const { cancelled } = await searchParams;
  const page = await loadPublicPage(slug);

  // An unknown slug renders in Hebrew: there is no page to take a language
  // from, and the clients this serves are overwhelmingly Israeli.
  const locale = page?.locale ?? "he";
  const t = dictionaries[locale].payPage;
  const dir = locale === "he" ? "rtl" : "ltr";

  if (!page) {
    return (
      <StatusPage
        dir={dir}
        locale={locale}
        t={t}
        icon={<XCircle className="h-8 w-8 text-slate-400" />}
        title={t.notFoundTitle}
        body={t.notFoundBody}
      />
    );
  }
  if (page.status === "paid") {
    return (
      <StatusPage
        dir={dir}
        locale={locale}
        t={t}
        icon={<CheckCircle2 className="h-8 w-8 text-green-600" />}
        title={t.paidTitle}
        body={t.paidBody}
        seller={page.sellerName}
      />
    );
  }
  if (page.status === "expired") {
    return (
      <StatusPage
        dir={dir}
        locale={locale}
        t={t}
        icon={<Clock className="h-8 w-8 text-slate-400" />}
        title={t.expiredTitle}
        body={t.expiredBody}
        seller={page.sellerName}
      />
    );
  }
  if (page.status !== "active") {
    return (
      <StatusPage
        dir={dir}
        locale={locale}
        t={t}
        icon={<XCircle className="h-8 w-8 text-slate-400" />}
        title={t.inactiveTitle}
        body={t.inactiveBody}
        seller={page.sellerName}
      />
    );
  }
  if (!page.connectionUsable) {
    return (
      <StatusPage
        dir={dir}
        locale={locale}
        t={t}
        icon={<Clock className="h-8 w-8 text-amber-500" />}
        title={t.unavailableTitle}
        body={t.unavailableBody}
        seller={page.sellerName}
      />
    );
  }

  const vatRate = Number(page.vatRate);
  const split = splitVatInclusive(page.amount, page.vatRate);

  return (
    <main dir={dir} className="min-h-screen bg-slate-50 px-4 pb-28 pt-8 sm:pt-14">
      <div className="mx-auto w-full max-w-md space-y-6">
        {/* A sandbox link charges nothing. Saying so on the page itself means
            a test link sent to a real client by mistake cannot pass for a
            payment — on either side. */}
        {page.sandbox && (
          <p
            role="status"
            className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-center text-sm font-medium text-amber-900"
          >
            {t.sandboxBanner}
          </p>
        )}

        {/* Seller wordmark. A logo needs a public file endpoint, which this
            page deliberately does not open; the legal name is what the
            client recognises anyway. */}
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-lg font-semibold text-white">
            {page.sellerName.trim().charAt(0)}
          </span>
          <p className="text-sm font-medium text-slate-700">{page.sellerName}</p>
        </div>

        <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="space-y-1.5">
            <h1 className="text-xl font-semibold text-slate-900">{page.title}</h1>
            {page.description && (
              <p className="text-sm text-slate-600">{page.description}</p>
            )}
            {page.customerName && (
              <p className="text-sm text-slate-500">
                {format(t.forCustomer, { name: page.customerName })}
              </p>
            )}
          </div>

          <div className="space-y-1 border-y border-slate-100 py-5 text-center">
            <p
              className="text-4xl font-semibold tracking-tight text-slate-900"
              dir="ltr"
            >
              {money(split.gross, page.currency, locale)}
            </p>
            <p className="text-sm text-slate-500">
              {vatRate > 0
                ? format(t.includesVat, {
                    vat: money(split.vat, page.currency, locale),
                  })
                : t.noVat}
            </p>
            {page.maxInstallments > 1 && (
              <p className="flex items-center justify-center gap-1.5 pt-1 text-sm text-indigo-700">
                <CreditCard className="h-4 w-4" />
                {format(t.installmentsUpTo, {
                  n: String(page.maxInstallments),
                })}
              </p>
            )}
          </div>

          <PayForm
            slug={page.slug}
            payerPrefilled={page.payerPrefilled}
            t={t}
            cancelled={cancelled === "1"}
          />
        </div>

        <LegalLine locale={locale} t={t} />
      </div>
    </main>
  );
}

function StatusPage({
  dir,
  icon,
  title,
  body,
  seller,
  locale,
  t,
}: {
  dir: "rtl" | "ltr";
  icon: React.ReactNode;
  title: string;
  body: string;
  seller?: string;
  locale: "he" | "en";
  t: Dictionary["payPage"];
}) {
  return (
    <main dir={dir} className="min-h-screen bg-slate-50 px-4 pb-28 pt-14">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="flex justify-center">{icon}</div>
          {seller && <p className="text-sm font-medium text-slate-500">{seller}</p>}
          <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
          <p className="text-sm text-slate-600">{body}</p>
        </div>
        <LegalLine locale={locale} t={t} />
      </div>
    </main>
  );
}
