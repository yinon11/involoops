import type { NextRequest } from "next/server";
import { db } from "@/db";
import { products } from "@/db/schema";
import { and, desc, eq, lt, or } from "drizzle-orm";
import { runApiRoute } from "@/lib/api/handler";
import { buildPage, parsePaginationParams } from "@/lib/api/pagination";
import { serializeProduct } from "@/lib/api/serializers/product";
import { productCreateSchema } from "@/lib/api/schemas";
import { productApiError } from "@/lib/products/api-errors";
import { productFieldsFromApi } from "@/lib/products/bulk-api";
import type { ProductFields } from "@/lib/products/rules";
import { insertProduct, productSearchFilter } from "@/lib/products/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/v1/products — cursor-paginated list of saved items. `q` matches
 * name, SKU, barcode and description; archived items are left out unless
 * `include_archived=true`.
 */
export async function GET(req: NextRequest) {
  return runApiRoute(req, { scopes: ["products:read"] }, async ({ ctx, url }) => {
    const { limit, cursor } = parsePaginationParams(url);
    const q = url.searchParams.get("q")?.trim() ?? "";
    const includeArchived = url.searchParams.get("include_archived") === "true";

    const filters = [eq(products.userId, ctx.user.id)];
    if (!includeArchived) filters.push(eq(products.active, true));
    if (q.length > 0) filters.push(productSearchFilter(q));
    if (cursor) {
      const cursorDate = new Date(cursor.k);
      if (!isNaN(cursorDate.getTime())) {
        filters.push(
          or(
            lt(products.createdAt, cursorDate),
            and(eq(products.createdAt, cursorDate), lt(products.id, cursor.id)),
          )!,
        );
      }
    }

    const rows = await db
      .select()
      .from(products)
      .where(and(...filters))
      .orderBy(desc(products.createdAt), desc(products.id))
      .limit(limit + 1);

    return {
      status: 200,
      body: buildPage(rows.map(serializeProduct), limit, (r) => r.created_at ?? ""),
    };
  });
}

/** POST /api/v1/products — create. Idempotency-Key required. */
export async function POST(req: NextRequest) {
  return runApiRoute(
    req,
    { scopes: ["products:write"], body: productCreateSchema, idempotency: "required" },
    async ({ ctx, body }) => {
      try {
        const row = await insertProduct(ctx.user.id, productFieldsFromApi(body) as ProductFields);
        return { status: 201, body: serializeProduct(row) };
      } catch (err) {
        throw productApiError(err) ?? err;
      }
    },
  );
}
