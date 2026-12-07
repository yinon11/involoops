import { NextResponse, type NextRequest } from "next/server";
import { readJson, withImportAuth } from "@/lib/customers/import/http";
import { describeColumns } from "@/lib/customers/import/job";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/customers/import/{importId}/columns — body `{ sheet?, hasHeader }`.
 * Re-reads the columns after the user picks another sheet or flips the
 * "first row is data" toggle.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ importId: string }> }) {
  const { importId } = await params;
  return withImportAuth(async (userId) => {
    const body = await readJson(req);
    const view = await describeColumns(userId, importId, {
      sheet: typeof body.sheet === "string" ? body.sheet : null,
      hasHeader: body.hasHeader !== false,
    });
    return NextResponse.json(view);
  });
}
