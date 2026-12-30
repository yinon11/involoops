import type { Metadata } from "next";
import Link from "next/link";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { MarketingHeader } from "@/components/shared/marketing-header";
import { landingCopy } from "@/app/[locale]/_landing/copy";
import { buildMetadata, getSiteUrl, localePath } from "@/lib/seo/metadata";
import { answerText, readFaq } from "@/lib/faq";
import { FaqList } from "./faq-list";

/**
 * The full FAQ in the visitor's language. The home page shows a short
 * selection; this page shows every question, from docs/user-guide/09-help
 * (English) and docs/faq/he.md (Hebrew). See src/lib/faq.ts.
 */
const copy = {
  en: {
    metaTitle: "Questions and answers",
    metaDescription:
      "Answers to the questions people ask about InvoLoops: cost and limits, issuing invoices and receipts, the Tax Authority connection, expenses, team access and the API.",
    eyebrow: "Help",
    search: "Search the questions",
    noMatches: "No question matches. Try other words, or write to support@involoops.com.",
    count: "{count} matching questions",
    topics: "Topics",
    guideTitle: "Looking for a specific screen?",
    guideBody: "The user guide explains every screen and button of the app.",
    guideLink: "Open the screen-by-screen guide",
    contactTitle: "Didn't find your answer?",
    contactBody: "Write to us and we will answer by email.",
    contactLink: "Contact us",
  },
  he: {
    metaTitle: "שאלות ותשובות",
    metaDescription:
      "תשובות לשאלות שאנשים שואלים על InvoLoops: עלויות ומגבלות, הפקת חשבוניות וקבלות, החיבור לרשות המסים, הוצאות, גישה לצוות ו־API.",
    eyebrow: "עזרה",
    search: "חיפוש בשאלות",
    noMatches: "לא נמצאה שאלה מתאימה. נסו מילים אחרות, או כתבו ל־support@involoops.com.",
    count: "{count} שאלות מתאימות",
    topics: "נושאים",
    guideTitle: "מחפשים מסך מסוים?",
    guideBody: "המדריך (באנגלית) מסביר כל מסך וכל כפתור באפליקציה.",
    guideLink: "למדריך מסך אחר מסך",
    contactTitle: "לא מצאתם תשובה?",
    contactBody: "כתבו לנו ונענה במייל.",
    contactLink: "צור קשר",
  },
} as const;

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({
    path: "/faq",
    copy: {
      en: { title: copy.en.metaTitle, description: copy.en.metaDescription },
      he: { title: copy.he.metaTitle, description: copy.he.metaDescription },
    },
  });
}

export const revalidate = 3600;

const linkClass = "font-medium text-primary underline underline-offset-2 hover:text-primary/80";

const components: Components = {
  a: ({ href, children }) =>
    href?.startsWith("/") ? (
      <Link href={href} className={linkClass}>
        {children}
      </Link>
    ) : (
      <a href={href} className={linkClass} rel="noreferrer">
        {children}
      </a>
    ),
  p: ({ children }) => <p className="mt-2 first:mt-0">{children}</p>,
  ul: ({ children }) => <ul className="mt-2 list-disc space-y-1 ps-5">{children}</ul>,
  ol: ({ children }) => <ol className="mt-2 list-decimal space-y-1 ps-5">{children}</ol>,
  strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
  code: ({ children }) => (
    <code className="rounded bg-secondary px-1 py-0.5 text-[0.9em]" dir="ltr">
      {children}
    </code>
  ),
};

export default async function FaqPage() {
  const [dict, locale] = await Promise.all([getDictionary(), getLocale()]);
  const t = copy[locale];
  const faq = readFaq(locale);
  const siteUrl = getSiteUrl();
  const pageUrl = `${siteUrl}/${locale}/faq`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": `${pageUrl}#faq`,
    url: pageUrl,
    inLanguage: locale === "he" ? "he-IL" : "en",
    mainEntity: faq.topics.flatMap((topic) =>
      topic.questions.map((q) => ({
        "@type": "Question",
        name: q.question,
        acceptedAnswer: { "@type": "Answer", text: answerText(q.answer) },
      })),
    ),
  };
  const safeJson = JSON.stringify(jsonLd)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");

  const topics = faq.topics.map((topic) => ({
    id: topic.id,
    title: topic.title,
    questions: topic.questions.map((q) => ({
      id: q.id,
      question: q.question,
      text: answerText(q.answer),
      answer: (
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
          {q.answer}
        </ReactMarkdown>
      ),
    })),
  }));

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-primary/5">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJson }} />
      <MarketingHeader
        locale={locale}
        appName={dict.common.appName}
        navLabel={dict.common.mainNavLabel}
        nav={landingCopy[locale].nav}
      />

      <main className="mx-auto max-w-3xl px-4 pb-16 pt-6 sm:px-6 sm:pb-24 sm:pt-10">
        <p className="text-sm font-semibold text-primary">{t.eyebrow}</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
          {faq.title}
        </h1>
        {faq.lede ? (
          <p className="mt-4 text-base leading-relaxed text-muted-foreground sm:text-lg">{faq.lede}</p>
        ) : null}

        <nav aria-label={t.topics} className="mt-6 flex flex-wrap gap-2">
          {faq.topics.map((topic) => (
            <a
              key={topic.id}
              href={`#${topic.id}`}
              className="rounded-full border border-border bg-card px-3 py-1 text-sm text-foreground hover:border-primary hover:text-primary"
            >
              {topic.title}
            </a>
          ))}
        </nav>

        <div className="mt-8">
          <FaqList
            topics={topics}
            labels={{ search: t.search, noMatches: t.noMatches, count: t.count }}
          />
        </div>

        <div className="mt-12 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-5">
            <h2 className="text-base font-semibold text-foreground">{t.guideTitle}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t.guideBody}</p>
            <Link href="/developers/guide" className={`mt-3 inline-block text-sm ${linkClass}`}>
              {t.guideLink}
            </Link>
          </div>
          <div className="rounded-2xl border border-border bg-card p-5">
            <h2 className="text-base font-semibold text-foreground">{t.contactTitle}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t.contactBody}</p>
            <Link href={localePath("/contact", locale)} className={`mt-3 inline-block text-sm ${linkClass}`}>
              {t.contactLink}
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
