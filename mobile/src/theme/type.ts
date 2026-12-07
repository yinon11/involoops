import type { TextStyle } from "react-native";
import { color } from "./tokens";

/**
 * Font family names as registered with expo-font in the root layout.
 * Display = Bricolage Grotesque (numbers, titles, amounts).
 * Body = Instrument Sans (everything else).
 */
export const font = {
  display: "Display",
  displayMedium: "DisplayMedium",
  body: "Body",
  bodyMedium: "BodyMedium",
  bodySemi: "BodySemi",
} as const;

/** Money and anything that must not jiggle while it updates. */
export const tabular: TextStyle = { fontVariant: ["tabular-nums"] };

export const text = {
  screenTitle: {
    fontFamily: font.display,
    fontSize: 30,
    letterSpacing: -0.6,
    color: color.ink,
  },
  heroNumber: {
    fontFamily: font.display,
    fontSize: 48,
    letterSpacing: -1.44,
    lineHeight: 48,
    ...tabular,
  },
  insightNumber: {
    fontFamily: font.display,
    fontSize: 38,
    letterSpacing: -1.14,
    ...tabular,
  },
  savedNumber: {
    fontFamily: font.display,
    fontSize: 40,
    letterSpacing: -1.2,
  },
  amountLarge: {
    fontFamily: font.display,
    fontSize: 28,
    letterSpacing: -0.56,
    ...tabular,
  },
  amountMedium: {
    fontFamily: font.display,
    fontSize: 22,
    ...tabular,
  },
  body: {
    fontFamily: font.bodySemi,
    fontSize: 15,
    color: color.ink,
  },
  bodyPlain: {
    fontFamily: font.bodyMedium,
    fontSize: 14,
    color: color.ink,
  },
  caption: {
    fontFamily: font.body,
    fontSize: 13,
    color: color.muted,
  },
  captionSmall: {
    fontFamily: font.bodyMedium,
    fontSize: 12,
    color: color.muted,
  },
  sectionLabel: {
    fontFamily: font.bodySemi,
    fontSize: 12,
    letterSpacing: 0.72,
    textTransform: "uppercase",
    color: color.muted,
  },
  tabLabelActive: {
    fontFamily: font.bodySemi,
    fontSize: 11,
    color: color.ink,
  },
  tabLabelInactive: {
    fontFamily: font.bodyMedium,
    fontSize: 11,
    color: color.muted,
  },
} satisfies Record<string, TextStyle>;
