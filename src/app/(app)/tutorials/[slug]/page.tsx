import Link from "next/link";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import {
  allScreenGuideSlugs,
  getScreenGuide,
  LEGACY_TUTORIAL_SLUGS,
} from "@/lib/screen-guides";
import { ScreenGuideBody } from "@/components/shared/screen-guides";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const guide = getScreenGuide(slug, await getLocale());
  return { title: guide?.title ?? "Tutorial" };
}

export function generateStaticParams() {
  return allScreenGuideSlugs().map((slug) => ({ slug }));
}

export default async function TutorialDetailPage({ params }: Props) {
  const { slug } = await params;
  const legacy = LEGACY_TUTORIAL_SLUGS[slug];
  if (legacy) permanentRedirect(`/tutorials/${legacy}`);

  const [dict, locale] = await Promise.all([getDictionary(), getLocale()]);
  const guide = getScreenGuide(slug, locale);
  if (!guide) notFound();

  return (
    <article className="mx-auto max-w-3xl">
      <nav className="mb-6 text-sm">
        <Link href="/tutorials" className="text-muted-foreground hover:text-foreground">
          <span aria-hidden="true" className="inline-block rtl:rotate-180">
            ←
          </span>{" "}
          {dict.tutorials.backToList}
        </Link>
      </nav>

      <header className="mb-6 border-b pb-6">
        <h1 className="text-3xl font-semibold tracking-tight">{guide.title}</h1>
        <p className="mt-3 text-base leading-relaxed text-muted-foreground">{guide.lede}</p>
        {guide.route && guide.route !== "/tutorials" && (
          <Link
            href={guide.route}
            className="mt-4 inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            {locale === "he" ? "פתיחת המסך" : "Open this screen"}
          </Link>
        )}
      </header>

      <ScreenGuideBody markdown={guide.markdown} />

      <footer className="mt-10 border-t pt-6 text-sm text-muted-foreground">
        {locale === "he" ? "לא מצאתם תשובה? " : "Didn't find the answer? "}
        <Link href="/faq" className="font-medium text-primary underline">
          {locale === "he" ? "שאלות ותשובות" : "Questions and answers"}
        </Link>
        {locale === "he" ? " או " : " or "}
        <Link href="/contact" className="font-medium text-primary underline">
          {locale === "he" ? "כתבו לנו" : "write to us"}
        </Link>
        .
      </footer>
    </article>
  );
}
