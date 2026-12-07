import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/icons";
import { color, font } from "@/theme";

/** Back control and a centered title, matching the customers screen. */
export function StackHeader({ title, backLabel }: { title: string; backLabel: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        height: 64,
        marginTop: insets.top,
        paddingHorizontal: 12,
        flexDirection: "row",
        alignItems: "center",
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={backLabel}
        onPress={() => router.back()}
        style={({ pressed }) => ({
          width: 44,
          height: 44,
          alignItems: "center",
          justifyContent: "center",
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <Icon name="chevronLeft" size={22} color={color.ink} strokeWidth={2} />
      </Pressable>
      <Text
        numberOfLines={1}
        style={{ flex: 1, fontFamily: font.bodySemi, fontSize: 16, color: color.ink, textAlign: "center" }}
      >
        {title}
      </Text>
      <View style={{ width: 44 }} />
    </View>
  );
}
