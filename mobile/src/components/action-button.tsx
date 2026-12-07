import { PrimaryButton, SecondaryButton } from "@/components/ui";
import { color, font, radius, HIT } from "@/theme";
import { Pressable, Text } from "react-native";

/**
 * Kept for the outbound screens that still drive the old form layout.
 * Primary and secondary now defer to the design-system buttons.
 */
export function ActionButton({
  label,
  onPress,
  disabled,
  variant = "primary",
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: "primary" | "secondary" | "danger";
}) {
  if (variant === "primary") {
    return <PrimaryButton label={label} onPress={onPress} disabled={disabled} height={52} />;
  }
  if (variant === "secondary") {
    return <SecondaryButton label={label} onPress={onPress} disabled={disabled} height={52} />;
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: HIT,
        height: 52,
        borderRadius: radius.button,
        borderCurve: "continuous",
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.5 : pressed ? 0.6 : 1,
      })}
    >
      <Text style={{ fontFamily: font.bodySemi, fontSize: 16, color: color.danger }}>{label}</Text>
    </Pressable>
  );
}
