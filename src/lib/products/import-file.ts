/**
 * Items from a spreadsheet, and back to one. Pure module: no DB, no
 * `@/` aliases, so the `node --test` suite imports it directly.
 *
 * Unlike the customer import there is no column-mapping step: an item list
 * has a handful of columns with obvious names, so headers are matched by
 * synonym and the rest are ignored (and shown as ignored). The file itself
 * is read by the customer import's parser, in its worker thread.
 */

import { normalizeHeader } from "../customers/import/fields.ts";
import { cleanCell, isBlankRow } from "../customers/import/normalize.ts";
import {
  normalizeBarcode,
  normalizeProduct,
  skuKey,
  type NormalizedProduct,
  type ProductFieldError,
  type ProductKindValue,
} from "./rules.ts";

export const PRODUCT_IMPORT_MAX_ROWS = 5000;

export const PRODUCT_IMPORT_FIELDS = [
  "name",
  "sku",
  "barcode",
  "description",
  "price",
  "priceIncludesVat",
  "currency",
  "unit",
  "kind",
  "active",
] as const;
export type ProductImportField = (typeof PRODUCT_IMPORT_FIELDS)[number];

/**
 * What a column can be. `priceWithVat` is not a field of its own: other
 * systems export "price including VAT" as a second price column, and that
 * column is a price *and* the answer to "does it include VAT".
 */
type ColumnRole = ProductImportField | "priceWithVat";

const SYNONYMS: Record<ColumnRole, readonly string[]> = {
  name: [
    "name", "item", "item name", "product", "product name", "title", "service",
    "שם", "שם פריט", "שם מוצר", "שם המוצר", "שם הפריט", "פריט", "מוצר", "שם שירות",
  ],
  sku: [
    "sku", "item code", "product code", "code", "catalog number", "catalogue number", "part number",
    "מק\"ט", "מקט", "קוד פריט", "קוד מוצר", "קוד", "מספר קטלוגי", "מס קטלוגי",
  ],
  barcode: ["barcode", "ean", "ean13", "upc", "gtin", "ברקוד", "בר קוד"],
  description: [
    "description", "text on the document", "details", "line description",
    "תיאור", "פירוט", "הטקסט במסמך", "תיאור פריט", "תיאור המוצר",
  ],
  price: [
    "price", "unit price", "sale price", "price before vat", "price excluding vat", "net price",
    "מחיר", "מחיר ליחידה", "מחיר יחידה", "מחיר מכירה", "מחיר לפני מע\"מ", "מחיר ללא מע\"מ",
  ],
  priceWithVat: [
    "price including vat", "price incl vat", "price with vat", "gross price",
    "מחיר כולל מע\"מ", "מחיר כולל", "מחיר עם מע\"מ",
  ],
  priceIncludesVat: [
    "price includes vat", "includes vat", "vat included", "incl vat",
    "המחיר כולל מע\"מ", "כולל מע\"מ", "האם כולל מע\"מ",
  ],
  currency: ["currency", "מטבע"],
  unit: ["unit", "unit of measure", "uom", "יחידה", "יחידת מידה", "יח"],
  kind: ["type", "kind", "item type", "סוג", "סוג פריט"],
  active: ["active", "status", "פעיל", "סטטוס"],
};

let synonymIndex: Map<string, ColumnRole> | null = null;

function roleOf(header: string): ColumnRole | null {
  if (!synonymIndex) {
    synonymIndex = new Map();
    for (const role of Object.keys(SYNONYMS) as ColumnRole[]) {
      for (const s of SYNONYMS[role]) {
        const k = normalizeHeader(s);
        if (k && !synonymIndex.has(k)) synonymIndex.set(k, role);
      }
    }
  }
  // "Name *" in our own template is still the name column.
  const k = normalizeHeader(header.replace(/\*/g, ""));
  return k ? synonymIndex.get(k) ?? null : null;
}

const YES = new Set(["yes", "y", "true", "1", "v", "x", "כן", "כולל", "פעיל", "active", "included"]);
const NO = new Set(["no", "n", "false", "0", "לא", "לא כולל", "לא פעיל", "inactive", "archived", "בארכיון"]);

function flag(cell: string, fallback: boolean): boolean {
  const v = cell.toLowerCase();
  if (YES.has(v)) return true;
  if (NO.has(v)) return false;
  return fallback;
}

const CURRENCY_ALIASES: Record<string, string> = {
  "₪": "ILS", "nis": "ILS", "שח": "ILS", "ש\"ח": "ILS", "ש״ח": "ILS", "שקל": "ILS",
  "$": "USD", "דולר": "USD", "€": "EUR", "אירו": "EUR", "יורו": "EUR", "£": "GBP",
};

function currencyOf(cell: string): string {
  if (!cell) return "ILS";
  return CURRENCY_ALIASES[cell.toLowerCase()] ?? cell.toUpperCase();
}

const GOODS = new Set(["goods", "good", "product", "physical", "item", "מוצר", "סחורה", "טובין", "פריט"]);
const SERVICE = new Set(["service", "services", "שירות", "שירותים"]);

function kindOf(cell: string): ProductKindValue | null {
  const v = cell.toLowerCase();
  if (!v || SERVICE.has(v)) return "service";
  if (GOODS.has(v)) return "goods";
  return null;
}

export type ProductImportFileError = "empty_file" | "no_name_column" | "too_many_rows";

export type ProductRowProblem = ProductFieldError | "duplicate_in_file";

export interface ProductImportPlan {
  /** Every column of the file, and the field it was read as (null = ignored). */
  columns: { header: string; field: ProductImportField | null }[];
  /** Rows that can be written, in file order. `row` is the spreadsheet row number. */
  valid: { row: number; product: NormalizedProduct }[];
  problems: { row: number; codes: ProductRowProblem[]; duplicateOf?: number }[];
}

