/**
 * Every route the help agent can navigate to must exist as a page under
 * src/app/(app) (or be a known public route). Run: npx tsx scripts/verify-help-routes.ts
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { HELP_GUIDE_KEYS, HELP_ROUTES } from "../src/lib/help-agent/routes";

const PUBLIC = new Set(["/contact"]);
const root = join(process.cwd(), "src/app");
let bad = 0;
for (const [key, route] of Object.entries(HELP_ROUTES)) {
  if (PUBLIC.has(route)) continue;
  const rel = route === "/" ? "" : route;
  const candidates = [
    join(root, "(app)", rel, "page.tsx"),
    join(root, "[locale]", "(app)", rel, "page.tsx"),
  ];
  if (!candidates.some(existsSync)) {
    console.error(`help route "${key}" -> ${route}: no page.tsx found`);
    bad++;
  }
}

// Every screen needs a guide, and each guide must fit one data_inject (5000 chars).
for (const key of ["_shell", ...HELP_GUIDE_KEYS]) {
  const file = join(process.cwd(), "docs", "help-pages", `${key}.md`);
  if (!existsSync(file)) {
    console.error(`help guide "${key}": missing docs/help-pages/${key}.md`);
    bad++;
    continue;
  }
  const len = readFileSync(file, "utf8").length;
  if (len > 4800) {
    console.error(`help guide "${key}": ${len} chars, over the 4800 limit`);
    bad++;
  }
}
if (bad) process.exit(1);
console.log(`help routes and guides ok (${Object.keys(HELP_ROUTES).length} routes, ${HELP_GUIDE_KEYS.length} guides)`);
