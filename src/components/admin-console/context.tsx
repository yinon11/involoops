"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useI18n } from "@/lib/i18n/client";
import { adminConsoleDicts, type AdminConsoleDict } from "@/lib/admin-console/i18n";
import { THEME_COOKIE } from "@/lib/admin-console/theme";

export type Theme = "light" | "dark";

interface Ctx {
  t: AdminConsoleDict;
  locale: "en" | "he";
  tag: string;
  dir: "ltr" | "rtl";
  theme: Theme;
  setTheme: (t: Theme) => void;
  /** Class to put on anything rendered in a portal (menus, dialogs) so it gets the tokens. */
  themeClass: string;
  /** Reference "now" for relative times — fixed while the console runs on sample data. */
  now: number;
  f: Formatters;
}

interface Formatters {
  int: (n: number) => string;
  compact: (n: number) => string;
  pct: (n: number, digits?: number) => string;
  money: (n: number, currency?: string) => string;
  date: (ms: number) => string;
  dateTime: (ms: number) => string;
  ago: (ms: number) => string;
}

const AdminConsoleContext = createContext<Ctx | null>(null);


export function AdminConsoleProvider({
  initialTheme,
  now,
  children,
}: {
  initialTheme: Theme;
  now: number;
  children: ReactNode;
}) {
  const { locale, tag, dir } = useI18n();
  const [theme, setThemeState] = useState<Theme>(initialTheme);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  }, []);

  const t = adminConsoleDicts[locale];

  const f = useMemo<Formatters>(() => {
    const int = new Intl.NumberFormat(tag, { maximumFractionDigits: 0 });
    const compact = new Intl.NumberFormat(tag, { notation: "compact", maximumFractionDigits: 1 });
    const dateF = new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jerusalem" });
    const dtF = new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jerusalem" });
    const moneyCache = new Map<string, Intl.NumberFormat>();
    return {
      int: (n) => int.format(n),
      compact: (n) => compact.format(n),
      pct: (n, digits = 1) =>
        new Intl.NumberFormat(tag, { style: "percent", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n),
      money: (n, currency = "ILS") => {
        // Whole units from 1,000 up; agorot/cents below, where they matter.
        const digits = Math.abs(n) >= 1000 ? 0 : 2;
        const key = `${currency}:${digits}`;
        let m = moneyCache.get(key);
        if (!m) {
          m = new Intl.NumberFormat(tag, { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits });
          moneyCache.set(key, m);
        }
        return m.format(n);
      },
      date: (ms) => dateF.format(ms),
      dateTime: (ms) => dtF.format(ms),
      ago: (ms) => {
        const s = Math.max(0, (now - ms) / 1000);
        const a = t.common.ago;
        if (s < 60) return a.now;
        if (s < 3600) return a.m.replace("{n}", String(Math.floor(s / 60)));
        if (s < 86400) return a.h.replace("{n}", String(Math.floor(s / 3600)));
        return a.d.replace("{n}", String(Math.floor(s / 86400)));
      },
    };
  }, [tag, now, t]);

  const value = useMemo<Ctx>(
    () => ({
      t,
      locale,
      tag,
      dir,
      theme,
      setTheme,
      themeClass: theme === "dark" ? "ac ac-dark" : "ac",
      now,
      f,
    }),
    [t, locale, tag, dir, theme, setTheme, now, f],
  );

  return <AdminConsoleContext.Provider value={value}>{children}</AdminConsoleContext.Provider>;
}

export function useAC(): Ctx {
  const ctx = useContext(AdminConsoleContext);
  if (!ctx) throw new Error("useAC must be used inside <AdminConsoleProvider>");
  return ctx;
}
