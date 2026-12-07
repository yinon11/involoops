import { Text, TextInput, type TextInputProps, View } from "react-native";
import { color, font, radius } from "@/theme";

export function TextField({ label, style, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontFamily: font.bodySemi, fontSize: 12, color: color.muted }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={color.muted}
        {...props}
        style={[
          {
            backgroundColor: color.surface,
            color: color.ink,
            borderWidth: 1,
            borderColor: color.border,
            borderRadius: radius.tileTight,
            borderCurve: "continuous",
            paddingHorizontal: 14,
            paddingVertical: 12,
            fontFamily: font.bodyMedium,
            fontSize: 16,
          },
          style,
        ]}
      />
    </View>
  );
}
