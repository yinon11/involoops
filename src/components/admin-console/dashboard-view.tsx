"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, ChevronRight, CreditCard, Landmark, Mail, Sparkles, Archive } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmt } from "@/lib/admin-console/i18n";
import type { AlertItem, DailyPoint, HealthItem, Kpi, RangeKey, UsageBreakdown } from "@/lib/admin-console/types";
import { useAC } from "./context";
import { Card, CardHeader, PageHeader, StatusBadge } from "./ui";
import { ChartTableToggle, DailyBars, Sparkline, TwoLineChart, useChartColors } from "./charts";

export type AttentionItem = AlertItem;

export function DashboardView({
  kpis,
  daily,
  attention,
  health,
  aiSplit,
  usage,
}: {
  kpis: Record<RangeKey, Kpi[]>;
  daily: DailyPoint[];
  attention: AttentionItem[];
  health: HealthItem[];
  aiSplit: { own: number; platform: number };
  usage: UsageBreakdown;
}) {
  const { t } = useAC();
  const [range, setRange] = useState<RangeKey>("d30");
  const [volTable, setVolTable] = useState(false);
  const [signTable, setSignTable] = useState(false);
  const [custTable, setCustTable] = useState(false);

  return (
    <>
      <PageHeader
        title={t.dashboard.title}
        sub={t.dashboard.subtitle}
        actions={<RangeSwitch value={range} onChange={setRange} />}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {kpis[range].map((k) => (
          <KpiCard key={k.key} kpi={k} />
        ))}
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title={t.dashboard.activityTitle}
            sub={t.dashboard.activitySub}
            action={<ChartTableToggle table={volTable} onToggle={() => setVolTable((v) => !v)} />}
          />
          <div className="px-3 pb-3">
            <TwoLineChart
              data={daily}
              table={volTable}
              series={[
                { key: "outgoing", label: t.dashboard.outgoing, color: "s1" },
                { key: "incoming", label: t.dashboard.incoming, color: "s2" },
              ]}
            />
          </div>
        </Card>
        <AttentionCard items={attention} />
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader
            title={t.dashboard.signupsTitle}
            sub={t.dashboard.signupsSub}
            action={<ChartTableToggle table={signTable} onToggle={() => setSignTable((v) => !v)} />}
          />
          <div className="px-3 pb-3">
            <DailyBars data={daily} dataKey="signups" label={t.dashboard.signupsTitle} table={signTable} />
          </div>
        </Card>
        <Card>
          <CardHeader
            title={t.dashboard.customersTitle}
            sub={t.dashboard.customersSub}
            action={<ChartTableToggle table={custTable} onToggle={() => setCustTable((v) => !v)} />}
          />
          <div className="px-3 pb-3">
            <TwoLineChart
              data={daily}
              table={custTable}
              height={160}
              fromZero={false}
              series={[{ key: "customers", label: t.dashboard.customersTitle, color: "s1" }]}
            />
          </div>
        </Card>
        <AiSplitCard {...aiSplit} />
        <HealthCard items={health} />
      </div>

      <div className="mt-3">
        <UsageCard usage={usage} />
      </div>
    </>
  );
}

function RangeSwitch({ value, onChange }: { value: RangeKey; onChange: (r: RangeKey) => void }) {
  const { t } = useAC();
  return (
    <div role="radiogroup" aria-label="Range" className="inline-flex rounded-md border border-ac-border bg-ac-surface p-0.5">
      {(["today", "d7", "d30"] as const).map((r) => (
        <button
          key={r}
          role="radio"
          aria-checked={value === r}
          onClick={() => onChange(r)}
          className={cn(
            "h-7 rounded px-3 text-[13px] font-medium text-ac-muted",
            value === r ? "bg-ac-accent-soft text-ac-accent-text" : "hover:text-ac-text",
          )}
        >
          {t.dashboard.range[r]}
        </button>
      ))}
    </div>
  );
}

