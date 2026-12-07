import { NextResponse, after, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { readJson, withImportAuth } from "@/lib/customers/import/http";
import { commitImport, getJobForUser, runImportJob, toStatusView } from "@/lib/customers/import/job";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/customers/import/{importId}/commit — body
 * `{ duplicateMode: "skip" | "update" }` (default skip).
 *
 * Starts the job and returns at once; the work runs after the response.
 * If that is lost (deploy, crash), /api/cron/customer-imports picks the
 * job up within a minute.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ importId: string }> }) {
  const { importId } = await params;
  return withImportAuth(async (userId) => {
    const body = await readJson(req);
    const mode = body.duplicateMode === "update" ? "update" : "skip";
    await commitImport(userId, importId, mode);
    after(async () => {
      await runImportJob(importId);
      revalidatePath("/customers");
      revalidatePath("/outbound");
    });
    return NextResponse.json(toStatusView(await getJobForUser(userId, importId)), { status: 202 });
  });
}
