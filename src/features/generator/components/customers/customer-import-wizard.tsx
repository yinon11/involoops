"use client";

/**
 * Bulk customer import wizard: Upload → Match columns → Preview → Import.
 *
 * Talks to /api/customers/import/*. The work runs server-side as a job, so
 * the last step only polls; the URL carries `?id=` once the import is
 * committed, letting the user leave and come back.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { format } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import {
  IMPORT_FIELDS,
  MAX_IMPORT_FILE_BYTES,
  columnLetter,
  type ColumnMapping,
  type ImportField,
} from "@/lib/customers/import/fields";
import type { RowMessage, RowStatus } from "@/lib/customers/import/validate";
import type {
  ColumnsView,
  PreviewRow,
  StatusView,
  ValidationView,
} from "@/lib/customers/import/job";

type Step = "upload" | "mapping" | "preview" | "result";
type Filter = "all" | RowStatus;

const IGNORE = "__ignore__";
/** A file download, not a page: plain <a download>, never <Link>. */
const TEMPLATE_URL = "/api/customers/import/template";
const POLL_MS = 1500;

class ApiFailure extends Error {
  constructor(
    public code: string,
    public status = 0,
  ) {
    super(code);
  }
}

/** Retrying won't help: the job is gone, or this session can't see it. */
function isPermanentFailure(err: unknown): boolean {
  return err instanceof ApiFailure && [401, 403, 404, 410].includes(err.status);
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init });
  if (!res.ok) {
    let code = "generic";
    try {
      const body = (await res.json()) as { error?: string };
      if (body?.error) code = body.error;
    } catch {
      if (res.status === 413) code = "too_large";
    }
    throw new ApiFailure(code, res.status);
  }
  return (await res.json()) as T;
}