function KpiCard({ kpi }: { kpi: Kpi }) {
  const { t, f } = useAC();
  const c = useChartColors();
  const label = (t.dashboard.kpi as Record<string, string>)[kpi.key] ?? kpi.key;
  const show = (v: number) => (kpi.format === "pct" ? f.pct(v) : kpi.format === "money" ? f.money(v, "USD") : f.int(v));
  const value = kpi.value == null ? "—" : show(kpi.value);

  // No change line when either side is missing, or the previous period was 0
  // for a count (a percentage change from zero means nothing).
  let delta: { text: string; up: boolean } | null = null;
  if (kpi.value != null && kpi.previous != null) {
    if (kpi.format === "pct") {
      const d = kpi.value - kpi.previous;
      delta = { text: `${d >= 0 ? "+" : "−"}${Math.abs(d * 100).toFixed(1)} pt`, up: d >= 0 };
    } else if (kpi.previous > 0) {
      const d = (kpi.value - kpi.previous) / kpi.previous;
      delta = { text: `${d >= 0 ? "+" : "−"}${f.pct(Math.abs(d), 0)}`, up: d >= 0 };
    }
  }
  const good = delta ? (kpi.invert ? !delta.up : delta.up) : true;
  const Arrow = delta?.up ? ArrowUpRight : ArrowDownRight;
  return (
    <Card className="flex items-end justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-ac-muted">{label}</p>
        <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
          <bdi dir="ltr">{value}</bdi>
        </p>
        {delta ? (
          <p
            className={cn("mt-0.5 flex items-center gap-0.5 text-xs font-medium whitespace-nowrap", good ? "text-ac-success-fg" : "text-ac-danger-fg")}
            title={t.dashboard.kpi.vsPrev}
          >
            <Arrow className="size-3.5 shrink-0" aria-hidden />
            <span dir="ltr">{delta.text}</span>
            <span className="ms-1 truncate font-normal text-ac-muted">{t.dashboard.kpi.vsPrev}</span>
          </p>
        ) : (
          <p className="mt-0.5 text-xs text-ac-muted">{kpi.value == null ? t.dashboard.kpi.noData : "\u00a0"}</p>
        )}
      </div>
      {kpi.spark && kpi.spark.some((v) => v > 0) && <Sparkline data={kpi.spark} color={c.s1} label={label} />}
    </Card>
  );
}

const AREA_ICON = { ita: Landmark, email: Mail, ai: Sparkles, billing: CreditCard, backup: Archive };

