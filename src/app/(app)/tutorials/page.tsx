import Link from "next/link";
import type { Metadata } from "next";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { listScreenGuides } from "@/lib/screen-guides";
import { ScreenGuideCards } from "@/components/shared/screen-guides";

export const metadata: Metadata = {
  title: "Tutorials",
};

const COPY = {
  en: {
    subtitle:
      "Every screen of the app, explained: what each button and field does, the limits, and the common questions.",
    quick: [
      { href: "/faq", title: "Questions and answers", body: "Over a hundred common questions, with search." },
      {
        href: "/tutorials/ita-integration",
        title: "Tax Authority guide",
        body: "Connecting for allocation numbers, step by step.",
      },
      { href: "/contact", title: "Contact us", body: "No answer here? Write to us." },
    ],
  },
  he: {
    subtitle:
      "כל מסך באפליקציה, מוסבר: מה עושה כל כפתור וכל שדה, מה המגבלות, והשאלות הנפוצות.",
    quick: [
      { href: "/faq", title: "שאלות ותשובות", body: "יותר ממאה שאלות נפוצות, עם חיפוש." },
      {
        href: "/tutorials/ita-integration",
        title: "מדריך רשות המסים",
        body: "החיבור לקבלת מספרי הקצאה, צעד אחר צעד.",
      },
      { href: "/contact", title: "צור קשר", body: "לא מצאתם תשובה? כתבו לנו." },
    ],
  },
} as const;

export default async function TutorialsPage() {
  const [dict, locale] = await Promise.all([getDictionary(), getLocale()]);
  const copy = COPY[locale];
  const sections = listScreenGuides(locale);

  return (
    <div className="mx-auto max-w-4xl">
      <header className="mb-8">
        <h1 className="text-3xl font-semibold tracking-tight">{dict.tutorials.title}</h1>
        <p className="mt-2 text-muted-foreground">{copy.subtitle}</p>
      </header>

      <div className="mb-10 grid gap-3 sm:grid-cols-3">
        {copy.quick.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="rounded-lg border border-primary/30 bg-primary/5 p-4 transition hover:border-primary/60 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <h2 className="font-semibold text-primary">{item.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{item.body}</p>
          </Link>
        ))}
      </div>

      <ScreenGuideCards
        sections={sections}
        locale={locale}
        hrefFor={(slug) => `/tutorials/${slug}`}
      />
    </div>
  );
}
