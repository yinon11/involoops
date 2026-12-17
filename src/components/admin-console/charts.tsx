"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import { Table2, LineChart as LineIcon } from "lucide-react";
import { useAC } from "./context";

/**
 * Chart colours per theme. Recharts writes them as SVG attributes, where CSS
 * variables don't resolve, so they are literal here. The two-series pairs
 * passed the dataviz palette validator (lightness band, chroma, CVD
 * separation, contrast) against each theme's card surface.
 */
const CHART = {
  light: { s1: "#6d28d9", s2: "#0e8c7e", grid: "#ebe8f2", axis: "#5f5a75", surface: "#ffffff" },
  dark: { s1: "#8b5cf6", s2: "#0d9488", grid: "#262040", axis: "#a29dba", surface: "#161226" },
};

export function useChartColors() {
  return CHART[useAC().theme];
}

/* ------------------------------- Sparkline ------------------------------ */

/** Single-series, no axes, no legend — the card title names it. */
export function Sparkline({
  data,
  width = 96,
  height = 28,
  color,
  label,
}: {
  data: number[];
  width?: number;
  height?: number;
  color?: string;
  label?: string;
}) {
  const c = useChartColors();
  if (data.length < 2) return null;
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const pad = 3;
  const x = (i: number) => pad + (i / (data.length - 1)) * (width - pad * 2);
  const y = (v: number) => height - pad - ((v - min) / (max - min || 1)) * (height - pad * 2);
  const d = data.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const stroke = color ?? c.s1;
  const last = data.length - 1;
  return (
    // SVG coordinates ignore `dir`, so time runs left→right in both locales.
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className="shrink-0 overflow-visible">
      <path d={`${d} L${x(last)},${height} L${x(0)},${height} Z`} fill={stroke} opacity={0.1} />
      <path d={d} fill="none" stroke={stroke} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(last)} cy={y(data[last])} r={3} fill={stroke} stroke={c.surface} strokeWidth={2} />
    </svg>
  );
}

/* ------------------------- Chart / table toggle ------------------------- */

export function ChartTableToggle({ table, onToggle }: { table: boolean; onToggle: () => void }) {
  const { t } = useAC();
  return (
    <button
      onClick={onToggle}
      className="flex items-center gap-1 rounded px-1.5 py-1 text-xs text-ac-muted hover:bg-ac-hover hover:text-ac-text"
    >
      {table ? <LineIcon className="size-3.5" aria-hidden /> : <Table2 className="size-3.5" aria-hidden />}
      {table ? t.dashboard.hideTable : t.dashboard.showTable}
    </button>
  );
}

function ChartTooltip({
  active,
  payload,
  label,
  labelFormat,
}: Partial<TooltipContentProps<number, string>> & { labelFormat: (v: number) => string }) {
  const { f } = useAC();
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-ac-border bg-ac-surface px-2.5 py-2 text-xs text-ac-text shadow-md">
      <p className="mb-1 font-medium">{labelFormat(Number(label))}</p>
      {payload.map((p) => (
        <p key={String(p.dataKey)} className="flex items-center gap-2">
          <span className="size-2 rounded-full" style={{ background: p.color }} aria-hidden />
          <span className="text-ac-muted">{p.name}</span>
          <span className="ms-auto ps-3 font-medium tabular-nums">{f.int(Number(p.value))}</span>
        </p>
      ))}
    </div>
  );
}

/* ---------------------------- Two-line chart ---------------------------- */

export interface SeriesDef<K extends string> {
  key: K;
  label: string;
  color: "s1" | "s2";
}

