import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, Check, X } from "lucide-react";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { localeConfig } from "@/lib/i18n";
import { MarketingHeader } from "@/components/shared/marketing-header";
import { buildMetadata, getSiteUrl, localePath } from "@/lib/seo/metadata";
import { landingCopy } from "../_landing/copy";
import {
  buildCompareRows,
  COMPETITORS,
  formatCheckedOn,
  freeInvoiceCopy,
  type Cell,
  type FreeInvoiceCopy,
} from "./copy";

const PATH = "/free-invoice";

// 1h ISR, same as /learn — the copy is static but competitor prices get
// edited in `copy.ts` from time to time, and this ships those edits without
// waiting for a full rebuild.
export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({
    path: PATH,
    copy: {
      en: freeInvoiceCopy.en.meta,
      he: freeInvoiceCopy.he.meta,
    },
  });
}

/**
 * Page-level JSON-LD.
 *
 * The `SoftwareApplication` node reuses the home page's `#studio` @id so the
 * two pages describe one entity rather than two competing ones; name and
 * offer are repeated identically on purpose. `FAQPage` and `HowTo` are what
 * assistants and rich results actually quote, so the text in them is the
 * same text the page renders — never a second, prettier version.
 */
function buildJsonLd(t: FreeInvoiceCopy, locale: "en" | "he") {
  const siteUrl = getSiteUrl();
  const url = `${siteUrl}/${locale}${PATH}`;
  const org = { "@id": `${siteUrl}/#organization` };

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${url}#webpage`,
        url,
        name: t.meta.title,
        description: t.meta.description,
        inLanguage: localeConfig[locale].tag,
        isPartOf: { "@id": `${siteUrl}/#website` },
        about: { "@id": `${siteUrl}/#studio` },
        primaryImageOfPage: {
          "@type": "ImageObject",
          url: `${siteUrl}/${locale}/opengraph-image`,
        },
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumbs`,
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "InvoLoops",
            item: `${siteUrl}/${locale}`,
          },
          { "@type": "ListItem", position: 2, name: t.breadcrumb, item: url },
        ],
      },
      {
        "@type": "SoftwareApplication",
        "@id": `${siteUrl}/#studio`,
        name: "InvoLoops Studio",
        description: landingCopy[locale].meta.appStudio,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        url: `${siteUrl}/${locale}#studio`,
        inLanguage: ["he", "en"],
        isAccessibleForFree: true,
        license: "https://www.gnu.org/licenses/agpl-3.0.html",
        publisher: org,
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "ILS",
        },
      },
      {
        "@type": "HowTo",
        "@id": `${url}#howto`,
        name: t.steps.title,
        inLanguage: localeConfig[locale].tag,
        totalTime: "PT5M",
        estimatedCost: { "@type": "MonetaryAmount", currency: "ILS", value: "0" },
        step: t.steps.items.map((item, idx) => ({
          "@type": "HowToStep",
          position: idx + 1,
          name: item.title,
          text: item.body,
          url: `${url}#steps`,
        })),
      },
      {
        "@type": "FAQPage",
        "@id": `${url}#faq`,
        inLanguage: localeConfig[locale].tag,
        mainEntity: t.faq.items.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      },
    ],
  };
}

const container = "mx-auto max-w-5xl px-4 sm:px-6 lg:px-10";

// `neutral` deliberately draws no icon: a minus sign in front of a price
// reads as a negative number, and these cells (a plain figure, an em dash)
// already say what they mean in words.
const TONE_ICON = {
  yes: Check,
  no: X,
  neutral: null,
} as const;

const TONE_CLASS = {
  yes: "text-teal-700",
  no: "text-muted-foreground",
  neutral: "text-muted-foreground",
} as const;

function CompareCell({ cell, highlight }: { cell: Cell; highlight: boolean }) {
  const Icon = TONE_ICON[cell.tone];
  return (
    <td
      className={`border-t border-border px-3 py-3 text-sm sm:px-4 ${TONE_CLASS[cell.tone]} ${
        highlight ? "bg-primary/5 font-semibold text-foreground" : ""
      }`}
    >
      <span className="inline-flex items-center gap-1.5">
        {Icon && (
          <Icon aria-hidden="true" className={`h-4 w-4 flex-shrink-0 ${TONE_CLASS[cell.tone]}`} />
        )}
        {cell.text}
      </span>
    </td>
  );
}

function SectionHeading({
  id,
  eyebrow,
  title,
  body,
}: {
  id: string;
  eyebrow?: string;
  title: string;
  body?: string;
}) {
  return (
    <div className="max-w-3xl">
      {eyebrow && (
        <p className="text-sm font-semibold uppercase tracking-wider text-primary">{eyebrow}</p>
      )}
      <h2 id={id} className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
        {title}
      </h2>
      {body && (
        <p className="mt-4 text-base leading-relaxed text-muted-foreground sm:text-lg">{body}</p>
      )}
    </div>
  );
}

