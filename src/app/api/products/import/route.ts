import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { readCappedFormData } from "@/lib/customers/import/http";
import { parseImportFile } from "@/lib/customers/import/parse-in-worker";
import {
  detectKind,
  ImportFileError,
  MAX_IMPORT_FILE_BYTES,
} from "@/lib/customers/import/read-file";
import { planProductImport, type ProductRowProblem } from "@/lib/products/import-file";
import { bulkUpsertProducts } from "@/lib/products/service";
import { enforceRateLimit } from "@/lib/rate-limit";
import { hasCap } from "@/lib/team/enforce";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Multipart overhead allowed on top of the 5 MB file. */
const MULTIPART_SLACK = 64 * 1024;
/** Row problems sent back; the rest are only counted. */
const MAX_PROBLEMS_SHOWN = 50;

const FILE_ERRORS: Record<string, { error: string; status: number }> = {
  unsupported_type: { error: "unsupported_file", status: 422 },
  too_large: { error: "file_too_large", status: 413 },
  too_many_rows: { error: "too_many_rows", status: 422 },
  empty: { error: "empty_file", status: 422 },
};

type Problem = { row: number; codes: (ProductRowProblem | "code_conflict" | "write_failed")[]; duplicateOf?: number };

/**
 * POST /api/products/import — multipart `file`, `mode` (skip | update) and
 * `commit` ("1" to write).
 *
 * Without `commit` it only reads the file and reports what it found; the
 * browser then sends the same file again with `commit=1`. Nothing is stored
 * between the two calls, so there is no draft to clean up. The file is read
 * in the import worker thread, never in this process.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!(await hasCap("manage_outbound"))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const limited = await enforceRateLimit(`product-import:${userId}`, 10, 60);
  if (!limited.ok) {
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: { "Retry-After": String(limited.retryAfter) } },
    );
  }

  try {
    const form = await readCappedFormData(req, MAX_IMPORT_FILE_BYTES + MULTIPART_SLACK);
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "unreadable_file" }, { status: 400 });
    }
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      return NextResponse.json({ error: "file_too_large" }, { status: 413 });
    }
    const mode = form.get("mode") === "update" ? "update" : "skip";
    const commit = form.get("commit") === "1";

    const bytes = new Uint8Array(await file.arrayBuffer());
    const parsed = await parseImportFile(detectKind(file.name || "items.csv", bytes), bytes, null);
    const planned = planProductImport(parsed.rows);
    if (!planned.ok) return NextResponse.json({ error: planned.error }, { status: 422 });
    const { plan } = planned;

    const problems: Problem[] = [...plan.problems];
    const counts = { created: 0, updated: 0, skipped: 0, failed: plan.problems.length };

    if (commit && plan.valid.length > 0) {
      const results = await bulkUpsertProducts(
        userId,
        plan.valid.map((v) => v.product),
        mode,
      );
      results.forEach((r, i) => {
        if (r.status === "failed") {
          counts.failed++;
          problems.push({ row: plan.valid[i].row, codes: [r.error] });
        } else counts[r.status]++;
      });
      problems.sort((a, b) => a.row - b.row);
      revalidatePath("/outbound/products");
      revalidatePath("/outbound/new");
    }

    return NextResponse.json({
      committed: commit,
      columns: plan.columns,
      validCount: plan.valid.length,
      problemCount: problems.length,
      problems: problems.slice(0, MAX_PROBLEMS_SHOWN),
      ...(commit ? { counts } : {}),
    });
  } catch (err) {
    if (err instanceof ImportFileError) {
      const mapped = FILE_ERRORS[err.code] ?? { error: "unreadable_file", status: 422 };
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }
    console.error("[product-import] unhandled", { name: (err as Error)?.name });
    return NextResponse.json({ error: "generic" }, { status: 500 });
  }
}
