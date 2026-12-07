import { NextResponse, type NextRequest } from "next/server";
import { getLocale } from "@/lib/i18n/server";
import { readJson, withImportAuth } from "@/lib/customers/import/http";
import { asLocale, validateImport } from "@/lib/customers/import/job";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/customers/import/{importId}/validate —
 * body `{ mapping: (field | null)[], sheet?, hasHeader }`.
 * Returns the counts, the first 20 rows as they will be imported, and the
 * flagged rows. Nothing is written to the customers table.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ importId: string }> }) {
  const { importId } = await params;
  return withImportAuth(async (userId) => {
    const body = await readJson(req);
    const view = await validateImport(userId, importId, {
      sheet: typeof body.sheet === "string" ? body.sheet : null,
      hasHeader: body.hasHeader !== false,
      mapping: body.mapping,
      locale: asLocale(await getLocale()),
    });
    return NextResponse.json(view);
  });
}
