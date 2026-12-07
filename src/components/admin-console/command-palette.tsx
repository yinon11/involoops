"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { Building2, CornerDownLeft, FileText, LayoutGrid, Loader2, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmt } from "@/lib/admin-console/i18n";
import { useAC } from "./context";
import { NAV } from "./nav";
import { adminSearchAction } from "@/lib/admin-console/search-action";

export interface SearchEntry {
  id: string;
  label: string;
  sub?: string;
  href: string;
}
type GroupKey = "pages" | "businesses" | "invoices";
const GROUP_ICON = { pages: LayoutGrid, businesses: Building2, invoices: FileText };
const DEBOUNCE_MS = 200;
const PER_GROUP = 5;

/**
 * ⌘K / Ctrl+K global search. Matches across pages and the server-supplied
 * database (accounts and outgoing documents), queried as you type.
 */
export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { themeClass, dir } = useAC();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={cn(themeClass, "fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px]")} />
        <Dialog.Content
          dir={dir}
          aria-describedby={undefined}
          className={cn(
            themeClass,
            "fixed left-1/2 top-[12vh] z-50 w-[min(640px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-xl border border-ac-border bg-ac-surface text-ac-text shadow-2xl",
          )}
        >
          {/* Separate component: Radix unmounts it on close, so the query resets. */}
          <PaletteBody onClose={() => onOpenChange(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function PaletteBody({ onClose }: { onClose: () => void }) {
  const { t } = useAC();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [hits, setHits] = useState<{ q: string; businesses: SearchEntry[]; invoices: SearchEntry[] }>({ q: "", businesses: [], invoices: [] });
  const needle = q.trim();
  const searching = needle.length >= 2 && hits.q !== needle;

  // Debounced server search. Results carry the query they answer, so a slow
  // response for an older query never replaces a newer one.
  useEffect(() => {
    if (needle.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const res = await adminSearchAction(needle);
      if (!cancelled) setHits({ q: needle, ...res });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [needle]);

  const groups = useMemo(() => {
    const lower = needle.toLowerCase();
    const pages: SearchEntry[] = NAV.flatMap((g) => g.items)
      .filter((i) => i.href)
      .map((i) => ({ id: `p-${i.key}`, label: t.nav[i.key], href: i.href! }));
    const out: { key: GroupKey; items: SearchEntry[] }[] = [
      { key: "pages", items: pages.filter((p) => !lower || p.label.toLowerCase().includes(lower)).slice(0, lower ? PER_GROUP : 8) },
    ];
    if (needle.length >= 2 && hits.q === needle) {
      out.push({ key: "businesses", items: hits.businesses }, { key: "invoices", items: hits.invoices });
    }
    return out.filter((g) => g.items.length > 0);
  }, [needle, hits, t]);

  const flat = groups.flatMap((g) => g.items);
  const go = (e: SearchEntry | undefined) => {
    if (!e) return;
    onClose();
    router.push(e.href);
  };

  let n = -1;
  return (
    <>
    <Dialog.Title className="sr-only">{t.palette.title}</Dialog.Title>
    <div className="flex items-center gap-2 border-b border-ac-border px-3">
      <Search className="size-4 text-ac-muted" aria-hidden />
      <input
        autoFocus
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, flat.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            go(flat[active]);
          }
        }}
        placeholder={t.palette.placeholder}
        role="combobox"
        aria-expanded
        aria-controls="ac-palette-list"
        aria-activedescendant={flat[active] ? `ac-opt-${flat[active].id}` : undefined}
        className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-ac-muted focus-visible:outline-none"
      />
      <kbd className="rounded border border-ac-border px-1.5 text-[11px] text-ac-muted">Esc</kbd>
    </div>
    <div id="ac-palette-list" role="listbox" className="max-h-[50vh] overflow-y-auto p-1.5">
      {searching && (
        <p className="flex items-center gap-2 px-3 py-2 text-xs text-ac-muted">
          <Loader2 className="size-3.5 animate-spin" aria-hidden /> {t.common.loading}
        </p>
      )}
      {flat.length === 0 && !searching && (
        <p className="px-3 py-8 text-center text-sm text-ac-muted">{fmt(t.palette.empty, { q })}</p>
      )}
      {groups.map((g) => {
        const Icon = GROUP_ICON[g.key];
        return (
          <div key={g.key} role="group" aria-label={t.palette.groups[g.key]} className="mb-1">
            <p className="px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-ac-muted uppercase">
              {t.palette.groups[g.key]}
            </p>
            {g.items.map((e) => {
              n++;
              const i = n;
              const isActive = i === active;
              return (
                <div
                  key={e.id}
                  id={`ac-opt-${e.id}`}
                  role="option"
                  aria-selected={isActive}
                  onMouseMove={() => setActive(i)}
                  onClick={() => go(e)}
                  className={cn(
                    "flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-sm",
                    isActive && "bg-ac-accent-soft",
                  )}
                >
                  <Icon className="size-4 shrink-0 text-ac-muted" aria-hidden />
                  <span className="truncate font-medium">{e.label}</span>
                  {e.sub && <span className="truncate text-xs text-ac-muted">{e.sub}</span>}
                  {isActive && <CornerDownLeft className="ms-auto size-3.5 shrink-0 text-ac-muted" aria-hidden />}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
    <p className="border-t border-ac-border px-3 py-2 text-[11px] text-ac-muted">{t.palette.hint}</p>
    </>
  );
}
