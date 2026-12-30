/**
 * Field rules and price maths for products (saved document items).
 *
 * Pure module: no DB, no `server-only`. The document form (client), the
 * service, the API schemas, the file import and the `node --test` suite all
 * import it. Relative imports carry `.ts` for the test runner.
 */

export const PRODUCT_LIMITS = {
  name: 255,
  /** Same cap as a document line description — it is copied onto one. */
  description: 500,
  /** Width of the internal-SKU field in the ITA uniform structure. */
  sku: 20,
  barcode: 14,
  unit: 20,
  /** numeric(12,2). */
  maxPrice: 9_999_999_999.99,
} as const;

export const PRODUCT_KIND_VALUES = ["service", "goods"] as const;
export type ProductKindValue = (typeof PRODUCT_KIND_VALUES)[number];

/** The fields a caller may set on a product. */
export interface ProductFields {
  name: string;
  description?: string | null;
  sku?: string | null;
  barcode?: string | null;
  /** Decimal string or number; null clears the saved price. */
  unitPrice?: string | number | null;
  priceIncludesVat?: boolean;
  currency?: string;
  unit?: string | null;
  kind?: ProductKindValue;
  active?: boolean;
}

export type ProductFieldError =
  | "name_required"
  | "name_too_long"
  | "description_too_long"
  | "sku_too_long"
  | "barcode_invalid"
  | "price_invalid"
  | "currency_invalid"
  | "unit_too_long"
  | "kind_invalid";

const INVISIBLE_MARKS = /[\u200e\u200f\u202a-\u202e\ufeff]/g;

function clean(v: string | null | undefined): string {
  return v == null ? "" : String(v).replace(INVISIBLE_MARKS, "").trim();
}

/** Trimmed and single-spaced. */
export function normalizeProductName(raw: string | null | undefined): string {
  return clean(raw).replace(/\s+/g, " ");
}

/** SKUs compare case-insensitively: "ts-blk" and "TS-BLK" are one item. */
export function skuKey(raw: string | null | undefined): string {
  return clean(raw).toLowerCase();
}

export function productNameKey(raw: string | null | undefined): string {
  return normalizeProductName(raw).toLowerCase();
}

/** Digits only: spaces and dashes printed between barcode groups are dropped. */
export function normalizeBarcode(raw: string | null | undefined): string {
  return clean(raw).replace(/[\s-]/g, "");
}

/**
 * GTIN check (EAN-8, UPC-A 12, EAN-13, GTIN-14): from the right, the check
 * digit excluded, weights alternate 3,1,3…; the total plus the check digit
 * is a multiple of 10.
 */
export function isValidBarcode(code: string): boolean {
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(code)) return false;
  let sum = 0;
  for (let i = code.length - 2, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) {
    sum += Number(code[i]) * w;
  }
  return (10 - (sum % 10)) % 10 === Number(code[code.length - 1]);
}

/**
 * Read a price a person typed or a spreadsheet held: "1,234.50", "₪ 120",
 * "120.00 ILS". Returns a 2-decimal string, "" for an empty cell, or null
 * when it is not a non-negative amount.
 */
export function parsePrice(raw: string | number | null | undefined): string | null {
  if (raw == null) return "";
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 0 || raw > PRODUCT_LIMITS.maxPrice) return null;
    return (Math.round(raw * 100) / 100).toFixed(2);
  }
  let v = clean(raw);
  if (!v) return "";
  v = v.replace(/[₪$€£]|ils|nis|usd|eur|gbp|ש"ח|ש״ח|שח/gi, "").replace(/\s/g, "");
  // "1,234.50" → thousands commas; "12,5" → a decimal comma.
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(v)) v = v.replace(/,/g, "");
  else if (/^\d+,\d{1,2}$/.test(v)) v = v.replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(v)) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n > PRODUCT_LIMITS.maxPrice) return null;
  return (Math.round(n * 100) / 100).toFixed(2);
}

export interface NormalizedProduct {
  name: string;
  description: string | null;
  sku: string | null;
  barcode: string | null;
  unitPrice: string | null;
  priceIncludesVat: boolean;
  currency: string;
  unit: string | null;
  kind: ProductKindValue;
  active: boolean;
}

/**
 * Clean and check a full product. Every write path (form, API, MCP, import)
 * goes through this, so a row one path accepts is a row all of them accept.
 */