function postJson<T>(url: string, body: unknown): Promise<T> {
  return call<T>(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function CustomerImportWizard({
  initialJob,
  lastImport,
}: {
  initialJob: StatusView | null;
  lastImport: StatusView | null;
}) {
  const router = useRouter();
  const { dict, dir } = useI18n();
  const L = dict.customers.import;

  const [step, setStep] = useState<Step>(initialJob ? "result" : "upload");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [columns, setColumns] = useState<ColumnsView | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>([]);
  const [autoMatched, setAutoMatched] = useState<boolean[]>([]);
  const [validation, setValidation] = useState<ValidationView | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [mode, setMode] = useState<"skip" | "update">("skip");
  const [status, setStatus] = useState<StatusView | null>(initialJob);

  const errorText = useCallback(
    (code: string) => (L.errors as Record<string, string>)[code] ?? L.errors.generic,
    [L.errors],
  );

  const fail = useCallback(
    (err: unknown) => setError(errorText(err instanceof ApiFailure ? err.code : "generic")),
    [errorText],
  );

  // ---------------------------------------------------------------- upload

  function applyColumns(view: ColumnsView) {
    setColumns(view);
    setMapping(view.suggestedMapping);
    setAutoMatched(view.suggestedMapping.map((m) => m !== null));
  }

  async function handleFile(file: File) {
    setError(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".csv") && !lower.endsWith(".xlsx")) {
      setError(errorText("unsupported_type"));
      return;
    }
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setError(errorText("too_large"));
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const view = await call<ColumnsView>("/api/customers/import/preview", { method: "POST", body: form });
      applyColumns(view);
      setStep("mapping");
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  // ---------------------------------------------------------------- mapping

  async function reloadColumns(next: { sheet?: string; hasHeader?: boolean }) {
    if (!columns) return;
    setBusy(true);
    setError(null);
    try {
      const view = await postJson<ColumnsView>(`/api/customers/import/${columns.importId}/columns`, {
        sheet: next.sheet ?? columns.sheet,
        hasHeader: next.hasHeader ?? columns.hasHeader,
      });
      applyColumns(view);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  function setColumnField(index: number, value: string) {
    const field = value === IGNORE ? null : (value as ImportField);
    setMapping((prev) =>
      prev.map((f, i) => {
        if (i === index) return field;
        // A field maps from one column only: take it away from the other.
        return field && f === field ? null : f;
      }),
    );
    setAutoMatched((prev) => prev.map((a, i) => (i === index ? false : a)));
  }

  const nameMapped = mapping.includes("name");

  async function goToPreview() {
    if (!columns || !nameMapped) return;
    setBusy(true);
    setError(null);
    try {
      const view = await postJson<ValidationView>(`/api/customers/import/${columns.importId}/validate`, {
        sheet: columns.sheet,
        hasHeader: columns.hasHeader,
        mapping,
      });
      setValidation(view);
      setFilter("all");
      setStep("preview");
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  // ---------------------------------------------------------------- commit

  const importCount = validation
    ? validation.counts.valid + validation.counts.warnings + (mode === "update" ? validation.existingDuplicates : 0)
    : 0;

  async function commit() {
    if (!columns) return;
    setBusy(true);
    setError(null);
    try {
      const s = await postJson<StatusView>(`/api/customers/import/${columns.importId}/commit`, {
        duplicateMode: mode,
      });
      setStatus(s);
      setStep("result");
      router.replace(`/customers/import?id=${s.importId}`, { scroll: false });
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  // ---------------------------------------------------------------- polling

  const finished = status?.status === "done" || status?.status === "failed";
  const refreshed = useRef(false);
  const [pollStopped, setPollStopped] = useState(false);
  useEffect(() => {
    if (step !== "result" || !status || finished || pollStopped) return;
    const t = setTimeout(async () => {
      try {
        setStatus(await call<StatusView>(`/api/customers/import/${status.importId}`));
      } catch (err) {
        if (isPermanentFailure(err)) {
          // Purged, signed out or access revoked: polling again can't fix it.
          setPollStopped(true);
          fail(err);
          return;
        }
        // transient — keep polling
        setStatus((s) => (s ? { ...s } : s));
      }
    }, POLL_MS);
    return () => clearTimeout(t);
  }, [step, status, finished, pollStopped, fail]);

  useEffect(() => {
    if (finished && !refreshed.current) {
      refreshed.current = true;
      router.refresh();
    }
  }, [finished, router]);

  function restart() {
    setStep("upload");
    setColumns(null);
    setMapping([]);
    setValidation(null);
    setStatus(null);
    setError(null);
    setMode("skip");
    setPollStopped(false);
    refreshed.current = false;
    router.replace("/customers/import", { scroll: false });
  }

  // ---------------------------------------------------------------- render

  const stepOrder: Step[] = ["upload", "mapping", "preview", "result"];
  const stepIndex = stepOrder.indexOf(step);

  return (
    <div className="space-y-6" dir={dir}>
      <ol className="flex flex-wrap items-center gap-2 text-sm" aria-label={L.title}>
        {stepOrder.map((s, i) => (
          <li key={s} className="flex items-center gap-2">
            <span
              className={cn(
                "flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold",
                i < stepIndex && "bg-violet-100 text-violet-700",
                i === stepIndex && "bg-violet-600 text-white",
                i > stepIndex && "bg-slate-100 text-slate-500",
              )}
              aria-current={i === stepIndex ? "step" : undefined}
            >
              {i + 1}
            </span>
            <span className={cn(i === stepIndex ? "font-medium text-slate-900" : "text-slate-500")}>
              {L.steps[s]}
            </span>
            {i < stepOrder.length - 1 && <span className="mx-1 h-px w-6 bg-slate-200" aria-hidden />}
          </li>
        ))}
      </ol>

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {step === "upload" && (
        <UploadStep busy={busy} onFile={handleFile} lastImport={lastImport} />
      )}

      {step === "mapping" && columns && (
        <Card>
          <CardContent className="space-y-5 p-6">
            <div>
              <h2 className="text-lg font-semibold">{L.mapping.title}</h2>
              <p className="text-sm text-muted-foreground">{L.mapping.subtitle}</p>
            </div>

            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3 text-sm text-slate-600">
                <FileSpreadsheet className="h-4 w-4" />
                <span className="font-medium" dir="auto">{columns.fileName}</span>
                <span>·</span>
                <span>{format(L.mapping.rows, { count: columns.rowCount.toLocaleString() })}</span>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                {columns.sheetNames.length > 1 && (
                  <div className="flex items-center gap-2">
                    <Label className="text-sm">{L.mapping.sheet}</Label>
                    <Select value={columns.sheet} onValueChange={(v) => reloadColumns({ sheet: v })} disabled={busy}>
                      <SelectTrigger className="w-44">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {columns.sheetNames.map((n) => (
                          <SelectItem key={n} value={n}>
                            {n}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <label className="flex items-center gap-2 text-sm">
                  <Switch
                    checked={!columns.hasHeader}
                    onCheckedChange={(v) => reloadColumns({ hasHeader: !v })}
                    disabled={busy}
                  />
                  {L.mapping.firstRowData}
                </label>
              </div>
            </div>

            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-start">{L.mapping.column}</TableHead>
                    <TableHead className="text-start">{L.mapping.sample}</TableHead>
                    <TableHead className="text-start">{L.mapping.field}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {columns.headers.map((h, i) => {
                    const field = mapping[i] ?? null;
                    const isAuto = autoMatched[i] && field !== null;
                    const samples = columns.sample.map((r) => r[i] ?? "").filter(Boolean).slice(0, 3);
                    const hint = field ? (L.fieldHints as Record<string, string>)[field] : undefined;
                    return (
                      <TableRow key={i}>
                        <TableCell className="align-top">
                          <div className="font-medium" dir="auto">
                            {h || format(L.mapping.columnLetter, { letter: columnLetter(i) })}
                          </div>
                          <span
                            className={cn(
                              "mt-1 inline-flex items-center gap-1 text-xs",
                              isAuto ? "text-emerald-700" : "text-amber-700",
                            )}
                          >
                            {isAuto ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                            {isAuto ? L.mapping.auto : L.mapping.needsAttention}
                          </span>
                        </TableCell>
                        <TableCell className="max-w-[16rem] align-top text-sm text-slate-600">
                          {samples.map((s, k) => (
                            <div key={k} className="truncate" dir="auto">
                              {s}
                            </div>
                          ))}
                        </TableCell>
                        <TableCell className="align-top">
                          <Select value={field ?? IGNORE} onValueChange={(v) => setColumnField(i, v)}>
                            <SelectTrigger className="w-56" aria-label={h || columnLetter(i)}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={IGNORE}>{L.mapping.ignore}</SelectItem>
                              {IMPORT_FIELDS.map((f) => (
                                <SelectItem key={f} value={f}>
                                  {L.fields[f]}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {hint && <p className="mt-1 max-w-56 text-xs text-muted-foreground">{hint}</p>}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
              <Button variant="ghost" onClick={restart} disabled={busy}>
                {L.back}
              </Button>
              <div className="flex items-center gap-3">
                {!nameMapped && <span className="text-sm text-amber-700">{L.mapping.nameRequired}</span>}
                <Button onClick={goToPreview} disabled={!nameMapped || busy}>
                  {busy && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
                  {busy ? L.preview.validating : L.steps.preview}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {step === "preview" && validation && (
        <PreviewStep
          validation={validation}
          filter={filter}
          onFilter={setFilter}
          mode={mode}
          onMode={setMode}
          busy={busy}
          importCount={importCount}
          onBack={() => setStep("mapping")}
          onCommit={commit}
        />
      )}

      {step === "result" && status && <ResultStep status={status} onRestart={restart} />}
    </div>
  );
}

// -------------------------------------------------------------------------

function UploadStep({
  busy,
  onFile,
  lastImport,
}: {
  busy: boolean;
  onFile: (f: File) => void;
  lastImport: StatusView | null;
}) {
  const { dict } = useI18n();
  const L = dict.customers.import;
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-5 p-6">
          <p className="text-sm text-slate-700">{L.upload.guidance}</p>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f && !busy) onFile(f);
            }}
            className={cn(
              "flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed px-6 py-12 text-center transition-colors",
              dragging ? "border-violet-500 bg-violet-50" : "border-slate-300",
            )}
          >
            {busy ? (
              <>
                <Loader2 className="h-8 w-8 animate-spin text-violet-600" />
                <p className="text-sm text-slate-600">{L.upload.uploading}</p>
              </>
            ) : (
              <>
                <Upload className="h-8 w-8 text-slate-400" />
                <p className="text-sm text-slate-700">
                  {L.upload.drop}{" "}
                  <button
                    type="button"
                    className="font-medium text-violet-700 underline-offset-2 hover:underline"
                    onClick={() => inputRef.current?.click()}
                  >
                    {L.upload.browse}
                  </button>
                </p>
                <p className="text-xs text-slate-500">{L.upload.accepted}</p>
              </>
            )}
            <input
              ref={inputRef}
              type="file"
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) onFile(f);
              }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <span className="text-slate-600">{L.upload.templateIntro}</span>
            <a
              href={`${TEMPLATE_URL}?format=xlsx`}
              download
              className="inline-flex items-center gap-1 font-medium text-violet-700 hover:underline"
            >
              <Download className="h-4 w-4" />
              {L.upload.templateXlsx}
            </a>
            <a
              href={`${TEMPLATE_URL}?format=csv`}
              download
              className="inline-flex items-center gap-1 text-violet-700 hover:underline"
            >
              {L.upload.templateCsv}
            </a>
          </div>
        </CardContent>
      </Card>

      {lastImport && (
        <Card>
          <CardContent className="flex flex-col gap-2 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="font-medium">{L.result.lastImport}: </span>
              <span dir="auto">{lastImport.fileName}</span>
              <span className="text-slate-500">
                {" · "}
                {lastImport.status === "done"
                  ? `${L.result.created} ${lastImport.created}, ${L.result.updated} ${lastImport.updated}, ${L.result.skipped} ${lastImport.skipped}, ${L.result.failed} ${lastImport.failed}`
                  : lastImport.status === "failed"
                    ? L.result.failedTitle
                    : format(L.result.progress, {
                        done: lastImport.processedRows.toLocaleString(),
                        total: lastImport.totalRows.toLocaleString(),
                      })}
              </span>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href={`/customers/import?id=${lastImport.importId}`}>{L.result.open}</Link>
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// -------------------------------------------------------------------------

function useMessageText() {
  const { dict } = useI18n();
  const M = dict.customers.import.messages;
  const F = dict.customers.import.fields;
  return useCallback(
    (m: RowMessage) => {
      switch (m.code) {
        case "too_long": {
          const label = m.field === "taxId" ? F.taxId : m.field ? (F as Record<string, string>)[m.field] : "";
          return format(M.too_long, { field: (label ?? "").replace(" *", "") });
        }
        case "duplicate_in_file":
          return format(M.duplicate_in_file, { row: String(m.row ?? "") });
        case "duplicate_existing":
          return format(M.duplicate_existing, { by: M.by[m.by ?? "name"] });
        default:
          return M[m.code];
      }
    },
    [M, F],
  );
}

const STATUS_STYLE: Record<RowStatus, string> = {
  valid: "bg-emerald-50 text-emerald-700 border-emerald-200",
  warning: "bg-amber-50 text-amber-800 border-amber-200",
  error: "bg-red-50 text-red-700 border-red-200",
  duplicate: "bg-slate-100 text-slate-700 border-slate-200",
};

function PreviewStep({
  validation,
  filter,
  onFilter,
  mode,
  onMode,
  busy,
  importCount,
  onBack,
  onCommit,
}: {
  validation: ValidationView;
  filter: Filter;
  onFilter: (f: Filter) => void;
  mode: "skip" | "update";
  onMode: (m: "skip" | "update") => void;
  busy: boolean;
  importCount: number;
  onBack: () => void;
  onCommit: () => void;
}) {
  const { dict } = useI18n();
  const L = dict.customers.import.preview;
  const messageText = useMessageText();
  const { counts } = validation;

  const rows: PreviewRow[] = useMemo(() => {
    if (filter === "all") return validation.preview;
    if (filter === "valid") return validation.preview.filter((r) => r.status === "valid");
    return validation.flagged.filter((r) => r.status === filter);
  }, [filter, validation]);

  const tiles: { key: Filter; label: string; value: number; tone: string }[] = [
    { key: "valid", label: L.counts.valid, value: counts.valid, tone: "text-emerald-700" },
    { key: "warning", label: L.counts.warnings, value: counts.warnings, tone: "text-amber-700" },
    { key: "error", label: L.counts.errors, value: counts.errors, tone: "text-red-700" },
    { key: "duplicate", label: L.counts.duplicates, value: counts.duplicates, tone: "text-slate-700" },
  ];

  return (
    <Card>
      <CardContent className="space-y-5 p-6">
        <div>
          <h2 className="text-lg font-semibold">{L.title}</h2>
          <p className="text-sm text-muted-foreground">{L.subtitle}</p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {tiles.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => onFilter(filter === t.key ? "all" : t.key)}
              aria-pressed={filter === t.key}
              className={cn(
                "rounded-lg border p-3 text-start transition-colors hover:bg-slate-50",
                filter === t.key && "border-violet-500 ring-1 ring-violet-500",
              )}
            >
              <div className={cn("text-2xl font-semibold tabular-nums", t.tone)}>{t.value.toLocaleString()}</div>
              <div className="text-xs text-slate-600">{t.label}</div>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2 text-sm" role="tablist">
          {(["all", "valid", "warning", "error", "duplicate"] as Filter[]).map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={filter === f}
              onClick={() => onFilter(f)}
              className={cn(
                "rounded-full border px-3 py-1",
                filter === f ? "border-violet-600 bg-violet-600 text-white" : "border-slate-200 text-slate-700",
              )}
            >
              {L.filters[f]}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-14 text-start">{L.cols.row}</TableHead>
                <TableHead className="text-start">{L.cols.name}</TableHead>
                <TableHead className="text-start">{L.cols.email}</TableHead>
                <TableHead className="text-start">{L.cols.phone}</TableHead>
                <TableHead className="text-start">{L.cols.taxId}</TableHead>
                <TableHead className="text-start">{L.cols.status}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                    {L.noRows}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((r) => (
                  <TableRow key={r.rowNumber}>
                    <TableCell className="tabular-nums text-slate-500">{r.rowNumber}</TableCell>
                    <TableCell className="font-medium" dir="auto">{r.customer?.name ?? "—"}</TableCell>
                    <TableCell dir="ltr" className="text-start">{r.customer?.email ?? ""}</TableCell>
                    <TableCell dir="ltr" className="text-start tabular-nums">{r.customer?.phone ?? ""}</TableCell>
                    <TableCell dir="ltr" className="text-start tabular-nums">{r.customer?.taxId ?? ""}</TableCell>
                    <TableCell>
                      <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-xs font-medium", STATUS_STYLE[r.status])}>
                        {L.status[r.status]}
                      </span>
                      {r.messages.length > 0 && (
                        <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
                          {r.messages.map((m, k) => (
                            <li key={k}>{messageText(m)}</li>
                          ))}
                        </ul>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {validation.existingDuplicates > 0 && (
          <fieldset className="space-y-2 rounded-md border p-4">
            <legend className="px-1 text-sm font-medium">
              {L.duplicatesTitle} ({validation.existingDuplicates.toLocaleString()})
            </legend>
            {(["skip", "update"] as const).map((m) => (
              <label key={m} className="flex cursor-pointer items-start gap-3 text-sm">
                <input
                  type="radio"
                  name="duplicate-mode"
                  value={m}
                  checked={mode === m}
                  onChange={() => onMode(m)}
                  className="mt-1 accent-violet-600"
                />
                <span>
                  <span className="font-medium">{m === "skip" ? L.skip : L.update}</span>
                  <span className="block text-slate-600">{m === "skip" ? L.skipHint : L.updateHint}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Button variant="ghost" onClick={onBack} disabled={busy}>
            {dict.customers.import.steps.mapping}
          </Button>
          <div className="flex items-center gap-3">
            {importCount === 0 && <span className="text-sm text-slate-600">{L.nothingToImport}</span>}
            <Button onClick={onCommit} disabled={busy || importCount === 0}>
              {busy && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
              {format(L.importButton, { count: importCount.toLocaleString() })}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// -------------------------------------------------------------------------

function ResultStep({ status, onRestart }: { status: StatusView; onRestart: () => void }) {
  const { dict } = useI18n();
  const L = dict.customers.import.result;
  const E = dict.customers.import.errors as Record<string, string>;
  const done = status.status === "done";
  const failed = status.status === "failed";
  const pct = status.totalRows > 0 ? Math.min(100, Math.round((status.processedRows / status.totalRows) * 100)) : 0;

  return (
    <Card>
      <CardContent className="space-y-5 p-6">
        {!done && !failed && (
          <div className="space-y-3" aria-live="polite">
            <div className="flex items-center gap-2 font-medium">
              <Loader2 className="h-4 w-4 animate-spin text-violet-600" />
              {L.running}
            </div>
            <div
              className="h-3 w-full overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
            >
              {/* width + inline-start keeps the fill on the reading side in RTL */}
              <div className="h-full rounded-full bg-violet-600 transition-all" style={{ width: `${pct}%` }} />
            </div>
            <p className="text-sm text-slate-600 tabular-nums">
              {format(L.progress, {
                done: status.processedRows.toLocaleString(),
                total: status.totalRows.toLocaleString(),
              })}
            </p>
            <p className="text-xs text-slate-500">{L.leaveHint}</p>
          </div>
        )}

        {done && (
          <div className="flex items-center gap-2 text-lg font-semibold">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            {L.doneTitle}
          </div>
        )}
        {failed && (
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-lg font-semibold">
              <XCircle className="h-5 w-5 text-red-600" />
              {L.failedTitle}
            </div>
            <p className="text-sm text-slate-600">{E[status.errorCode ?? ""] ?? E.generic}</p>
          </div>
        )}

        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(
            [
              [L.created, status.created, "text-emerald-700"],
              [L.updated, status.updated, "text-violet-700"],
              [L.skipped, status.skipped, "text-slate-700"],
              [L.failed, status.failed, "text-red-700"],
            ] as const
          ).map(([label, value, tone]) => (
            <div key={label} className="rounded-lg border p-3">
              <dt className="text-xs text-slate-600">{label}</dt>
              <dd className={cn("text-2xl font-semibold tabular-nums", tone)}>{value.toLocaleString()}</dd>
            </div>
          ))}
        </dl>

        {status.hasFailedRows && (
          <div className="flex flex-col gap-1 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
            <span className="text-amber-900">{L.downloadFailedHint}</span>
            <a
              href={`/api/customers/import/${status.importId}/failed-rows`}
              download
              className="inline-flex items-center gap-1 font-medium text-amber-900 underline-offset-2 hover:underline"
            >
              <Download className="h-4 w-4" />
              {L.downloadFailed}
            </a>
          </div>
        )}

        {(done || failed) && (
          <div className="flex flex-wrap gap-3">
            <Button asChild>
              <Link href="/customers">{L.viewCustomers}</Link>
            </Button>
            <Button variant="outline" onClick={onRestart}>
              {L.importAnother}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
