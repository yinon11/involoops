"use client";

import { useId, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAC } from "./context";
import { AcButton } from "./ui";

const MIN_REASON = 10;

/**
 * Confirmation for destructive and financial actions.
 *
 *  - `confirmText`: what the staff member must type. Use an identifier that
 *    is the same on every keyboard layout (tax ID, invoice number) — it proves
 *    they are looking at the right record, and a Hebrew keyboard can type it.
 *  - The reason is required and goes to the audit log with the action.
 *  - Initial focus is on the reason field, never on the destructive button.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  body,
  confirmText,
  confirmLabel,
  tone = "danger",
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  body: ReactNode;
  confirmText?: string;
  confirmLabel: string;
  tone?: "danger" | "primary";
  onConfirm: (reason: string) => void | Promise<void>;
}) {
  const { themeClass, dir } = useAC();
  const reasonId = useId();

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={cn(themeClass, "fixed inset-0 z-50 bg-black/50")} />
        <Dialog.Content
          dir={dir}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (document.getElementById(reasonId) as HTMLElement | null)?.focus();
          }}
          className={cn(
            themeClass,
            "fixed left-1/2 top-1/2 z-50 w-[min(480px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-ac-border bg-ac-surface p-5 text-ac-text shadow-2xl",
          )}
        >
          <div className="flex gap-3">
            {tone === "danger" && (
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-ac-danger-bg text-ac-danger-fg">
                <AlertTriangle className="size-4.5" aria-hidden />
              </span>
            )}
            <div className="min-w-0">
              <Dialog.Title className="text-base font-semibold">{title}</Dialog.Title>
              <Dialog.Description asChild>
                <div className="mt-1 text-sm text-ac-muted">{body}</div>
              </Dialog.Description>
            </div>
          </div>

          {/* Its own component so the fields reset every time the dialog opens:
              Radix unmounts the content on close. */}
          <ConfirmForm
            reasonId={reasonId}
            confirmText={confirmText}
            confirmLabel={confirmLabel}
            tone={tone}
            onConfirm={onConfirm}
            onDone={() => onOpenChange(false)}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function ConfirmForm({
  reasonId,
  confirmText,
  confirmLabel,
  tone,
  onConfirm,
  onDone,
}: {
  reasonId: string;
  confirmText?: string;
  confirmLabel: string;
  tone: "danger" | "primary";
  onConfirm: (reason: string) => void | Promise<void>;
  onDone: () => void;
}) {
  const { t } = useAC();
  const [typed, setTyped] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const typedId = useId();

  const typedOk = !confirmText || typed.trim() === confirmText;
  const reasonOk = reason.trim().length >= MIN_REASON;
  const input = "w-full rounded-md border border-ac-border bg-ac-bg px-3 text-sm text-ac-text placeholder:text-ac-muted";

  return (
    <form
      className="mt-4 space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!typedOk || !reasonOk) return;
        setBusy(true);
        await onConfirm(reason.trim());
        setBusy(false);
        onDone();
      }}
    >
      <div>
        <label htmlFor={reasonId} className="mb-1 block text-xs font-medium">
          {t.confirm.reason}
        </label>
        <textarea
          id={reasonId}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={2}
          required
          minLength={MIN_REASON}
          placeholder={t.confirm.reasonPlaceholder}
          className={cn(input, "py-2")}
        />
      </div>
      {confirmText && (
        <div>
          <label htmlFor={typedId} className="mb-1 block text-xs font-medium">
            {t.confirm.typeToConfirm.split("{word}").map((part, i) => (
              <span key={i}>
                {i > 0 && (
                  <code dir="ltr" className="rounded bg-ac-surface-2 px-1.5 py-0.5 font-mono text-[12px] text-ac-text">
                    {confirmText}
                  </code>
                )}
                {part}
              </span>
            ))}
          </label>
          <input
            id={typedId}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            dir="ltr"
            className={cn(input, "h-9 font-mono")}
            aria-invalid={typed.length > 0 && !typedOk}
          />
        </div>
      )}
      <div className="flex justify-end gap-2 pt-1">
        <Dialog.Close asChild>
          <AcButton type="button">{t.confirm.cancel}</AcButton>
        </Dialog.Close>
        <AcButton type="submit" variant={tone === "danger" ? "danger" : "primary"} disabled={!typedOk || !reasonOk || busy}>
          {confirmLabel}
        </AcButton>
      </div>
    </form>
  );
}
