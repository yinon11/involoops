import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { HELP_GUIDE_KEYS } from "./routes";

/**
 * One markdown file per screen under docs/help-pages, plus `_shell.md` for the
 * sidebar and New button that every logged-in page shares. The help agent gets
 * the guide of the page the user is on when a conversation starts and again on
 * every page change. Files are product description only: nothing per-tenant.
 *
 * The TalkToPC data_inject limit is 5000 characters, so each file stays under
 * that (checked by scripts/verify-help-routes.ts).
 */
const ROOT = path.join(process.cwd(), "docs", "help-pages");
export const MAX_GUIDE_CHARS = 4800;

export function isGuideKey(key: string): boolean {
  return key === "_shell" || HELP_GUIDE_KEYS.includes(key);
}

export async function readPageGuide(key: string): Promise<string | null> {
  if (!isGuideKey(key)) return null;
  try {
    const text = await fs.readFile(path.join(ROOT, `${key}.md`), "utf8");
    return text.slice(0, MAX_GUIDE_CHARS);
  } catch {
    return null;
  }
}
