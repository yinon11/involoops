import { allScreenGuideSlugs } from "@/lib/screen-guides";
import { listGuideArticles } from "@/lib/user-guide";

/**
 * The help agent's knowledge base is the site's own help pages, read by
 * TalkToPC from their public addresses. Those pages render the same files the
 * app shows, so the agent and the pages can never disagree:
 *
 *   - the FAQ, Hebrew and English: `/he/faq`, `/en/faq`
 *     (docs/faq/he.md, docs/user-guide/09-help/01-faq.md),
 *   - every screen guide of Help → Tutorials: `/he/learn/<slug>`,
 *     `/en/learn/<slug>` (docs/help-pages-he, docs/help-pages),
 *   - the user guide articles: `/developers/guide/<section>/<article>`
 *     (docs/user-guide), except the FAQ, which is already in.
 *
 * `scripts/build-help-agent-kb.ts` prints this list. TalkToPC reads a URL once,
 * when it is added, so after a deploy that changes any of these files the
 * documents are re-added (see that script). Nothing here is per-tenant.
 */

export const HELP_KB_SITE = "https://involoops.com";

export interface KbSource {
  /** Document name in the TalkToPC knowledge base. */
  name: string;
  url: string;
}

export function helpKnowledgeSources(site: string = HELP_KB_SITE): KbSource[] {
  const sources: KbSource[] = [];
  for (const locale of ["he", "en"] as const) {
    sources.push({ name: `faq-${locale}`, url: `${site}/${locale}/faq` });
  }
  for (const locale of ["he", "en"] as const) {
    for (const slug of allScreenGuideSlugs()) {
      sources.push({ name: `screen-${locale}-${slug}`, url: `${site}/${locale}/learn/${slug}` });
    }
  }
  for (const article of listGuideArticles()) {
    if (article.sectionDir === "screens" || article.sectionDir === "09-help") continue;
    sources.push({ name: `guide-en-${article.slug.join("-")}`, url: `${site}${article.href}` });
  }
  return sources;
}
