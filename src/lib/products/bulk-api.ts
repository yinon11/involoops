import "server-only";

/**
 * `POST /v1/products/bulk` and the MCP `bulk_create_products` tool share
 * this: validate each item like `POST /products` does, then create / match
 * through the same service the file import uses.
 */

import { productCreateSchema, type ProductCreate } from "@/lib/api/schemas";
import { normalizeProduct, type NormalizedProduct, type ProductFields } from "./rules";
import { bulkUpsertProducts, type ProductDuplicateMode } from "./service";

export type ProductBulkApiItemResult =
  | { index: number; status: "created" | "updated"; id: string; matched_by?: string }
  | { index: number; status: "skipped"; id: string; matched_by: string }
  | {
      index: number;
      status: "failed";
      error: { code: string; title: string; errors?: { path: string; message: string }[] };
    };

export interface ProductBulkApiResponse {
  object: "bulk_result";
  on_duplicate: ProductDuplicateMode;
  summary: { created: number; updated: number; skipped: number; failed: number };
  data: ProductBulkApiItemResult[];
}

/** API body (snake_case) → service fields. Absent keys stay absent. */
export function productFieldsFromApi(b: Partial<ProductCreate>): Partial<ProductFields> {
  const out: Partial<ProductFields> = {};
  if (b.name !== undefined) out.name = b.name;
  if (b.description !== undefined) out.description = b.description;
  if (b.sku !== undefined) out.sku = b.sku;
  if (b.barcode !== undefined) out.barcode = b.barcode;
  if (b.unit_price !== undefined) out.unitPrice = b.unit_price;
  if (b.price_includes_vat !== undefined) out.priceIncludesVat = b.price_includes_vat;
  if (b.currency !== undefined) out.currency = b.currency;
  if (b.unit !== undefined) out.unit = b.unit;
  if (b.kind !== undefined) out.kind = b.kind;
  if (b.active !== undefined) out.active = b.active;
  return out;
}

const FIELD_OF_ERROR: Record<string, string> = {
  name_required: "name",
  name_too_long: "name",
  description_too_long: "description",
  sku_too_long: "sku",
  barcode_invalid: "barcode",
  price_invalid: "unit_price",
  currency_invalid: "currency",
  unit_too_long: "unit",
  kind_invalid: "kind",
};

/** Field errors from `normalizeProduct` as API `errors[]` entries. */
export function productErrorsForApi(errors: readonly string[]) {
  return errors.map((code) => ({ path: FIELD_OF_ERROR[code] ?? "", message: code }));
}

export async function runProductBulk(
  userId: string,
  items: readonly unknown[],
  mode: ProductDuplicateMode,
): Promise<ProductBulkApiResponse> {
  const data: (ProductBulkApiItemResult | null)[] = items.map(() => null);
  const valid: { index: number; input: NormalizedProduct }[] = [];

  items.forEach((raw, index) => {
    const fail = (errors: { path: string; message: string }[]) => {
      data[index] = {
        index,
        status: "failed",
        error: { code: "validation_failed", title: "Item failed validation", errors },
      };
    };
    const parsed = productCreateSchema.safeParse(raw);
    if (!parsed.success) {
      fail(parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
      return;
    }
    const norm = normalizeProduct(productFieldsFromApi(parsed.data) as ProductFields);
    if (!norm.ok) {
      fail(productErrorsForApi(norm.errors));
      return;
    }
    valid.push({ index, input: norm.value });
  });

  const outcomes = await bulkUpsertProducts(
    userId,
    valid.map((v) => v.input),
    mode,
  );
  valid.forEach((v, i) => {
    const o = outcomes[i];
    if (o.status === "created") data[v.index] = { index: v.index, status: "created", id: o.id };
    else if (o.status === "updated") data[v.index] = { index: v.index, status: "updated", id: o.id, matched_by: o.matchedBy };
    else if (o.status === "skipped") data[v.index] = { index: v.index, status: "skipped", id: o.id, matched_by: o.matchedBy };
    else
      data[v.index] = {
        index: v.index,
        status: "failed",
        error:
          o.error === "code_conflict"
            ? { code: "conflict", title: "Another item already has this SKU or barcode" }
            : { code: "internal_error", title: "Could not save this item; retry it" },
      };
  });

  const results = data as ProductBulkApiItemResult[];
  const summary = { created: 0, updated: 0, skipped: 0, failed: 0 };
  for (const r of results) summary[r.status]++;
  return { object: "bulk_result", on_duplicate: mode, summary, data: results };
}
