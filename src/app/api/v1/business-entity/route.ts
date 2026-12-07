import type { NextRequest } from "next/server";
import { z } from "zod";
import { runApiRoute } from "@/lib/api/handler";
import { ApiError, apiErrors } from "@/lib/api/errors";
import { getBusinessEntityForUserOrNull } from "@/lib/rbac/current-business-entity";
import { serializeBusinessEntity } from "@/lib/api/serializers/business-entity";
import { taxAuthorityConnectionFor } from "@/lib/shaam/connection-state";
import { updateBusinessEntityForUser } from "@/features/generator/actions/business-entity-actions";
import { ENTITY_TYPES } from "@/db/schema/business-entities";
import { AuthorizationError } from "@/lib/rbac/authorize";

const businessPatchSchema = z.object({
  legal_name: z.string(),
  legal_name_en: z.string().optional(),
  osek_murshe: z.string().optional(),
  entity_type: z.enum(ENTITY_TYPES),
  address: z
    .object({
      street: z.string().optional(),
      city: z.string().optional(),
      zip: z.string().optional(),
      country: z.string().optional(),
    })
    .optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  tax_year_starts_month: z.number().int().min(1).max(12).optional(),
  default_vat_inclusive: z.boolean().optional(),
});

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/v1/business-entity
 *
 * The legal issuing entity tied to this user. v1 returns one entity
 * (multi-entity support will come with the multi-user RBAC rollout).
 *
 * Returns 404 if the user has not yet completed first-time business
 * details setup at /creator/business-details.
 *
 * `tax_authority` carries the Tax Authority (SHAAM) connection state, so a
 * client can show "Connected" without sending the user to the web app to
 * find out.
 */
export async function GET(req: NextRequest) {
  return runApiRoute(req, { scopes: ["me:read"] }, async ({ ctx }) => {
    const entity = await getBusinessEntityForUserOrNull(ctx.user.id);
    if (!entity) throw apiErrors.notFound("Business entity");
    const taxAuthority = await taxAuthorityConnectionFor(entity.id);
    return { status: 200, body: serializeBusinessEntity(entity, taxAuthority) };
  });
}

/** PATCH /api/v1/business-entity — create or update the caller's business. */
export async function PATCH(req: NextRequest) {
  return runApiRoute(
    req,
    { scopes: ["me:read"], body: businessPatchSchema },
    async ({ ctx, body }) => {
      let result;
      try {
        result = await updateBusinessEntityForUser(ctx.user.id, {
          legalName: body.legal_name,
          legalNameEn: body.legal_name_en ?? "",
          osekMurshe: body.osek_murshe,
          entityType: body.entity_type,
          address: body.address,
          phone: body.phone ?? "",
          email: body.email ?? "",
          taxYearStartsMonth: body.tax_year_starts_month ?? 1,
          defaultVatInclusive: body.default_vat_inclusive,
        });
      } catch (err) {
        if (err instanceof AuthorizationError) {
          throw apiErrors.notFound("Business entity");
        }
        throw err;
      }
      if (!result.ok) {
        throw new ApiError({
          code: "validation_failed",
          status: 422,
          title: result.error,
        });
      }
      const taxAuthority = await taxAuthorityConnectionFor(result.entity.id);
      return {
        status: 200,
        body: serializeBusinessEntity(result.entity, taxAuthority),
      };
    },
  );
}