export function normalizeProduct(
  input: ProductFields,
): { ok: true; value: NormalizedProduct } | { ok: false; errors: ProductFieldError[] } {
  const errors: ProductFieldError[] = [];
  const name = normalizeProductName(input.name);
  if (!name) errors.push("name_required");
  else if (name.length > PRODUCT_LIMITS.name) errors.push("name_too_long");

  const description = clean(input.description);
  if (description.length > PRODUCT_LIMITS.description) errors.push("description_too_long");

  const sku = clean(input.sku);
  if (sku.length > PRODUCT_LIMITS.sku) errors.push("sku_too_long");

  const barcode = normalizeBarcode(input.barcode);
  if (barcode && !isValidBarcode(barcode)) errors.push("barcode_invalid");

  const price = parsePrice(input.unitPrice);
  if (price === null) errors.push("price_invalid");

  const currency = clean(input.currency ?? "ILS").toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) errors.push("currency_invalid");

  const unit = clean(input.unit);
  if (unit.length > PRODUCT_LIMITS.unit) errors.push("unit_too_long");

  const kind = input.kind ?? "service";
  if (!PRODUCT_KIND_VALUES.includes(kind)) errors.push("kind_invalid");

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      name,
      description: description || null,
      sku: sku || null,
      barcode: barcode || null,
      unitPrice: price || null,
      priceIncludesVat: price ? Boolean(input.priceIncludesVat) : false,
      currency,
      unit: unit || null,
      kind,
      active: input.active ?? true,
    },
  };
}

// ---------------------------------------------------------------------------
// Price on a document line

function round(n: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round((n + Number.EPSILON) * f) / f;
}

/**
 * The before-VAT unit price a document line gets for a product.
 *
 * Document lines are always before VAT. A price saved "including VAT" is
 * divided by (1 + rate) and kept at 4 decimals, not 2: the document rounds
 * its totals, and with 84.7458 a shelf price of 100 comes back to exactly
 * 100.00, where 84.75 would drift to 100.01.
 *
 * `documentVatRate` is the document's own rate (18, or 0 when the document
 * carries no VAT — an Osek Patur, an export). At 0 nothing is taken out:
 * the saved price is what the customer pays.
 */
export function lineUnitPriceFor(
  product: { unitPrice: string | number | null; priceIncludesVat: boolean },
  documentVatRate: number,
): number | null {
  if (product.unitPrice == null || product.unitPrice === "") return null;
  const price = Number(product.unitPrice);
  if (!Number.isFinite(price)) return null;
  if (!product.priceIncludesVat || documentVatRate <= 0) return round(price, 2);
  return round(price / (1 + documentVatRate / 100), 4);
}

/**
 * The same, for a document in `documentCurrency`. A price saved in another
 * currency is converted through the shekel with `ratesToIls` (ILS per one
 * unit, the Bank of Israel rates the document form already holds). Returns
 * null when the product has no price or a needed rate is missing — the
 * caller then leaves the price for the user to type.
 */
export function lineUnitPriceInCurrency(
  product: { unitPrice: string | number | null; priceIncludesVat: boolean; currency: string },
  documentVatRate: number,
  documentCurrency: string,
  ratesToIls: Partial<Record<string, number>> | undefined,
): number | null {
  const price = lineUnitPriceFor(product, documentVatRate);
  if (price == null) return null;
  const from = product.currency.toUpperCase();
  const to = documentCurrency.toUpperCase();
  if (from === to) return price;
  const rateOf = (cur: string) => (cur === "ILS" ? 1 : ratesToIls?.[cur]);
  const fromRate = rateOf(from);
  const toRate = rateOf(to);
  if (!fromRate || !toRate || fromRate <= 0 || toRate <= 0) return null;
  // Same precision rule as above: 4 decimals only where VAT was taken out.
  const decimals = product.priceIncludesVat && documentVatRate > 0 ? 4 : 2;
  return round((price * fromRate) / toRate, decimals);
}

