"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Search } from "lucide-react";

export interface FaqListTopic {
  id: string;
  title: string;
  questions: { id: string; question: string; text: string; answer: ReactNode }[];
}

/**
 * Topics with collapsible questions and a search box that narrows them as you
 * type. Matches question and answer text, ignoring case. A question opened by
 * a link (#id) starts open.
 */
export function FaqList({
  topics,
  labels,
}: {
  topics: FaqListTopic[];
  labels: { search: string; noMatches: string; count: string };
}) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();

  const visible = useMemo(() => {
    if (!needle) return topics;
    return topics
      .map((t) => ({
        ...t,
        questions: t.questions.filter(
          (q) =>
            q.question.toLowerCase().includes(needle) ||
            q.text.toLowerCase().includes(needle) ||
            t.title.toLowerCase().includes(needle),
        ),
      }))
      .filter((t) => t.questions.length > 0);
  }, [needle, topics]);

  const shown = visible.reduce((n, t) => n + t.questions.length, 0);

  return (
    <div>
      <label className="relative block">
        <span className="sr-only">{labels.search}</span>
        <Search
          className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={labels.search}
          className="w-full rounded-xl border border-border bg-card py-3 pe-4 ps-10 text-base shadow-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
        />
      </label>
      {needle ? (
        <p className="mt-2 text-sm text-muted-foreground" aria-live="polite">
          {labels.count.replace("{count}", String(shown))}
        </p>
      ) : null}

      {visible.length === 0 ? (
        <p className="mt-8 text-center text-muted-foreground">{labels.noMatches}</p>
      ) : (
        <div className="mt-8 space-y-10">
          {visible.map((topic) => (
            <section key={topic.id} id={topic.id} aria-labelledby={`${topic.id}-h`} className="scroll-mt-20">
              <h2 id={`${topic.id}-h`} className="text-xl font-semibold text-foreground">
                {topic.title}
              </h2>
              <div className="mt-4 divide-y divide-border rounded-2xl border border-border bg-card">
                {topic.questions.map((q) => (
                  <details
                    key={q.id}
                    id={q.id}
                    open={needle ? true : undefined}
                    className="group scroll-mt-20 p-5 [&_summary::-webkit-details-marker]:hidden"
                  >
                    <summary className="flex cursor-pointer items-start justify-between gap-4 text-base font-semibold text-foreground">
                      <span>{q.question}</span>
                      <span
                        aria-hidden="true"
                        className="mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground transition group-open:rotate-45"
                      >
                        +
                      </span>
                    </summary>
                    <div className="mt-3 text-sm leading-relaxed text-muted-foreground">{q.answer}</div>
                  </details>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
