import type { NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const APP_RETURN = "involoops://auth";

/**
 * Google redirects the browser here. The authorization code is still bound
 * to the phone's PKCE verifier, so this route only hands it back to the app.
 * It never exchanges the code.
 */
export function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const error = req.nextUrl.searchParams.get("error");

  const params = new URLSearchParams();
  if (error && safeOAuthParam(error)) {
    params.set("error", error);
  } else if (code && state && safeOAuthParam(code) && safeOAuthParam(state)) {
    params.set("code", code);
    params.set("state", state);
  } else {
    params.set("error", "invalid_request");
  }

  const target = appReturnFromState(state);
  return new Response(null, {
    status: 302,
    headers: {
      location: `${target}${target.includes("?") ? "&" : "?"}${params.toString()}`,
      "cache-control": "no-store",
    },
  });
}

/**
 * Which app URL gets the code.
 *
 * The app puts its own return URL in the second half of `state`, because
 * inside Expo Go the project is hosted under Expo Go's `exp://host:port/--/`
 * and the `involoops://` scheme does not exist.
 *
 * Only those two shapes are honoured, and anything else falls back to the
 * app's own scheme — this must not become an open redirect. An `exp://`
 * target can only ever open Expo Go on a device that already has it, and the
 * code it carries is useless without the PKCE verifier, which never leaves
 * the phone that started the request.
 */
function appReturnFromState(state: string | null): string {
  if (!state) return APP_RETURN;
  const dot = state.indexOf(".");
  if (dot < 0) return APP_RETURN;
  let url: string;
  try {
    url = Buffer.from(state.slice(dot + 1), "base64url").toString("utf8");
  } catch {
    return APP_RETURN;
  }
  if (url.length > 512 || /[\s"'<>\\#]/.test(url)) return APP_RETURN;
  // The app's own scheme, or an Expo Go development URL.
  if (/^involoops:\/\/[a-z0-9/_-]*$/i.test(url)) return url;
  if (/^exp(\+[a-z0-9._-]+)?:\/\/[a-z0-9.:/_-]+$/i.test(url)) return url;
  return APP_RETURN;
}

function safeOAuthParam(value: string): boolean {
  return value.length > 0 && value.length <= 2048 && !/[\s&#?\\]/.test(value);
}
