import "server-only";

/**
 * The one place a product row is written or resolved. The in-app actions,
 * the REST API (`/v1/products`), the MCP tools and the file import all go
 * through here, so validation and duplicate handling stay identical.
 *
 * Scoped to one account (`userId`) by construction: every query carries
 * `products.user_id = userId`.
 */

import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { products, type ProductRow } from "@/db/schema";
import type { OutboundLineItem } from "@/db/schema/outbound-invoices";
import { postgresSqlState } from "@/lib/postgres-errors";
import {
  normalizeBarcode,
  normalizeProduct,
  ProductDedupeIndex,
  productNameKey,
  skuKey,
  type NormalizedProduct,
  type ProductFieldError,
  type ProductFields,
  type ProductMatchedBy,
} from "./rules";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;

export class ProductValidationError extends Error {
  readonly errors: ProductFieldError[];
  constructor(errors: ProductFieldError[]) {
    super(`Invalid product: ${errors.join(", ")}`);
    this.errors = errors;
  }
}

/** Another product in the account already has this SKU or barcode. */
export class ProductCodeConflictError extends Error {
  readonly field: "sku" | "barcode";
  constructor(field: "sku" | "barcode") {
    super(
      field === "sku"
        ? "Another item already has this SKU"
        : "Another item already has this barcode",
    );
    this.field = field;
  }
}

function conflictFrom(err: unknown): ProductCodeConflictError | null {
  if (postgresSqlState(err) !== "23505") return null;
  let current: unknown = err;
  for (let depth = 0; depth < 6 && current; depth++) {
    const c = current as { constraint_name?: unknown; constraint?: unknown; message?: unknown; cause?: unknown };
    const text = `${c.constraint_name ?? ""} ${c.constraint ?? ""} ${c.message ?? ""}`;
    if (text.includes("products_user_id_barcode_idx")) return new ProductCodeConflictError("barcode");
    if (text.includes("products_user_id_sku_idx")) return new ProductCodeConflictError("sku");
    current = c.cause;
  }
  return new ProductCodeConflictError("sku");
}

function toValues(v: NormalizedProduct) {
  return {
    name: v.name,
    description: v.description,
    sku: v.sku,
    barcode: v.barcode,
    unitPrice: v.unitPrice,
    priceIncludesVat: v.priceIncludesVat,
    currency: v.currency,
    unit: v.unit,
    kind: v.kind,
    active: v.active,
  };
}

export async function insertProduct(
  userId: string,
  data: ProductFields,
  exec: Executor = db,
): Promise<ProductRow> {
  const norm = normalizeProduct(data);
  if (!norm.ok) throw new ProductValidationError(norm.errors);
  try {
    const [row] = await exec
      .insert(products)
      .values({ userId, ...toValues(norm.value) })
      .returning();
    return row;
  } catch (err) {
    throw conflictFrom(err) ?? err;
  }
}

function fieldsOf(row: ProductRow): ProductFields {
  return {
    name: row.name,
    description: row.description,
    sku: row.sku,
    barcode: row.barcode,
    unitPrice: row.unitPrice,
    priceIncludesVat: row.priceIncludesVat,
    currency: row.currency,
    unit: row.unit,
    kind: row.kind,
    active: row.active,
  };
}

/**
 * Patch only the keys present in `patch` (undefined = leave as is). The
 * merged product is validated as a whole, so a patch can't leave a row the
 * create path would have refused.
 */
export async function updateProductFields(
  userId: string,
  id: string,
  patch: Partial<ProductFields>,
  exec: Executor = db,
): Promise<ProductRow | null> {
  if (!UUID.test(id)) return null;
  const [before] = await exec
    .select()
    .from(products)
    .where(and(eq(products.id, id), eq(products.userId, userId)))
    .limit(1);
  if (!before) return null;

  const merged: ProductFields = fieldsOf(before);
  for (const [k, v] of Object.entries(patch)) {
    if (v !== undefined) (merged as unknown as Record<string, unknown>)[k] = v;
  }
  const norm = normalizeProduct(merged);
  if (!norm.ok) throw new ProductValidationError(norm.errors);
  try {
    const [row] = await exec
      .update(products)
      .set({ ...toValues(norm.value), updatedAt: new Date() })
      .where(and(eq(products.id, id), eq(products.userId, userId)))
      .returning();
    return row ?? null;
  } catch (err) {
    throw conflictFrom(err) ?? err;
  }
}

export async function getProduct(userId: string, id: string): Promise<ProductRow | null> {
  if (!UUID.test(id)) return null;
  const [row] = await db
    .select()
    .from(products)
    .where(and(eq(products.id, id), eq(products.userId, userId)))
    .limit(1);
  return row ?? null;
}

