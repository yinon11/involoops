"use client";

import { useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import type { BusinessRow } from "@/lib/admin-console/business-data";
import { useAC } from "./context";
import { DataTable } from "./data-table";
import { AcButton, Num, PageHeader, Pill, StatusBadge } from "./ui";
import { Sparkline } from "./charts";
import { itaBadge, subBadge } from "./status-maps";

const VIEWS = ["all", "atRisk", "itaIssues", "newThisMonth"] as const;
type View = (typeof VIEWS)[number];
const DAY = 86_400_000;

export function BusinessesView({ rows }: { rows: BusinessRow[] }) {
  const { t, f, now } = useAC();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const q = params.get("q") ?? "";
  const view = (VIEWS as readonly string[]).includes(params.get("view") ?? "") ? (params.get("view") as View) : "all";
  const plan = params.get("plan") ?? "";
  const status = params.get("status") ?? "";

  const plans = useMemo(() => [...new Set(rows.map((b) => b.plan).filter((p): p is string => !!p))].sort(), [rows]);
  const statuses = useMemo(() => [...new Set(rows.map((b) => b.subStatus))].sort(), [rows]);

  /** Filters live in the URL: shareable, back-button safe, and a saved view is just a link. */
  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((b) => {
      if (needle && ![b.name, b.taxId ?? "", b.ownerEmail, b.ownerName ?? ""].some((s) => s.toLowerCase().includes(needle))) return false;
      if (plan && b.plan !== plan) return false;
      if (status && b.subStatus !== status) return false;
      if (view === "atRisk" && !b.atRisk) return false;
      if (view === "itaIssues" && !(b.ita === "expired" || b.ita === "error" || b.ita === "notConnected")) return false;
      if (view === "newThisMonth" && (b.signupAt == null || now - b.signupAt > 30 * DAY)) return false;
      return true;
    });
  }, [rows, q, plan, status, view, now]);

  const columns = useMemo<ColumnDef<BusinessRow, unknown>[]>(
    () => [
      {
        id: "name",
        accessorKey: "name",
        header: t.businesses.cols.name,
        meta: { label: t.businesses.cols.name, pinned: true, csv: (b) => b.name },
        cell: ({ row: { original: b } }) => (
          <div className="flex min-w-0 flex-col py-1">
            <span className="flex items-center gap-1.5 font-medium text-ac-text">
              <bdi dir="auto">{b.name}</bdi>
              {b.atRisk && <span className="size-1.5 rounded-full bg-ac-warning-dot" title={t.businesses.views.atRisk} />}
            </span>
            <span className="text-xs text-ac-muted">{b.ownerEmail}</span>
          </div>
        ),
      },
      {
        id: "plan",
        accessorKey: "plan",
        header: t.businesses.cols.plan,
        meta: { label: t.businesses.cols.plan, csv: (b) => b.plan ?? "" },
        cell: ({ getValue }) => (getValue() ? <Pill>{String(getValue())}</Pill> : <span className="text-ac-muted">—</span>),
      },
      {
        id: "status",
        accessorKey: "subStatus",
        header: t.businesses.cols.status,
        meta: { label: t.businesses.cols.status, csv: (b) => b.subStatus },
        cell: ({ row: { original: b } }) => (
          <span className="flex items-center gap-1">
            <StatusBadge {...subBadge(b.subStatus, t)} />
            {b.deletionScheduledFor && <StatusBadge status="suspended" label={t.business.overview.deletion} />}
          </span>
        ),
      },
      {
        id: "outgoing",
        accessorKey: "outgoingCount",
        header: t.businesses.cols.outgoing,
        meta: { label: t.businesses.cols.outgoing, align: "end", csv: (b) => b.outgoingCount },
        cell: ({ getValue }) => f.int(Number(getValue())),
      },
      {
        id: "incoming",
        accessorKey: "incomingCount",
        header: t.businesses.cols.incoming,
        meta: { label: t.businesses.cols.incoming, align: "end", csv: (b) => b.incomingCount },
        cell: ({ getValue }) => f.int(Number(getValue())),
      },
      {
        id: "activity",
        header: "30d",
        enableSorting: false,
        meta: { label: "Activity (30d)", csv: (b) => b.activity.reduce((a, x) => a + x, 0) },
        cell: ({ row: { original: b } }) =>
          b.activity.some((x) => x > 0) ? (
            <Sparkline data={b.activity} width={72} height={22} label="Activity, last 30 days" />
          ) : (
            <span className="text-ac-muted">—</span>
          ),
      },
      {
        id: "ita",
        accessorKey: "ita",
        header: t.businesses.cols.ita,
        meta: { label: t.businesses.cols.ita },
        cell: ({ row: { original: b } }) => <StatusBadge {...itaBadge(b.ita, t)} />,
      },
      {
        id: "signup",
        accessorKey: "signupAt",
        header: t.businesses.cols.signup,
        meta: { label: t.businesses.cols.signup, csv: (b) => (b.signupAt ? new Date(b.signupAt).toISOString().slice(0, 10) : "") },
        cell: ({ getValue }) => <span className="text-ac-muted">{getValue() ? f.date(Number(getValue())) : "—"}</span>,
      },
      {
        id: "lastActive",
        accessorKey: "lastActiveAt",
        header: t.businesses.cols.lastActive,
        sortUndefined: "last",
        meta: { label: t.businesses.cols.lastActive, csv: (b) => (b.lastActiveAt ? new Date(b.lastActiveAt).toISOString() : "") },
        cell: ({ getValue }) => <span className="text-ac-muted">{getValue() ? f.ago(Number(getValue())) : "—"}</span>,
      },
      {
        id: "country",
        accessorKey: "country",
        header: t.businesses.cols.country,
        meta: { label: t.businesses.cols.country, csv: (b) => b.country ?? "" },
        cell: ({ getValue }) => (getValue() ? String(getValue()) : <span className="text-ac-muted">—</span>),
      },
      {
        id: "taxId",
        accessorKey: "taxId",
        header: t.business.taxId,
        meta: { label: t.business.taxId, csv: (b) => b.taxId ?? "" },
        cell: ({ getValue }) => (getValue() ? <Num>{String(getValue())}</Num> : <span className="text-ac-muted">—</span>),
      },
    ],
    [t, f],
  );

  const select = "h-8 rounded-md border border-ac-border bg-ac-surface px-2 text-[13px] text-ac-text";
  const hasFilters = !!(q || plan || status || view !== "all");

  return (
    <>
      <PageHeader title={t.businesses.title} sub={t.businesses.subtitle} />

      <div role="tablist" aria-label={t.businesses.savedViews} className="mb-3 flex flex-wrap gap-1">
        {VIEWS.map((v) => (
          <button
            key={v}
            role="tab"
            aria-selected={view === v}
            onClick={() => setParam("view", v === "all" ? "" : v)}
            className={cn(
              "h-8 rounded-full border px-3 text-[13px] font-medium",
              view === v ? "border-ac-accent bg-ac-accent-soft text-ac-accent-text" : "border-ac-border bg-ac-surface text-ac-muted hover:text-ac-text",
            )}
          >
            {t.businesses.views[v]}
          </button>
        ))}
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        getRowId={(b) => b.id}
        onRowClick={(b) => router.push(`/admin/businesses/${b.id}`)}
        csvName="businesses"
        initialHidden={["country", "taxId"]}
        emptyAction={
          hasFilters && (
            <AcButton size="sm" onClick={() => router.replace(pathname)}>
              {t.businesses.clearFilters}
            </AcButton>
          )
        }
        toolbar={
          <>
            <label className="relative">
              <span className="sr-only">{t.businesses.searchPlaceholder}</span>
              <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-ac-muted" aria-hidden />
              <input
                defaultValue={q}
                onChange={(e) => setParam("q", e.target.value)}
                placeholder={t.businesses.searchPlaceholder}
                className="h-8 w-72 rounded-md border border-ac-border bg-ac-bg ps-8 pe-2 text-[13px] placeholder:text-ac-muted"
              />
            </label>
            <select aria-label={t.businesses.filters.plan} value={plan} onChange={(e) => setParam("plan", e.target.value)} className={select}>
              <option value="">{t.businesses.filters.plan}: {t.businesses.filters.all}</option>
              {plans.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <select aria-label={t.businesses.filters.status} value={status} onChange={(e) => setParam("status", e.target.value)} className={select}>
              <option value="">{t.businesses.filters.status}: {t.businesses.filters.all}</option>
              {statuses.map((s) => (
                <option key={s} value={s}>
                  {subBadge(s, t).label}
                </option>
              ))}
            </select>
          </>
        }
      />
    </>
  );
}
