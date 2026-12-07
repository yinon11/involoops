import { View } from "react-native";
import { radius } from "@/theme";

/** A flat capsule meter. `value` is 0–1. */
export function ProgressBar({
  value,
  track,
  fill,
  height = 10,
}: {
  value: number;
  track: string;
  fill: string;
  height?: number;
}) {
  const pct = `${Math.max(0, Math.min(1, value)) * 100}%` as const;
  return (
    <View style={{ height, borderRadius: radius.pill, backgroundColor: track, overflow: "hidden" }}>
      <View style={{ width: pct, height: "100%", borderRadius: radius.pill, backgroundColor: fill }} />
    </View>
  );
}
