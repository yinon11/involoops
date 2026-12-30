import Link from "next/link";
import Image from "next/image";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { localeConfig } from "@/lib/i18n";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import {
  allScreenGuideSlugs,
  getScreenGuide,
  LEGACY_TUTORIAL_SLUGS,
} from "@/lib/screen-guides";
import { ScreenGuideBody } from "@/components/shared/screen-guides";
import { buildMetadata, getSiteUrl, localePath } from "@/lib/seo/metadata";

interface Props {
  params: Promise<{ slug: string }>;
}

// 1h ISR — guides change rarely; this lets edits ship without forcing a
// full deploy/rebuild while still serving from cache.
export const revalidate = 3600;

export async function generateStaticParams() {
  return allScreenGuideSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const en = getScreenGuide(slug, "en");
  const he = getScreenGuide(slug, "he");
  if (!en || !he) return { title: "Tutorial" };

  return buildMetadata({
    path: `/learn/${slug}`,
    copy: {
      en: { title: `${en.title} — InvoLoops`, description: en.lede },
      he: { title: `${he.title} — InvoLoops`, description: he.lede },
    },
  });
}

export default async function LearnTutorialPage({ params }: Props) {
  const { slug } = await params;
  const [dict, locale] = await Promise.all([getDictionary(), getLocale()]);
  const legacy = LEGACY_TUTORIAL_SLUGS[slug];
  if (legacy) permanentRedirect(localePath(`/learn/${legacy}`, locale));

  const guide = getScreenGuide(slug, locale);
  if (!guide) notFound();

  const t = dict.tutorials;
  const siteUrl = getSiteUrl();
  const cfg = localeConfig[locale];

  const articleJsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: guide.title,
    description: guide.lede,
    inLanguage: locale,
    author: { "@type": "Organization", name: "InvoLoops" },
    publisher: {
      "@type": "Organization",
      name: "InvoLoops",
      url: siteUrl,
      logo: {
        "@type": "ImageObject",
        url: `${siteUrl}/opengraph-image`,
      },
    },
    mainEntityOfPage: `${siteUrl}/${locale}/learn/${slug}`,
    articleBody: guide.markdown,
  };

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
      {
        "@type": "ListItem",
        position: 3,
        name: guide.title,
        item: `${siteUrl}/${locale}/learn/${slug}`,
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
        dangerouslySetInnerHTML={{ __html: safeJson(articleJsonLd) }}
      />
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
            href={localePath("/learn", locale)}
            className="whitespace-nowrap rounded-lg px-2 py-2 text-sm font-medium text-foreground/80 transition hover:bg-secondary hover:text-foreground sm:px-4"
          >
            {dict.home.nav.tutorials}
          </Link>
          <Link
            href="/register"
            className="whitespace-nowrap rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90 sm:px-5"
          >
            {locale === "he" ? "הצטרפו בחינם" : "Join free"}
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-3xl px-4 pb-16 pt-4 sm:px-6 sm:pb-24 lg:px-10" dir={cfg.dir}>
        <nav className="mb-6 text-sm">
          <Link
            href={localePath("/learn", locale)}
            className="text-muted-foreground hover:text-foreground"
          >
            {locale === "he" ? "→" : "←"} {t.backToList}
          </Link>
        </nav>

        <article>
          <header className="mb-6 border-b border-border pb-6">
            <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              {guide.title}
            </h1>
            <p className="mt-4 text-base leading-relaxed text-muted-foreground">{guide.lede}</p>
          </header>

          <ScreenGuideBody markdown={guide.markdown} />

          <div className="mt-12 rounded-2xl border border-border bg-card p-5 sm:p-6">
            <p className="text-sm text-muted-foreground">
              {locale === "he" ? "לא מצאתם תשובה?" : "Didn't find the answer?"}
            </p>
            <Link
              href={localePath("/faq", locale)}
              className="mt-2 inline-flex items-center gap-1.5 text-base font-semibold text-primary hover:gap-2"
            >
              {locale === "he" ? "שאלות ותשובות" : "Questions and answers"}
              <span aria-hidden="true" className="rtl:rotate-180">
                →
              </span>
            </Link>
          </div>
        </article>
      </main>
    </div>
  );
}
