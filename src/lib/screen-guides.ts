import fs from "node:fs";
import path from "node:path";
import type { Locale } from "@/lib/i18n/config";
import { HELP_ROUTES } from "@/lib/help-agent/routes";
import { screenMarkdown } from "@/lib/user-guide";

/**
 * Screen-by-screen tutorials: one article per screen of the app, shown in the
 * app's Help → Tutorials and on the public /learn pages.
 *
 *   en: docs/help-pages/<key>.md (the help agent's page guides; agent-only
 *       lines and highlight keys are stripped by `screenMarkdown`)
 *   he: docs/help-pages-he/<key>.md (same facts, written for readers)
 *
 * When a fact changes, change both files.
 */
const ROOTS: Record<Locale, string> = {
  en: path.join(process.cwd(), "docs", "help-pages"),
  he: path.join(process.cwd(), "docs", "help-pages-he"),
};

export interface ScreenGuideGroup {
  id: string;
  title: Record<Locale, string>;
  keys: readonly string[];
}

/** Grouped like the app's sidebar. Payment links stay out until they launch. */
export const SCREEN_GUIDE_GROUPS: readonly ScreenGuideGroup[] = [
  { id: "start", title: { en: "Start here", he: "מתחילים" }, keys: ["_shell", "app"] },
  {
    id: "income",
    title: { en: "Income", he: "הכנסות" },
    keys: [
      "money-in",
      "outbound",
      "new-invoice",
      "document",
      "new-credit",
      "collections",
      "clients",
      "client-detail",
      "clients-import",
      "items",
      "items-import",
    ],
  },
  {
    id: "expenses",
    title: { en: "Expenses", he: "הוצאות" },
    keys: [
      "upload",
      "pending",
      "duplicates",
      "vendors",
      "vendor-detail",
      "money-out",
      "invoices",
      "invoice-detail",
    ],
  },
  {
    id: "taxes",
    title: { en: "Taxes", he: "מיסים" },
    keys: ["tax-estimates", "uniform-structure", "hashavshevet", "ita"],
  },
  { id: "projects", title: { en: "Projects", he: "פרויקטים" }, keys: ["projects", "project-detail"] },
  {
    id: "settings",
    title: { en: "Settings", he: "הגדרות" },
    keys: ["settings", "business", "template", "api-keys"],
  },
  { id: "help", title: { en: "Help", he: "עזרה" }, keys: ["contact"] },
];

const ALL_KEYS = SCREEN_GUIDE_GROUPS.flatMap((g) => g.keys);

/** Slugs of the tutorials this page replaced, so old links keep working. */
export const LEGACY_TUTORIAL_SLUGS: Record<string, string> = {
  "getting-started": "app-frame",
  "upload-invoices": "upload",
  "pending-queue": "pending",
  "invoices-list": "invoices",
  dashboard: "app",
  "income-and-profit": "money-in",
  "outbound-invoicing": "new-invoice",
};

export function screenGuideSlug(key: string): string {
  return key === "_shell" ? "app-frame" : key;
}

function keyFromSlug(slug: string): string | null {
  const key = slug === "app-frame" ? "_shell" : slug;
  return ALL_KEYS.includes(key) ? key : null;
}

export interface ScreenGuide {
  key: string;
  slug: string;
  title: string;
  /** One sentence: what the screen is for. */
  lede: string;
  /** Markdown body, without the title and lede. */
  markdown: string;
  /** The app page this guide describes, when it has a fixed address. */
  route: string | null;
}

function parse(key: string, raw: string): ScreenGuide {
  const lines = screenMarkdown(raw).split("\n");
  const titleIdx = lines.findIndex((l) => /^#\s+/.test(l));
  const title = titleIdx >= 0 ? lines[titleIdx].replace(/^#\s+/, "").trim() : key;
  const rest = lines.slice(titleIdx + 1);
  const ledeIdx = rest.findIndex((l) => l.trim().length > 0);
  const rawLede = ledeIdx >= 0 ? rest[ledeIdx].replace(/^Purpose:\s*/, "").trim() : "";
  const lede = rawLede.charAt(0).toUpperCase() + rawLede.slice(1);
  const bodyLines = rest
    .filter((_, i) => i !== ledeIdx)
    .map((l) =>
      l
        .replace(/^(Where|Limits|Availability|Common questions):\s*/, "**$1:** ")
        .replace(/^Tip:\s*/, "**Tip:** "),
    );
  // The English guides put one fact per line with no blank line between;
  // give each its own paragraph instead of letting Markdown merge them.
  const isBlock = (l: string) => /^\s*$|^\s*([-*+]|\d+\.)\s|^#/.test(l);
  const body = bodyLines
    .map((l, i) => {
      const next = bodyLines[i + 1];
      return next !== undefined && !isBlock(l) && !isBlock(next) ? `${l}\n` : l;
    })
    .join("\n")
    .trim();
  const route = (HELP_ROUTES as Record<string, string>)[key] ?? null;
  return { key, slug: screenGuideSlug(key), title, lede, markdown: body, route };
}

function read(key: string, locale: Locale): ScreenGuide | null {
  for (const loc of [locale, "en"] as Locale[]) {
    const abs = path.join(ROOTS[loc], `${key}.md`);
    if (fs.existsSync(abs)) return parse(key, fs.readFileSync(abs, "utf8"));
  }
  return null;
}

export function getScreenGuide(slug: string, locale: Locale): ScreenGuide | null {
  const key = keyFromSlug(slug);
  return key ? read(key, locale) : null;
}

export function listScreenGuides(
  locale: Locale,
): { group: ScreenGuideGroup; guides: ScreenGuide[] }[] {
  return SCREEN_GUIDE_GROUPS.map((group) => ({
    group,
    guides: group.keys
      .map((key) => read(key, locale))
      .filter((g): g is ScreenGuide => g !== null),
  }));
}

export function allScreenGuideSlugs(): string[] {
  return ALL_KEYS.map(screenGuideSlug);
}
