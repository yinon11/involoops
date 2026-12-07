/**
 * Expense categories on the public API.
 *
 * `invoices.expense_category` is free text written by the extraction LLM
 * ("computer", "office chair", "software license", …) and read back as a
 * human label elsewhere — the depreciation schedule prints it verbatim
 * (`src/actions/fixed-asset-actions.ts`) — so it cannot be narrowed to an
 * enum without rewriting rows that already exist. The API therefore returns
 * both halves:
 *
 *   - `expense_category`      the stored label, verbatim;
 *   - `expense_category_key`  that label folded into the fixed set below.
 *
 * The fixed set is what UIs group, filter and pick icons by. Folding here
 * means the web app, the phone app and API consumers agree on one mapping
 * instead of each shipping its own regexes. The fold reads the stored label
 * ONLY — never the vendor or description — so "has a category" stays a fact
 * about the row rather than a guess, which is what the readiness metric in
 * `src/lib/invoices/books.ts` counts.
 *
 * PATCH accepts free text. Sending one of the keys below stores it verbatim
 * and folds back to itself, so a client whose UI is the fixed set can treat
 * `expense_category` as if it were the enum.
 */

export const EXPENSE_CATEGORY_KEYS = [
  "office",
  "vehicle",
  "software",
  "meals",
  "utilities",
  "professional",
  "marketing",
  "equipment",
  "other",
] as const;

export type ExpenseCategoryKey = (typeof EXPENSE_CATEGORY_KEYS)[number];

/** Longest label we store. Matches the extractor's own `slice(0, 64)`. */
export const EXPENSE_CATEGORY_MAX_LENGTH = 64;

const KEY_SET: ReadonlySet<string> = new Set(EXPENSE_CATEGORY_KEYS);

/**
 * First match wins, so the more specific patterns come first: "office
 * furniture" is equipment, not office supplies, and a parking receipt is
 * vehicle even though the word "car" never appears.
 */
const HINTS: ReadonlyArray<readonly [ExpenseCategoryKey, RegExp]> = [
  ["vehicle", /fuel|petrol|diesel|gas station|delek|parking|toll|car wash|vehicle|\bcar\b|garage|tyre|tire|lease|דלק|חניה|רכב|כביש/i],
  ["software", /software|licen[cs]e|subscription|saas|hosting|cloud|domain|server|api\b|תוכנה|אחסון|מנוי/i],
  ["meals", /meal|food|restaurant|cafe|coffee|catering|bakery|lunch|dinner|hospitality|מסעדה|קפה|אוכל|כיבוד/i],
  // "phone bill" is a utility; a bare "phone" from the extractor is the
  // handset, which is why utilities names the service and equipment the
  // device. Utilities is tested first, so "phone line" lands here.
  ["utilities", /electric|water|internet|cellular|broadband|telephon|(phone|mobile)\s*(bill|line|plan|service)|חשמל|מים|אינטרנט|טלפון|סלולר/i],
  ["professional", /legal|lawyer|attorney|account(ant|ing)|bookkeep|audit|consult|advisor|notary|עריכת דין|עו"?ד|רואה חשבון|הנהלת חשבונות|ייעוץ/i],
  ["marketing", /marketing|advertis|\bads?\b|campaign|promotion|branding|design|print shop|signage|פרסום|שיווק|מיתוג/i],
  ["equipment", /computer|laptop|monitor|screen|printer|scanner|hardware|machinery|machine|equipment|tool|furniture|desk|chair|camera|\bphone\b|handset|smartphone|מחשב|מכונה|ציוד|ריהוט|מדפסת/i],
  ["office", /office|supplies|stationer|paper|toner|ink|envelope|\brent\b|cleaning|coworking|משרד|נייר|טונר|שכירות|ניקיון/i],
];

/**
 * Fold a stored `expense_category` label into one of `EXPENSE_CATEGORY_KEYS`.
 *
 * `null` in, `null` out: an unclassified row must stay visibly unclassified
 * rather than silently becoming "other". A label we store but cannot place
 * does become `"other"` — it is a category, just not one of the eight.
 */
export function normalizeExpenseCategory(
  label: string | null | undefined,
): ExpenseCategoryKey | null {
  const text = label?.trim();
  if (!text) return null;
  const lower = text.toLowerCase();
  if (KEY_SET.has(lower)) return lower as ExpenseCategoryKey;
  for (const [key, pattern] of HINTS) {
    if (pattern.test(text)) return key;
  }
  return "other";
}
