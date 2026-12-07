import Link from "next/link";
import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db } from "@/db";
import { customers } from "@/db/schema";
import { requireGeneratorAccess } from "@/lib/features/require-generator-access";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { getBusinessEntityForUserOrNull } from "@/lib/rbac/current-business-entity";
import { pickChargingConnection } from "@/lib/payments/connection";
import { isPaymentMethodKind } from "@/lib/payments/registry";
import {
  PaymentLinkBuilder,
  type BuilderValues,
} from "@/features/generator/components/payment-links/payment-link-builder";

export const metadata = {
  title: "New payment link",
  robots: { index: false, follow: false },
};

export default async function NewPaymentLinkPage() {
  const session = await requireGeneratorAccess();

  const entity = await getBusinessEntityForUserOrNull(session.user.id);
  if (!entity) redirect("/outbound/payment-links");
  // No connected account: the list page explains what to do about it, and a
  // builder that can never save is worse than that explanation.
  const connection = await pickChargingConnection(entity.id);
  if (!connection) redirect("/outbound/payment-links");

  const [dict, locale, customerRows] = await Promise.all([
    getDictionary(),
    getLocale(),
    db
      .select({
        id: customers.id,
        name: customers.name,
        phone: customers.phone,
        email: customers.email,
      })
      .from(customers)
      // Customers are scoped to the user (see customers.ts); the server
      // re-checks this same scope before binding one to a link.
      .where(eq(customers.userId, session.user.id))
      .orderBy(asc(customers.name)),
  ]);

  const initial: BuilderValues = {
    kind: "one_time",
    title: "",
    description: "",
    amount: "",
    vatInclusive: entity.entityType !== "OSEK_PATUR",
    maxInstallments: 1,
    customerId: "",
    autoIssueDocument: true,
    enabledMethods: [],
    expiresOn: "",
    locale: locale === "en" ? "en" : "he",
    thankYouNote: "",
    internalNote: "",
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link
        href="/outbound/payment-links"
        className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        {dict.paymentLinks.detail.back}
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
        {dict.paymentLinks.builder.newTitle}
      </h1>
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <PaymentLinkBuilder
          mode="create"
          initial={initial}
          customers={customerRows}
          availableMethods={(connection.enabledMethods ?? []).filter(isPaymentMethodKind)}
          paidLocked={false}
        />
      </div>
    </div>
  );
}