export function TwoLineChart<K extends string>({
  data,
  series,
  height = 220,
  table,
  fromZero = true,
}: {
  data: ({ date: number } & Record<K, number>)[];
  series: SeriesDef<K>[];
  height?: number;
  table: boolean;
  /** false: fit the y-axis to the data, for totals that move little day to day. */
  fromZero?: boolean;
}) {
  const c = useChartColors();
  const { f, t, tag } = useAC();
  const dayFmt = new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", timeZone: "Asia/Jerusalem" });
  const short = (v: number) => dayFmt.format(v);

  if (table) return <SeriesTable data={data} series={series} dateLabel={t.dashboard.date} fmtDate={short} fmtVal={f.int} />;

  const last = data[data.length - 1];
  return (
    <div>
      {/* Legend: always present for ≥2 series; values at the line ends too. */}
      <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs text-ac-muted">
        {series.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span className="h-0.5 w-3 rounded" style={{ background: c[s.color] }} aria-hidden />
            {s.label}
            <span className="font-medium text-ac-text tabular-nums">{f.int(last[s.key])}</span>
          </li>
        ))}
      </ul>
      <div dir="ltr" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={c.grid} />
            <XAxis
              dataKey="date"
              tickFormatter={short}
              tick={{ fontSize: 11, fill: c.axis }}
              axisLine={false}
              tickLine={false}
              minTickGap={32}
            />
            <YAxis tick={{ fontSize: 11, fill: c.axis }} axisLine={false} tickLine={false} width={40} allowDecimals={false} tickFormatter={(v: number) => f.compact(v)} domain={fromZero ? undefined : ["dataMin", "dataMax"]} />
            <Tooltip
              cursor={{ stroke: c.axis, strokeWidth: 1 }}
              content={(p) => <ChartTooltip {...(p as unknown as TooltipContentProps<number, string>)} labelFormat={short} />}
            />
            {series.map((s) => (
              <Line
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stroke={c[s.color]}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, stroke: c.surface, strokeWidth: 2 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* ------------------------------ Bar chart ------------------------------- */

export function DailyBars<K extends string>({
  data,
  dataKey,
  label,
  height = 160,
  table,
}: {
  data: ({ date: number } & Record<K, number>)[];
  dataKey: K;
  label: string;
  height?: number;
  table: boolean;
}) {
  const c = useChartColors();
  const { f, t, tag } = useAC();
  const dayFmt = new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", timeZone: "Asia/Jerusalem" });
  const short = (v: number) => dayFmt.format(v);
  if (table)
    return (
      <SeriesTable data={data} series={[{ key: dataKey, label, color: "s1" }]} dateLabel={t.dashboard.date} fmtDate={short} fmtVal={f.int} />
    );
  return (
    <div dir="ltr" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke={c.grid} />
          <XAxis dataKey="date" tickFormatter={short} tick={{ fontSize: 11, fill: c.axis }} axisLine={false} tickLine={false} minTickGap={32} />
          <YAxis tick={{ fontSize: 11, fill: c.axis }} axisLine={false} tickLine={false} width={28} allowDecimals={false} />
          <Tooltip
            cursor={{ fill: c.grid }}
            content={(p) => <ChartTooltip {...(p as unknown as TooltipContentProps<number, string>)} labelFormat={short} />}
          />
          <Bar dataKey={dataKey} name={label} fill={c.s1} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* --------------------------- Table view of a chart ---------------------- */

function SeriesTable<K extends string>({
  data,
  series,
  dateLabel,
  fmtDate,
  fmtVal,
}: {
  data: ({ date: number } & Record<K, number>)[];
  series: SeriesDef<K>[];
  dateLabel: string;
  fmtDate: (v: number) => string;
  fmtVal: (v: number) => string;
}) {
  return (
    <div className="max-h-64 overflow-auto rounded border border-ac-border">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-ac-surface-2 text-ac-muted">
          <tr>
            <th className="px-2 py-1.5 text-start font-medium">{dateLabel}</th>
            {series.map((s) => (
              <th key={s.key} className="px-2 py-1.5 text-end font-medium">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...data].reverse().map((row) => (
            <tr key={row.date} className="border-t border-ac-border">
              <td className="px-2 py-1">{fmtDate(row.date)}</td>
              {series.map((s) => (
                <td key={s.key} className="px-2 py-1 text-end tabular-nums">
                  {fmtVal(row[s.key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function useTableToggle() {
  return useState(false);
}
