"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { setInvoiceCopyToAccount } from "@/features/generator/actions/invoice-copy-actions";

interface Props {
  accountEmail: string;
  initialEnabled: boolean;
}

export function InvoiceCopyCard({ accountEmail, initialEnabled }: Props) {
  const { dict } = useI18n();
  const L = dict.businessEntity.invoiceCopy;
  const router = useRouter();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [isPending, startTransition] = useTransition();

  function onToggle(next: boolean) {
    setError(null);
    setSaved(false);
    setEnabled(next);
    startTransition(async () => {
      const result = await setInvoiceCopyToAccount(next);
      if (!result.ok) {
        setEnabled(!next);
        setError(L.errors[result.error]);
        return;
      }
      setSaved(true);
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{L.cardTitle}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <label className="flex items-start gap-3">
          <Switch
            checked={enabled}
            disabled={isPending}
            onCheckedChange={onToggle}
            className="mt-0.5"
          />
          <span className="text-sm">
            {format(L.label, { email: accountEmail })}
          </span>
        </label>
        <p className="text-sm text-gray-500">{L.hint}</p>
        {saved && <p className="text-sm text-green-700">{L.saved}</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}
      </CardContent>
    </Card>
  );
}
