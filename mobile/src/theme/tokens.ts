/**
 * The only place colours, radii, spacing and shadows are defined.
 * Screens never hard-code a hex value — they read from here.
 *
 * Text on `accent` is always `ink`. Text on `deep` is white or `onDeepMuted`.
 */
export const color = {
  bg: "#F6F5F9",
  surface: "#FFFFFF",
  ink: "#101512",
  muted: "#5F5A6E",
  border: "#E5E2EE",
  divider: "#EEECF3",
  skeleton: "#DAD6E4",
  skeletonStrong: "#BDB8CA",

  deep: "#2E2350",
  deepCard: "#3A2E63",
  deepTrack: "#43376E",
  deepDivider: "#3F3368",
  deepDots: "#6F62A3",
  deepBorder: "#54468A",
  onDeepMuted: "#C9BFEA",
  onDeepSoft: "#E4DEF7",

  accent: "#C4B5FD",
  accentSoft: "#EFEAFD",
  chart: "#8B7BD8",

  success: "#166534",
  successBg: "#DCFCE7",
  warn: "#B45309",
  warnChip: "#92400E",
  warnBg: "#FEF3C7",
  danger: "#C2410C",
  flame: "#FDBA74",

  /**
   * The Involoops mark's own violet (`public/brand/README.md`). It is the
   * brand, not a UI colour: only the logo uses it.
   */
  brandViolet: "#7C3AED",
} as const;

/** Camera screen only — a darker world than the rest of the app. */
export const cameraColor = {
  viewfinder: "#22201D",
  panel: "#0D0C10",
  controlFill: "#211F27",
  controlBorder: "#36333F",
  shutterTrack: "#3D3946",
  text: "#CDCAD6",
  scrim: "rgba(0, 0, 0, 0.45)",
  scrimStrong: "rgba(0, 0, 0, 0.55)",
} as const;

export const radius = {
  hero: 26,
  heroTight: 24,
  card: 22,
  cardTight: 18,
  tile: 14,
  tileTight: 12,
  button: 18,
  logo: 11,
  pill: 999,
} as const;

export const space = {
  screen: 20,
  screenTight: 16,
  gap: 12,
  gapWide: 16,
  card: 14,
  cardWide: 18,
  cardWidest: 20,
} as const;

export const shadow = {
  /** The raised Scan button. */
  scan: {
    shadowColor: "#2E2350",
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  /** The cropped invoice preview on Review. */
  page: {
    shadowColor: "#101512",
    shadowOpacity: 0.14,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 18 },
    elevation: 8,
  },
  /** Selected item of a segmented control. */
  segment: {
    shadowColor: "#2E2350",
    shadowOpacity: 0.12,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
} as const;

/** Bottom tab bar geometry, shared by the bar and the screens above it. */
export const tabBar = {
  height: 92,
  scanSize: 80,
  scanBottom: 40,
  scanRing: 5,
} as const;

/** Smallest comfortable touch target. */
export const HIT = 44;
