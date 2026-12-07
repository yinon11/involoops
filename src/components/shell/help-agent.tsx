"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  HELP_ROUTES,
  isHelpPageKey,
  pageKeyForPath,
} from "@/lib/help-agent/routes";

const guideCache = new Map<string, string>();

interface ActionSummary {
  title: string;
  kind: "read" | "change" | "final";
  lines: { key: string; value: string }[];
  warnings?: string[];
}

interface PendingConfirm {
  /** New per request, so each dialog mounts fresh (Approve starts disarmed). */
  id: number;
  summary: ActionSummary;
  resolve: (ok: boolean) => void;
}

const CONFIRM_TIMEOUT_MS = 110_000;
let confirmSeq = 0;
const ARM_DELAY_MS = 600;

const CONFIRM_COPY = {
  he: {
    heading: "העוזרת מבקשת לבצע פעולה",
    final: "הפעולה הזו סופית ואי אפשר לבטל אותה.",
    approve: "אשר ובצע",
    cancel: "ביטול",
  },
  en: {
    heading: "The assistant wants to do this",
    final: "This cannot be undone.",
    approve: "Approve",
    cancel: "Cancel",
  },
} as const;

type HelpWindow = Window & {
  __involoopsHelp?: unknown;
};

/**
 * In-app help agent (TalkToPC). Hands the embed script a small host object.
 * The script, loaded separately, builds the widget and runs three browser
 * tools: navigate, highlight and read_page. See ttp-sdk-front `embeds/involoops.js`.
 *
 * `read_page` returns headings and `data-highlight` keys only. `action` is
 * the one path that returns account data to the agent (see
 * `src/lib/help-agent/actions.ts`); changes need the user's click.
 */
export function HelpAgent({
  locale,
  agentId,
  appId,
}: {
  locale: "en" | "he";
  /** Overrides the embed's built-in agent (the sandbox uses a copy). */
  agentId?: string;
  appId?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  // One confirmation at a time: a second request must not swap the dialog
  // under the user's cursor.
  const confirmOpenRef = useRef(false);

  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);

  // Kept current for the embed, which reads it whenever it needs the host.
  useEffect(() => {
    const w = window as HelpWindow;
    w.__involoopsHelp = {
      config: {
        language: locale,
        direction: locale === "he" ? "rtl" : "ltr",
        // Unset in production: the embed then uses its own default agent.
        ...(agentId ? { agentId } : {}),
        ...(agentId && appId ? { appId } : {}),
      },
      navigate: async (key: string) => {
        if (!isHelpPageKey(key)) return { ok: false, error: "unknown_page" };
        const target = HELP_ROUTES[key];
        if (pathRef.current !== target) router.push(target);
        window.dispatchEvent(
          new CustomEvent("involoops:expand-nav", { detail: { href: target } }),
        );
        // Let the route render before the agent highlights something on it.
        await new Promise((r) => setTimeout(r, 700));
        return { ok: true, page: key };
      },
      pageKey: () => pageKeyForPath(pathRef.current),
      // Markdown guide for a screen; the embed injects it into the conversation.
      pageGuide: async (key: string) => {
        const cached = guideCache.get(key);
        if (cached !== undefined) return cached;
        try {
          const res = await fetch(
            `/api/help/page-guide?key=${encodeURIComponent(key)}`,
            { credentials: "same-origin" },
          );
          if (!res.ok) return "";
          const body = (await res.json()) as { markdown?: string };
          const text = body.markdown ?? "";
          guideCache.set(key, text);
          return text;
        } catch {
          return "";
        }
      },
      // Runs an MCP tool as the signed-in user, through the app's own endpoint
      // (session cookie; nothing secret goes to the agent). Reads run at once;
      // changes wait for the user's click in the dialog below. The agent only
      // ever sees the returned text.
      action: async (tool: string, args: Record<string, unknown>) => {
        const call = async (payload: Record<string, unknown>) => {
          const res = await fetch("/api/help/action", {
            method: "POST",
            credentials: "same-origin",
            headers: {
              "content-type": "application/json",
              "x-involoops-help": "1",
            },
            body: JSON.stringify({ ...payload, tool, args, locale }),
          });
          const body = (await res.json().catch(() => ({}))) as {
            status?: string;
            ok?: boolean;
            text?: string;
            ticket?: string;
            summary?: ActionSummary;
            error?: string;
            field?: string;
          };
          return { httpOk: res.ok, body };
        };
        try {
          const first = await call({ phase: "prepare" });
          if (!first.httpOk) {
            return {
              ok: false,
              error: first.body.error ?? "request_failed",
              ...(first.body.field ? { field: first.body.field } : {}),
            };
          }
          if (first.body.status === "done") {
            return { ok: first.body.ok === true, result: first.body.text ?? "" };
          }
          if (first.body.status !== "confirm" || !first.body.summary) {
            return { ok: false, error: "unexpected_response" };
          }
          if (confirmOpenRef.current) {
            return { ok: false, error: "busy", message: "Another action is waiting for the user's answer." };
          }
          confirmOpenRef.current = true;
          const approved = await new Promise<boolean>((resolve) => {
            // Close a little before the server-side ticket (2 min) expires,
            // so a late click never runs into a rejected ticket.
            const timer = setTimeout(() => resolve(false), CONFIRM_TIMEOUT_MS);
            setPending({
              id: ++confirmSeq,
              summary: first.body.summary!,
              resolve: (ok) => {
                clearTimeout(timer);
                resolve(ok);
              },
            });
          });
          confirmOpenRef.current = false;
          setPending(null);
          if (!approved) return { ok: false, declined: true };
          const second = await call({ phase: "run", ticket: first.body.ticket });
          if (!second.httpOk) {
            return { ok: false, error: second.body.error ?? "request_failed" };
          }
          return { ok: second.body.ok === true, result: second.body.text ?? "" };
        } catch {
          confirmOpenRef.current = false;
          setPending(null);
          return { ok: false, error: "network" };
        }
      },
      // Opens whatever hides the item before the embed looks for it: the New
      // menu for its options, the collapsed sidebar sections for other nav
      // items. Anything else closes the New menu again.
      reveal: async (key: string) => {
        const toggleNewMenu = (open: boolean) =>
          window.dispatchEvent(
            new CustomEvent("involoops:new-menu", { detail: { open } }),
          );
        if (key.startsWith("nav-new-")) {
          toggleNewMenu(true);
          await new Promise((r) => setTimeout(r, 200));
          return;
        }
        toggleNewMenu(false);
        if (key.startsWith("nav-")) {
          window.dispatchEvent(
            new CustomEvent("involoops:expand-nav", { detail: { all: true } }),
          );
          await new Promise((r) => setTimeout(r, 50));
        }
      },
    };
  }, [locale, router, agentId, appId]);

  // Load the embed once the host object above exists (effects run in order).
  // It reads window.__involoopsHelp. Skipped inside iframes.
  useEffect(() => {
    if (window.top !== window.self) return;
    const src = "https://cdn.talktopc.com/involoops-embed.js";
    if (document.querySelector(`script[src="${src}"]`)) return;
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    document.head.appendChild(s);
  }, []);

  if (!pending) return null;
  return <ConfirmDialog key={pending.id} pending={pending} locale={locale} />;
}

