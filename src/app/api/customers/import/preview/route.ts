import { NextResponse, type NextRequest } from "next/server";
import { getLocale } from "@/lib/i18n/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { readCappedFormData, withImportAuth } from "@/lib/customers/import/http";
import { asLocale, createImportDraft } from "@/lib/customers/import/job";
import { MAX_IMPORT_FILE_BYTES } from "@/lib/customers/import/read-file";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Multipart overhead allowed on top of the 5 MB file. */
const MULTIPART_SLACK = 64 * 1024;

/**
 * POST /api/customers/import/preview — multipart `file`.
 *
 * Stores the file, checks the 5 MB / 5,000-row limits, and returns the
 * detected columns, a suggested mapping, a sample and the `importId`.
 */
export async function POST(req: NextRequest) {
  return withImportAuth(async (userId) => {
    // Each preview stores and parses a file of up to 5 MB, so it gets a
    // tighter budget than the shared 60/min of the other import routes.
    const limited = await enforceRateLimit(`customer-import-preview:${userId}`, 10, 60);
    if (!limited.ok) {
      return NextResponse.json(
        { error: "rate_limited" },
        { status: 429, headers: { "Retry-After": String(limited.retryAfter) } },
      );
    }
    const form = await readCappedFormData(req, MAX_IMPORT_FILE_BYTES + MULTIPART_SLACK);
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "missing_file" }, { status: 400 });
    }
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      return NextResponse.json({ error: "too_large" }, { status: 413 });
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const view = await createImportDraft(userId, file.name || "customers.csv", bytes, asLocale(await getLocale()));
    return NextResponse.json(view, { status: 201 });
  });
}
