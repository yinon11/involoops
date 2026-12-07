import type { IconName } from "@/components/icons";
import type { Copy } from "@/constants/copy";

/**
 * Expense categories.
 *
 * The server classifies the invoice during extraction and the API returns
 * both halves on the record: `expense_category`, the free-text label, and
 * `expense_category_key`, that label folded into the fixed set below. The
 * keys and their order mirror `EXPENSE_CATEGORY_KEYS` on the server
 * (`src/lib/invoices/expense-category.ts`) — keep them in step.
 *
 * A correction is a `PATCH /api/v1/invoices/{id}` with `expense_category`
 * set to one of these keys: the server stores it verbatim and folds it back
 * to the same key, so what the picker sends is what comes back. Pending
 * invoices only.
 */
export const CATEGORY_KEYS = [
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

export type CategoryKey = (typeof CATEGORY_KEYS)[number];

const KEY_SET: ReadonlySet<string> = new Set(CATEGORY_KEYS);

/**
 * Narrow what the API sent to a key we can render.
 *
 * The server may add a key before the app ships support for it, and an
 * unknown one must not index into `CATEGORY_ICONS` and crash the row.
 */
export function asCategoryKey(value: string | null | undefined): CategoryKey | null {
  return value && KEY_SET.has(value) ? (value as CategoryKey) : null;
}

const LABELS: Record<CategoryKey, keyof Copy> = {
  office: "catOffice",
  vehicle: "catVehicle",
  software: "catSoftware",
  meals: "catMeals",
  utilities: "catUtilities",
  professional: "catProfessional",
  marketing: "catMarketing",
  equipment: "catEquipment",
  other: "catOther",
};

export const CATEGORY_ICONS: Record<CategoryKey, IconName> = {
  office: "invoice",
  vehicle: "fuel",
  software: "cloud",
  meals: "bag",
  utilities: "flash",
  professional: "customers",
  marketing: "trendUp",
  equipment: "template",
  other: "invoice",
};

export function categoryLabel(key: CategoryKey, t: Copy): string {
  return t[LABELS[key]];
}
