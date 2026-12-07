import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { TextButton } from "@/components/ui";
import { Card } from "@/components/ui/card";
import { color, font, radius, space } from "@/theme";

/** White card with a title row and an optional trailing link. */
export function SectionCard({
  title,
  action,
  onAction,
  children,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
  children: ReactNode;
}) {
  return (
    <Card radius={radius.card} padding={space.cardWide} style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Text style={{ flex: 1, fontFamily: font.bodySemi, fontSize: 15, color: color.ink }}>
          {title}
        </Text>
        {action && onAction ? <TextButton label={action} onPress={onAction} size={13} /> : null}
      </View>
      {children}
    </Card>
  );
}
