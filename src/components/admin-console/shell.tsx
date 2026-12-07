"use client";

import { useEffect, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  AlertTriangle,
  ArrowLeftRight,
  ChevronDown,
  Languages,
  LogOut,
  Menu as MenuIcon,
  Moon,
  Search,
  Sun,
  X,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { InvoloopsStudioMark } from "@/components/brand/involoops-studio-mark";
import { setLocaleAction } from "@/actions/locale-actions";
import { signOutAction } from "@/actions/auth-actions";
import { switchMode } from "@/actions/mode-actions";
import type { AlertItem } from "@/lib/admin-console/types";
import { AdminConsoleProvider, useAC, type Theme } from "./context";
import { CommandPalette } from "./command-palette";
import { LEGACY_ICON, LEGACY_LINKS, NAV, isActive, isNewDesign } from "./nav";

export type EnvName = "production" | "sandbox" | "development";

interface ShellProps {
  children: ReactNode;
  user: { name?: string | null; email?: string | null };
  initials: string;
  env: EnvName;
  initialTheme: Theme;
  now: number;
  alerts: AlertItem[];
}

export function AdminConsoleShell(props: ShellProps) {
  return (
    <AdminConsoleProvider initialTheme={props.initialTheme} now={props.now}>
      <ShellInner {...props} />
    </AdminConsoleProvider>
  );
}

function ShellInner({ children, user, initials, env, alerts }: ShellProps) {
  const { themeClass } = useAC();
  const pathname = usePathname();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const legacy = !isNewDesign(pathname);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);


  return (
    <div className={cn(themeClass, "flex min-h-screen bg-ac-bg text-ac-text")}>
      <a
        href="#ac-main"
        className="sr-only z-50 rounded bg-ac-accent px-3 py-2 text-ac-accent-fg focus:not-sr-only focus:fixed focus:start-2 focus:top-2"
      >
        Skip to content
      </a>

      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-ac-sidebar text-ac-sidebar-text lg:flex">
        <SidebarContent pathname={pathname} />
      </aside>

      <Dialog.Root open={drawerOpen} onOpenChange={setDrawerOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className={cn(themeClass, "fixed inset-0 z-40 bg-black/40 lg:hidden")} />
          <Dialog.Content
            aria-describedby={undefined}
            className={cn(themeClass, "fixed inset-y-0 start-0 z-50 flex w-64 flex-col bg-ac-sidebar text-ac-sidebar-text lg:hidden")}
          >
            <Dialog.Title className="sr-only">Navigation</Dialog.Title>
            <SidebarContent pathname={pathname} onClose={() => setDrawerOpen(false)} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          user={user}
          initials={initials}
          env={env}
          onSearch={() => setPaletteOpen(true)}
          onMenu={() => setDrawerOpen(true)}
        />
        <AlertStrip alerts={alerts} />
        <main
          id="ac-main"
          className={cn("flex-1 px-4 py-5 sm:px-6", legacy && "ac-light bg-ac-bg text-ac-text")}
        >
          <div className="mx-auto w-full max-w-[1600px]">{children}</div>
        </main>
      </div>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}

/* ------------------------------- Sidebar -------------------------------- */

function SidebarContent({ pathname, onClose }: { pathname: string; onClose?: () => void }) {
  const { t } = useAC();
  const [legacyOpen, setLegacyOpen] = useState(LEGACY_LINKS.some((l) => pathname.startsWith(l.href)));
  const LegacyIcon = LEGACY_ICON;

  return (
    <>
      <div className="flex h-14 items-center gap-2.5 px-4">
        <span className="flex size-8 items-center justify-center rounded-lg bg-white/10">
          <InvoloopsStudioMark size={20} color="#ffffff" />
        </span>
        <div className="min-w-0 leading-tight">
          <p className="text-sm font-semibold">{t.brand}</p>
          <p className="text-[11px] text-ac-sidebar-muted">{t.brandSub}</p>
        </div>
        {onClose && (
          <button
            onClick={onClose}
            className="ms-auto rounded p-1.5 text-ac-sidebar-muted hover:bg-ac-sidebar-hover"
            aria-label={t.topbar.closeMenu}
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-2 pb-4" aria-label="Admin">
        {NAV.map((g) => (
          <div key={g.group} className="mt-4 first:mt-1">
            <p className="px-2.5 pb-1 text-[11px] font-semibold tracking-wide text-ac-sidebar-muted uppercase">
              {t.nav.groups[g.group]}
            </p>
            <ul className="space-y-px">
              {g.items.map((item) => {
                const Icon = item.icon;
                const active = isActive(pathname, item);
                const inner = (
                  <>
                    <Icon className="size-4 shrink-0 opacity-90" aria-hidden />
                    <span className="truncate">{t.nav[item.key]}</span>
                    {!item.href && (
                      <span className="ms-auto rounded bg-white/10 px-1.5 text-[10px] font-medium text-ac-sidebar-muted">
                        {t.nav.soon}
                      </span>
                    )}
                    {item.design === "legacy" && (
                      <span className="ms-auto size-1.5 rounded-full bg-ac-sidebar-muted/60" title={t.nav.legacy} aria-hidden />
                    )}
                  </>
                );
                const cls = "flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] font-medium";
                return (
                  <li key={item.key}>
                    {item.href ? (
                      <Link
                        href={item.href}
                        onClick={onClose}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          cls,
                          "transition-colors hover:bg-ac-sidebar-hover",
                          active && "bg-white/15 text-white shadow-[inset_3px_0_0_0_#c4b5fd] rtl:shadow-[inset_-3px_0_0_0_#c4b5fd]",
                        )}
                      >
                        {inner}
                      </Link>
                    ) : (
                      <span aria-disabled className={cn(cls, "cursor-not-allowed text-ac-sidebar-muted/80")}>
                        {inner}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        <div className="mt-6 border-t border-white/10 pt-3">
          <button
            onClick={() => setLegacyOpen((o) => !o)}
            aria-expanded={legacyOpen}
            className="flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-[12px] font-medium text-ac-sidebar-muted hover:bg-ac-sidebar-hover"
          >
            <LegacyIcon className="size-4" aria-hidden />
            {t.nav.legacy}
            <ChevronDown className={cn("ms-auto size-3.5 transition-transform", legacyOpen && "rotate-180")} aria-hidden />
          </button>
          {legacyOpen && (
            <ul className="mt-1 space-y-px">
              {LEGACY_LINKS.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    onClick={onClose}
                    className={cn(
                      "flex h-7 items-center rounded-md ps-9 pe-2 text-[12px] text-ac-sidebar-muted hover:bg-ac-sidebar-hover hover:text-ac-sidebar-text",
                      pathname.startsWith(l.href) && "bg-white/10 text-ac-sidebar-text",
                    )}
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </nav>
    </>
  );
}

/* -------------------------------- Topbar -------------------------------- */

const noopSubscribe = () => () => {};

const ENV_CLASS: Record<EnvName, string> = {
  production: "bg-ac-danger-bg text-ac-danger-fg",
  sandbox: "bg-ac-warning-bg text-ac-warning-fg",
  development: "bg-ac-neutral-bg text-ac-neutral-fg",
};

function Topbar({
  user,
  initials,
  env,
  onSearch,
  onMenu,
}: {
  user: { name?: string | null; email?: string | null };
  initials: string;
  env: EnvName;
  onSearch: () => void;
  onMenu: () => void;
}) {
  const { t, theme, setTheme, locale, themeClass, dir } = useAC();
  const router = useRouter();
  const [pending, start] = useTransition();
  const isMac = useSyncExternalStore(
    noopSubscribe,
    () => /Mac|iPhone|iPad/.test(navigator.platform),
    () => true,
  );

  const menuItem =
    "flex h-8 cursor-pointer items-center gap-2 rounded px-2 text-sm outline-none data-[highlighted]:bg-ac-hover";

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-ac-border bg-ac-surface/95 px-3 backdrop-blur sm:px-4">
      <button
        onClick={onMenu}
        className="rounded-md p-2 text-ac-muted hover:bg-ac-hover lg:hidden"
        aria-label={t.topbar.openMenu}
      >
        <MenuIcon className="size-5" />
      </button>

      <span
        className={cn("shrink-0 rounded px-2 py-0.5 text-[11px] font-bold tracking-wider whitespace-nowrap uppercase", ENV_CLASS[env])}
        title="Environment"
      >
        {t.env[env]}
      </span>

      <button
        onClick={onSearch}
        aria-label={t.topbar.search}
        className="flex h-9 min-w-0 shrink items-center gap-2 rounded-md border border-ac-border bg-ac-bg px-2.5 text-sm text-ac-muted hover:border-ac-muted/40 sm:ms-2 sm:w-full sm:max-w-md sm:px-3"
      >
        <Search className="size-4 shrink-0" aria-hidden />
        <span className="hidden truncate sm:inline">{t.topbar.search}</span>
        <kbd className="ms-auto hidden rounded border border-ac-border px-1.5 text-[11px] sm:inline" dir="ltr">
          {isMac ? "⌘K" : "Ctrl K"}
        </kbd>
      </button>

      <div className="ms-auto flex shrink-0 items-center gap-1">
        <button
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          className="rounded-md p-2 text-ac-muted hover:bg-ac-hover hover:text-ac-text"
          aria-label={theme === "dark" ? t.topbar.theme.light : t.topbar.theme.dark}
          title={theme === "dark" ? t.topbar.theme.light : t.topbar.theme.dark}
        >
          {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </button>
        <button
          disabled={pending}
          onClick={() =>
            start(async () => {
              await setLocaleAction(locale === "he" ? "en" : "he");
              router.refresh();
            })
          }
          className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-ac-muted hover:bg-ac-hover hover:text-ac-text"
        >
          <Languages className="size-4" aria-hidden />
          <span className="hidden sm:inline">{t.topbar.language}</span>
        </button>

        <Menu.Root dir={dir}>
          <Menu.Trigger className="flex items-center gap-2 rounded-md py-1 ps-1 pe-2 hover:bg-ac-hover">
            <span className="flex size-7 items-center justify-center rounded-full bg-ac-accent-soft text-xs font-semibold text-ac-accent-text">
              {initials}
            </span>
            <span className="hidden max-w-40 truncate text-sm md:inline">{user.name ?? user.email}</span>
            <ChevronDown className="size-3.5 text-ac-muted" aria-hidden />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content
              align="end"
              sideOffset={6}
              className={cn(themeClass, "z-50 min-w-60 rounded-lg border border-ac-border bg-ac-surface p-1 text-ac-text shadow-lg")}
            >
              <div className="px-2 py-1.5">
                <p className="truncate text-sm font-medium">{user.name}</p>
                <p className="truncate text-xs text-ac-muted">{user.email}</p>
              </div>
              <Menu.Separator className="my-1 h-px bg-ac-border" />
              <Menu.Item
                className={menuItem}
                onSelect={async () => {
                  const res = await switchMode("expense");
                  if (res.ok) window.location.assign(res.href);
                }}
              >
                <ArrowLeftRight className="size-4 text-ac-muted" aria-hidden />
                {t.nav.backToApp}
              </Menu.Item>
              <Menu.Item className={menuItem} onSelect={() => void signOutAction()}>
                <LogOut className="size-4 text-ac-muted" aria-hidden />
                {t.topbar.signOut}
              </Menu.Item>
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
      </div>
    </header>
  );
}

/* ------------------------------ Alert strip ----------------------------- */

function AlertStrip({ alerts }: { alerts: AlertItem[] }) {
  const { t, locale } = useAC();
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [expanded, setExpanded] = useState(false);
  // Most severe first. Collapsed, the strip costs one line on every page.
  const visible = alerts
    .filter((a) => !dismissed.includes(a.id))
    .sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "danger" ? -1 : 1));
  if (visible.length === 0) return null;
  const shown = expanded ? visible : visible.slice(0, 1);
  const hidden = visible.length - shown.length;
  return (
    <div role="region" aria-label={t.alerts.label} className="border-b border-ac-border bg-ac-surface">
      {shown.map((a, i) => {
        const danger = a.severity === "danger";
        const Icon = danger ? XCircle : AlertTriangle;
        return (
          <div
            key={a.id}
            className={cn(
              "flex items-center gap-2.5 border-s-4 px-4 py-1.5 text-[13px]",
              danger ? "border-ac-danger-dot bg-ac-danger-bg text-ac-danger-fg" : "border-ac-warning-dot bg-ac-warning-bg text-ac-warning-fg",
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{a.title[locale]}</span>
            {i === 0 && hidden > 0 && (
              <button
                onClick={() => setExpanded(true)}
                aria-expanded={false}
                className="shrink-0 rounded-full bg-black/5 px-2 text-xs font-semibold hover:bg-black/10"
              >
                +{hidden}
              </button>
            )}
            <Link href={a.href} className="shrink-0 font-semibold underline-offset-2 hover:underline">
              {t.alerts.view}
            </Link>
            <button
              onClick={() => setDismissed((d) => [...d, a.id])}
              className="shrink-0 rounded p-1 hover:bg-black/5"
              aria-label={t.alerts.dismiss}
            >
              <X className="size-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
