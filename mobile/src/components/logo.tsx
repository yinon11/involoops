import { Text, View } from "react-native";
import Svg, { G, Path } from "react-native-svg";
import { color, font } from "@/theme";

type Tone = "violet" | "white" | "accent" | "ink";

const STROKE: Record<Tone, string> = {
  violet: color.brandViolet,
  white: color.surface,
  accent: color.accent,
  ink: color.ink,
};

/**
 * The Involoops mark: the Möbius loop from `public/brand/involoops-mark-*.svg`,
 * same two paths the website and the app icon draw.
 */
export function LogoMark({ size = 36, tone = "violet" }: { size?: number; tone?: Tone }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      <G fill="none" stroke={STROKE[tone]} strokeWidth={10} strokeLinecap="round">
        <Path d="M30 60c0-14 10-24 22-24 8 0 14 5 18 12 4 7 10 12 18 12 12 0 22-10 22-22" />
        <Path d="M90 60c0 14-10 24-22 24-8 0-14-5-18-12-4-7-10-12-18-12-12 0-22 10-22 22" />
      </G>
    </Svg>
  );
}

/** The horizontal lockup: mark plus the "involoops" wordmark. */
export function Logo({
  wordmark = true,
  size = 36,
  tone = "violet",
}: {
  wordmark?: boolean;
  size?: number;
  tone?: Tone;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <LogoMark size={size} tone={tone} />
      {wordmark ? (
        <Text
          style={{
            fontFamily: font.display,
            fontSize: size * 0.62,
            letterSpacing: -1,
            color: tone === "white" ? color.surface : color.ink,
          }}
        >
          involoops
        </Text>
      ) : null}
    </View>
  );
}