/** Substring match on name, SKU, barcode and description. */
export function productSearchFilter(q: string) {
  const like = "%" + q.toLowerCase().replace(/[\\%_]/g, (m) => "\\" + m) + "%";
  return or(
    sql`lower(${products.name}) LIKE ${like}`,
    sql`lower(coalesce(${products.sku}, '')) LIKE ${like}`,
    sql`coalesce(${products.barcode}, '') LIKE ${like}`,
    sql`lower(coalesce(${products.description}, '')) LIKE ${like}`,
  )!;
}

export async function listProducts(
  userId: string,
  opts: { includeArchived?: boolean } = {},
): Promise<ProductRow[]> {
  return db
    .select()
    .from(products)
    .where(
      opts.includeArchived
        ? eq(products.userId, userId)
        : and(eq(products.userId, userId), eq(products.active, true)),
    )
    .orderBy(asc(products.name), asc(products.id));
}

/**
 * How many lines used each product over the account's recent documents, so
 * the picker can open on the ones this business actually sells. Bounded to
 * the newest 300 documents: it runs on every "new document" page load.
 */
export async function productUsageCounts(userId: string): Promise<Map<string, number>> {
  const rows = await db.execute<{ product_id: string; uses: number }>(sql`
    SELECT elem->>'productId' AS product_id, count(*)::int AS uses
    FROM (
      SELECT items FROM outbound_invoices
      WHERE user_id = ${userId}
      ORDER BY created_at DESC
      LIMIT 300
    ) recent, jsonb_array_elements(recent.items) AS elem
    WHERE elem->>'productId' IS NOT NULL
    GROUP BY 1
  `);
  return new Map([...rows].map((r) => [r.product_id, Number(r.uses)]));
}

// ---------------------------------------------------------------------------
// Document lines

export class UnknownLineProductError extends Error {
  readonly lineIndex: number;
  readonly reference: string;
  constructor(lineIndex: number, reference: string) {
    super(`Line ${lineIndex + 1}: no item matches "${reference}" in this account`);
    this.lineIndex = lineIndex;
    this.reference = reference;
  }
}

/**
 * Check and complete the product references on document lines before they
 * are stored.
 *
 * A line may carry `productId`, or a `sku` to look one up. Either must name
 * a product of this account — a line can never point at another tenant's
 * row, and an unknown reference is an error rather than a silent free-text
 * line. `sku` and `unit` are then stamped from the product, so what the Tax
 * Authority export later reads is the catalogue's value, not the caller's.
 *
 * Description, quantity and price are left exactly as sent: the line is a
 * copy the caller may have edited for this document.
 *
 * Lines with no reference pass through with any stray `sku` / `unit` /
 * `productId` keys removed.
 */
export async function resolveLineProducts(
  userId: string,
  items: readonly OutboundLineItem[],
  exec: Executor = db,
): Promise<OutboundLineItem[]> {
  const ids = new Set<string>();
  const skus = new Set<string>();
  items.forEach((item, i) => {
    if (item.productId != null && item.productId !== "") {
      if (typeof item.productId !== "string" || !UUID.test(item.productId)) {
        throw new UnknownLineProductError(i, String(item.productId));
      }
      ids.add(item.productId.toLowerCase());
    } else if (typeof item.sku === "string" && skuKey(item.sku)) {
      skus.add(skuKey(item.sku));
    }
  });

  const strip = (item: OutboundLineItem): OutboundLineItem => {
    const rest = { ...item };
    delete rest.productId;
    delete rest.sku;
    delete rest.unit;
    return rest;
  };
  if (ids.size === 0 && skus.size === 0) return items.map(strip);

  const conds = [];
  if (ids.size) conds.push(inArray(products.id, [...ids]));
  if (skus.size) conds.push(inArray(sql`lower(${products.sku})`, [...skus]));
  const rows = await exec
    .select({ id: products.id, sku: products.sku, unit: products.unit })
    .from(products)
    .where(and(eq(products.userId, userId), or(...conds)));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const bySku = new Map(rows.filter((r) => r.sku).map((r) => [skuKey(r.sku), r]));

  return items.map((item, i) => {
    const base = strip(item);
    let row;
    if (item.productId) {
      row = byId.get(item.productId.toLowerCase());
      if (!row) throw new UnknownLineProductError(i, item.productId);
    } else if (typeof item.sku === "string" && skuKey(item.sku)) {
      row = bySku.get(skuKey(item.sku));
      if (!row) throw new UnknownLineProductError(i, item.sku);
    } else {
      return base;
    }
    return {
      ...base,
      productId: row.id,
      ...(row.sku ? { sku: row.sku } : {}),
      ...(row.unit ? { unit: row.unit } : {}),
    };
  });
}