/** A product's price shown both ways, for lists and the picker. */
export function priceBothWays(
  product: { unitPrice: string | number | null; priceIncludesVat: boolean },
  vatRate: number,
): { beforeVat: number; withVat: number } | null {
  if (product.unitPrice == null || product.unitPrice === "") return null;
  const price = Number(product.unitPrice);
  if (!Number.isFinite(price)) return null;
  if (product.priceIncludesVat) {
    return { beforeVat: round(price / (1 + vatRate / 100), 2), withVat: round(price, 2) };
  }
  return { beforeVat: round(price, 2), withVat: round(price * (1 + vatRate / 100), 2) };
}

// ---------------------------------------------------------------------------
// Search (the picker and the items page filter the same way)

export interface SearchableProduct {
  name: string;
  description: string | null;
  sku: string | null;
  barcode: string | null;
}

/**
 * Rank of a product for a query, lower is better; -1 means no match.
 *   0  exact SKU or barcode (a scanner types the whole code)
 *   1  name starts with the query
 *   2  SKU or barcode starts with the query
 *   3  a word in the name starts with it
 *   4  anywhere in name, SKU or description
 */
export function productMatchRank(p: SearchableProduct, query: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 4;
  const name = p.name.toLowerCase();
  const sku = (p.sku ?? "").toLowerCase();
  const barcode = p.barcode ?? "";
  const digits = q.replace(/[\s-]/g, "");
  if (sku === q || (barcode && barcode === digits)) return 0;
  if (name.startsWith(q)) return 1;
  if (sku.startsWith(q) || (digits && /^\d+$/.test(digits) && barcode.startsWith(digits))) return 2;
  if (name.split(/\s+/).some((w) => w.startsWith(q))) return 3;
  if (name.includes(q) || sku.includes(q) || (p.description ?? "").toLowerCase().includes(q)) return 4;
  return -1;
}

/**
 * Filter and order products for a query. Ties keep the incoming order, so a
 * caller that passes "most used first" gets that within each rank.
 */
export function searchProducts<T extends SearchableProduct>(
  list: readonly T[],
  query: string,
  limit: number,
): T[] {
  const ranked: { p: T; rank: number; i: number }[] = [];
  list.forEach((p, i) => {
    const rank = productMatchRank(p, query);
    if (rank >= 0) ranked.push({ p, rank, i });
  });
  ranked.sort((a, b) => a.rank - b.rank || a.i - b.i);
  return ranked.slice(0, limit).map((r) => r.p);
}

// ---------------------------------------------------------------------------
// Duplicates (bulk API and file import)

export type ProductMatchedBy = "sku" | "barcode" | "name";

export interface ProductDedupeCandidate {
  name: string;
  sku: string | null;
  barcode: string | null;
}

/**
 * Priority, first match wins: SKU (case-insensitive), then barcode, then the
 * exact name (trimmed, single-spaced, case-insensitive).
 *
 * A name only matches when neither side contradicts it with a code: an item
 * carrying SKU "B" is a different product from the existing "Shirt" with
 * SKU "A", even though the names are equal — names are not unique here.
 */
export class ProductDedupeIndex<Id = string> {
  private bySku = new Map<string, Id>();
  private byBarcode = new Map<string, Id>();
  private byName = new Map<string, { id: Id; sku: string; barcode: string }>();

  add(id: Id, c: ProductDedupeCandidate): void {
    const sku = skuKey(c.sku);
    const barcode = normalizeBarcode(c.barcode);
    const name = productNameKey(c.name);
    if (sku && !this.bySku.has(sku)) this.bySku.set(sku, id);
    if (barcode && !this.byBarcode.has(barcode)) this.byBarcode.set(barcode, id);
    if (name && !this.byName.has(name)) this.byName.set(name, { id, sku, barcode });
  }

  find(c: ProductDedupeCandidate): { id: Id; by: ProductMatchedBy } | null {
    const sku = skuKey(c.sku);
    if (sku) {
      const id = this.bySku.get(sku);
      if (id !== undefined) return { id, by: "sku" };
    }
    const barcode = normalizeBarcode(c.barcode);
    if (barcode) {
      const id = this.byBarcode.get(barcode);
      if (id !== undefined) return { id, by: "barcode" };
    }
    const hit = this.byName.get(productNameKey(c.name));
    if (!hit) return null;
    if (sku && hit.sku && sku !== hit.sku) return null;
    if (barcode && hit.barcode && barcode !== hit.barcode) return null;
    return { id: hit.id, by: "name" };
  }
}
