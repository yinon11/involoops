import Link from "next/link";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ScreenGuide, ScreenGuideGroup } from "@/lib/screen-guides";
import type { Locale } from "@/lib/i18n/config";

const components: Components = {
  a: ({ href, children }) =>
    href?.startsWith("/") ? (
      <Link href={href} className="font-medium text-primary underline underline-offset-2">
        {children}
      </Link>
    ) : (
      <a href={href} className="font-medium text-primary underline underline-offset-2" rel="noreferrer">
        {children}
      </a>
    ),
  h2: ({ children }) => (
    <h2 className="mt-8 text-xl font-semibold tracking-tight text-foreground">{children}</h2>
  ),
  h3: ({ children }) => <h3 className="mt-6 font-semibold text-foreground">{children}</h3>,
  p: ({ children }) => <p className="mt-3 leading-7 text-muted-foreground">{children}</p>,
  ul: ({ children }) => (
    <ul className="mt-3 list-disc space-y-1.5 ps-5 leading-7 text-muted-foreground">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="mt-3 list-decimal space-y-1.5 ps-5 leading-7 text-muted-foreground">{children}</ol>
  ),
  strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
  code: ({ children }) => (
    <code dir="ltr" className="rounded bg-muted px-1 py-0.5 text-[0.9em]">
      {children}
    </code>
  ),
};

/** A screen guide's body, rendered for reading. */
export function ScreenGuideBody({ markdown }: { markdown: string }) {
  return (
    <div>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {markdown}
      </ReactMarkdown>
    </div>
  );
}

/** Every screen guide as cards, under the sidebar's group titles. */
export function ScreenGuideCards({
  sections,
  locale,
  hrefFor,
}: {
  sections: { group: ScreenGuideGroup; guides: ScreenGuide[] }[];
  locale: Locale;
  hrefFor: (slug: string) => string;
}) {
  return (
    <div className="space-y-10">
      {sections
        .filter((s) => s.guides.length > 0)
        .map(({ group, guides }) => (
          <section key={group.id} aria-labelledby={`guides-${group.id}`}>
            <h2
              id={`guides-${group.id}`}
              className="text-sm font-semibold uppercase tracking-wider text-muted-foreground"
            >
              {group.title[locale]}
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {guides.map((guide) => (
                <Link
                  key={guide.slug}
                  href={hrefFor(guide.slug)}
                  data-highlight={`tutorial-${guide.slug}`}
                  className="group rounded-lg border border-border bg-card p-4 shadow-sm transition hover:border-primary/40 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <h3 className="font-semibold text-foreground group-hover:text-primary">
                    {guide.title}
                  </h3>
                  <p className="mt-1 line-clamp-3 text-sm leading-relaxed text-muted-foreground">
                    {guide.lede}
                  </p>
                </Link>
              ))}
            </div>
          </section>
        ))}
    </div>
  );
}
