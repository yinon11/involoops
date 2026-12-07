import Svg, { Circle, Path, Rect, type SvgProps } from "react-native-svg";
import { color as token } from "@/theme";

/**
 * Stroke icons, lucide-style: round caps and joins, 1.8–2 stroke.
 * Traced from the design reference so the shapes match the mockups.
 * No emoji anywhere in the app.
 */
export type IconName =
  | "chevronDown"
  | "chevronRight"
  | "chevronLeft"
  | "flame"
  | "bell"
  | "mail"
  | "scan"
  | "home"
  | "invoice"
  | "bars"
  | "user"
  | "check"
  | "close"
  | "flash"
  | "gallery"
  | "crop"
  | "readText"
  | "plus"
  | "send"
  | "shieldCheck"
  | "building"
  | "template"
  | "customers"
  | "share"
  | "globe"
  | "swap"
  | "trendUp"
  | "search"
  | "fuel"
  | "cloud"
  | "bag"
  | "copy"
  | "logOut"
  | "clock";

interface IconProps extends SvgProps {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export function Icon({ name, size = 20, color = token.ink, strokeWidth = 1.8, ...rest }: IconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...rest}
    >
      {shape(name)}
    </Svg>
  );
}

function shape(name: IconName) {
  switch (name) {
    case "chevronDown":
      return <Path d="M6 9l6 6 6-6" />;
    case "chevronRight":
      return <Path d="M9 6l6 6-6 6" />;
    case "chevronLeft":
      return <Path d="M15 18l-6-6 6-6" />;
    case "flame":
      return <Path d="M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2.5-4.5 0 2 1 3 2 3 0-3-1-5 .5-8.5z" />;
    case "bell":
      return (
        <>
          <Path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" />
          <Path d="M10 20a2 2 0 0 0 4 0" />
        </>
      );
    case "mail":
      return (
        <>
          <Rect x={3} y={5} width={18} height={14} rx={2} />
          <Path d="M3 7l9 6 9-6" />
        </>
      );
    case "scan":
      return (
        <>
          <Path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3" />
          <Circle cx={12} cy={12} r={3.5} />
        </>
      );
    case "home":
      return <Path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />;
    case "invoice":
      return (
        <>
          <Path d="M6 3h9l4 4v14H6z" />
          <Path d="M9 11h7M9 15h7M9 7h3" />
        </>
      );
    case "bars":
      return <Path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />;
    case "user":
      return (
        <>
          <Circle cx={12} cy={8} r={4} />
          <Path d="M4 21a8 8 0 0 1 16 0" />
        </>
      );
    case "check":
      return <Path d="M5 12l5 5L20 7" />;
    case "close":
      return <Path d="M6 6l12 12M18 6L6 18" />;
    case "flash":
      return <Path d="M13 2L4 14h7l-1 8 9-12h-7z" />;
    case "gallery":
      return (
        <>
          <Rect x={3} y={3} width={18} height={18} rx={3} />
          <Circle cx={9} cy={9} r={2} />
          <Path d="M21 15l-5-5L5 21" />
        </>
      );
    case "crop":
      return (
        <>
          <Path d="M6 2v14a2 2 0 0 0 2 2h14" />
          <Path d="M18 22V8a2 2 0 0 0-2-2H2" />
        </>
      );
    case "readText":
      return (
        <>
          <Path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2" />
          <Path d="M8 10h8M8 14h5" />
        </>
      );
    case "plus":
      return <Path d="M12 5v14M5 12h14" />;
    case "send":
      return (
        <>
          <Path d="M22 2L11 13" />
          <Path d="M22 2l-7 20-4-9-9-4z" />
        </>
      );
    case "shieldCheck":
      return (
        <>
          <Path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
          <Path d="M9 12l2 2 4-4" />
        </>
      );
    case "building":
      return (
        <>
          <Path d="M4 21V7l8-4 8 4v14" />
          <Path d="M9 21v-6h6v6" />
        </>
      );
    case "template":
      return (
        <>
          <Rect x={4} y={3} width={16} height={18} rx={2} />
          <Path d="M8 8h8M8 12h5" />
        </>
      );
    case "customers":
      return (
        <>
          <Circle cx={9} cy={8} r={3.5} />
          <Path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
          <Path d="M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6" />
        </>
      );
    case "share":
      return (
        <>
          <Path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" />
          <Path d="M16 6l-4-4-4 4" />
          <Path d="M12 2v13" />
        </>
      );
    case "globe":
      return (
        <>
          <Circle cx={12} cy={12} r={9} />
          <Path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
        </>
      );
    case "swap":
      return (
        <>
          <Path d="M7 4L3 8l4 4" />
          <Path d="M3 8h14" />
          <Path d="M17 20l4-4-4-4" />
          <Path d="M21 16H7" />
        </>
      );
    case "trendUp":
      return (
        <>
          <Path d="M3 17l6-6 4 4 8-8" />
          <Path d="M15 7h6v6" />
        </>
      );
    case "search":
      return (
        <>
          <Circle cx={11} cy={11} r={7} />
          <Path d="M20 20l-3.5-3.5" />
        </>
      );
    case "fuel":
      return (
        <>
          <Path d="M4 20V6a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v14" />
          <Path d="M3 20h13" />
          <Path d="M15 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3" />
        </>
      );
    case "cloud":
      return <Path d="M18 10h-1.3A6 6 0 1 0 6 16h12a3 3 0 0 0 0-6z" />;
    case "bag":
      return (
        <>
          <Path d="M5 11h14v9H5z" />
          <Path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </>
      );
    case "copy":
      return (
        <>
          <Rect x={9} y={9} width={12} height={12} rx={2} />
          <Path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
        </>
      );
    case "logOut":
      return (
        <>
          <Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <Path d="M16 17l5-5-5-5M21 12H9" />
        </>
      );
    case "clock":
      return (
        <>
          <Circle cx={12} cy={12} r={9} />
          <Path d="M12 7v5l4 2" />
        </>
      );
  }
}
