"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import {
  formatDocumentNumber,
  MAX_SERIES_START,
} from "@/lib/documents/format-number";
import {
  setDocumentSeriesStart,
  type DocumentSeriesError,
  type DocumentSeriesRow,
} from "@/features/generator/actions/document-series-actions";

interface Props {
  taxYear: number;
  series: DocumentSeriesRow[];
  /** Without BUSINESS_ENTITY_EDIT the numbers are shown read-only. */
  canEdit: boolean;
}

export function DocumentSeriesCard({ taxYear, series, canEdit }: Props) {
  const { dict } = useI18n();
  const L = dict.businessEntity.seriesStart;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{L.cardTitle}</CardTitle>
        <p className="text-sm text-gray-500">
          {format(L.description, { year: String(taxYear) })}
        </p>
      </CardHeader>
      <CardContent className="divide-y">
        {series.map((row) => (
          <SeriesRow
            key={row.documentType}
            taxYear={taxYear}
            row={row}
            canEdit={canEdit}
          />
        ))}
      </CardContent>
    </Card>
  );
}

function SeriesRow({
  taxYear,
  row,
  canEdit,
}: {
  taxYear: number;
  row: DocumentSeriesRow;
  canEdit: boolean;
}) {
  const { dict } = useI18n();
  const L = dict.businessEntity.seriesStart;
  const router = useRouter();
  const [value, setValue] = useState(String(row.nextNumber));
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // After router.refresh() the server may report a different next number
  // (another tab saved, or a document was issued). Follow it, so "dirty" is
  // measured against what the server holds now.
  const [syncedNext, setSyncedNext] = useState(row.nextNumber);
  if (syncedNext !== row.nextNumber) {
    setSyncedNext(row.nextNumber);
    setValue(String(row.nextNumber));
  }

  const parsed = /^\d+$/.test(value.trim()) ? Number(value.trim()) : NaN;
  const valid =
    Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= MAX_SERIES_START;
  const dirty = valid && parsed !== row.nextNumber;

  function showError(code: DocumentSeriesError) {
    setSaved(false);
    setError(L.errors[code]);
  }

  function onSave() {
    if (!valid) {
      showError("invalid_number");
      return;
    }
    setError(null);
    setSaved(false);
    startTransition(async () => {
      const result = await setDocumentSeriesStart({
        documentType: row.documentType,
        nextNumber: parsed,
      });
      if (!result.ok) {
        showError(result.error);
        if (result.error === "already_issued") router.refresh();
        return;
      }
      setSaved(true);
      router.refresh();
    });
  }

  const preview = valid
    ? formatDocumentNumber(row.documentType, taxYear, parsed)
    : null;

  return (
    <div className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-40 flex-1">
        <p className="text-sm font-medium">
          {dict.documents.type[row.documentType]}
        </p>
        {preview && (
          <p className="text-xs text-gray-500" dir="ltr">
            {preview}
          </p>
        )}
      </div>
      {row.locked || !canEdit ? (
        <div className="flex items-center gap-2 text-sm text-gray-500">
          <Lock className="h-3.5 w-3.5" />
          <span>
            {L.nextNumber}: {row.nextNumber}
          </span>
          {row.locked && <span className="text-xs">({L.locked})</span>}
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <label
            htmlFor={`series-start-${row.documentType}`}
            className="text-xs text-gray-500"
          >
            {L.nextNumber}
          </label>
          <Input
            id={`series-start-${row.documentType}`}
            inputMode="numeric"
            className="w-28"
            dir="ltr"
            value={value}
            disabled={isPending}
            onChange={(e) => {
              setValue(e.target.value);
              setSaved(false);
              setError(null);
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isPending || !dirty}
            onClick={onSave}
          >
            {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {L.save}
          </Button>
          {saved && <span className="text-xs text-green-600">{L.saved}</span>}
        </div>
      )}
      {error && <p className="w-full text-xs text-red-600">{error}</p>}
    </div>
  );
}
