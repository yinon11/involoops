import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CreditCard,
  Landmark,
  LockKeyhole,
  Unplug,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireGeneratorAccess } from "@/lib/features/require-generator-access";
import { getDictionary } from "@/lib/i18n/server";
import { getBusinessEntityForUserOrNull } from "@/lib/rbac/current-business-entity";
import { listConnections } from "@/lib/payments/connection";
import { getIssuanceReadiness } from "@/lib/payments/readiness";
import {
  LIVE_PAYMENT_PROVIDERS,
  UPCOMING_PAYMENT_PROVIDERS,
} from "@/lib/payments/registry";
import {
  ProviderCard,
  UpcomingProviderCard,
} from "@/components/settings/payments/provider-card";
import { IssuanceReadinessCard } from "@/components/settings/payments/issuance-readiness-card";
import type { PaymentEnvironment } from "@/db/schema/payment-provider-connections";

export const metadata = {
  title: "Payments & clearing · Settings",
  robots: { index: false, follow: false },
};

/**
 * The connect page.
 *
 * Reading order is the order a business thinks in: what is this, can I
 * trust it, can the invoice actually come out at the end, and only then
 * which provider to connect. The trust strip is not decoration — "does
 * this app touch my money?" is the first question an Israeli עוסק asks
 * about this screen, and answering it before they ask is what makes them
 * paste a credential.
 */
export default async function PaymentsSettingsPage() {
  const session = await requireGeneratorAccess();
  const dict = await getDictionary();
  const P = dict.payments;

  const entity = await getBusinessEntityForUserOrNull(session.user.id);

  // A clearing connection is scoped to a business entity, and the document
  // it eventually produces is issued in that business's name — so there is
  // nothing meaningful to show, or save, before the entity exists.
  if (!entity) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <PageHeader title={P.pageTitle} subtitle={P.pageSubtitle} />
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{P.noEntityTitle}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-slate-600">{P.noEntityBody}</p>
            <Link href="/creator/business-details">
              <Button className="gap-2">
                {P.noEntityCta}
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const [connections, issuance] = await Promise.all([
    listConnections(entity.id),
    getIssuanceReadiness(session.user.id),
  ]);

  /**
   * Which environment each provider's card speaks for.
   *
   * A business holds at most one row per environment. Showing the
   * production connection when one exists, and otherwise whatever sandbox
   * row they are mid-setup on, keeps the card about the thing they are
   * actually working on rather than about an abstraction.
   */
  function pickConnection(providerId: string) {
    const forProvider = connections.filter((c) => c.provider === providerId);
    const production = forProvider.find((c) => c.environment === "production");
    const chosen = production ?? forProvider[0] ?? null;
    const environment: PaymentEnvironment =
      chosen?.environment ?? "production";
    return { connection: chosen, environment };
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader
        title={P.pageTitle}
        subtitle={P.pageSubtitle}
        guideLabel={P.readGuide}
      />

      {/* ── Trust strip ──────────────────────────────────────────────── */}
      <div className="grid gap-4 sm:grid-cols-3">
        <TrustFact
          icon={<Landmark className="h-4 w-4" />}
          title={P.trust.fundsTitle}
          body={P.trust.fundsBody}
        />
        <TrustFact
          icon={<LockKeyhole className="h-4 w-4" />}
          title={P.trust.credsTitle}
          body={P.trust.credsBody}
        />
        <TrustFact
          icon={<Unplug className="h-4 w-4" />}
          title={P.trust.leaveTitle}
          body={P.trust.leaveBody}
        />
      </div>

      {/* The invoice half of the promise, before any provider is chosen. */}
      <IssuanceReadinessCard readiness={issuance} dict={dict} />

      {/* ── Providers ────────────────────────────────────────────────── */}
      <section className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          {P.catalogue.liveHeading}
        </h2>
        <div className="space-y-4">
          {LIVE_PAYMENT_PROVIDERS.map((meta) => {
            const { connection, environment } = pickConnection(meta.id);
            return (
              <ProviderCard
                key={meta.id}
                meta={meta}
                connection={connection}
                environment={environment}
                dict={dict}
              />
            );
          })}
        </div>
      </section>

      {UPCOMING_PAYMENT_PROVIDERS.length > 0 && (
        <section className="space-y-4">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              {P.catalogue.upcomingHeading}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {P.catalogue.upcomingNote}
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {UPCOMING_PAYMENT_PROVIDERS.map((meta) => (
              <UpcomingProviderCard key={meta.id} meta={meta} dict={dict} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function PageHeader({
  title,
  subtitle,
  guideLabel,
}: {
  title: string;
  subtitle: string;
  guideLabel?: string;
}) {
  return (
    <header className="flex items-start gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
        <CreditCard className="h-5 w-5" />
      </span>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          {title}
        </h1>
        <p className="text-sm text-slate-500">{subtitle}</p>
        {guideLabel && (
          <Link
            href="/tutorials"
            className="mt-1 inline-flex items-center gap-1 text-sm text-indigo-700 hover:underline"
          >
            <BookOpen className="h-4 w-4" />
            {guideLabel}
          </Link>
        )}
      </div>
    </header>
  );
}

function TrustFact({
  icon,
  title,
  body,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  return (
    <div className="rounded-xl border bg-white p-4">
      <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
        <span className="text-indigo-600">{icon}</span>
        {title}
      </p>
      <p className="mt-1.5 text-sm text-slate-600">{body}</p>
    </div>
  );
}
