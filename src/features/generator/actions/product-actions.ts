"use server";

import { revalidatePath } from "next/cache";
import { requireActorUserId as requireUserId } from "@/lib/team/enforce";
import {
  getProduct,
  insertProduct,
  listProducts,
  productUsageCounts,
  ProductCodeConflictError,
  ProductValidationError,
  updateProductFields,
} from "@/lib/products/service";
import type { ProductFieldError, ProductFields } from "@/lib/products/rules";
import type { ProductRow } from "@/db/schema";

/**
 * Saved items for outbound documents. They are part of writing a document,
 * so they ride on the outbound capabilities rather than a pair of their own:
 * whoever may view documents may read the list, whoever may create documents
 * may change it.
 */

/** What the browser gets: no account id, price as a plain string. */
export interface ProductView {
  id: string;
  name: string;
  description: string | null;
  sku: string | null;
  barcode: string | null;
  unitPrice: string | null;
  priceIncludesVat: boolean;
  currency: string;
  unit: string | null;
  kind: "service" | "goods";
  active: boolean;
}

function toView(row: ProductRow): ProductView {
  return {
    id: row.id,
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

export type ProductSaveResult =
  | { ok: true; product: ProductView }
  | { ok: false; error: "validation"; fields: ProductFieldError[] }
  | { ok: false; error: "sku_taken" | "barcode_taken" | "not_found" };

function saveFailure(err: unknown): ProductSaveResult {
  if (err instanceof ProductValidationError) {
    return { ok: false, error: "validation", fields: err.errors };
  }
  if (err instanceof ProductCodeConflictError) {
    return { ok: false, error: err.field === "barcode" ? "barcode_taken" : "sku_taken" };
  }
  throw err;
}

function revalidate() {
  revalidatePath("/outbound/products");
  revalidatePath("/outbound/new");
}

/** Every product of the account, archived ones included, for the items page. */
export async function getProducts(): Promise<ProductView[]> {
  const userId = await requireUserId("view_outbound");
  return (await listProducts(userId, { includeArchived: true })).map(toView);
}

/**
 * Active products for the document form's picker, the ones this account
 * actually puts on documents first.
 */
export async function getProductsForPicker(): Promise<ProductView[]> {
  const userId = await requireUserId("view_outbound");
  const [rows, usage] = await Promise.all([listProducts(userId), productUsageCounts(userId)]);
  return rows
    .map((row, i) => ({ row, i, uses: usage.get(row.id) ?? 0 }))
    .sort((a, b) => b.uses - a.uses || a.i - b.i)
    .map((r) => toView(r.row));
}

export async function createProduct(data: ProductFields): Promise<ProductSaveResult> {
  const userId = await requireUserId("manage_outbound");
  try {
    const row = await insertProduct(userId, data);
    revalidate();
    return { ok: true, product: toView(row) };
  } catch (err) {
    return saveFailure(err);
  }
}

export async function updateProduct(
  id: string,
  data: Partial<ProductFields>,
): Promise<ProductSaveResult> {
  const userId = await requireUserId("manage_outbound");
  try {
    const row = await updateProductFields(userId, id, data);
    if (!row) return { ok: false, error: "not_found" };
    revalidate();
    return { ok: true, product: toView(row) };
  } catch (err) {
    return saveFailure(err);
  }
}

/** Archive or restore. Products are never deleted: document lines refer to them. */
export async function setProductActive(id: string, active: boolean): Promise<ProductSaveResult> {
  const userId = await requireUserId("manage_outbound");
  const before = await getProduct(userId, id);
  if (!before) return { ok: false, error: "not_found" };
  return updateProduct(id, { active });
}
