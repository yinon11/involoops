import type { ProductRow } from "@/db/schema";
import { STATUTORY_VAT_RATE } from "@/lib/documents/vat";
import { lineUnitPriceFor } from "@/lib/products/rules";

/**
 * Public-API representation of a product (saved item). snake_case JSON; ISO
 * timestamps. Shared by the REST routes and the MCP tools.
 */
export function serializeProduct(row: ProductRow) {
  return {
    object: "product" as const,
    id: row.id,
    name: row.name,
    description: row.description,
    sku: row.sku,
    barcode: row.barcode,
    unit_price: row.unitPrice == null ? null : Number(row.unitPrice),
    price_includes_vat: row.priceIncludesVat,
    /**
     * The before-VAT unit price for a line on a document that charges VAT
     * at the statutory rate — `unit_price` itself unless it includes VAT.
     * Up to 4 decimals so a shelf price totals back exactly. On a document
     * without VAT, use `unit_price` as is.
     */
    line_unit_price: lineUnitPriceFor(row, STATUTORY_VAT_RATE),
    currency: row.currency,
    unit: row.unit,
    kind: row.kind,
    active: row.active,
    created_at: row.createdAt?.toISOString() ?? null,
    updated_at: row.updatedAt?.toISOString() ?? null,
  };
}
