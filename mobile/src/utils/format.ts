import type { Locale } from "@/constants/copy";

function intlLocale(locale: Locale): string {
  return locale === "he" ? "he-IL" : "en-US";
}

export function formatMoney(amount: number, currency: string, locale: Locale): string {
  try {
    return new Intl.NumberFormat(intlLocale(locale), {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${Math.round(amount)} ${currency}`;
  }
}

/** Short money for chart labels: ₪12K instead of ₪12,340. */
export function formatMoneyCompact(amount: number, currency: string, locale: Locale): string {
  try {
    return new Intl.NumberFormat(intlLocale(locale), {
      style: "currency",
      currency,
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(amount);
  } catch {
    return formatMoney(amount, currency, locale);
  }
}

/** "2026-03" → "Mar" / "מרץ". */
export function formatMonthShort(month: string, locale: Locale): string {
  const [year, monthNumber] = month.split("-").map(Number);
  if (!year || !monthNumber) return month;
  try {
    return new Intl.DateTimeFormat(intlLocale(locale), { month: "short" }).format(
      new Date(year, monthNumber - 1, 1),
    );
  } catch {
    return month;
  }
}

/** "2026-03" → "March 2026" / "מרץ 2026". */
export function formatMonthLong(month: string, locale: Locale): string {
  const [year, monthNumber] = month.split("-").map(Number);
  if (!year || !monthNumber) return month;
  try {
    return new Intl.DateTimeFormat(intlLocale(locale), { month: "long", year: "numeric" }).format(
      new Date(year, monthNumber - 1, 1),
    );
  } catch {
    return month;
  }
}

/** Signed percent change, or null when there is no base to compare against. */
export function percentChange(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

/** Money with cents, as the invoice rows show it: ₪312.40. */
export function formatMoneyPrecise(amount: number, currency: string, locale: Locale): string {
  try {
    return new Intl.NumberFormat(intlLocale(locale), {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

/** "Today", "Yesterday", else a short date. */
export function relativeDay(
  date: Date,
  locale: Locale,
  labels: { today: string; yesterday: string },
): string {
  const now = new Date();
  const start = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate());
  const days = Math.round((start(now).getTime() - start(date).getTime()) / 86_400_000);
  if (days === 0) return labels.today;
  if (days === 1) return labels.yesterday;
  try {
    return new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "short" }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/** "19 Oct 2026" — the Review card's date field. */
export function formatDateMedium(date: Date, locale: Locale): string {
  try {
    return new Intl.DateTimeFormat(intlLocale(locale), {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/** "Su", "Mo" … for the streak grid. */
export function weekdayShort(date: Date, locale: Locale): string {
  try {
    const long = new Intl.DateTimeFormat(intlLocale(locale), { weekday: "short" }).format(date);
    return locale === "he" ? long.replace(/^יום\s*/, "") : long.slice(0, 2);
  } catch {
    return "";
  }
}

/** Current month as "2026-10", the key the dashboard uses. */
export function currentMonthKey(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/** Just the month, for "Let's close October." */
export function formatMonthName(month: string, locale: Locale): string {
  const [year, monthNumber] = month.split("-").map(Number);
  if (!year || !monthNumber) return month;
  try {
    return new Intl.DateTimeFormat(intlLocale(locale), { month: "long" }).format(
      new Date(year, monthNumber - 1, 1),
    );
  } catch {
    return month;
  }
}

/** First word of a name, for the greeting. */
export function firstName(name: string | null | undefined): string {
  return (name ?? "").trim().split(/\s+/)[0] ?? "";
}
