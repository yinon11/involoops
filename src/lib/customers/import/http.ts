import "server-only";

/**
 * Shared shell for the in-app `/api/customers/import/*` route handlers:
 * session auth with the `manage_customers` team capability, a per-account
 * rate limit, and error → JSON mapping. The data account is the session's
 * user id (the account being acted as), so every query is tenant-scoped.
 */

import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { hasCap } from "@/lib/team/enforce";
import { BodyTooLargeError, readBodyCapped } from "@/lib/http/read-capped";
import { ImportFileError } from "./read-file";
import { ImportJobError } from "./job";

export async function withImportAuth(
  fn: (userId: string) => Promise<Response>,
  opts: { rateLimit?: boolean } = {},
): Promise<Response> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!(await hasCap("manage_customers"))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  if (opts.rateLimit !== false) {
    const limited = await enforceRateLimit(`customer-import:${userId}`, 60, 60);
    if (!limited.ok) {
      return NextResponse.json(
        { error: "rate_limited" },
        { status: 429, headers: { "Retry-After": String(limited.retryAfter) } },
      );
    }
  }
  try {
    return await fn(userId);
  } catch (err) {
    if (err instanceof ImportFileError) {
      const status = err.code === "too_large" ? 413 : 422;
      return NextResponse.json({ error: err.code }, { status });
    }
    if (err instanceof ImportJobError) {
      return NextResponse.json({ error: err.code }, { status: err.status });
    }
    console.error("[customer-import] unhandled", { name: (err as Error)?.name });
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}

/** The JSON bodies these routes take (mapping, options) are tiny. */
const MAX_JSON_BYTES = 64 * 1024;

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  let raw: Uint8Array;
  try {
    raw = await readBodyCapped(req, MAX_JSON_BYTES);
  } catch (err) {
    if (err instanceof BodyTooLargeError) throw new ImportJobError("too_large", 413);
    throw err;
  }
  try {
    const v = JSON.parse(new TextDecoder().decode(raw));
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    throw new ImportJobError("malformed_json");
  }
}

/** Read a multipart body, refusing it the moment it passes `maxBytes`. */
export async function readCappedFormData(req: Request, maxBytes: number): Promise<FormData> {
  let body: Uint8Array<ArrayBuffer>;
  try {
    body = await readBodyCapped(req, maxBytes);
  } catch (err) {
    if (err instanceof BodyTooLargeError) throw new ImportFileError("too_large");
    throw err;
  }
  if (body.byteLength === 0) throw new ImportJobError("missing_file");
  try {
    return await new Response(body, {
      headers: { "content-type": req.headers.get("content-type") ?? "" },
    }).formData();
  } catch {
    throw new ImportFileError("invalid_file");
  }
}
