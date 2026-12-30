import fs from "node:fs";
import path from "node:path";

/**
 * The product guide has one copy: the markdown files in `docs/user-guide`.
 * `/developers/guide` renders those files. The API reference stays on
 * `/developers` (and the OpenAPI spec). Neither side restates the other.
 */

const GUIDE_ROOT = path.join(process.cwd(), "docs", "user-guide");

/**
 * "Screen by screen" is not a folder under docs/user-guide. Its articles are
 * the per-screen guides in docs/help-pages, which the in-app help agent also
 * reads (src/lib/help-agent/page-guide.ts). One copy serves both, so the site
 * and the agent can never disagree about what a button does. Agent-only lines
 * and highlight keys are stripped here; see `screenMarkdown`.
 */
const SCREENS_DIR = "screens";
const HELP_PAGES_ROOT = path.join(process.cwd(), "docs", "help-pages");

/** Display order of the screen guides: the order of the sidebar. */
export const SCREEN_GUIDE_ORDER: readonly string[] = [
  "_shell",
  "app",
  "new-invoice",
  "document",
  "money-in",
  "outbound",
  "new-credit",
  "collections",
  "payment-links",
  "payment-link-new",
  "payment-link-detail",
  "clients",
  "client-detail",
  "clients-import",
  "items",
  "items-import",
  "upload",
  "money-out",
  "pending",
  "duplicates",
  "vendors",
  "vendor-detail",
  "invoices",
  "invoice-detail",
  "tax-estimates",
  "uniform-structure",
  "hashavshevet",
  "ita",
  "projects",
  "project-detail",
  "settings",
  "business",
  "template",
  "payments",
  "payments-grow",
  "api-keys",
  "tutorials",
  "ita-guide",
  "contact",
];

export const GUIDE_SECTIONS: { dir: string; title: string }[] = [
  { dir: "01-getting-started", title: "Getting started" },
  { dir: "02-expenses", title: "Expenses" },
  { dir: "03-income-studio", title: "Income Studio" },
  { dir: "04-israeli-tax-compliance", title: "Israeli tax compliance" },
  { dir: "05-dashboards-reports", title: "Dashboards and reports" },
  { dir: "06-team-and-access", title: "Team and access" },
  { dir: "07-settings-and-billing", title: "Settings and billing" },
  { dir: "08-integrations-api", title: "Integrations" },
  { dir: SCREENS_DIR, title: "Screen by screen" },
  { dir: "09-help", title: "Help" },
];

export interface GuideArticle {
  /** Path segments under docs/user-guide, without `.md`. */
  slug: string[];
  href: string;
  sectionDir: string;
  sectionTitle: string;
  title: string;
  lede: string;
  /** Markdown with links rewritten to site paths. */
  markdown: string;
}

function sectionTitle(dir: string): string {
  return GUIDE_SECTIONS.find((s) => s.dir === dir)?.title ?? dir;
}

function insideGuide(abs: string): boolean {
  const root = path.resolve(GUIDE_ROOT);
  const resolved = path.resolve(abs);
  return resolved === root || resolved.startsWith(root + path.sep);
}

function rewriteLinks(markdown: string, sectionDir: string): string {
  return markdown.replace(
    /\[([^\]]+)\]\(([^)\s]+)\)/g,
    (full, text: string, href: string) => {
      if (
        href.startsWith("http://") ||
        href.startsWith("https://") ||
        href.startsWith("/") ||
        href.startsWith("#") ||
        href.startsWith("mailto:")
      ) {
        return full;
      }
      const hash = href.includes("#") ? href.slice(href.indexOf("#")) : "";
      const file = hash ? href.slice(0, href.indexOf("#")) : href;
      if (!file.endsWith(".md")) return full;
      const rel = path.posix.normalize(path.posix.join(sectionDir, file));
      if (rel.startsWith("..") || path.isAbsolute(rel)) return full;
      const slug = rel.replace(/\.md$/, "");
      return `[${text}](/developers/guide/${slug}${hash})`;
    },
  );
}

function prepareMarkdown(markdown: string, sectionDir: string): string {
  const withPictures = markdown.replace(
    /<!--\s*screenshot:\s*([\s\S]*?)\s*-->/g,
    (_m, desc: string) =>
      `\n\n> **Screenshot:** ${desc.trim().replace(/\s+/g, " ")}\n\n`,
  );
  return rewriteLinks(withPictures, sectionDir);
}

