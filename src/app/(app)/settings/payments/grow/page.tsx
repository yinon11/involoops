import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CreditCard } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireGeneratorAccess } from "@/lib/features/require-generator-access";
import { getDictionary } from "@/lib/i18n/server";
import { getBusinessEntityForUserOrNull } from "@/lib/rbac/current-business-entity";
import { getConnectionSetup } from "@/lib/payments/readiness";
import { getPaymentAdapter, toFieldDescriptors } from "@/lib/payments/provider";
import { PAYMENT_PROVIDERS } from "@/lib/payments/registry";
import { PAYMENT_ENVIRONMENTS } from "@/db/schema/payment-provider-connections";
import type { PaymentEnvironment } from "@/db/schema/payment-provider-connections";
import { PaymentsProgressTracker } from "@/components/settings/payments/progress-tracker";
import { GrowWizard } from "@/components/settings/payments/grow-wizard";

export const metadata = {
  title: "Connect Grow · Payments",
  robots: { index: false, follow: false },
};

/**
 * The Grow setup wizard.
 *
 * The environment lives in the URL (`?env=sandbox`) rather than in state: a
 * business holds one connection per environment, and which one they are
 * configuring has to survive a reload, a bookmark and a link from support.
 * Production is the default, because that is what a business connecting a
 * clearing account almost always means.
 */
export default async function ConnectGrowPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireGeneratorAccess();

  const dict = await getDictionary();
  const P = dict.payments;
  const sp = await searchParams;

  const requested = Array.isArray(sp.env) ? sp.env[0] : sp.env;
  const environment: PaymentEnvironment =
    requested && (PAYMENT_ENVIRONMENTS as readonly string[]).includes(requested)
      ? (requested as PaymentEnvironment)
      : "production";

  const entity = await getBusinessEntityForUserOrNull(session.user.id);
  // The catalogue page handles the no-entity case with an explanation; a
  // deep link here should not render a form that cannot save.
  if (!entity) notFound();

  const adapter = await getPaymentAdapter("grow");
  if (!adapter) notFound();

  const setup = await getConnectionSetup({
    businessEntityId: entity.id,
    provider: "grow",
    environment,
  });

  const other: PaymentEnvironment =
    environment === "production" ? "sandbox" : "production";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link
        href="/settings/payments"
        className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        {P.wizard.back}
      </Link>

      <header className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
          <CreditCard className="h-5 w-5" />
        </span>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {PAYMENT_PROVIDERS.grow.displayName}
          </h1>
          <p className="text-sm text-slate-500">
            {environment === "sandbox" ? P.env.sandbox : P.env.production}
            {" · "}
            <Link
              href={`/settings/payments/grow?env=${other}`}
              className="text-indigo-700 hover:underline"
            >
              {P.env.switchTo.replace(
                "{env}",
                other === "sandbox" ? P.env.sandbox : P.env.production,
              )}
            </Link>
          </p>
          <p className="mt-1 text-xs text-slate-500">{P.env.hint}</p>
        </div>
      </header>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{P.pageTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          <PaymentsProgressTracker checklist={setup.checklist} />
        </CardContent>
      </Card>

      <GrowWizard
        environment={environment}
        fields={toFieldDescriptors(adapter.credentialFields)}
        connection={setup.connection}
        supportEmail={PAYMENT_PROVIDERS.grow.supportEmail}
        step={setup.step.kind}
      />
    </div>
  );
}
