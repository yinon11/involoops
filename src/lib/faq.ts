import fs from "node:fs";
import path from "node:path";
import type { Locale } from "@/lib/i18n/config";

/**
 * The full FAQ, one markdown file per language:
 *
 *   en: docs/user-guide/09-help/01-faq.md (also an article of the user guide,
 *       which the in-app help agent's knowledge base reads)
 *   he: docs/faq/he.md
 *
 * Both files share one shape: `# Title`, an italic lede line, then `## Topic`
 * sections holding `### Question` headings, each followed by its answer.
 * `/[locale]/faq` renders them. Keep the two files in step when a fact changes.
 */
const FILES: Record<Locale, string> = {
  en: path.join(process.cwd(), "docs", "user-guide", "09-help", "01-faq.md"),
  he: path.join(process.cwd(), "docs", "faq", "he.md"),
};

export interface FaqQuestion {
  id: string;
  question: string;
  /** Markdown. */
  answer: string;
}

export interface FaqTopic {
  id: string;
  title: string;
  questions: FaqQuestion[];
}

export interface Faq {
  title: string;
  lede: string;
  topics: FaqTopic[];
}

function slugify(text: string, used: Set<string>): string {
  const base =
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "q";
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
  used.add(id);
  return id;
}

export function parseFaq(raw: string): Faq {
  const used = new Set<string>();
  let title = "";
  let lede = "";
  const topics: FaqTopic[] = [];
  let topic: FaqTopic | null = null;
  let question: FaqQuestion | null = null;
  const body: string[] = [];

  const flush = () => {
    if (question) {
      question.answer = body.join("\n").trim();
      topic?.questions.push(question);
    }
    question = null;
    body.length = 0;
  };

  for (const line of raw.split("\n")) {
    const h1 = line.match(/^#\s+(.+?)\s*$/);
    const h2 = line.match(/^##\s+(.+?)\s*$/);
    const h3 = line.match(/^###\s+(.+?)\s*$/);
    if (h3) {
      flush();
      if (!topic) {
        topic = { id: slugify("general", used), title: "", questions: [] };
        topics.push(topic);
      }
      question = { id: slugify(h3[1], used), question: h3[1], answer: "" };
    } else if (h2) {
      flush();
      topic = { id: slugify(h2[1], used), title: h2[1], questions: [] };
      topics.push(topic);
    } else if (h1) {
      title = h1[1];
    } else if (question) {
      body.push(line);
    } else if (!lede) {
      const italic = line.match(/^\*([^*\n]+)\*\s*$/);
      if (italic) lede = italic[1].trim();
    }
  }
  flush();
  return { title, lede, topics: topics.filter((t) => t.questions.length > 0) };
}

export function readFaq(locale: Locale): Faq {
  return parseFaq(fs.readFileSync(FILES[locale], "utf8"));
}

/** Markdown answer as plain text, for structured data. */
export function answerText(markdown: string): string {
  return markdown
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`>#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
