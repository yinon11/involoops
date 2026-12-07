import Link from "next/link";
import { ArrowLeft, Upload } from "lucide-react";
import { requireGeneratorAccess } from "@/lib/features/require-generator-access";
import { ensureCapOrNotFound } from "@/lib/team/enforce";
import { getDictionary } from "@/lib/i18n/server";
import { CustomerImportWizard } from "@/features/generator/components/customers/customer-import-wizard";
import {
  ImportJobError,
  getJobForUser,
  latestImportForUser,
  toStatusView,
  type StatusView,
} from "@/lib/customers/import/job";

export const metadata = {
  title: "Import customers",
  robots: { index: false, follow: false },
};

export default async function CustomerImportPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const session = await requireGeneratorAccess();
  await ensureCapOrNotFound("manage_customers");
  const userId = session.user.id;
  const id = (await searchParams).id;

  // ?id= reopens a committed import (progress or results). A draft, or an
  // id that isn't this account's, just starts a fresh upload.
  let initialJob: StatusView | null = null;
  if (typeof id === "string") {
    try {
      const job = await getJobForUser(userId, id);
      if (job.status !== "draft") initialJob = toStatusView(job);
    } catch (err) {
      if (!(err instanceof ImportJobError)) throw err;
    }
  }
  const [dict, lastImport] = await Promise.all([
    getDictionary(),
    initialJob ? Promise.resolve(null) : latestImportForUser(userId),
  ]);
  const L = dict.customers.import;

  return (
    <div className="space-y-6">
      <Link
        href="/customers"
        className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        {L.back}
      </Link>
      <div className="flex items-center gap-3">
        <Upload className="h-6 w-6 text-violet-600" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{L.title}</h1>
          <p className="text-sm text-muted-foreground">{L.subtitle}</p>
        </div>
      </div>
      <CustomerImportWizard initialJob={initialJob} lastImport={lastImport} />
    </div>
  );
}
