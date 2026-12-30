/**
 * The in-app help agent's knowledge base: the FAQ, every screen guide of
 * Help → Tutorials and the user guide, as public pages TalkToPC reads.
 * See src/lib/help-agent/knowledge.ts.
 *
 *   npx tsx scripts/build-help-agent-kb.ts          # list + source checks
 *   npx tsx scripts/build-help-agent-kb.ts --live   # also fetch every page
 *   npx tsx scripts/build-help-agent-kb.ts --json   # the list as JSON
 *
 * TalkToPC knowledge base "InvoLoops — FAQ ומדריכים (auto)"
 * (611a6173-db8e-4777-af9a-8807c855c4e8) holds one URL document per line,
 * named as printed. TalkToPC reads a page once, when it is added, so after a
 * deploy that changes the FAQ or a guide, delete those documents and add them
 * again (TTP knowledge delete_doc / add_doc with source_type url).
 *
 * Exits non-zero when the sources are out of step: Hebrew and English FAQs
 * with a different number of questions, or a screen guide missing in Hebrew.
 */
import fs from "node:fs";
import path from "node:path";
import { readFaq } from "../src/lib/faq";
import { helpKnowledgeSources } from "../src/lib/help-agent/knowledge";
import { SCREEN_GUIDE_GROUPS } from "../src/lib/screen-guides";

async function main() {
  const sources = helpKnowledgeSources();
  const problems: string[] = [];

  const count = (locale: "he" | "en") =>
    readFaq(locale).topics.reduce((n, t) => n + t.questions.length, 0);
  const he = count("he");
  const en = count("en");
  if (he === 0 || en === 0) problems.push("FAQ parsed to no questions");
  if (he !== en) problems.push(`FAQ questions: he ${he}, en ${en}`);

  // screen-guides.ts falls back to English when a Hebrew file is missing,
  // which would put an English page under a Hebrew name.
  for (const key of SCREEN_GUIDE_GROUPS.flatMap((g) => g.keys)) {
    for (const dir of ["help-pages", "help-pages-he"]) {
      if (!fs.existsSync(path.join(process.cwd(), "docs", dir, `${key}.md`))) {
        problems.push(`docs/${dir}/${key}.md is missing`);
      }
    }
  }

  if (process.argv.includes("--live")) {
    for (const s of sources) {
      const res = await fetch(s.url, { redirect: "manual" });
      if (res.status !== 200) problems.push(`${s.url} -> ${res.status}`);
    }
  }

  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(sources, null, 2));
  } else {
    for (const s of sources) console.log(`${s.name}  ${s.url}`);
    console.log(`${sources.length} documents (FAQ: ${he} questions per language)`);
  }

  if (problems.length) {
    console.error(problems.map((p) => `✗ ${p}`).join("\n"));
    process.exit(1);
  }
}

main();