export default async function FreeInvoicePage() {
  const [dict, locale] = await Promise.all([getDictionary(), getLocale()]);
  const t = freeInvoiceCopy[locale];
  const rows = buildCompareRows(locale);
  const home = localePath("/", locale);

  return (
    <div className="min-h-screen bg-background">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(buildJsonLd(t, locale))
            .replace(/</g, "\\u003c")
            .replace(/>/g, "\\u003e")
            .replace(/&/g, "\\u0026"),
        }}
      />

      <MarketingHeader
        locale={locale}
        appName={dict.common.appName}
        navLabel={dict.common.mainNavLabel}
        nav={landingCopy[locale].nav}
      />

      <main>
        {/* Hero ---------------------------------------------------------- */}
        <section aria-labelledby="hero-heading" className="border-b border-border bg-secondary/30">
          <div className={`${container} py-14 sm:py-20`}>
            <nav aria-label={t.breadcrumb} className="mb-6 text-sm text-muted-foreground">
              <Link href={home} className="hover:text-foreground hover:underline">
                {dict.common.appName}
              </Link>
              <span className="mx-2" aria-hidden="true">
                /
              </span>
              <span className="text-foreground">{t.breadcrumb}</span>
            </nav>

            <p className="text-sm font-semibold uppercase tracking-wider text-primary">
              {t.hero.eyebrow}
            </p>
            <h1
              id="hero-heading"
              className="mt-3 text-4xl font-bold tracking-tight text-foreground sm:text-5xl"
            >
              {t.hero.title}
              <span className="block text-primary">{t.hero.titleAccent}</span>
            </h1>
            <p className="mt-5 max-w-3xl text-lg leading-relaxed text-muted-foreground">
              {t.hero.subtitle}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/register"
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-base font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90"
              >
                {t.hero.primaryCta}
                <ArrowRight aria-hidden="true" className="h-4 w-4 rtl:rotate-180" />
              </Link>
              <a
                href="#compare"
                className="inline-flex items-center rounded-xl border border-border bg-background px-6 py-3 text-base font-semibold text-foreground transition hover:bg-secondary"
              >
                {t.hero.secondaryCta}
              </a>
            </div>

            <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
              {t.hero.micro.map((item) => (
                <li key={item} className="inline-flex items-center gap-1.5">
                  <Check aria-hidden="true" className="h-4 w-4 text-teal-600" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Short answer — the block assistants and snippets lift verbatim,
            so it stays self-contained: no "as mentioned above". ------------ */}
        <section aria-labelledby="answer-heading" className={`${container} py-14 sm:py-20`}>
          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
            <h2
              id="answer-heading"
              className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl"
            >
              {t.answer.title}
            </h2>
            <p className="mt-4 text-base leading-relaxed text-foreground sm:text-lg">
              {t.answer.body}
            </p>
            <ul className="mt-6 space-y-3">
              {t.answer.bullets.map((bullet) => (
                <li key={bullet} className="flex gap-3 text-base leading-relaxed text-muted-foreground">
                  <Check aria-hidden="true" className="mt-1 h-4 w-4 flex-shrink-0 text-teal-600" />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Comparison ---------------------------------------------------- */}
        <section
          aria-labelledby="compare"
          className="border-y border-border bg-secondary/30 py-14 sm:py-20"
        >
          <div className={container}>
            <SectionHeading
              id="compare"
              eyebrow={t.compare.eyebrow}
              title={t.compare.title}
              body={t.compare.body}
            />

            <div className="mt-8 overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
              <table className="w-full min-w-[34rem] border-collapse text-start">
                <caption className="sr-only">{t.compare.title}</caption>
                <thead>
                  <tr className="bg-secondary/60">
                    <th scope="col" className="px-3 py-3 text-start text-sm font-semibold sm:px-4">
                      {t.compare.feature}
                    </th>
                    <th scope="col" className="px-3 py-3 text-start text-sm font-bold text-primary sm:px-4">
                      {t.compare.us}
                    </th>
                    {COMPETITORS.map((competitor) => (
                      <th
                        key={competitor.name}
                        scope="col"
                        className="px-3 py-3 text-start text-sm font-semibold sm:px-4"
                      >
                        {locale === "he" ? competitor.nameHe : competitor.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.feature}>
                      <th
                        scope="row"
                        className="border-t border-border px-3 py-3 text-start text-sm font-medium text-foreground sm:px-4"
                      >
                        {row.feature}
                      </th>
                      {row.cells.map((cell, idx) => (
                        <CompareCell key={idx} cell={cell} highlight={idx === 0} />
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Sourcing block. A comparison page that names a competitor's
                price has to say where the number came from and when, or it
                is just a claim — and a stale claim is worse than none. */}
            <div className="mt-5 space-y-2 text-sm leading-relaxed text-muted-foreground">
              <p>{t.compare.vatNote}</p>
              <p>{t.compare.legend}</p>
              <p>
                {t.compare.sourcesLead}{" "}
                {COMPETITORS.map((competitor, idx) => (
                  <span key={competitor.name}>
                    {idx > 0 && " · "}
                    <time dateTime={competitor.checkedOn}>
                      {formatCheckedOn(competitor.checkedOn, locale)}
                    </time>
                    {" — "}
                    <a
                      href={competitor.url}
                      rel="nofollow noopener noreferrer"
                      target="_blank"
                      className="underline hover:text-foreground"
                    >
                      {locale === "he" ? competitor.nameHe : competitor.name} {t.compare.sourceLink}
                    </a>
                  </span>
                ))}
              </p>
              <p className="text-xs">{t.compare.disclaimer}</p>
            </div>
          </div>
        </section>

        {/* Business structures -------------------------------------------
            One card per way an Israeli business can be registered. The
            "issues" line is the differentiator between them — which
            documents the law has them hand a customer — so it reads as a
            label above the prose rather than being buried in it. */}
        <section aria-labelledby="business-types" className={`${container} py-14 sm:py-20`}>
          <SectionHeading
            id="business-types"
            eyebrow={t.types.eyebrow}
            title={t.types.title}
            body={t.types.body}
          />
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {t.types.items.map((item) => (
              <div
                key={item.tag}
                className="flex flex-col rounded-2xl border border-border bg-card p-5"
              >
                <h3 className="text-base font-semibold text-foreground">{item.tag}</h3>
                <p className="mt-3 text-xs font-medium uppercase tracking-wider text-primary">
                  {locale === "he" ? "מפיק" : "Issues"}
                </p>
                <p className="mt-1 text-sm font-medium text-foreground">{item.issues}</p>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{item.body}</p>
              </div>
            ))}
          </div>
          <p className="mt-5 text-sm text-muted-foreground">{t.types.note}</p>
        </section>

        {/* Steps --------------------------------------------------------- */}
        <section
          aria-labelledby="steps"
          className="border-y border-border bg-secondary/30 py-14 sm:py-20"
        >
          <div className={container}>
            <SectionHeading id="steps" eyebrow={t.steps.eyebrow} title={t.steps.title} />
            <ol className="mt-8 grid gap-4 sm:grid-cols-3">
              {t.steps.items.map((item, idx) => (
                <li key={item.title} className="rounded-2xl border border-border bg-card p-5">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                    {idx + 1}
                  </span>
                  <h3 className="mt-3 text-base font-semibold text-foreground">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Differentiators ----------------------------------------------- */}
        <section aria-labelledby="unique" className={`${container} py-14 sm:py-20`}>
          <SectionHeading id="unique" eyebrow={t.unique.eyebrow} title={t.unique.title} />
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {t.unique.items.map((item) => (
              <div key={item.title} className="rounded-2xl border border-border bg-card p-5">
                <h3 className="text-base font-semibold text-foreground">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.body}</p>
              </div>
            ))}
          </div>

          <div className="mt-10 rounded-2xl border border-border bg-card p-6 sm:p-8">
            <h2 className="text-xl font-semibold tracking-tight text-foreground">{t.free.title}</h2>
            <p className="mt-3 text-base leading-relaxed text-muted-foreground">{t.free.body}</p>
          </div>
        </section>

        {/* FAQ ----------------------------------------------------------- */}
        <section
          aria-labelledby="faq"
          className="border-y border-border bg-secondary/30 py-14 sm:py-20"
        >
          <div className={container}>
            <SectionHeading id="faq" title={t.faq.title} />
            <dl className="mt-8 space-y-4">
              {t.faq.items.map((item) => (
                <div key={item.q} className="rounded-2xl border border-border bg-card p-5 sm:p-6">
                  <dt className="text-base font-semibold text-foreground">{item.q}</dt>
                  <dd className="mt-2 text-base leading-relaxed text-muted-foreground">{item.a}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Final CTA ----------------------------------------------------- */}
        <section aria-labelledby="final-cta" className={`${container} py-16 sm:py-24`}>
          <div className="rounded-3xl border border-border bg-card p-8 text-center shadow-sm sm:p-12">
            <h2
              id="final-cta"
              className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl"
            >
              {t.cta.title}
            </h2>
            <p className="mt-3 text-base text-muted-foreground sm:text-lg">{t.cta.sub}</p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <Link
                href="/register"
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-base font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90"
              >
                {t.cta.primary}
                <ArrowRight aria-hidden="true" className="h-4 w-4 rtl:rotate-180" />
              </Link>
              <Link
                href={localePath("/contact", locale)}
                className="inline-flex items-center rounded-xl border border-border bg-background px-6 py-3 text-base font-semibold text-foreground transition hover:bg-secondary"
              >
                {t.cta.secondary}
              </Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
