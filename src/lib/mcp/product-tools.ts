import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { products } from "@/db/schema";
import { apiErrors } from "@/lib/api/errors";
import {
  productBulkMcpSchema,
  productCreateSchema,
  productUpdateSchema,
} from "@/lib/api/schemas";
import { serializeProduct } from "@/lib/api/serializers/product";
import { productApiError } from "@/lib/products/api-errors";
import { productFieldsFromApi, runProductBulk } from "@/lib/products/bulk-api";
import type { ProductFields } from "@/lib/products/rules";
import {
  getProduct,
  insertProduct,
  productSearchFilter,
  updateProductFields,
} from "@/lib/products/service";
import { enforceRateLimit } from "@/lib/rate-limit";
import { mutatingAnnotations, readOnlyAnnotations, withTitle } from "./annotations";
import { requireMcpAuth } from "./auth";
import { runTool } from "./respond";

const listProductsSchema = z.object({
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe("Max rows to return (default 25, max 100)"),
  q: z
    .string()
    .max(200)
    .optional()
    .describe(
      "Optional case-insensitive substring filter on name, SKU, barcode and description",
    ),
  include_archived: z
    .boolean()
    .optional()
    .describe("Include archived items (default false)"),
});

/**
 * Saved items ("products") for filling document lines. To put one on a
 * draft, send a normal line — `description`, `quantity`, `unit_price` (the
 * item's `line_unit_price` on a document with VAT) — plus `product_id`.
 */
export function registerProductTools(server: McpServer) {
  server.registerTool(
    "list_products",
    withTitle({
      title: "List Products",
      description:
        "List the account's saved items (products and services used to fill " +
        "invoice lines). Each item carries `unit_price`, whether it includes " +
        "VAT, and `line_unit_price`: the before-VAT price to use on a line. " +
        "Requires `products:read`.",
      inputSchema: listProductsSchema,
      annotations: readOnlyAnnotations,
    }),
    async (args, ctx) =>
      runTool(async () => {
        const { userId } = requireMcpAuth(ctx, ["products:read"]);
        const limit = args.limit ?? 25;
        const q = args.q?.trim() ?? "";
        const filters = [eq(products.userId, userId)];
        if (!args.include_archived) filters.push(eq(products.active, true));
        if (q) filters.push(productSearchFilter(q));
        const rows = await db
          .select()
          .from(products)
          .where(and(...filters))
          .orderBy(desc(products.createdAt), desc(products.id))
          .limit(limit);
        return { object: "list", data: rows.map(serializeProduct), count: rows.length };
      }),
  );

  server.registerTool(
    "get_product",
    withTitle({
      title: "Get Product",
      description: "Fetch a single saved item by id. Requires `products:read`.",
      inputSchema: z.object({ id: z.string().uuid().describe("Product UUID") }),
      annotations: readOnlyAnnotations,
    }),
    async (args, ctx) =>
      runTool(async () => {
        const { userId } = requireMcpAuth(ctx, ["products:read"]);
        const row = await getProduct(userId, args.id);
        if (!row) throw apiErrors.notFound("Product");
        return serializeProduct(row);
      }),
  );

  server.registerTool(
    "create_product",
    withTitle({
      title: "Create Product",
      description:
        "Save an item for reuse on document lines. Only `name` is required. " +
        "`sku` and `barcode` must each be unique in the account. Requires `products:write`.",
      inputSchema: productCreateSchema,
      annotations: mutatingAnnotations({ destructive: false, idempotent: false }),
    }),
    async (args, ctx) =>
      runTool(async () => {
        const { userId } = requireMcpAuth(ctx, ["products:write"]);
        try {
          const row = await insertProduct(userId, productFieldsFromApi(args) as ProductFields);
          return serializeProduct(row);
        } catch (err) {
          throw productApiError(err) ?? err;
        }
      }),
  );

  server.registerTool(
    "bulk_create_products",
    withTitle({
      title: "Bulk Create Products",
      description:
        "Create up to 500 saved items in one call — use this instead of calling " +
        "create_product in a loop. Each item has the create_product shape and " +
        "is validated on its own. Items matching an existing one (by sku, " +
        "then barcode, then case-insensitive name) are skipped, or updated " +
        "when `on_duplicate` is `update`. Returns per-item results in input " +
        "order. Requires `products:write`.",
      inputSchema: productBulkMcpSchema,
      annotations: mutatingAnnotations({ destructive: false, idempotent: false }),
    }),
    async (args, ctx) =>
      runTool(async () => {
        const { userId } = requireMcpAuth(ctx, ["products:write"]);
        const limited = await enforceRateLimit(`mcp-bulk-products:${userId}`, 10, 60);
        if (!limited.ok) {
          throw apiErrors.rateLimited(limited.retryAfter, "Too many bulk_create_products calls");
        }
        return runProductBulk(userId, args.products, args.on_duplicate ?? "skip");
      }),
  );

  server.registerTool(
    "update_product",
    withTitle({
      title: "Update Product",
      description:
        "Partially update a saved item. Send `active: false` to archive it, " +
        "`active: true` to restore. Documents already created are not changed. " +
        "Requires `products:write`.",
      inputSchema: productUpdateSchema.extend({
        id: z.string().uuid().describe("Product UUID"),
      }),
      annotations: mutatingAnnotations({ destructive: false, idempotent: true }),
    }),
    async (args, ctx) =>
      runTool(async () => {
        const { userId } = requireMcpAuth(ctx, ["products:write"]);
        const { id, ...body } = args;
        try {
          const row = await updateProductFields(userId, id, productFieldsFromApi(body));
          if (!row) throw apiErrors.notFound("Product");
          return serializeProduct(row);
        } catch (err) {
          throw productApiError(err) ?? err;
        }
      }),
  );
}