function parseArticle(sectionDir: string, filename: string, raw: string): GuideArticle {
  const file = filename.replace(/\.md$/, "");
  const title =
    raw.match(/^#\s+(.+)\s*$/m)?.[1]?.trim() ?? file;
  const lede = raw.match(/^\*([^*\n]+)\*\s*$/m)?.[1]?.trim() ?? "";
  const slug = [sectionDir, file];
  return {
    slug,
    href: `/developers/guide/${slug.join("/")}`,
    sectionDir,
    sectionTitle: sectionTitle(sectionDir),
    title,
    lede,
    markdown: prepareMarkdown(raw, sectionDir),
  };
}

/**
 * A help-page file as a guide article. Lines meant only for the help agent
 * ("Go next:", "Agent:") and highlight keys in parentheses, such as
 * "(doc-issue)" or "(nav-new, nav-home)", are left out: they are instructions
 * to the agent, not text for a reader.
 */
export function screenMarkdown(raw: string): string {
  return raw
    .split("\n")
    .filter((line) => !/^\s*(Go next|Agent):/.test(line))
    .map((line) =>
      line
        .replace(/^IRON RULE:\s*/, "Tip: ")
        .replace(/\s*Always mention this first[^.]*\.[^.]*\.?$/, "")
        .replace(/\s*\(page key:[^)]*\)/g, "")
        .replace(/\s?\((?:[a-z0-9]+-[a-zA-Z0-9-]+)(?:,\s*[a-z0-9]+-[a-zA-Z0-9-]+)*\)/g, ""),
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function screenSlugFromKey(key: string): string {
  return key === "_shell" ? "app-frame" : key;
}

function screenKeyFromSlug(slug: string): string | null {
  const key = slug === "app-frame" ? "_shell" : slug;
  return SCREEN_GUIDE_ORDER.includes(key) ? key : null;
}

function parseScreenArticle(key: string, raw: string): GuideArticle {
  const markdown = screenMarkdown(raw);
  const slug = [SCREENS_DIR, screenSlugFromKey(key)];
  const title = markdown.match(/^#\s+(.+)\s*$/m)?.[1]?.trim() ?? key;
  const lede = markdown.match(/^Purpose:\s*(.+)$/m)?.[1]?.trim() ?? "";
  return {
    slug,
    href: `/developers/guide/${slug.join("/")}`,
    sectionDir: SCREENS_DIR,
    sectionTitle: sectionTitle(SCREENS_DIR),
    title,
    lede,
    markdown,
  };
}

function readScreenArticle(key: string): GuideArticle | null {
  const abs = path.join(HELP_PAGES_ROOT, `${key}.md`);
  if (!fs.existsSync(abs)) return null;
  return parseScreenArticle(key, fs.readFileSync(abs, "utf8"));
}

export function listGuideArticles(): GuideArticle[] {
  const articles: GuideArticle[] = [];
  if (!fs.existsSync(GUIDE_ROOT)) return articles;
  for (const section of GUIDE_SECTIONS) {
    if (section.dir === SCREENS_DIR) {
      for (const key of SCREEN_GUIDE_ORDER) {
        const article = readScreenArticle(key);
        if (article) articles.push(article);
      }
      continue;
    }
    const dir = path.join(GUIDE_ROOT, section.dir);
    if (!fs.existsSync(dir)) continue;
    const files = fs
      .readdirSync(dir)
      .filter((name) => name.endsWith(".md"))
      .sort();
    for (const name of files) {
      const abs = path.join(dir, name);
      if (!insideGuide(abs)) continue;
      const raw = fs.readFileSync(abs, "utf8");
      articles.push(parseArticle(section.dir, name, raw));
    }
  }
  return articles;
}

export function getGuideArticle(slug: string[]): GuideArticle | null {
  if (slug.length !== 2) return null;
  if (slug.some((part) => part.includes("..") || part.includes("/") || part.includes("\\"))) {
    return null;
  }
  if (slug[0] === SCREENS_DIR) {
    const key = screenKeyFromSlug(slug[1]);
    return key ? readScreenArticle(key) : null;
  }
  const rel = path.join(slug[0], `${slug[1]}.md`);
  const abs = path.join(GUIDE_ROOT, rel);
  if (!insideGuide(abs) || !fs.existsSync(abs)) return null;
  return parseArticle(slug[0], `${slug[1]}.md`, fs.readFileSync(abs, "utf8"));
}
