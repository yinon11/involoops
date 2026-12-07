import type { NextRequest } from "next/server";
import { withImportAuth } from "@/lib/customers/import/http";
import { contentDisposition } from "@/lib/customers/import/download";
import {
  buildTemplateCsv,
  buildTemplateXlsx,
  TEMPLATE_BASENAME,
} from "@/lib/customers/import/template";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/customers/import/template?format=xlsx|csv (default xlsx). */
export async function GET(req: NextRequest) {
  const format = new URL(req.url).searchParams.get("format") === "csv" ? "csv" : "xlsx";
  return withImportAuth(
    async () => {
      const body = format === "csv" ? buildTemplateCsv() : await buildTemplateXlsx();
      return new Response(new Uint8Array(body), {
        headers: {
          "content-type":
            format === "csv"
              ? "text/csv; charset=utf-8"
              : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "content-disposition": contentDisposition(`${TEMPLATE_BASENAME}.${format}`),
          "cache-control": "private, max-age=3600",
        },
      });
    },
    { rateLimit: false },
  );
}
