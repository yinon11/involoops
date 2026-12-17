"use client";

import { useMemo, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ExternalLink, X } from "lucide-react";
import { InvoicePreviewFrame } from "@/features/expenses/components/invoices/invoice-preview-frame";
import { cn } from "@/lib/utils";
import { fmt } from "@/lib/admin-console/i18n";
import { BUSINESS_TABS, type BusinessTab } from "@/lib/admin-console/business-tabs";
import type { BusinessDetailData, InvoiceRow, Money } from "@/lib/admin-console/business-data";
import { useAC } from "./context";
import { DataTable } from "./data-table";
import { Card, CardHeader, Num, Pill, StatusBadge } from "./ui";
import { Sparkline, useChartColors } from "./charts";
import { inStatusBadge, itaBadge, outStatusBadge, shaamBadge, subBadge } from "./status-maps";

export type { BusinessDetailData };

export function BusinessDetail({ data, tab }: { data: BusinessDetailData; tab: BusinessTab }) {
  const { t, f } = useAC();
  const b = data.business;

  return (
    <>
      <Link href="/admin/businesses" className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-ac-muted hover:text-ac-text">
        <ChevronLeft className="size-3.5 rtl:rotate-180" aria-hidden />
        {t.business.back}
      </Link>

      <div className="mb-4 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 dir="auto" className="text-xl font-semibold tracking-tight">
            {b.name}
          </h1>
          {b.suspended && (
            <span title={t.businesses.suspendedHint}>
              <StatusBadge status="suspended" label={t.status.suspended} />
            </span>
          )}
          <StatusBadge {...subBadge(b.subStatus, t)} />
          {b.plan && <Pill>{b.plan}</Pill>}
          {b.deletionScheduledFor && (
            <StatusBadge status="suspended" label={`${t.business.overview.deletion} · ${f.date(b.deletionScheduledFor)}`} />
          )}
        </div>
        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] text-ac-muted">
          {b.taxId && (
            <span>
              {t.business.taxId} <Num className="text-ac-text">{b.taxId}</Num>
            </span>
          )}
          <span>
            {t.business.owner} {b.ownerName && <span className="text-ac-text">{b.ownerName}</span>} · {b.ownerEmail}
          </span>
          {b.signupAt && <span>{fmt(t.business.since, { d: f.date(b.signupAt) })}</span>}
        </p>
      </div>

      <TabBar active={tab} />
      <div className="pt-4">
        {tab === "overview" && <OverviewTab data={data} />}
        {tab === "invoices" && <InvoicesTab data={data} />}
        {tab === "customers" && <CustomersTab data={data} />}
        {tab === "members" && <MembersTab data={data} />}
        {tab === "billing" && <BillingTab data={data} />}
        {tab === "ai" && <AiTab data={data} />}
        {tab === "ita" && <ItaTab data={data} />}
        {tab === "activity" && <ActivityTab data={data} />}
      </div>
    </>
  );
}

