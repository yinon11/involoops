/** Shapes shared by the admin console's server data and its client views. */

export type RangeKey = "today" | "d7" | "d30";

export interface Kpi {
  key: string;
  /** null = can't be computed (e.g. no ITA submissions in the window). */
  value: number | null;
  /** null = no comparison available; the card shows no change line. */
  previous: number | null;
  format: "int" | "pct" | "money";
  /** true when a rise is bad (cost). */
  invert?: boolean;
  spark?: number[];
}

export interface DailyPoint {
  date: number;
  outgoing: number;
  incoming: number;
  signups: number;
  /** Customers at the end of the day (see the Customers tile). */
  customers: number;
}

export type HealthState = "healthy" | "degraded" | "down" | "notMonitored";

export interface HealthItem {
  key: string;
  state: HealthState;
  detail: string;
  checkedAt: number;
}

export interface AlertItem {
  id: string;
  severity: "danger" | "warning";
  area: "ita" | "email" | "backup" | "billing" | "ai";
  title: { en: string; he: string };
  href: string;
}

/** `getUsage` in `dashboard-data.ts`. */
export interface UsageBreakdown {
  /** Outgoing documents created in the last 30 days. */
  total: number;
  /** Of those, how many recorded where they came from. */
  tracked: number;
  via: { key: string; n: number }[];
  device: { key: string; n: number }[];
  os: { key: string; n: number }[];
}
