"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, FilePlus2, Link2, Plus, Upload, UserPlus } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface NewMenuLabels {
  new: string;
  document: string;
  documentHint: string;
  expense: string;
  expenseHint: string;
  /** Absent when the session cannot open /customers or create one. */
  customer?: string;
  customerHint: string;
  /**
   * Present only when payments are enabled on this deployment. A genuinely
   * different thing to make — a sale behind a link — so it belongs here, not
   * buried inside the documents section.
   */
  paymentLink?: string;
  paymentLinkHint?: string;
}

/**
 * The single create action for the whole app.
 *
 * Issuing a document and uploading an expense used to be two primary buttons
 * living in two different sidebars, which is a large part of why the two
 * products felt bolted together. Creating is a verb, not a place: one button,
 * and as many destinations as there are genuinely different things to make.
 *
 * The trigger carries a chevron and every option a one-line hint, so a new
 * customer can tell it is a menu and what each choice makes before clicking.
 */
export function NewMenu({
  labels,
  compact = false,
}: {
  labels: NewMenuLabels;
  compact?: boolean;
}) {
  const options: Array<{
    href: string;
    icon: LucideIcon;
    label: string;
    hint: string;
    highlight: string;
  }> = [
    {
      href: "/outbound/new",
      icon: FilePlus2,
      label: labels.document,
      hint: labels.documentHint,
      highlight: "nav-new-document",
    },
    {
      href: "/invoices/upload",
      icon: Upload,
      label: labels.expense,
      hint: labels.expenseHint,
      highlight: "nav-new-upload",
    },
    ...(labels.paymentLink
      ? [
          {
            href: "/outbound/payment-links/new",
            icon: Link2,
            label: labels.paymentLink,
            hint: labels.paymentLinkHint ?? "",
            highlight: "nav-new-payment-link",
          },
        ]
      : []),
    ...(labels.customer
      ? [
          {
            href: "/customers?new=1",
            icon: UserPlus,
            label: labels.customer,
            hint: labels.customerHint,
            highlight: "nav-new-customer",
          },
        ]
      : []),
  ];

  // The help agent opens and closes the menu so it can point at the options
  // while it talks about them (see `reveal` in help-agent.tsx).
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onToggle = (event: Event) => {
      const detail = (event as CustomEvent<{ open?: boolean }>).detail;
      setOpen(Boolean(detail?.open));
    };
    window.addEventListener("involoops:new-menu", onToggle);
    return () => window.removeEventListener("involoops:new-menu", onToggle);
  }, []);

  return (
    // Not modal: a modal menu freezes the rest of the page (pointer-events: none on
    // the body), which would also block the help widget's own buttons.
    <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
      <DropdownMenuTrigger
        className={`group flex items-center justify-center gap-2 rounded-lg bg-primary font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus:outline-none ${
          compact ? "h-9 w-9" : "h-10 w-full px-4 text-sm"
        }`}
        aria-label={labels.new}
        data-highlight="nav-new"
        data-voice-action="nav-new"
      >
        <Plus className="h-4 w-4 shrink-0" />
        {compact ? null : (
          <>
            <span className="min-w-0 flex-1 truncate text-start">{labels.new}</span>
            <ChevronDown
              aria-hidden="true"
              className="h-4 w-4 shrink-0 opacity-80 transition-transform group-data-[state=open]:rotate-180"
            />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[240px]">
        {options.map((option) => {
          const Icon = option.icon;
          return (
            <DropdownMenuItem
              key={option.href}
              asChild
              className="cursor-pointer items-start gap-3 py-2"
            >
              <Link
                href={option.href}
                data-highlight={option.highlight}
                data-voice-action={option.highlight}
              >
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-violet-50 text-violet-600">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium text-slate-900">
                    {option.label}
                  </span>
                  {option.hint ? (
                    <span className="truncate text-xs text-slate-500">
                      {option.hint}
                    </span>
                  ) : null}
                </span>
              </Link>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