function TabBar({ active }: { active: BusinessTab }) {
  const { t } = useAC();
  const pathname = usePathname();
  return (
    <nav aria-label="Sections" className="-mx-1 overflow-x-auto border-b border-ac-border">
      <ul className="flex min-w-max gap-1 px-1">
        {BUSINESS_TABS.map((k) => (
          <li key={k}>
            <Link
              href={k === "overview" ? pathname : `${pathname}?tab=${k}`}
              scroll={false}
              aria-current={active === k ? "page" : undefined}
              className={cn(
                "-mb-px flex h-10 items-center border-b-2 px-3 text-[13px] font-medium",
                active === k ? "border-ac-accent text-ac-accent-text" : "border-transparent text-ac-muted hover:text-ac-text",
              )}
            >
              {t.business.tabs[k]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/* ------------------------------ Helpers --------------------------------- */

function Dl({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(120px,auto)_1fr] gap-x-4 gap-y-2 px-4 pb-4 text-[13px]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-ac-muted">{k}</dt>
          <dd className="min-w-0 truncate">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

const dash = <span className="text-ac-muted">—</span>;

function MoneyLines({ list }: { list: Money[] }) {
  const { f } = useAC();
  if (list.length === 0) return <Num>{f.money(0, "ILS")}</Num>;
  return (
    <span className="flex flex-col">
      {list.map((m, i) => (
        <Num key={m.currency} className={i > 0 ? "text-sm font-medium text-ac-muted" : undefined}>
          {f.money(m.amount, m.currency)}
        </Num>
      ))}
    </span>
  );
}

const ENTITY_LABEL: Record<string, { en: string; he: string }> = {
  OSEK_MURSHE: { en: "Osek Murshe", he: "עוסק מורשה" },
  OSEK_PATUR: { en: "Osek Patur", he: "עוסק פטור" },
  CHEVRA_BAAM: { en: "Company (Ltd)", he: "חברה בע״מ" },
  AMUTA: { en: "Non-profit (Amuta)", he: "עמותה" },
  SHUTAFUT: { en: "Partnership", he: "שותפות" },
};

/* ------------------------------- Overview ------------------------------- */

function OverviewTab({ data }: { data: BusinessDetailData }) {
  const { t, f, locale } = useAC();
  const b = data.business;
  const o = t.business.overview;
  const s = data.subscription;
  const em = data.email30;
  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
      <Card>
        <CardHeader title={o.profile} />
        <Dl
          rows={[
            [o.plan, s?.plan ?? dash],
            [o.mrr, s?.priceMonthly && s.status === "active" && s.stripeSubscriptionId ? `${f.money(s.priceMonthly, "USD")}${o.perMonth}` : dash],
            [o.vatType, data.entity ? (ENTITY_LABEL[data.entity.type]?.[locale] ?? data.entity.type) : o.noEntity],
            [o.country, b.country ?? dash],
            [o.signedUp, b.signupAt ? f.date(b.signupAt) : dash],
            [o.lastActive, b.lastActiveAt ? f.ago(b.lastActiveAt) : dash],
          ]}
        />
      </Card>
      <Card>
        <CardHeader title={o.health} />
        <Dl
          rows={[
            [o.itaState, <StatusBadge key="i" {...itaBadge(b.ita, t)} />],
            [
              o.emailState,
              em.attempted === 0 ? (
                dash
              ) : (
                <span key="e" className="tabular-nums">
                  {f.pct(1 - em.bad / em.attempted)}{" "}
                  <span className="text-ac-muted">· {fmt(o.emailFailed, { bad: f.int(em.bad), n: f.int(em.attempted) })}</span>
                </span>
              ),
            ],
            [o.aiState, `${f.int(data.ai.calls30)} · ${f.money(b.keyMode === "own" ? 0 : data.ai.cost30, "USD")}`],
          ]}
        />
      </Card>
      <Card className="xl:row-span-2">
        <CardHeader
          title={o.recent}
          action={
            <Link href="?tab=activity" scroll={false} className="text-xs font-medium text-ac-accent-text hover:underline">
              {o.seeAll}
            </Link>
          }
        />
        <ActivityList entries={data.activity.slice(0, 8)} />
      </Card>
      <Card className="xl:col-span-2">
        <CardHeader title={t.business.invoices.last30} />
        <div className="grid grid-cols-2 gap-3 px-4 pb-4 text-[13px]">
          <p>
            <span className="text-ac-muted">{t.business.invoices.outgoing}</span>{" "}
            <span className="font-semibold tabular-nums">{f.int(data.totals.issued30)}</span>
          </p>
          <p>
            <span className="text-ac-muted">{t.business.invoices.incoming}</span>{" "}
            <span className="font-semibold tabular-nums">{f.int(data.totals.received30)}</span>
          </p>
        </div>
      </Card>
    </div>
  );
}

/* ------------------------------- Activity ------------------------------- */

type Entry = BusinessDetailData["activity"][number];

function activityLabel(e: Entry, t: ReturnType<typeof useAC>["t"]) {
  const a = t.business.activity.kinds;
  if (e.kind === "issued") return a.issued;
  if (e.kind === "sent") return a.sent;
  if (e.kind === "signup") return a.signup;
  if (e.kind.startsWith("received:")) {
    const src = e.kind.slice("received:".length) as keyof typeof t.business.invoices.sources;
    return `${a.received} · ${t.business.invoices.sources[src] ?? src}`;
  }
  if (e.kind.startsWith("audit:")) return `${a.audit}: ${e.kind.slice("audit:".length).replace(/_/g, " ")}`;
  return e.kind;
}

function ActivityList({ entries }: { entries: Entry[] }) {
  const { t, f } = useAC();
  if (entries.length === 0) return <p className="px-4 pb-4 text-[13px] text-ac-muted">{t.business.activity.empty}</p>;
  return (
    <ol className="border-t border-ac-border">
      {entries.map((e, i) => (
        <li key={i} className="flex gap-3 border-b border-ac-border px-4 py-2.5 text-[13px] last:border-b-0">
          <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", e.kind.startsWith("audit:") ? "bg-ac-neutral-dot" : "bg-ac-accent")} aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="truncate">
              <span className="font-medium">{activityLabel(e, t)}</span>{" "}
              {e.detail && (
                <span className="text-ac-muted" dir="auto">
                  {e.detail}
                </span>
              )}
            </p>
            <p className="text-xs text-ac-muted">{f.ago(e.at)}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function ActivityTab({ data }: { data: BusinessDetailData }) {
  const { t, f } = useAC();
  const c = t.business.activity.cols;
  const columns = useMemo<ColumnDef<Entry, unknown>[]>(
    () => [
      {
        id: "when",
        accessorKey: "at",
        header: c.when,
        meta: { label: c.when, csv: (e) => new Date(e.at).toISOString() },
        cell: ({ getValue }) => <span className="text-ac-muted">{f.dateTime(Number(getValue()))}</span>,
      },
      { id: "action", header: c.action, meta: { label: c.action, csv: (e) => e.kind }, cell: ({ row: { original: e } }) => <span className="font-medium">{activityLabel(e, t)}</span> },
      {
        id: "detail",
        accessorKey: "detail",
        header: c.detail,
        meta: { label: c.detail, csv: (e) => e.detail ?? "" },
        cell: ({ getValue }) => (getValue() ? <span dir="auto" className="text-ac-muted">{String(getValue())}</span> : dash),
      },
    ],
    [c, f, t],
  );
  return <DataTable data={data.activity} columns={columns} getRowId={(e) => `${e.at}-${e.kind}-${e.detail}`} csvName="activity" selectable={false} />;
}

/* ------------------------------- Invoices ------------------------------- */

type Dir = "all" | "out" | "in";

/** Credit invoices are stored positive; they reduce what was invoiced. */
const signed = (i: InvoiceRow) => (i.documentType === "CREDIT_INVOICE" ? -Math.abs(i.amount) : i.amount);

function InvoicesTab({ data }: { data: BusinessDetailData }) {
  const { t, f } = useAC();
  const c = useChartColors();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const dirParam = params.get("dir");
  const dir: Dir = dirParam === "out" || dirParam === "in" ? dirParam : "all";
  const ti = t.business.invoices;
  const tot = data.totals;

  const rows = dir === "all" ? data.invoices : data.invoices.filter((i) => i.direction === dir);
  const [preview, setPreview] = useState<InvoiceRow | null>(null);

  // Net only where a currency appears on both sides is meaningful; show per currency.
  const net = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of tot.issued) m.set(x.currency, (m.get(x.currency) ?? 0) + x.amount);
    for (const x of tot.received) m.set(x.currency, (m.get(x.currency) ?? 0) - x.amount);
    return [...m].map(([currency, amount]) => ({ currency, amount })).filter((x) => x.amount !== 0).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  }, [tot]);

  const setDir = (d: Dir) => {
    const next = new URLSearchParams(params);
    if (d === "all") next.delete("dir");
    else next.set("dir", d);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const columns = useMemo<ColumnDef<InvoiceRow, unknown>[]>(() => {
    const cols: ColumnDef<InvoiceRow, unknown>[] = [
      { id: "direction", accessorKey: "direction", header: ti.cols.direction, meta: { label: ti.cols.direction }, cell: ({ row: { original: i } }) => <DirectionTag dir={i.direction} /> },
      {
        id: "number",
        accessorKey: "number",
        header: ti.cols.number,
        meta: { label: ti.cols.number, csv: (i) => i.number ?? "" },
        cell: ({ row: { original: i } }) => {
          const type = i.documentType ? (ti.docTypes as Record<string, string>)[i.documentType] : undefined;
          return (
            <span className="inline-flex items-center gap-1.5">
              {i.number ? <Num className="font-medium">{i.number}</Num> : dash}
              {type && <Pill>{type}</Pill>}
            </span>
          );
        },
      },
      {
        id: "counterparty",
        accessorKey: "counterparty",
        header: ti.cols.counterparty,
        meta: { label: ti.cols.counterparty, csv: (i) => i.counterparty ?? "" },
        cell: ({ getValue }) => (getValue() ? <span dir="auto">{String(getValue())}</span> : dash),
      },
      {
        id: "date",
        accessorKey: "date",
        header: ti.cols.date,
        meta: { label: ti.cols.date, csv: (i) => (i.date ? new Date(i.date).toISOString().slice(0, 10) : "") },
        cell: ({ getValue }) => <span className="text-ac-muted">{getValue() ? f.date(Number(getValue())) : "—"}</span>,
      },
      {
        id: "amount",
        accessorKey: "amount",
        header: ti.cols.amount,
        meta: { label: ti.cols.amount, align: "end", csv: (i) => `${signed(i)} ${i.currency}` },
        cell: ({ row: { original: i } }) => <Num className={signed(i) < 0 ? "text-ac-danger-fg" : undefined}>{f.money(signed(i), i.currency)}</Num>,
      },
      {
        id: "status",
        header: ti.cols.status,
        meta: { label: ti.cols.status, csv: (i) => i.status },
        cell: ({ row: { original: i } }) => <StatusBadge {...(i.direction === "out" ? outStatusBadge(i.status, t) : inStatusBadge(i.status, t))} />,
      },
    ];
    if (dir !== "in") {
      cols.push(
        {
          id: "ita",
          header: ti.cols.ita,
          meta: { label: ti.cols.ita, csv: (i) => i.allocation ?? i.ita ?? "" },
          cell: ({ row: { original: i } }) =>
            i.direction !== "out" ? null : (
              <span className="inline-flex items-center gap-1.5">
                <StatusBadge {...shaamBadge(i.ita ?? "", t)} />
                {i.allocation && <Num className="text-xs text-ac-muted">{i.allocation}</Num>}
              </span>
            ),
        },
        {
          id: "sent",
          header: ti.cols.delivery,
          meta: { label: ti.cols.delivery, csv: (i) => (i.sentAt ? new Date(i.sentAt).toISOString() : "") },
          cell: ({ row: { original: i } }) => (i.direction !== "out" ? null : i.sentAt ? <span className="text-ac-muted">{f.date(i.sentAt)}</span> : dash),
        },
        {
          id: "createdVia",
          header: ti.cols.createdVia,
          meta: { label: ti.cols.createdVia, csv: (i) => [i.createdVia, i.createdDevice, i.createdOs, i.createdBrowser, i.createdClient].filter(Boolean).join(" · ") },
          cell: ({ row: { original: i } }) => (i.direction !== "out" ? null : <CreatedVia row={i} />),
        },
      );
    }
    if (dir !== "out") {
      cols.push(
        {
          id: "source",
          header: ti.cols.source,
          meta: { label: ti.cols.source, csv: (i) => i.source ?? "" },
          cell: ({ row: { original: i } }) =>
            i.direction !== "in" ? null : i.source ? <span className="text-ac-muted">{ti.sources[i.source as keyof typeof ti.sources] ?? i.source}</span> : dash,
        },
        {
          id: "confidence",
          header: ti.cols.confidence,
          meta: { label: ti.cols.confidence, align: "end", csv: (i) => i.confidence ?? "" },
          cell: ({ row: { original: i } }) =>
            i.confidence == null ? null : (
              <span className={cn("tabular-nums", i.confidence < 0.8 && "font-semibold text-ac-warning-fg")}>{f.pct(i.confidence, 0)}</span>
            ),
        },
      );
    }
    return cols;
  }, [dir, ti, f, t]);

  return (
    <>
      <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SummaryCard
          label={ti.totalIssued}
          value={<MoneyLines list={tot.issued} />}
          sub={`${fmt(ti.count, { n: f.int(tot.issuedCount) })} · ${ti.last30}: ${f.int(tot.issued30)}`}
          spark={tot.dailyOut.some((x) => x > 0) ? <Sparkline data={tot.dailyOut} color={c.s1} label={ti.outgoing} /> : undefined}
          icon={<DirectionTag dir="out" iconOnly />}
        />
        <SummaryCard
          label={ti.totalReceived}
          value={<MoneyLines list={tot.received} />}
          sub={`${fmt(ti.count, { n: f.int(tot.receivedCount) })} · ${ti.last30}: ${f.int(tot.received30)}`}
          spark={tot.dailyIn.some((x) => x > 0) ? <Sparkline data={tot.dailyIn} color={c.s2} label={ti.incoming} /> : undefined}
          icon={<DirectionTag dir="in" iconOnly />}
        />
        <SummaryCard label={ti.net} value={<MoneyLines list={net} />} sub={ti.netNote} />
      </div>
      <p className="mb-2 text-xs text-ac-muted">
        {ti.previewHint}
        {data.invoices.length >= 200 && <> {ti.limitNote}</>}
      </p>

      <DataTable
        key={dir}
        data={rows}
        columns={columns}
        getRowId={(i) => i.id}
        onRowClick={setPreview}
        csvName={`invoices-${dir}`}
        pageSize={25}
        selectable={false}
        toolbar={
          <div role="radiogroup" aria-label={ti.cols.direction} className="inline-flex rounded-md border border-ac-border p-0.5">
            {(["all", "out", "in"] as const).map((d) => (
              <button
                key={d}
                role="radio"
                aria-checked={dir === d}
                onClick={() => setDir(d)}
                className={cn(
                  "flex h-7 items-center gap-1.5 rounded px-2.5 text-[13px] font-medium",
                  dir === d ? "bg-ac-accent-soft text-ac-accent-text" : "text-ac-muted hover:text-ac-text",
                )}
              >
                {d !== "all" && <DirectionTag dir={d} iconOnly />}
                {d === "all" ? ti.all : d === "out" ? ti.outgoing : ti.incoming}
              </button>
            ))}
          </div>
        }
      />
      <DocumentPreviewDialog row={preview} onClose={() => setPreview(null)} />
    </>
  );
}

/** Channel on top, device · OS · browser under it; the key / client name on hover. */
function CreatedVia({ row: i }: { row: InvoiceRow }) {
  const { t } = useAC();
  const ti = t.business.invoices;
  if (!i.createdVia) return <span className="text-ac-muted">{ti.createdVia.unknown}</span>;
  const via = (ti.createdVia as Record<string, string>)[i.createdVia] ?? i.createdVia;
  const device = i.createdDevice ? ((ti.devices as Record<string, string>)[i.createdDevice] ?? i.createdDevice) : null;
  const detail = [device, i.createdOs, i.createdBrowser === "App" ? null : i.createdBrowser].filter(Boolean).join(" · ");
  return (
    <span className="flex flex-col leading-tight" title={i.createdClient ?? undefined}>
      <span className="text-[13px]">{via}</span>
      {detail && <span className="text-xs text-ac-muted">{detail}</span>}
    </span>
  );
}

/**
 * The document in its own frame, the way the pending queue shows it. Served
 * by `/api/admin/document-preview`, which never claims the owner's original.
 */
function DocumentPreviewDialog({ row, onClose }: { row: InvoiceRow | null; onClose: () => void }) {
  const { t, themeClass, dir } = useAC();
  const ti = t.business.invoices;
  const title = fmt(ti.previewTitle, { n: row?.number ?? "" }).trim();
  return (
    <Dialog.Root open={row != null} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={cn(themeClass, "fixed inset-0 z-50 bg-black/50")} />
        <Dialog.Content
          dir={dir}
          aria-describedby={undefined}
          className={cn(
            themeClass,
            "fixed left-1/2 top-1/2 z-50 flex h-[min(90vh,1100px)] w-[min(900px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-ac-border bg-ac-surface text-ac-text shadow-2xl",
          )}
        >
          <div className="flex items-center justify-between gap-3 border-b border-ac-border px-4 py-2.5">
            <Dialog.Title className="flex min-w-0 items-center gap-2 text-sm font-semibold">
              {row && <DirectionTag dir={row.direction} iconOnly />}
              <span className="truncate" dir="auto">
                {title}
                {row?.counterparty && <span className="font-normal text-ac-muted"> · {row.counterparty}</span>}
              </span>
            </Dialog.Title>
            <Dialog.Close
              aria-label={ti.previewClose}
              className="flex size-7 items-center justify-center rounded text-ac-muted hover:bg-ac-surface-2 hover:text-ac-text"
            >
              <X className="size-4" />
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-auto bg-white">
            {row && (
              <InvoicePreviewFrame
                previewSrc={`/api/admin/document-preview?dir=${row.direction}&id=${encodeURIComponent(row.id)}`}
                title={title}
                className="h-full w-full"
              />
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/**
 * Direction marker. Outgoing = violet arrow up-and-away, incoming = teal
 * arrow down-and-in: the shape carries the meaning, the colour reinforces it.
 */
function DirectionTag({ dir, iconOnly }: { dir: "out" | "in"; iconOnly?: boolean }) {
  const { t } = useAC();
  const out = dir === "out";
  const Icon = out ? ArrowUpRight : ArrowDownLeft;
  const icon = (
    <span
      className={cn(
        "inline-flex size-5 items-center justify-center rounded",
        out ? "bg-ac-accent-soft text-ac-accent-text" : "bg-[color-mix(in_srgb,var(--ac-series-2)_16%,transparent)] text-[var(--ac-series-2)]",
      )}
      aria-hidden={!iconOnly}
      aria-label={iconOnly ? (out ? t.business.invoices.outgoing : t.business.invoices.incoming) : undefined}
    >
      <Icon className="size-3.5 rtl:-scale-x-100" />
    </span>
  );
  if (iconOnly) return icon;
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px]">
      {icon}
      {out ? t.business.invoices.outgoing : t.business.invoices.incoming}
    </span>
  );
}

function SummaryCard({ label, value, sub, spark, icon }: { label: string; value: ReactNode; sub: string; spark?: ReactNode; icon?: ReactNode }) {
  return (
    <Card className="flex items-end justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-xs font-medium text-ac-muted">
          {icon}
          {label}
        </p>
        <div className="mt-1 text-xl font-semibold tracking-tight">{value}</div>
        <p className="mt-0.5 text-xs text-ac-muted">{sub}</p>
      </div>
      {spark}
    </Card>
  );
}

/* --------------------------- Smaller tabs ------------------------------- */

function CustomersTab({ data }: { data: BusinessDetailData }) {
  const { t, f } = useAC();
  const c = t.business.customers.cols;
  type C = BusinessDetailData["customers"][number];
  const columns = useMemo<ColumnDef<C, unknown>[]>(
    () => [
      { id: "name", accessorKey: "name", header: c.name, meta: { label: c.name }, cell: ({ getValue }) => <span dir="auto" className="font-medium">{String(getValue())}</span> },
      { id: "taxId", accessorKey: "taxId", header: c.taxId, meta: { label: c.taxId, csv: (r) => r.taxId ?? "" }, cell: ({ getValue }) => (getValue() ? <Num>{String(getValue())}</Num> : dash) },
      { id: "invoices", accessorKey: "invoices", header: c.invoices, meta: { label: c.invoices, align: "end" } },
      {
        id: "total",
        header: c.total,
        meta: { label: c.total, align: "end", csv: (r) => r.totals.map((m) => `${m.amount} ${m.currency}`).join("; ") },
        cell: ({ row: { original: r } }) => (r.totals.length ? <MoneyLines list={r.totals} /> : dash),
      },
      {
        id: "last",
        accessorKey: "last",
        header: c.last,
        meta: { label: c.last, csv: (r) => (r.last ? new Date(r.last).toISOString().slice(0, 10) : "") },
        cell: ({ getValue }) => <span className="text-ac-muted">{getValue() ? f.date(Number(getValue())) : "—"}</span>,
      },
    ],
    [c, f],
  );
  return <DataTable data={data.customers} columns={columns} getRowId={(r) => r.id} csvName="customers" selectable={false} />;
}

function MembersTab({ data }: { data: BusinessDetailData }) {
  const { t, f } = useAC();
  const m = t.business.members;
  const b = data.business;
  // The account owner is a member even when no membership row exists.
  const list =
    data.members.some((x) => x.email === b.ownerEmail)
      ? data.members
      : [{ name: b.ownerName, email: b.ownerEmail, role: "OWNER", mfa: data.ownerMfa, since: b.signupAt, kind: "member" as const }, ...data.members];
  return (
    <Card>
      <table className="w-full text-[13px]">
        <thead className="bg-ac-surface-2 text-xs text-ac-muted">
          <tr>
            {[m.cols.name, m.cols.email, m.cols.role, m.cols.mfa, m.cols.since].map((h) => (
              <th key={h} scope="col" className="px-4 py-2 text-start font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.map((x) => (
            <tr key={`${x.kind}-${x.email}`} className="border-t border-ac-border">
              <td className="px-4 py-2.5 font-medium">{x.name ?? "—"}</td>
              <td className="px-4 py-2.5 text-ac-muted">{x.email}</td>
              <td className="px-4 py-2.5">{(m.roles as Record<string, string>)[x.role] ?? x.role}</td>
              <td className="px-4 py-2.5">
                {x.mfa ? <StatusBadge status="success" label={m.on} /> : <StatusBadge status="pastDue" label={m.off} />}
              </td>
              <td className="px-4 py-2.5 text-ac-muted">{x.since ? f.date(x.since) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function BillingTab({ data }: { data: BusinessDetailData }) {
  const { t, f } = useAC();
  const bi = t.business.billing;
  const s = data.subscription;
  if (!s) return <Card className="px-4 py-6 text-[13px] text-ac-muted">{bi.none}</Card>;
  return (
    <Card>
      <CardHeader title={bi.plan} />
      <Dl
        rows={[
          [bi.plan, s.plan ?? dash],
          [bi.cols.status, <StatusBadge key="s" {...subBadge(s.status, t)} />],
          [bi.price, s.priceMonthly != null ? `${f.money(s.priceMonthly, "USD")}${t.business.overview.perMonth}` : dash],
          [bi.periodEnd, s.periodEnd ? f.date(s.periodEnd) : dash],
          [bi.canceledAt, s.canceledAt ? f.date(s.canceledAt) : dash],
          [bi.source, s.stripeSubscriptionId ? "Stripe" : bi.granted],
        ]}
      />
      {s.stripeCustomerId && (
        <div className="px-4 pb-4">
          <a
            href={`https://dashboard.stripe.com/customers/${encodeURIComponent(s.stripeCustomerId)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-ac-border bg-ac-surface px-2.5 text-[13px] font-medium hover:bg-ac-hover"
          >
            <ExternalLink className="size-4 rtl:-scale-x-100" aria-hidden /> {bi.openStripe}
          </a>
        </div>
      )}
    </Card>
  );
}

function AiTab({ data }: { data: BusinessDetailData }) {
  const { t, f } = useAC();
  const a = t.business.ai;
  const ai = data.ai;
  const own = data.business.keyMode === "own";
  const stat = (label: string, value: ReactNode) => (
    <Card className="px-4 py-3">
      <p className="text-xs font-medium text-ac-muted">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
    </Card>
  );
  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {stat(a.calls, f.int(ai.calls30))}
        {stat(a.tokens, f.compact(ai.tokens30))}
        {stat(a.cost, f.money(ai.cost30, "USD"))}
        {stat(a.keyMode, own ? t.dashboard.ownKey : t.dashboard.platformKey)}
      </div>
      <Card className="mt-3">
        <Dl
          rows={[
            [a.callsAll, f.int(ai.callsAll)],
            [a.costAll, f.money(ai.costAll, "USD")],
            [a.keyHint, own && ai.keyHint ? <Num key="h">…{ai.keyHint}</Num> : dash],
            [a.keyValidated, own && ai.keyValidatedAt ? f.date(ai.keyValidatedAt) : dash],
          ]}
        />
        <p className="px-4 pb-3 text-xs text-ac-muted">{own ? a.ownNote : a.platformNote}</p>
      </Card>
    </>
  );
}

function ItaTab({ data }: { data: BusinessDetailData }) {
  const { t, f, now } = useAC();
  const it = t.business.ita;
  const r = data.itaRate30;
  if (!data.entity) return <Card className="px-4 py-6 text-[13px] text-ac-muted">{t.business.overview.noEntity}</Card>;
  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
      <Card>
        <CardHeader title={t.business.tabs.ita} />
        {data.itaAuths.length === 0 ? (
          <p className="px-4 pb-4 text-[13px] text-ac-muted">{t.status.notConnected}</p>
        ) : (
          data.itaAuths.map((a) => (
            <div key={a.environment} className="border-t border-ac-border pt-3 first:border-t-0 first:pt-0">
              <Dl
                rows={[
                  [it.environment, a.environment === "PROD" ? it.prod : it.uat],
                  [it.state, <Pill key="s">{a.status}</Pill>],
                  [it.authorizedAt, a.authorizedAt ? f.date(a.authorizedAt) : dash],
                  [it.expires, a.refreshExpiresAt ? <span key="x" className={a.refreshExpiresAt < now ? "text-ac-danger-fg" : undefined}>{f.date(a.refreshExpiresAt)}</span> : dash],
                  [it.lastRefresh, a.lastRefreshedAt ? f.ago(a.lastRefreshedAt) : dash],
                  [it.lastError, a.lastError ? <span key="e" className="text-ac-danger-fg" title={a.lastError}>{a.lastError}</span> : dash],
                ]}
              />
            </div>
          ))
        )}
        <div className="border-t border-ac-border pt-3">
          <Dl rows={[[it.approvalRate, r.decided ? `${f.pct(r.approved / r.decided)} (${f.int(r.approved)}/${f.int(r.decided)})` : dash]]} />
        </div>
      </Card>
      <Card className="xl:col-span-2">
        <CardHeader title={it.recentRejections} />
        {data.itaProblems.length === 0 ? (
          <p className="px-4 pb-4 text-[13px] text-ac-muted">{it.none}</p>
        ) : (
          <ul className="border-t border-ac-border">
            {data.itaProblems.map((p) => (
              <li key={p.id} className="flex items-center gap-3 border-b border-ac-border px-4 py-2.5 text-[13px] last:border-b-0">
                <StatusBadge {...shaamBadge(p.status, t)} />
                <Num className="font-medium">#{p.number ?? "—"}</Num>
                {p.code && (
                  <code className="rounded bg-ac-surface-2 px-1.5 text-xs" dir="ltr">
                    {p.code}
                  </code>
                )}
                <span className="min-w-0 flex-1 truncate text-ac-muted" dir="auto" title={p.message ?? undefined}>
                  {p.message}
                </span>
                {p.at && <span className="text-xs text-ac-muted">{f.ago(p.at)}</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
