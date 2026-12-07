import type { NextRequest } from "next/server";
import { withImportAuth } from "@/lib/customers/import/http";
import { failedRowsFile } from "@/lib/customers/import/job";
import { contentDisposition } from "@/lib/customers/import/download";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/customers/import/{importId}/failed-rows — the failed rows as CSV. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ importId: string }> }) {
  const { importId } = await params;
  return withImportAuth(async (userId) => {
    const { name, body } = await failedRowsFile(userId, importId);
    return new Response(new Uint8Array(body), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": contentDisposition(name),
        "cache-control": "private, no-store",
      },
    });
  });
}
