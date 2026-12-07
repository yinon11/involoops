import { requireGeneratorAccess } from "@/lib/features/require-generator-access";
import { getCustomersWithStats } from "@/features/generator/actions/customer-actions";
import { getDictionary } from "@/lib/i18n/server";
import { Card, CardContent } from "@/components/ui/card";
import { CustomerCreateDialog } from "@/features/generator/components/customers/customer-create-dialog";
import {
  CustomerListClient,
  type CustomerRow,
} from "@/features/generator/components/customers/customer-list-client";
import Link from "next/link";
import { Upload, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ensureCapOrNotFound, hasCap } from "@/lib/team/enforce";

export const metadata = {
  title: "Customers",
  robots: { index: false, follow: false },
};

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const openCreate = (await searchParams).new === "1";
  await requireGeneratorAccess();
  await ensureCapOrNotFound("view_customers");

  const [customers, dict, canManage] = await Promise.all([
    getCustomersWithStats(),
    getDictionary(),
    hasCap("manage_customers"),
  ]);

  const rows: CustomerRow[] = customers.map((c) => ({
    id: c.id,
    name: c.name,
    email: c.email,
    phone: c.phone,
    taxId: c.taxId,
    invoiceCount: c.invoiceCount ?? 0,
  }));

  const L = dict.customers;

  const createDialogLabels = {
    triggerLabel: L.list.addCustomer,
    title: L.create.title,
    description: L.create.description,
    namePh: L.create.namePh,
    emailPh: L.create.emailPh,
    phonePh: L.create.phonePh,
    taxIdPh: L.create.taxIdPh,
    addressPh: L.create.addressPh,
    notesPh: L.create.notesPh,
    submit: L.create.submit,
    submitting: L.create.submitting,
    cancel: L.create.cancel,
    errorNameRequired: L.create.errors.nameRequired,
    errorCreateFailed: L.create.errors.createFailed,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Users className="h-6 w-6 text-violet-600" />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {L.list.title}
            </h1>
            <p className="text-sm text-muted-foreground">{L.list.subtitle}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <Button asChild variant="outline">
              <Link href="/customers/import">
                <Upload className="me-2 h-4 w-4" />
                {L.import.cta}
              </Link>
            </Button>
          )}
          <CustomerCreateDialog
            key={openCreate ? "new" : "list"}
            labels={createDialogLabels}
            defaultOpen={openCreate}
          />
        </div>
      </div>

      {rows.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <Users className="h-8 w-8 text-slate-400" />
            <h2 className="text-base font-semibold text-slate-800">
              {L.list.emptyTitle}
            </h2>
            <p className="mx-auto max-w-md text-sm text-slate-500">
              {L.list.emptyBody}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <CustomerCreateDialog
                labels={{ ...createDialogLabels, triggerLabel: L.list.emptyCta }}
              />
              {canManage && (
                <Button asChild variant="outline">
                  <Link href="/customers/import">
                    <Upload className="me-2 h-4 w-4" />
                    {L.import.cta}
                  </Link>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      ) : (
        <CustomerListClient
          customers={rows}
          labels={{
            searchPlaceholder: L.list.searchPlaceholder,
            clear: L.list.clear,
            noResults: L.list.noResults,
            totalCountTemplate: L.list.totalCount,
            cols: L.list.cols,
          }}
        />
      )}
    </div>
  );
}
