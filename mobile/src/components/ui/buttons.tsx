import type { ReactNode } from "react";
import { Pressable, Text, View, type ViewStyle } from "react-native";
import { Icon, type IconName } from "@/components/icons";
import { color, font, radius, HIT } from "@/theme";

interface BaseProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  icon?: IconName;
  /** Icon after the label, as on "Save invoice ✓" and "Issue & send". */
  iconTrailing?: boolean;
  height?: number;
  style?: ViewStyle;
  accessibilityLabel?: string;
}

/** Dark button — `deep` by default, `ink` where the design asks for it. */
export function PrimaryButton({
  label,
  onPress,
  disabled,
  icon,
  iconTrailing = true,
  height = 56,
  tone = "deep",
  style,
  accessibilityLabel,
}: BaseProps & { tone?: "deep" | "ink" | "accent" }) {
  const bg = tone === "ink" ? color.ink : tone === "accent" ? color.accent : color.deep;
  const fg = tone === "accent" ? color.ink : color.surface;
  const iconColor = tone === "accent" ? color.ink : color.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        {
          height,
          minHeight: HIT,
          borderRadius: radius.button,
          borderCurve: "continuous",
          backgroundColor: bg,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          paddingHorizontal: 12,
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {icon && !iconTrailing ? <Icon name={icon} size={20} color={iconColor} strokeWidth={2.2} /> : null}
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
        style={{ fontFamily: font.bodySemi, fontSize: 16, color: fg }}
      >
        {label}
      </Text>
      {icon && iconTrailing ? <Icon name={icon} size={18} color={iconColor} strokeWidth={2.4} /> : null}
    </Pressable>
  );
}

/** White button with a border — "Scan another", "Preview". */
export function SecondaryButton({
  label,
  onPress,
  disabled,
  icon,
  iconTrailing = false,
  height = 56,
  style,
  accessibilityLabel,
}: BaseProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        {
          height,
          minHeight: HIT,
          borderRadius: radius.button,
          borderCurve: "continuous",
          backgroundColor: color.surface,
          borderWidth: 1,
          borderColor: color.skeleton,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          paddingHorizontal: 12,
          opacity: disabled ? 0.5 : pressed ? 0.7 : 1,
        },
        style,
      ]}
    >
      {icon && !iconTrailing ? <Icon name={icon} size={18} color={color.ink} strokeWidth={2} /> : null}
      {/* 14, not 15: "Scan another" plus its icon has to fit a 375pt screen. */}
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
        style={{ fontFamily: font.bodySemi, fontSize: 14, color: color.ink }}
      >
        {label}
      </Text>
      {icon && iconTrailing ? <Icon name={icon} size={18} color={color.ink} strokeWidth={2} /> : null}
    </Pressable>
  );
}

/** Text-only button — "Back to dashboard", "Save draft", "See all". */
export function TextButton({
  label,
  onPress,
  disabled,
  tone = "deep",
  size = 15,
  style,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  tone?: "deep" | "onDeep";
  size?: number;
  style?: ViewStyle;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [
        { minHeight: HIT, justifyContent: "center", opacity: disabled ? 0.5 : pressed ? 0.6 : 1 },
        style,
      ]}
    >
      <Text
        style={{
          fontFamily: font.bodySemi,
          fontSize: size,
          color: tone === "onDeep" ? color.surface : color.deep,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** A 44px round icon button — notifications, search, flash, switch business. */
export function RoundButton({
  icon,
  onPress,
  accessibilityLabel,
  size = HIT,
  tone = "surface",
  iconSize = 20,
  badge = false,
  children,
}: {
  icon: IconName;
  onPress: () => void;
  accessibilityLabel: string;
  size?: number;
  tone?: "surface" | "deepTrack" | "scrim";
  iconSize?: number;
  badge?: boolean;
  children?: ReactNode;
}) {
  const skin =
    tone === "deepTrack"
      ? { bg: color.deepTrack, border: "transparent", fg: color.surface }
      : tone === "scrim"
        ? { bg: "rgba(0, 0, 0, 0.45)", border: "transparent", fg: color.surface }
        : { bg: color.surface, border: color.border, fg: color.ink };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: radius.pill,
        backgroundColor: skin.bg,
        borderWidth: skin.border === "transparent" ? 0 : 1,
        borderColor: skin.border,
        alignItems: "center",
        justifyContent: "center",
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Icon name={icon} size={iconSize} color={skin.fg} />
      {badge ? (
        <View
          style={{
            position: "absolute",
            top: 10,
            end: 11,
            width: 8,
            height: 8,
            borderRadius: radius.pill,
            backgroundColor: color.danger,
            borderWidth: 2,
            borderColor: color.surface,
          }}
        />
      ) : null}
      {children}
    </Pressable>
  );
}
