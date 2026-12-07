import { View } from "react-native";
import { Icon, type IconName } from "@/components/icons";
import { color, radius } from "@/theme";

/** The soft violet square behind a category or feature icon. */
export function IconTile({
  name,
  size = 44,
  iconSize = 22,
  tone = "accentSoft",
  radius: r = radius.tile,
}: {
  name: IconName;
  size?: number;
  iconSize?: number;
  tone?: "accentSoft" | "accent" | "deepTrack";
  radius?: number;
}) {
  const bg = tone === "accent" ? color.accent : tone === "deepTrack" ? color.deepTrack : color.accentSoft;
  const fg = tone === "deepTrack" ? color.surface : tone === "accent" ? color.ink : color.deep;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: r,
        borderCurve: "continuous",
        backgroundColor: bg,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name={name} size={iconSize} color={fg} />
    </View>
  );
}
