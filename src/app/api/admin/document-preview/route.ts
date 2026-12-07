import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { auth } from "@/auth";
import { db } from "@/db";
import { invoices, outboundInvoices } from "@/db/schema";
import { isUserAdmin } from "@/lib/is-user-admin";
import { downloadFile } from "@/lib/storage";
import { resolveStorageKeyFromFileUrl } from "@/lib/storage-key";
import { issuedCopyPdfKey } from "@/lib/outbound/invoice-pdf-copy";

/**
 * GET /api/admin/document-preview?dir=out|in&id=...
 *
 * Staff-only view of any account's document, for the admin console's
 * business page. Streams same-origin so `InvoicePreviewFrame` can embed it.
 *
 *  - Outgoing documents: serves the certified copy (העתק נאמן למקור) when it
 *    exists, else the stored מקור file — but never claims the original
 *    release. Only the owner's own download or email may do that
 *    (`handOutStoredInvoicePdf`); a staff member looking must not turn the
 *    customer's next download into a copy. Drafts and documents without a
 *    stored file return 404; this route never renders a PDF.
 *  - Incoming documents: the uploaded file.
 *
 * Both keep the `{ownerUserId}/` key-prefix check the owner-side routes use,
 * with the owner read from the row, so a malformed stored key still fails.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!(await isUserAdmin(session.user.id))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const dir = req.nextUrl.searchParams.get("dir");
  const id = req.nextUrl.searchParams.get("id");
  if (!id || (dir !== "out" && dir !== "in")) {
    return NextResponse.json({ error: "dir and id are required" }, { status: 400 });
  }

  let ownerUserId: string;
  let keys: string[];
  if (dir === "out") {
    const row = await db.query.outboundInvoices.findFirst({
      where: eq(outboundInvoices.id, id),
      columns: { userId: true, pdfUrl: true, status: true },
    });
    const original = row?.pdfUrl ? resolveStorageKeyFromFileUrl(row.pdfUrl) : null;
    if (!row || row.status === "draft" || !original) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    ownerUserId = row.userId;
    keys = [issuedCopyPdfKey(original), original];
  } else {
    const row = await db.query.invoices.findFirst({
      where: eq(invoices.id, id),
      columns: { userId: true, fileUrl: true },
    });
    const key = row?.fileUrl?.trim() ? resolveStorageKeyFromFileUrl(row.fileUrl) : null;
    if (!row || !key) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    ownerUserId = row.userId;
    keys = [key];
  }

  keys = keys.filter((k) => k.startsWith(`${ownerUserId}/`));
  if (keys.length === 0) {
    console.error(`[admin-preview] key prefix mismatch for ${dir} document ${id}`);
    return NextResponse.json({ error: "Forbidden", reason: "key_prefix_mismatch" }, { status: 403 });
  }

  for (const key of keys) {
    try {
      const buffer = await downloadFile(key);
      console.log(`[admin-preview] ${session.user.id} viewed ${dir} document ${id}`);
      return new NextResponse(new Uint8Array(buffer), {
        headers: {
          "Content-Type": contentType(key),
          "Content-Disposition": "inline",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, no-store",
        },
      });
    } catch {
      // Copy not frozen yet (older documents): fall through to the original.
    }
  }
  return NextResponse.json({ error: "Not found" }, { status: 404 });
}

function contentType(key: string): string {
  const k = key.toLowerCase();
  if (k.endsWith(".pdf")) return "application/pdf";
  if (k.endsWith(".png")) return "image/png";
  if (k.endsWith(".jpg") || k.endsWith(".jpeg")) return "image/jpeg";
  if (k.endsWith(".webp")) return "image/webp";
  if (k.endsWith(".tif") || k.endsWith(".tiff")) return "image/tiff";
  return "application/octet-stream";
}
