import { Text, View } from "react-native";
import { font } from "@/theme";

/** Soft pairs (background, ink), picked by name so a customer keeps a colour. */
const PAIRS: [string, string][] = [
  ["#EFEAFD", "#2E2350"],
  ["#DCFCE7", "#166534"],
  ["#FEF3C7", "#92400E"],
  ["#FCE7F3", "#9D174D"],
  ["#E0F2FE", "#075985"],
];

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() ?? "").join("") || "?";
}

export function CustomerAvatar({ name, size = 44 }: { name: string; size?: number }) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  const [bg, ink] = PAIRS[Math.abs(hash) % PAIRS.length] ?? PAIRS[0]!;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ fontFamily: font.display, fontSize: Math.round(size / 3), color: ink }}>
        {initials(name)}
      </Text>
    </View>
  );
}
