"use client";

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  MinusCircle,
  RefreshCw,
  SearchX,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAC } from "./context";

/* -------------------------------- Button -------------------------------- */

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

const VARIANT: Record<Variant, string> = {
  primary: "bg-ac-accent text-ac-accent-fg hover:bg-ac-accent-hover",
  secondary: "border border-ac-border bg-ac-surface text-ac-text hover:bg-ac-hover",
  ghost: "text-ac-text hover:bg-ac-hover",
  danger: "bg-ac-danger-solid text-white hover:opacity-90",
};
const SIZE: Record<Size, string> = {
  sm: "h-8 gap-1.5 px-2.5 text-[13px]",
  md: "h-9 gap-2 px-3.5 text-sm",
};

export const AcButton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }
>(function AcButton({ variant = "secondary", size = "md", className, ...props }, ref) {
  return (
    <button
      ref={ref}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
        VARIANT[variant],
        SIZE[size],
        className,
      )}
      {...props}
    />
  );
});

/* --------------------------------- Card --------------------------------- */

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn("rounded-lg border border-ac-border bg-ac-surface", className)}>{children}</section>;
}

export function CardHeader({ title, sub, action }: { title: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    <header className="flex items-start justify-between gap-3 px-4 pt-3.5 pb-2">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-ac-text">{title}</h2>
        {sub && <p className="text-xs text-ac-muted">{sub}</p>}
      </div>
      {action}
    </header>
  );
}

/* ------------------------------ Page header ----------------------------- */

export function PageHeader({
  title,
  sub,
  actions,
  eyebrow,
}: {
  title: ReactNode;
  sub?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow}
        <h1 className="text-xl font-semibold tracking-tight text-ac-text">{title}</h1>
        {sub && <p className="mt-0.5 text-sm text-ac-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ----------------------------- Status badge ----------------------------- */

export type Tone = "success" | "pending" | "warning" | "danger" | "neutral";

/**
 * Every status word in the console maps to exactly one tone here, so the
 * same word is the same colour on every screen. Each tone also has its own
 * icon shape — colour is never the only signal.
 */
const TONE_OF: Record<string, Tone> = {
  success: "success", active: "success", approved: "success", delivered: "success", opened: "success",
  paid: "success", signed: "success", extracted: "success", connected: "success", healthy: "success",
  pending: "pending", trial: "pending", sent: "pending", processing: "pending", issued: "pending",
  pastDue: "warning", review: "warning", expired: "warning", degraded: "warning", overdue: "warning",
  suspended: "danger", rejected: "danger", failed: "danger", bounced: "danger", complained: "danger", down: "danger",
  draft: "neutral", voided: "neutral", notMonitored: "neutral", notRequired: "neutral", notConnected: "neutral", unsigned: "neutral", churned: "neutral",
};

const TONE_CLASS: Record<Tone, string> = {
  success: "bg-ac-success-bg text-ac-success-fg",
  pending: "bg-ac-pending-bg text-ac-pending-fg",
  warning: "bg-ac-warning-bg text-ac-warning-fg",
  danger: "bg-ac-danger-bg text-ac-danger-fg",
  neutral: "bg-ac-neutral-bg text-ac-neutral-fg",
};
const TONE_ICON: Record<Tone, typeof CheckCircle2> = {
  success: CheckCircle2,
  pending: Clock,
  warning: AlertTriangle,
  danger: XCircle,
  neutral: MinusCircle,
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const { t } = useAC();
  const tone = TONE_OF[status] ?? "neutral";
  const Icon = TONE_ICON[tone];
  const text = label ?? (t.status as Record<string, string>)[status] ?? status;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", TONE_CLASS[tone])}>
      <Icon className="size-3" aria-hidden />
      {text}
    </span>
  );
}

export function Pill({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded border border-ac-border px-1.5 py-px text-[11px] font-medium text-ac-muted", className)}>
      {children}
    </span>
  );
}

/* ------------------------------ States ---------------------------------- */

function StateFrame({ icon, title, body, action }: { icon: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <div className="flex size-10 items-center justify-center rounded-full bg-ac-surface-2 text-ac-muted">{icon}</div>
      <p className="text-sm font-medium text-ac-text">{title}</p>
      {body && <p className="max-w-sm text-sm text-ac-muted">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function EmptyState({ title, action }: { title: string; action?: ReactNode }) {
  return <StateFrame icon={<SearchX className="size-5" />} title={title} action={action} />;
}

export function ErrorState({ detail, onRetry }: { detail?: string; onRetry?: () => void }) {
  const { t } = useAC();
  return (
    <StateFrame
      icon={<XCircle className="size-5 text-ac-danger-dot" />}
      title={t.common.errorTitle}
      body={detail}
      action={
        onRetry && (
          <AcButton size="sm" onClick={onRetry}>
            <RefreshCw /> {t.common.retry}
          </AcButton>
        )
      }
    />
  );
}

export function NoPermission() {
  const { t } = useAC();
  return <StateFrame icon={<Lock className="size-5" />} title={t.common.noPermissionTitle} body={t.common.noPermissionBody} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded bg-ac-surface-2", className)} />;
}

/** Numbers, IDs and amounts stay LTR inside Hebrew text. */
export function Num({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <bdi dir="ltr" className={cn("tabular-nums", className)}>
      {children}
    </bdi>
  );
}
