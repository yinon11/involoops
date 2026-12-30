import { z } from "zod";
import {
  outboundInvoiceCreateSchema,
  outboundInvoiceDraftPatchSchema,
  refineOutboundInvoicePayments,
} from "@/lib/api/schemas";
import {
  MAX_INVOICE_LINES,
  MAX_LINE_DESCRIPTION_LENGTH,
} from "@/lib/documents/invoice-limits";
import { PRODUCT_LIMITS } from "@/lib/products/rules";

/**
 * MCP line item. Storage and the REST API keep `unitPrice`. These tools
 * speak `unit_price` and translate at this boundary.
 */
const mcpLineItem = z
  .object({
    description: z
      .string()
      .min(1)
      .max(MAX_LINE_DESCRIPTION_LENGTH)
      .describe("Line description printed on the invoice."),
    quantity: z
      .number()
      .positive()
      .describe("Quantity (units, hours, etc.). Must be > 0."),
    unit_price: z
      .number()
      .min(0)
      .describe("Unit price excluding VAT, in the invoice currency."),
    total: z
      .number()
      .min(0)
      .describe(
        "Line subtotal excluding VAT (`quantity * unit_price`). The server " +
          "re-derives totals; this is sent for validation and SHAAM canonicalisation.",
      ),
    product_id: z
      .string()
      .uuid()
      .describe(
        "Optional saved item this line was filled from (`list_products`). A " +
          "reference only: `description` and `unit_price` are still required " +
          "and may differ from the item. Use the item's `line_unit_price` as " +
          "`unit_price` on a document with VAT. Must belong to the account.",
      )
      .optional(),
    sku: z
      .string()
      .max(PRODUCT_LIMITS.sku)
      .describe("Alternative to `product_id`: the saved item's SKU. An unknown SKU is refused.")
      .optional(),
  })
  .describe("A single line on the invoice. Use `unit_price`.");

const mcpLineItems = z
  .array(mcpLineItem)
  .min(1)
  .max(MAX_INVOICE_LINES);

// Rebuild from the REST field shape. `.extend()` / `.safeExtend()` cannot
// replace `items` here: the create schema is refined, and the replacement
// line type is not assignable to the stored `unitPrice` line.
export const mcpOutboundInvoiceCreateSchema = z
  .object({
    ...outboundInvoiceCreateSchema.shape,
    items: mcpLineItems.describe(
      "Line items. At least one, capped at 50. Each line uses `unit_price`.",
    ),
  })
  .superRefine(refineOutboundInvoicePayments);

export const mcpOutboundInvoiceDraftPatchSchema = z.object({
  ...outboundInvoiceDraftPatchSchema.shape,
  items: mcpLineItems
    .describe(
      "Replacement line items. Replaces the entire list. Each line uses `unit_price`.",
    )
    .optional(),
});

type McpLineInput = {
  description: string;
  quantity: number;
  unit_price: number;
  total: number;
  product_id?: string;
  sku?: string;
};

/** Persist MCP lines with the stored camelCase keys. */
export function lineItemsForStorage(items: McpLineInput[]) {
  return items.map(({ unit_price, product_id, ...rest }) => ({
    ...rest,
    unitPrice: unit_price,
    ...(product_id ? { productId: product_id } : {}),
  }));
}

type StoredLine = {
  unitPrice?: number;
  unit_price?: number;
  productId?: string;
  [key: string]: unknown;
};

/** MCP responses use `unit_price` and `product_id`. The stored keys are not returned. */
export function toMcpOutboundInvoice<T>(payload: T): T {
  if (payload == null || typeof payload !== "object" || !("items" in payload)) {
    return payload;
  }
  const items = (payload as { items?: unknown }).items;
  if (!Array.isArray(items)) return payload;
  return {
    ...payload,
    items: items.map((item) => {
      if (!item || typeof item !== "object") return item;
      const { unitPrice, productId, ...rest } = item as StoredLine;
      return {
        ...rest,
        unit_price: unitPrice ?? rest.unit_price,
        ...(productId ? { product_id: productId } : {}),
      };
    }),
  };
}
