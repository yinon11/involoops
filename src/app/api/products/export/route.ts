import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { contentDisposition } from "@/lib/customers/import/download";
import { toCsvWithBom } from "@/lib/customers/import/csv";
import { buildTextXlsx } from "@/lib/customers/import/template";
import { getDictionary } from "@/lib/i18n/server";
import {
  PRODUCT_SHEET_TEXT_COLUMNS,
  PRODUCT_TEMPLATE_EXAMPLES,
  productSheetRows,
} from "@/lib/products/import-file";
import { listProducts } from "@/lib/products/service";
import { hasCap } from "@/lib/team/enforce";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/products/export?format=csv|xlsx[&template=1]
 *
 * The account's items (archived ones included) as a spreadsheet, or with
 * `template=1` the empty import template. Both use the import's own column
 * names, so an exported file can be edited and imported back.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!(await hasCap("view_outbound"))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const params = new URL(req.url).searchParams;
  const format = params.get("format") === "xlsx" ? "xlsx" : "csv";
  const template = params.get("template") === "1";

  const dict = await getDictionary();
  const rows = productSheetRows(
    template ? PRODUCT_TEMPLATE_EXAMPLES : await listProducts(userId, { includeArchived: true }),
    {
      fields: dict.products.import.fields,
      kinds: dict.products.list.kinds,
      yes: dict.products.import.yes,
      no: dict.products.import.no,
    },
  );

  const body =
    format === "csv"
      ? toCsvWithBom(rows)
      : await buildTextXlsx(rows, {
          sheetName: dict.products.navLabel,
          textColumns: PRODUCT_SHEET_TEXT_COLUMNS,
          formattedRows: template ? 1000 : 0,
          rtl: dict.products.import.yes !== "Yes",
        });
  const name = `involoops-items${template ? "-template" : ""}.${format}`;
  return new Response(new Uint8Array(body), {
    headers: {
      "content-type":
        format === "csv"
          ? "text/csv; charset=utf-8"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": contentDisposition(name),
      "cache-control": "private, no-store",
    },
  });
}