/**
 * Read parsed spreadsheet rows as items. The first non-blank row is the
 * header. A row whose SKU or barcode repeats an earlier row is left out —
 * two rows cannot both be "the" item with that code.
 */
export function planProductImport(
  rows: readonly (readonly string[])[],
): { ok: true; plan: ProductImportPlan } | { ok: false; error: ProductImportFileError } {
  let start = 0;
  while (start < rows.length && isBlankRow(rows[start])) start++;
  if (start >= rows.length) return { ok: false, error: "empty_file" };

  const headers = rows[start].map((h) => cleanCell(h));
  const colOf = new Map<ColumnRole, number>();
  const roles = headers.map((h, i) => {
    const role = roleOf(h);
    if (!role || colOf.has(role)) return null;
    colOf.set(role, i);
    return role;
  });
  if (!colOf.has("name")) return { ok: false, error: "no_name_column" };

  // A before-VAT price column wins over an including-VAT one when a file
  // carries both: it is what a document line needs, with nothing to convert.
  const usePriceWithVat = !colOf.has("price") && colOf.has("priceWithVat");
  const columns = headers.map((header, i) => {
    const role = roles[i];
    const field: ProductImportField | null =
      role === "priceWithVat" ? (usePriceWithVat ? "price" : null) : role;
    return { header, field };
  });

  const cell = (r: readonly string[], role: ColumnRole): string => {
    const i = colOf.get(role);
    return i === undefined ? "" : cleanCell(r[i]);
  };

  const plan: ProductImportPlan = { columns, valid: [], problems: [] };
  const seenSku = new Map<string, number>();
  const seenBarcode = new Map<string, number>();
  let count = 0;

  for (let i = start + 1; i < rows.length; i++) {
    const r = rows[i];
    if (isBlankRow(r)) continue;
    if (++count > PRODUCT_IMPORT_MAX_ROWS) return { ok: false, error: "too_many_rows" };
    const row = i + 1;

    const kind = kindOf(cell(r, "kind"));
    const result = normalizeProduct({
      name: cell(r, "name"),
      sku: cell(r, "sku"),
      barcode: cell(r, "barcode"),
      description: cell(r, "description"),
      unitPrice: cell(r, usePriceWithVat ? "priceWithVat" : "price"),
      priceIncludesVat: usePriceWithVat ? true : flag(cell(r, "priceIncludesVat"), false),
      currency: currencyOf(cell(r, "currency")),
      unit: cell(r, "unit"),
      kind: kind ?? "service",
      active: flag(cell(r, "active"), true),
    });
    const codes: ProductRowProblem[] = result.ok ? [] : [...result.errors];
    if (kind === null) codes.push("kind_invalid");
    if (!result.ok || codes.length) {
      plan.problems.push({ row, codes });
      continue;
    }

    const sku = skuKey(result.value.sku);
    const barcode = normalizeBarcode(result.value.barcode);
    const earlier = (sku && seenSku.get(sku)) || (barcode && seenBarcode.get(barcode)) || 0;
    if (earlier) {
      plan.problems.push({ row, codes: ["duplicate_in_file"], duplicateOf: earlier });
      continue;
    }
    if (sku) seenSku.set(sku, row);
    if (barcode) seenBarcode.set(barcode, row);
    plan.valid.push({ row, product: result.value });
  }
  return { ok: true, plan };
}

// ---------------------------------------------------------------------------
// Export and template (the same columns, so an export re-imports as is)

export interface ExportableProduct {
  name: string;
  sku: string | null;
  barcode: string | null;
  description: string | null;
  unitPrice: string | null;
  priceIncludesVat: boolean;
  currency: string;
  unit: string | null;
  kind: ProductKindValue;
  active: boolean;
}

export interface ProductSheetLabels {
  fields: Record<ProductImportField, string>;
  kinds: Record<ProductKindValue, string>;
  yes: string;
  no: string;
}

/** Columns stored as Text in the XLSX so codes keep their leading zeros. */
export const PRODUCT_SHEET_TEXT_COLUMNS: ReadonlySet<number> = new Set([
  PRODUCT_IMPORT_FIELDS.indexOf("sku"),
  PRODUCT_IMPORT_FIELDS.indexOf("barcode"),
]);

export function productSheetRows(
  products: readonly ExportableProduct[],
  labels: ProductSheetLabels,
): string[][] {
  const yn = (b: boolean) => (b ? labels.yes : labels.no);
  return [
    PRODUCT_IMPORT_FIELDS.map((f) => labels.fields[f]),
    ...products.map((p) => [
      p.name,
      p.sku ?? "",
      p.barcode ?? "",
      p.description ?? "",
      p.unitPrice ?? "",
      p.unitPrice == null ? "" : yn(p.priceIncludesVat),
      p.currency,
      p.unit ?? "",
      labels.kinds[p.kind],
      yn(p.active),
    ]),
  ];
}

/** Two made-up rows for the downloadable template. 7290000000008 is a valid EAN-13. */
export const PRODUCT_TEMPLATE_EXAMPLES: readonly ExportableProduct[] = [
  {
    name: "שעת ייעוץ",
    sku: "CONS-1",
    barcode: null,
    description: "ייעוץ עסקי, שעה",
    unitPrice: "350.00",
    priceIncludesVat: false,
    currency: "ILS",
    unit: "שעה",
    kind: "service",
    active: true,
  },
  {
    name: "חולצה כחולה M",
    sku: "SH-BL-M",
    barcode: "7290000000008",
    description: null,
    unitPrice: "100.00",
    priceIncludesVat: true,
    currency: "ILS",
    unit: "יחידה",
    kind: "goods",
    active: true,
  },
];
