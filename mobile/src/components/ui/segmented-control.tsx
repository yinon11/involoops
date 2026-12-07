import { Pressable, Text, View, type ViewStyle } from "react-native";
import { cameraColor, color, font, radius, shadow } from "@/theme";

export interface Segment<T extends string> {
  value: T;
  label: string;
}

/**
 * Track with a raised white selection — Expenses/Income, document type,
 * and (on a dark track) the camera's capture modes.
 */
export function SegmentedControl<T extends string>({
  segments,
  value,
  onChange,
  tone = "light",
  height = 40,
  fontSize = 14,
  style,
  accessibilityLabel,
}: {
  segments: readonly Segment<T>[];
  value: T;
  onChange: (next: T) => void;
  tone?: "light" | "dark";
  height?: number;
  fontSize?: number;
  style?: ViewStyle;
  accessibilityLabel?: string;
}) {
  const dark = tone === "dark";
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={[
        {
          flexDirection: "row",
          padding: 4,
          borderRadius: dark ? radius.pill : 16,
          backgroundColor: dark ? cameraColor.controlFill : color.divider,
          gap: dark ? 4 : 0,
          alignSelf: dark ? "center" : "stretch",
        },
        style,
      ]}
    >
      {segments.map((segment) => {
        const selected = segment.value === value;
        return (
          <Pressable
            key={segment.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={segment.label}
            onPress={() => onChange(segment.value)}
            style={({ pressed }) => [
              {
                flex: dark ? undefined : 1,
                height,
                paddingHorizontal: dark ? 16 : 8,
                borderRadius: dark ? radius.pill : 12,
                borderCurve: "continuous",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: selected ? color.surface : "transparent",
                opacity: pressed && !selected ? 0.6 : 1,
              },
              selected && !dark ? shadow.segment : null,
            ]}
          >
            <Text
              numberOfLines={1}
              style={{
                fontFamily: font.bodySemi,
                fontSize,
                color: selected ? color.ink : dark ? cameraColor.text : color.muted,
              }}
            >
              {segment.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
