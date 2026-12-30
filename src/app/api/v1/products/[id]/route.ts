import type { NextRequest } from "next/server";
import { runApiRoute } from "@/lib/api/handler";
import { apiErrors } from "@/lib/api/errors";
import { serializeProduct } from "@/lib/api/serializers/product";
import { productUpdateSchema } from "@/lib/api/schemas";
import { productApiError } from "@/lib/products/api-errors";
import { productFieldsFromApi } from "@/lib/products/bulk-api";
import { getProduct, updateProductFields } from "@/lib/products/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/v1/products/{id} */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return runApiRoute(req, { scopes: ["products:read"] }, async ({ ctx }) => {
    const row = await getProduct(ctx.user.id, id);
    if (!row) throw apiErrors.notFound("Product");
    return { status: 200, body: serializeProduct(row) };
  });
}

/** PATCH /api/v1/products/{id} — partial update. */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return runApiRoute(
    req,
    { scopes: ["products:write"], body: productUpdateSchema, idempotency: "supported" },
    async ({ ctx, body }) => {
      try {
        const row = await updateProductFields(ctx.user.id, id, productFieldsFromApi(body));
        if (!row) throw apiErrors.notFound("Product");
        return { status: 200, body: serializeProduct(row) };
      } catch (err) {
        throw productApiError(err) ?? err;
      }
    },
  );
}

/**
 * DELETE /api/v1/products/{id} — archives (`active: false`). The row stays,
 * because document lines and reports refer to it; `PATCH {"active": true}`
 * brings it back.
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return runApiRoute(
    req,
    { scopes: ["products:write"], idempotency: "supported" },
    async ({ ctx }) => {
      const row = await updateProductFields(ctx.user.id, id, { active: false });
      if (!row) throw apiErrors.notFound("Product");
      return { status: 204, body: null };
    },
  );
}
