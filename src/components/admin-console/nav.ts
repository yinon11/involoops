import {
  Activity,
  Archive,
  Building2,
  CreditCard,
  FileClock,
  FileDown,
  FileText,
  LayoutDashboard,
  Landmark,
  Mail,
  Settings,
  Shield,
  Sparkles,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import type { AdminConsoleDict } from "@/lib/admin-console/i18n";

type NavKey = Exclude<keyof AdminConsoleDict["nav"], "groups" | "soon" | "legacy" | "backToApp">;

export interface NavItem {
  key: NavKey;
  icon: LucideIcon;
  /** Missing = not built yet; rendered disabled with a "Soon" tag. */
  href?: string;
  /** Exact match only (the dashboard is `/admin`, a prefix of everything). */
  exact?: boolean;
  /**
   * `new`: rendered in the redesigned console, themed.
   * `legacy`: an old admin page shown inside the new shell until it is
   * redesigned — its content still hard-codes light colours, so the shell
   * pins light tokens around it.
   */
  design?: "new" | "legacy";
}

export const NAV: { group: keyof AdminConsoleDict["nav"]["groups"]; items: NavItem[] }[] = [
  { group: "overview", items: [{ key: "dashboard", icon: LayoutDashboard, href: "/admin", exact: true, design: "new" }] },
  {
    group: "customers",
    items: [
      { key: "businesses", icon: Building2, href: "/admin/businesses", design: "new" },
      { key: "topUsers", icon: Trophy },
    ],
  },
  { group: "documents", items: [{ key: "invoices", icon: FileText }] },
  {
    group: "pipelines",
    items: [
      { key: "ita", icon: Landmark, href: "/admin/shaam", design: "legacy" },
      { key: "email", icon: Mail, href: "/admin/sent-emails", design: "legacy" },
      { key: "ai", icon: Sparkles },
    ],
  },
  { group: "money", items: [{ key: "billing", icon: CreditCard }] },
  {
    group: "platform",
    items: [
      { key: "backups", icon: Archive, href: "/admin/archive", design: "legacy" },
      { key: "compliance", icon: FileDown, href: "/admin/uniform-structure", design: "legacy" },
      { key: "audit", icon: FileClock, href: "/admin/audit", design: "legacy" },
    ],
  },
  {
    group: "admin",
    items: [
      { key: "staff", icon: Shield },
      { key: "settings", icon: Settings },
    ],
  },
];

/**
 * Old admin pages with no slot in the new navigation yet. Still reachable
 * from a collapsed "Old design" list so nothing disappears mid-migration.
 */
export const LEGACY_LINKS: { href: string; label: string }[] = [
  { href: "/admin/users", label: "Users (analytics)" },
  { href: "/admin/email-funnels", label: "Email funnels" },
  { href: "/admin/planned-emails", label: "Planned emails" },
  { href: "/admin/privacy-population", label: "Privacy population" },
  { href: "/admin/sponsors", label: "Sponsors" },
];

export const LEGACY_ICON = Activity;

export function isActive(pathname: string, item: NavItem): boolean {
  if (!item.href) return false;
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + "/");
}

/** True when the current page is one of the redesigned screens. */
export function isNewDesign(pathname: string): boolean {
  return NAV.some((g) => g.items.some((i) => i.design === "new" && isActive(pathname, i)));
}
