import type { ReactNode } from "react";
import { Text, View, type ViewStyle } from "react-native";
import { color, font, radius } from "@/theme";

export type PillTone = "success" | "warn" | "neutral" | "ink" | "deep" | "accent" | "outline";

const tones: Record<PillTone, { bg: string; fg: string; border?: string }> = {
  success: { bg: color.successBg, fg: color.success },
  warn: { bg: color.warnBg, fg: color.warnChip },
  neutral: { bg: color.bg, fg: color.ink, border: color.border },
  ink: { bg: color.ink, fg: color.surface },
  deep: { bg: color.deep, fg: color.accent },
  accent: { bg: color.accent, fg: color.ink },
  outline: { bg: color.surface, fg: color.ink, border: color.border },
};

/** A rounded label. `children` goes after the text, for a chevron or icon. */
export function Pill({
  label,
  tone = "neutral",
  icon,
  children,
  height = 28,
  fontSize = 12,
  style,
}: {
  label: string;
  tone?: PillTone;
  icon?: ReactNode;
  children?: ReactNode;
  height?: number;
  fontSize?: number;
  style?: ViewStyle;
}) {
  const skin = tones[tone];
  return (
    <View
      style={[
        {
          height,
          paddingHorizontal: 10,
          borderRadius: radius.pill,
          backgroundColor: skin.bg,
          borderWidth: skin.border ? 1 : 0,
          borderColor: skin.border,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          // Cross-axis centre: inside a row this keeps the pill level with
          // the text beside it. A pill in a column passes alignSelf itself.
          alignSelf: "center",
        },
        style,
      ]}
    >
      {icon}
      <Text style={{ fontFamily: font.bodySemi, fontSize, color: skin.fg }}>{label}</Text>
      {children}
    </View>
  );
}
