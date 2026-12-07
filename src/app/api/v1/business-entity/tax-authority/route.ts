import type { NextRequest } from "next/server";
import { runApiRoute } from "@/lib/api/handler";
import { ApiError, apiErrors } from "@/lib/api/errors";
import { getBusinessEntityForUserOrNull } from "@/lib/rbac/current-business-entity";
import { AuthorizationError, requirePermission } from "@/lib/rbac/authorize";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { initiateAuthorization } from "@/lib/shaam/authorization";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/v1/business-entity/tax-authority
 *
 * Starts the gov.il grant and returns the address the phone should open.
 * The tax authority sends the browser back to this site afterwards.
 */
export async function POST(req: NextRequest) {
  return runApiRoute(req, { scopes: ["shaam:read"] }, async ({ ctx }) => {
    const entity = await getBusinessEntityForUserOrNull(ctx.user.id);
    if (!entity) throw apiErrors.notFound("Business entity");
    try {
      await requirePermission({
        userId: ctx.user.id,
        businessEntityId: entity.id,
        permission: PERMISSIONS.ITA_INTEGRATION_MANAGE,
        route: "api.tax-authority",
      });
      const started = await initiateAuthorization({
        businessEntityId: entity.id,
        actorUserId: ctx.user.id,
      });
      return {
        status: 200,
        body: { authorization_url: started.authorizationUrl },
      };
    } catch (err) {
      if (err instanceof AuthorizationError) {
        throw apiErrors.notFound("Business entity");
      }
      if (err instanceof ApiError) throw err;
      console.error("[tax-authority] could not start authorization", err);
      throw new ApiError({
        code: "upstream_unavailable",
        status: 503,
        title: "The Tax Authority connection could not be started",
      });
    }
  });
}
