"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, FileSpreadsheet, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { format } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";

interface ImportReply {
  committed: boolean;
  columns: { header: string; field: string | null }[];
  validCount: number;
  problemCount: number;
  problems: { row: number; codes: string[]; duplicateOf?: number }[];
  counts?: { created: number; updated: number; skipped: number; failed: number };
}

type Mode = "skip" | "update";

/**
 * Import items in two steps over one stateless route: "check" reads the
 * file and shows what was understood, "import" sends the same file again
 * to write it. The file stays in this tab between the two.
 */
export function ProductImportClient() {
  const { dict } = useI18n();
  const L = dict.products.import;
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<Mode>("skip");
  const [busy, setBusy] = useState<"check" | "run" | null>(null);
  const [checked, setChecked] = useState<ImportReply | null>(null);
  const [done, setDone] = useState<ImportReply | null>(null);
  const [error, setError] = useState<string | null>(null);

  const errorText = (code: string) =>
    (L.errors as Record<string, string>)[code] ?? L.errors.generic;
  const fieldLabel = (field: string) => (L.fields as Record<string, string>)[field] ?? field;

  async function send(commit: boolean) {
    if (!file) return;
    setBusy(commit ? "run" : "check");
    setError(null);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("mode", mode);
      if (commit) body.set("commit", "1");
      const res = await fetch("/api/products/import", { method: "POST", body });
      const json = (await res.json().catch(() => null)) as (ImportReply & { error?: string }) | null;
      if (!res.ok || !json || json.error) {
        setError(errorText(json?.error ?? "generic"));
        return;
      }
      if (commit) setDone(json);
      else setChecked(json);
    } catch {
      setError(L.errors.generic);
    } finally {
      setBusy(null);
    }
  }

  function reset() {
    setFile(null);
    setChecked(null);
    setDone(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  function problemList(reply: ImportReply) {
    if (reply.problems.length === 0) return null;
    return (
      <ul className="space-y-1 text-sm text-amber-800">
        {reply.problems.map((p) => (
          <li key={p.row}>
            {format(L.rowProblem, {
              row: p.row,
              problems: p.codes
                .map((c) => format(errorText(c), { row: p.duplicateOf ?? "" }))
                .join(", "),
            })}
          </li>
        ))}
        {reply.problemCount > reply.problems.length && (
          <li>{format(L.moreProblems, { count: reply.problemCount - reply.problems.length })}</li>
        )}
      </ul>
    );
  }

  if (done?.counts) {
    return (
      <Card>
        <CardContent className="space-y-4 pt-6">
          <div className="flex items-center gap-2 text-lg font-semibold">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" /> {L.doneTitle}
          </div>
          <p className="text-sm">{format(L.doneSummary, done.counts)}</p>
          {problemList(done)}
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href="/outbound/products">{L.viewItems}</Link>
            </Button>
            <Button variant="outline" onClick={reset}>
              {L.another}
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const mapped = checked?.columns.filter((c) => c.field) ?? [];
  const ignored = checked?.columns.filter((c) => !c.field && c.header) ?? [];

  return (
    <Card>
      <CardContent className="space-y-5 pt-6">
        <div className="space-y-1 text-sm">
          <p>{L.guidance}</p>
          <p className="text-muted-foreground">{L.accepted}</p>
          <p className="text-muted-foreground">
            {L.templateIntro}{" "}
            <a className="text-violet-700 hover:underline" href="/api/products/export?format=csv&template=1" download>
              {L.templateCsv}
            </a>
            {" · "}
            <a className="text-violet-700 hover:underline" href="/api/products/export?format=xlsx&template=1" download>
              {L.templateXlsx}
            </a>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={inputRef}
            type="file"
            accept=".csv,.xlsx,.txt,.tsv"
            className="sr-only"
            id="product-import-file"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setChecked(null);
              setError(null);
            }}
          />
          <Button variant="outline" asChild>
            <label htmlFor="product-import-file" className="cursor-pointer gap-2">
              <FileSpreadsheet className="h-4 w-4" /> {L.choose}
            </label>
          </Button>
          {file && (
            <span className="text-sm text-muted-foreground" dir="auto">
              {format(L.chosen, { name: file.name })}
            </span>
          )}
        </div>

        <fieldset className="space-y-1 text-sm">
          <legend className="font-medium">{L.duplicatesTitle}</legend>
          <p className="text-xs text-muted-foreground">{L.duplicatesHint}</p>
          {(["skip", "update"] as const).map((m) => (
            <label key={m} className="flex items-center gap-2">
              <input
                type="radio"
                name="product-import-mode"
                checked={mode === m}
                onChange={() => setMode(m)}
              />
              {m === "skip" ? L.skip : L.update}
            </label>
          ))}
        </fieldset>

        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        {checked && (
          <div className="space-y-3 rounded-md border border-slate-200 p-3">
            <div className="text-sm">
              <div className="font-medium">{L.columnsTitle}</div>
              <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                {mapped.map((c) => (
                  <li key={c.header} dir="auto">
                    {format(L.columnMapped, { header: c.header, field: fieldLabel(c.field!) })}
                  </li>
                ))}
              </ul>
              {ignored.length > 0 && (
                <p className="mt-1 text-xs text-muted-foreground" dir="auto">
                  {format(L.columnsIgnored, { headers: ignored.map((c) => c.header).join(", ") })}
                </p>
              )}
            </div>
            <p className="text-sm">
              {checked.validCount > 0
                ? format(L.summaryReady, { valid: checked.validCount, invalid: checked.problemCount })
                : L.nothingToImport}
            </p>
            {problemList(checked)}
          </div>
        )}

        <div className="flex gap-2">
          {!checked ? (
            <Button onClick={() => send(false)} disabled={!file || busy !== null} className="gap-2">
              {busy === "check" && <Loader2 className="h-4 w-4 animate-spin" />}
              {busy === "check" ? L.checking : L.check}
            </Button>
          ) : (
            <Button
              onClick={() => send(true)}
              disabled={busy !== null || checked.validCount === 0}
              className="gap-2"
            >
              {busy === "run" && <Loader2 className="h-4 w-4 animate-spin" />}
              {busy === "run" ? L.running : format(L.run, { count: checked.validCount })}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
