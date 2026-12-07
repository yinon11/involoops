import type { ReactNode } from "react";
import { View, type ViewStyle } from "react-native";
import { color, radius, space } from "@/theme";

type Tone = "surface" | "deep" | "deepCard" | "outlineDeep" | "accentSoft";

const tones: Record<Tone, ViewStyle> = {
  surface: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.border },
  deep: { backgroundColor: color.deep },
  deepCard: { backgroundColor: color.deepCard },
  outlineDeep: { borderWidth: 1, borderColor: color.deepBorder },
  accentSoft: { backgroundColor: color.accentSoft },
};

/** The app's one card shape. `tone` picks the surface it sits on. */
export function Card({
  children,
  tone = "surface",
  padding = space.card,
  radius: r = radius.cardTight,
  style,
}: {
  children: ReactNode;
  tone?: Tone;
  padding?: number;
  radius?: number;
  style?: ViewStyle;
}) {
  return (
    <View style={[{ borderRadius: r, borderCurve: "continuous", padding, ...tones[tone] }, style]}>
      {children}
    </View>
  );
}