function AttentionCard({ items }: { items: AttentionItem[] }) {
  const { t, locale } = useAC();
  return (
    <Card>
      <CardHeader title={t.dashboard.attentionTitle} />
      {items.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-ac-muted">{t.dashboard.attentionEmpty}</p>
      ) : (
        <ul className="divide-y divide-ac-border border-t border-ac-border">
          {items.map((a) => {
            const Icon = AREA_ICON[a.area];
            return (
              <li key={a.id}>
                <Link href={a.href} className="flex items-start gap-3 px-4 py-2.5 hover:bg-ac-hover">
                  <span
                    className={cn(
                      "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md",
                      a.severity === "danger" ? "bg-ac-danger-bg text-ac-danger-fg" : "bg-ac-warning-bg text-ac-warning-fg",
                    )}
                  >
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 text-[13px] leading-snug">{a.title[locale]}</span>
                  <ChevronRight className="mt-1 size-4 shrink-0 text-ac-muted rtl:rotate-180" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/** How documents get created: channel, device and OS, as bar lists. */
function UsageCard({ usage }: { usage: UsageBreakdown }) {
  const { t, f } = useAC();
  const c = useChartColors();
  const ti = t.business.invoices;
  const vias = ti.createdVia as Record<string, string>;
  const devices = ti.devices as Record<string, string>;
  const groups = [
    { key: "via", title: t.dashboard.usageVia, items: usage.via, label: (k: string) => vias[k] ?? k, color: c.s1 },
    { key: "device", title: t.dashboard.usageDevice, items: usage.device, label: (k: string) => devices[k] ?? k, color: c.s2 },
    { key: "os", title: t.dashboard.usageOs, items: usage.os, label: (k: string) => k, color: c.s1 },
  ];
  return (
    <Card>
      <CardHeader
        title={t.dashboard.usageTitle}
        sub={fmt(t.dashboard.usageSub, { tracked: f.int(usage.tracked), total: f.int(usage.total) })}
      />
      <div className="grid grid-cols-1 gap-5 px-4 pb-4 md:grid-cols-3">
        {groups.map((g) => {
          const sum = g.items.reduce((a, b) => a + b.n, 0) || 1;
          return (
            <div key={g.key}>
              <p className="mb-2 text-xs font-medium text-ac-muted">{g.title}</p>
              {g.items.length === 0 ? (
                <p className="text-[13px] text-ac-muted">{t.dashboard.usageEmpty}</p>
              ) : (
                <ul className="space-y-2 text-[13px]">
                  {g.items.map((x) => (
                    <li key={x.key}>
                      <div className="flex items-center gap-2">
                        <span>{g.label(x.key)}</span>
                        <span className="ms-auto font-medium tabular-nums">{f.int(x.n)}</span>
                        <span className="w-10 text-end text-ac-muted tabular-nums">{f.pct(x.n / sum, 0)}</span>
                      </div>
                      <div className="mt-1 h-1.5 rounded bg-ac-surface-2" dir="ltr">
                        <div className="h-full rounded" style={{ width: `${(x.n / sum) * 100}%`, background: g.color }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function AiSplitCard({ own, platform }: { own: number; platform: number }) {
  const { t, f } = useAC();
  const c = useChartColors();
  const total = own + platform || 1;
  const empty = own + platform === 0;
  const parts = [
    { key: "platform", label: t.dashboard.platformKey, v: platform, color: c.s1 },
    { key: "own", label: t.dashboard.ownKey, v: own, color: c.s2 },
  ];
  return (
    <Card>
      <CardHeader title={t.dashboard.aiSplitTitle} sub={t.dashboard.aiSplitSub} />
      <div className="px-4 pb-4">
        <p className="text-2xl font-semibold tabular-nums">{f.int(own + platform)}</p>
        {/* Part-to-whole meter: 2px surface gap between segments. */}
        <div className={cn("mt-3 flex h-3 gap-0.5 overflow-hidden rounded", empty && "bg-ac-surface-2")} dir="ltr" role="img" aria-label={parts.map((p) => `${p.label} ${f.pct(p.v / total, 0)}`).join(", ")}>
          {parts.map((p) => (
            <div key={p.key} style={{ width: `${(p.v / total) * 100}%`, background: p.color }} hidden={p.v === 0} />
          ))}
        </div>
        <ul className="mt-3 space-y-1.5 text-[13px]">
          {parts.map((p) => (
            <li key={p.key} className="flex items-center gap-2">
              <span className="size-2.5 rounded-sm" style={{ background: p.color }} aria-hidden />
              <span className="text-ac-muted">{p.label}</span>
              <span className="ms-auto font-medium tabular-nums">{f.int(p.v)}</span>
              <span className="w-12 text-end text-ac-muted tabular-nums">{f.pct(p.v / total, 0)}</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function HealthCard({ items }: { items: HealthItem[] }) {
  const { t, f } = useAC();
  return (
    <Card>
      <CardHeader title={t.dashboard.healthTitle} />
      <ul className="divide-y divide-ac-border border-t border-ac-border">
        {items.map((h) => (
          <li key={h.key} className="flex items-center gap-3 px-4 py-2 text-[13px]" title={fmt(t.dashboard.lastChecked, { t: f.ago(h.checkedAt) })}>
            <span className="min-w-0 flex-1 truncate">{(t.dashboard.services as Record<string, string>)[h.key]}</span>
            <span className="hidden truncate text-xs text-ac-muted sm:inline" dir="ltr">
              {h.detail}
            </span>
            <StatusBadge status={h.state} />
          </li>
        ))}
      </ul>
    </Card>
  );
}
