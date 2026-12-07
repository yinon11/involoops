import { Pill, type PillTone } from "@/components/ui";

const TONES: Record<string, PillTone> = {
  approved: "success",
  paid: "success",
  sent: "success",
  issued: "success",
  pending: "warn",
  processing: "warn",
  draft: "warn",
  rejected: "neutral",
  voided: "neutral",
};

/** Status capsule for the outbound document rows. */
export function StatusPill({ status, label }: { status: string; label?: string }) {
  return (
    <Pill
      label={label ?? status}
      tone={TONES[status] ?? "neutral"}
      height={22}
      fontSize={11}
      style={{ alignSelf: "flex-end" }}
    />
  );
}
