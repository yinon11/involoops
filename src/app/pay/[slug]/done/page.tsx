import { notFound } from "next/navigation";
import { CheckCircle2, Clock } from "lucide-react";
import { dictionaries } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import { canPromiseInvoiceForPage } from "@/lib/payments/readiness";
import { loadPublicPage } from "@/lib/payments/pages";
import { loadAttemptForDonePage } from "@/lib/payments/checkout";
import { LegalLine } from "../legal-line";

export const metadata = {
  title: "Payment received",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ a?: string }>;
}

/**
 * Where the provider sends the client after paying.
 *
 * The client lands here **before** the server-to-server callback has
 * necessarily arrived — the redirect and the callback race. So this page
 * never blocks on settlement and never promises a document number it does not
 * have. If the attempt is already confirmed it says so; if not, it says the
 * payment was received and is being confirmed, and — the one sentence that
 * matters most — that there is no need to pay again.
 *
 * Reaching this URL proves nothing: anyone can type it. Nothing here changes
 * state; it only reads.
 */
export default async function PayDonePage({ params, searchParams }: PageProps) {

  const { slug } = await params;
  const { a } = await searchParams;
  const page = await loadPublicPage(slug);
  if (!page) notFound();

  const t = dictionaries[page.locale].payPage;
  const dir = page.locale === "he" ? "rtl" : "ltr";
  const attempt = a ? await loadAttemptForDonePage(slug, a) : null;
  const confirmed = attempt?.status === "paid";
  // Promise an emailed invoice only when one is really coming: already
  // issued, or nothing stands in the way of issuing it. A client told "it is
  // on its way" who then receives nothing assumes the payment failed.
  const invoiceComing =
    confirmed &&
    Boolean(attempt?.payerEmailMasked) &&
    (attempt?.documentState === "issued" || (await canPromiseInvoiceForPage(slug)));

  const amount = new Intl.NumberFormat(
    page.locale === "he" ? "he-IL" : "en-IL",
    { style: "currency", currency: page.currency, minimumFractionDigits: 2 },
  ).format(Number(attempt?.paidAmount ?? page.amount));

  return (
    <main dir={dir} className="min-h-screen bg-slate-50 px-4 pb-28 pt-14">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="flex justify-center">
            {confirmed ? (
              <CheckCircle2 className="h-10 w-10 text-green-600" />
            ) : (
              <Clock className="h-10 w-10 text-indigo-500" />
            )}
          </div>
          <p className="text-sm font-medium text-slate-500">{page.sellerName}</p>
          <h1 className="text-xl font-semibold text-slate-900">{t.doneTitle}</h1>

          {confirmed ? (
            <p className="text-sm text-slate-700">
              {format(t.doneBody, { amount })}
            </p>
          ) : (
            <p className="text-sm text-slate-700">{t.doneUnconfirmed}</p>
          )}

          {/* Otherwise say the true thing: the business will send it. */}
          {confirmed && attempt?.documentState !== "skipped" && (
            <p className="text-sm text-slate-600">
              {invoiceComing && attempt?.payerEmailMasked ? (
                <InvoiceSoon
                  template={t.invoiceSoon}
                  email={attempt.payerEmailMasked}
                />
              ) : (
                t.invoiceNoEmail
              )}
            </p>
          )}

          {page.thankYouNote && (
            <p className="border-t border-slate-100 pt-4 text-sm text-slate-600">
              {page.thankYouNote}
            </p>
          )}
        </div>
        <LegalLine locale={page.locale} t={t} />
      </div>
    </main>
  );
}

/**
 * The address sits mid-sentence in both languages, and must render
 * left-to-right inside a right-to-left sentence or it reads backwards. So the
 * template is split around its placeholder rather than formatted as a string.
 */
function InvoiceSoon({ template, email }: { template: string; email: string }) {
  const [before, after = ""] = template.split("{email}");
  return (
    <span>
      {before}
      <bdi dir="ltr" className="font-medium">
        {email}
      </bdi>
      {after}
    </span>
  );
}