function ConfirmDialog({
  pending,
  locale,
}: {
  pending: PendingConfirm;
  locale: "en" | "he";
}) {
  const t = CONFIRM_COPY[locale];
  const { summary } = pending;
  const cancelRef = useRef<HTMLButtonElement>(null);
  // Approve stays disabled briefly so a click aimed at something else, or at
  // a dialog that just appeared, cannot approve it.
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    cancelRef.current?.focus();
    const timer = setTimeout(() => setArmed(true), ARM_DELAY_MS);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") pending.resolve(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [pending]);

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={t.heading}
      dir={locale === "he" ? "rtl" : "ltr"}
      className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-black/40 p-4"
    >
      <div className="w-full max-w-sm rounded-xl border border-border bg-background p-5 text-foreground shadow-xl">
        <p className="text-xs font-medium text-violet-600">{t.heading}</p>
        <h2 className="mt-1 text-base font-semibold">{summary.title}</h2>
        {(summary.warnings ?? []).map((w, i) => (
          <p key={i} className="mt-2 text-sm font-medium text-red-600">
            {w}
          </p>
        ))}
        {summary.lines.length > 0 ? (
          <dl className="mt-3 max-h-72 space-y-1 overflow-auto text-sm">
            {summary.lines.map((l, i) => (
              <div key={i} className="flex gap-2">
                <dt className="shrink-0 text-muted-foreground">{l.key}</dt>
                <dd className="min-w-0 whitespace-pre-wrap break-words">{l.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {summary.kind === "final" ? (
          <p className="mt-3 text-sm font-medium text-red-600">{t.final}</p>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={() => pending.resolve(false)}
            className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-muted"
          >
            {t.cancel}
          </button>
          <button
            type="button"
            disabled={!armed}
            onClick={() => pending.resolve(true)}
            className="rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50"
          >
            {t.approve}
          </button>
        </div>
      </div>
    </div>
  );
}
