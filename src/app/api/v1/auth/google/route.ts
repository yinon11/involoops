import type { NextRequest } from "next/server";
import { ApiError, apiErrors, problemResponse } from "@/lib/api/errors";
import { deviceGoogleSchema } from "@/lib/api/schemas";
import { readOrCreateRequestId } from "@/lib/api/request-id";
import { clientIpFromRequest, enforceRateLimit } from "@/lib/rate-limit";
import {
  googleDeviceRedirectUri,
  googleOAuthConfigured,
  loginWithGoogleCode,
} from "@/lib/api/google-device-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/v1/auth/google
 *
 * Public client id and the redirect URI the phone must send Google.
 * The client secret stays on the server.
 */
export async function GET(req: NextRequest) {
  const requestId = readOrCreateRequestId(req);
  if (!googleOAuthConfigured()) {
    return Response.json(
      { enabled: false },
      { status: 200, headers: { "x-request-id": requestId } },
    );
  }
  return Response.json(
    {
      enabled: true,
      client_id: process.env.AUTH_GOOGLE_ID!.trim(),
      redirect_uri: googleDeviceRedirectUri(req),
    },
    { status: 200, headers: { "x-request-id": requestId } },
  );
}

/**
 * POST /api/v1/auth/google
 *
 * Exchanges the phone's Google authorization code for a device session.
 * The code was issued for this server's redirect URI, then bounced back
 * to the app. PKCE binds it to the phone that started the request.
 */
export async function POST(req: NextRequest) {
  const requestId = readOrCreateRequestId(req);
  try {
    const ip = clientIpFromRequest(req);
    const ipLimit = await enforceRateLimit(`login:ip:${ip}`, 20, 5 * 60);
    if (!ipLimit.ok) {
      throw apiErrors.rateLimited(ipLimit.retryAfter, "Too many login attempts.");
    }

    let json: unknown;
    try {
      json = await req.json();
    } catch {
      throw apiErrors.malformedJson();
    }
    const parsed = deviceGoogleSchema.safeParse(json);
    if (!parsed.success) {
      throw new ApiError({
        code: "validation_failed",
        status: 422,
        title: "Validation failed",
        errors: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const result = await loginWithGoogleCode({
      code: parsed.data.code,
      codeVerifier: parsed.data.code_verifier,
      redirectUri: googleDeviceRedirectUri(req),
      deviceName: parsed.data.device_name?.trim() || "InvoLoops phone",
      ip,
      locale: parsed.data.locale ?? null,
    });

    return Response.json(
      {
        access_token: result.accessToken,
        refresh_token: result.refreshToken,
        token_type: "Bearer",
        expires_in: result.expiresIn,
        user: result.user,
      },
      { status: 200, headers: { "x-request-id": requestId } },
    );
  } catch (err) {
    if (err instanceof ApiError) return problemResponse(err, requestId);
    console.error("[device-google] unhandled", { requestId, err });
    return problemResponse(apiErrors.internal(), requestId);
  }
}