// ---------------------------------------------------------------------------
// Bulk

export type ProductDuplicateMode = "skip" | "update";

export type ProductBulkItemResult =
  | { status: "created"; id: string }
  | { status: "updated"; id: string; matchedBy: ProductMatchedBy }
  | { status: "skipped"; id: string; matchedBy: ProductMatchedBy | "earlier_item" }
  | { status: "failed"; error: "code_conflict" | "write_failed" };

async function loadCandidates(userId: string, items: readonly NormalizedProduct[], exec: Executor) {
  const skus = [...new Set(items.map((i) => skuKey(i.sku)).filter(Boolean))];
  const barcodes = [...new Set(items.map((i) => normalizeBarcode(i.barcode)).filter(Boolean))];
  const names = [...new Set(items.map((i) => productNameKey(i.name)).filter(Boolean))];
  const conds = [];
  if (skus.length) conds.push(inArray(sql`lower(${products.sku})`, skus));
  if (barcodes.length) conds.push(inArray(products.barcode, barcodes));
  if (names.length) {
    conds.push(inArray(sql`lower(regexp_replace(btrim(${products.name}), '\\s+', ' ', 'g'))`, names));
  }
  if (!conds.length) return [];
  return exec
    .select({ id: products.id, name: products.name, sku: products.sku, barcode: products.barcode })
    .from(products)
    .where(and(eq(products.userId, userId), or(...conds)))
    // Oldest first, so when two rows share a name the match is stable.
    .orderBy(asc(products.createdAt), asc(products.id));
}

/**
 * What an "update existing" writes. Empty cells never blank a field, and
 * `active` is not touched: re-importing a price list must not un-archive
 * what the user archived, nor archive anything.
 */
function nonEmptyPatch(p: NormalizedProduct): Partial<ProductFields> {
  const patch: Partial<ProductFields> = { name: p.name, kind: p.kind };
  if (p.description) patch.description = p.description;
  if (p.sku) patch.sku = p.sku;
  if (p.barcode) patch.barcode = p.barcode;
  if (p.unitPrice) {
    patch.unitPrice = p.unitPrice;
    patch.priceIncludesVat = p.priceIncludesVat;
    patch.currency = p.currency;
  }
  if (p.unit) patch.unit = p.unit;
  return patch;
}

/**
 * Create or match a batch of already-normalised products, in order.
 *
 * Each item is matched against the account's products and the items before
 * it (SKU → barcode → name). A match is skipped, or with `mode: "update"`
 * patched with the item's non-empty fields. Each write runs in its own
 * savepoint when the caller passes a transaction, so one failing row
 * doesn't roll back the batch.
 */
export async function bulkUpsertProducts(
  userId: string,
  items: readonly NormalizedProduct[],
  mode: ProductDuplicateMode,
  exec: Executor = db,
): Promise<ProductBulkItemResult[]> {
  const existing = await loadCandidates(userId, items, exec);
  const index = new ProductDedupeIndex<{ id: string; earlier: boolean }>();
  for (const c of existing) index.add({ id: c.id, earlier: false }, c);

  const run = (fn: (tx: Executor) => Promise<ProductBulkItemResult>): Promise<ProductBulkItemResult> =>
    exec === db ? fn(db) : (exec as Tx).transaction((sp) => fn(sp));

  const results: ProductBulkItemResult[] = [];
  for (const item of items) {
    const match = index.find(item);
    let result: ProductBulkItemResult;
    try {
      if (match && mode === "skip") {
        result = {
          status: "skipped",
          id: match.id.id,
          matchedBy: match.id.earlier ? "earlier_item" : match.by,
        };
      } else if (match) {
        result = await run(async (tx) => {
          const row = await updateProductFields(userId, match.id.id, nonEmptyPatch(item), tx);
          if (!row) return { status: "failed", error: "write_failed" } as const;
          return { status: "updated", id: row.id, matchedBy: match.by } as const;
        });
        if (result.status === "updated") index.add({ id: result.id, earlier: true }, item);
      } else {
        result = await run(async (tx) => {
          const row = await insertProduct(userId, item, tx);
          return { status: "created", id: row.id } as const;
        });
        if (result.status === "created") index.add({ id: result.id, earlier: true }, item);
      }
    } catch (err) {
      if (err instanceof ProductCodeConflictError) {
        result = { status: "failed", error: "code_conflict" };
      } else {
        console.error("[products] bulk write failed", {
          code: (err as { code?: string })?.code ?? (err as Error)?.name,
        });
        result = { status: "failed", error: "write_failed" };
      }
    }
    results.push(result);
  }
  return results;
}
