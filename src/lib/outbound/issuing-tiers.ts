import { FEATURES, type Feature } from "@/lib/features/registry";

/**
 * Daily document limits a business gets on request, above the automatic
 * ones (`src/lib/outbound/customer-daily-limit.ts`). Each is a feature grant
 * an admin sets in Admin > Users; the highest one an account holds wins.
 * No server imports, so the admin table can list them.
 */
export const REQUESTED_ISSUING_TIERS = [
  { id: "trusted", feature: FEATURES.ISSUING_TRUSTED, perDay: 100 },
  { id: "verified", feature: FEATURES.ISSUING_VERIFIED, perDay: 300 },
  { id: "high_volume", feature: FEATURES.HIGH_VOLUME_ISSUING, perDay: 1_000 },
] as const satisfies ReadonlyArray<{ id: string; feature: Feature; perDay: number }>;

export type RequestedIssuingTierId = (typeof REQUESTED_ISSUING_TIERS)[number]["id"];
/** "auto" = no grant: the limit follows account age. */
export type IssuingTierId = "auto" | RequestedIssuingTierId;

export function isIssuingTierId(value: unknown): value is IssuingTierId {
  return (
    value === "auto" ||
    REQUESTED_ISSUING_TIERS.some((t) => t.id === value)
  );
}
