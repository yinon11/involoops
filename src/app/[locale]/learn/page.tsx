import Link from "next/link";
import Image from "next/image";
import type { Metadata } from "next";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { localeConfig } from "@/lib/i18n";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { listScreenGuides } from "@/lib/screen-guides";
import { ScreenGuideCards } from "@/components/shared/screen-guides";
import { buildMetadata, getSiteUrl, localePath } from "@/lib/seo/metadata";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({
    path: "/learn",
    copy: {
      en: {
        title: "Learn — every screen of InvoLoops, explained",
        description:
          "Screen-by-screen guides to InvoLoops: issuing tax invoices and receipts, credit invoices, customers and items, uploading expenses, the Tax Authority connection, exports and settings.",
      },
      he: {
        title: "מרכז הלמידה — כל מסך ב־InvoLoops, מוסבר",
        description:
          "מדריך מסך אחר מסך ל־InvoLoops: הפקת חשבוניות מס וקבלות, חשבוניות זיכוי, לקוחות ופריטים, העלאת הוצאות, החיבור לרשות המסים, ייצואים והגדרות.",
      },
    },
  });
}

export const revalidate = 3600;

export default async function LearnIndexPage() {
  const [dict, locale] = await Promise.all([getDictionary(), getLocale()]);
  const t = dict.tutorials;
  const sections = listScreenGuides(locale);
  const siteUrl = getSiteUrl();
  const cfg = localeConfig[locale];

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${siteUrl}/${locale}` },
      {
        "@type": "ListItem",
        position: 2,
        name: locale === "he" ? "מרכז הלמידה" : "Learn",
        item: `${siteUrl}/${locale}/learn`,
      },
    ],
  };

  const safeJson = (obj: unknown) =>
    JSON.stringify(obj)
      .replace(/</g, "\\u003c")
      .replace(/>/g, "\\u003e")
      .replace(/&/g, "\\u0026");

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-primary/5">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJson(breadcrumbJsonLd) }}
      />

      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-5 sm:px-6 lg:px-10">
        <Link
          href={localePath("/", locale)}
          className="flex min-w-0 items-center gap-2"
          aria-label={dict.common.appName}
        >
          <Image
            src="/brand/involoops-mark-violet.svg"
            alt=""
            width={36}
            height={36}
            className="h-9 w-9 flex-shrink-0 sm:hidden"
            priority
          />
          <Image
            src="/brand/involoops-lockup-horizontal.svg"
            alt={dict.common.appName}
            width={520}
            height={130}
            className="hidden h-9 w-auto sm:block"
            priority
          />
        </Link>
        <nav
          aria-label={dict.common.mainNavLabel}
          className="flex flex-shrink-0 items-center gap-1 sm:gap-3"
        >
          <LanguageSwitcher variant="onLight" />
          <Link
            href="/register"
            className="whitespace-nowrap rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90 sm:px-5"
          >
            {locale === "he" ? "הצטרפו בחינם" : "Join free"}
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-4xl px-4 pb-16 pt-8 sm:px-6 sm:pb-24 sm:pt-12 lg:px-10">
        <div className="mb-10">
          <h1
            className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl"
            dir={cfg.dir}
            data-highlight="learn-title"
          >
            {t.title}
          </h1>
          <p className="mt-3 text-base leading-relaxed text-muted-foreground sm:text-lg">
            {locale === "he"
              ? "כל מסך באפליקציה, מוסבר: מה עושה כל כפתור וכל שדה, מה המגבלות, והשאלות הנפוצות."
              : "Every screen of the app, explained: what each button and field does, the limits, and the common questions."}
          </p>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            {locale === "he" ? "מחפשים תשובה מהירה? " : "Looking for a quick answer? "}
            <Link href={localePath("/faq", locale)} className="font-medium text-primary underline">
              {locale === "he" ? "שאלות ותשובות" : "Questions and answers"}
            </Link>
            {locale === "he" ? ". תיעוד ה־API נמצא ב־" : ". The API is documented on "}
            <Link href="/developers" className="font-medium text-primary underline">
              {locale === "he" ? "מסמכי המפתחים" : "the developer docs"}
            </Link>
            .
          </p>
        </div>

        <ScreenGuideCards
          sections={sections}
          locale={locale}
          hrefFor={(slug) => localePath(`/learn/${slug}`, locale)}
        />
      </main>
    </div>
  );
}
