import type { ReactNode } from "react";
import { View } from "react-native";
import Svg, { Circle } from "react-native-svg";

/**
 * Open-ended ring. `value` is 0–1 and starts at 12 o'clock.
 * `children` sits in the middle (the white check on Home).
 */
export function ProgressRing({
  value,
  size = 92,
  stroke = 10,
  track,
  fill,
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  track: string;
  fill: string;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(1, value));
  const center = size / 2;

  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        <Circle cx={center} cy={center} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        {clamped > 0 ? (
          <Circle
            cx={center}
            cy={center}
            r={r}
            fill="none"
            stroke={fill}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${circumference * clamped} ${circumference}`}
            transform={`rotate(-90 ${center} ${center})`}
          />
        ) : null}
      </Svg>
      {children}
    </View>
  );
}
