import Link from "next/link";
import { AlertTriangle, CheckCircle2, Circle, FileCheck2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { IssuanceReadiness } from "@/lib/payments/readiness";

/**
 * "Can a payment actually produce an invoice?"
 *
 * This card is the reason the connect page is more than a credentials form.
 * Taking money and issuing a חשבונית מס קבלה are two independent capabilities,
 * and a business that connects Grow while issuance is blocked will collect
 * money and get no document — which it will discover at its first sale,
 * from its client, unless this page says so first.
 *
 * It never blocks connecting. Collecting a payment with the document
 * pending is a real state, and recording it is better than refusing the
 * client's money; it just must not be a surprise.
 */
export function IssuanceReadinessCard({
  readiness,
  dict,
}: {
  readiness: IssuanceReadiness;
  dict: Dictionary;
}) {
  const L = dict.payments.issuance;
  const { checklist, blocking } = readiness;

  const rows: Array<{ ok: boolean; label: string }> = [
    { ok: checklist.businessEntity, label: L.businessEntity },
    { ok: checklist.issuerFields, label: L.issuerFields },
    { ok: checklist.itaAuthorized, label: L.itaAuthorized },
    { ok: checklist.issuanceUnlocked, label: L.issuanceUnlocked },
  ];

  return (
    <Card className={blocking ? "border-amber-300 bg-amber-50/50" : undefined}>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          {blocking ? (
            <AlertTriangle className="h-4 w-4 text-amber-700" />
          ) : (
            <FileCheck2 className="h-4 w-4 text-green-700" />
          )}
          {L.title}
        </CardTitle>
        <p className="text-sm text-slate-600">
          {blocking ? L.blockingBody : L.okBody}
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <ul className="space-y-1.5">
          {rows.map((row) => (
            <li
              key={row.label}
              className="flex items-start gap-2 text-sm text-slate-800"
            >
              {row.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-700" />
              ) : (
                <Circle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              )}
              <span className={row.ok ? undefined : "text-amber-900"}>
                {row.label}
              </span>
            </li>
          ))}
        </ul>

        {/* Only the gates the business can act on get a link. */}
        {blocking && (
          <div className="flex flex-wrap gap-2 pt-1">
            {(!checklist.businessEntity || !checklist.issuerFields) && (
              <Link href="/creator/business-details">
                <Button variant="outline" size="sm">
                  {L.fixBusinessDetails}
                </Button>
              </Link>
            )}
            {!checklist.itaAuthorized && (
              <Link href="/settings/ita-integration">
                <Button variant="outline" size="sm">
                  {L.fixIta}
                </Button>
              </Link>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
