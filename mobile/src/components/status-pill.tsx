import { Pill, type PillTone } from "@/components/ui";
import { strings, type Copy } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";

const TONES: Record<string, PillTone> = {
  approved: "success",
  paid: "success",
  sent: "success",
  issued: "success",
  partially_paid: "warn",
  pending: "warn",
  processing: "warn",
  draft: "neutral",
  rejected: "neutral",
  voided: "neutral",
};

export function docStatusLabel(status: string, t: Copy): string {
  switch (status) {
    case "issued":
      return t.docStatusIssued;
    case "sent":
      return t.docStatusSent;
    case "paid":
      return t.docStatusPaid;
    case "partially_paid":
      return t.docStatusPartial;
    case "draft":
      return t.docStatusDraft;
    case "voided":
      return t.docStatusVoided;
    default:
      return status;
  }
}

/** Status capsule for the outbound document rows, in the user's language. */
export function StatusPill({ status, label }: { status: string; label?: string }) {
  const { session } = useSession();
  const t = strings(session?.user.locale ?? "he");
  return (
    <Pill
      label={label ?? docStatusLabel(status, t)}
      tone={TONES[status] ?? "neutral"}
      height={22}
      fontSize={11}
      style={{ alignSelf: "flex-end" }}
    />
  );
}
