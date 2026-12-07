import { Children, type ReactNode } from "react";
import { Pressable, Text, View, type ViewStyle } from "react-native";
import { Icon } from "@/components/icons";
import { color, font, radius, space } from "@/theme";

/**
 * A white card holding rows, with a hairline between them.
 * Horizontal padding lives here so dividers run the full card width.
 */
export function RowGroup({
  children,
  padding = space.card,
  style,
}: {
  children: ReactNode;
  padding?: number;
  style?: ViewStyle;
}) {
  const rows = Children.toArray(children).filter(Boolean);
  return (
    <View
      style={[
        {
          backgroundColor: color.surface,
          borderWidth: 1,
          borderColor: color.border,
          borderRadius: radius.cardTight,
          borderCurve: "continuous",
          paddingHorizontal: padding,
        },
        style,
      ]}
    >
      {rows.map((row, index) => (
        <View
          key={index}
          style={
            index < rows.length - 1
              ? { borderBottomWidth: 1, borderBottomColor: color.divider }
              : undefined
          }
        >
          {row}
        </View>
      ))}
    </View>
  );
}

/**
 * One row: something on the leading side, two lines of text, and either a
 * trailing node or a chevron. Tappable rows get the button role.
 */
export function ListRow({
  leading,
  title,
  subtitle,
  trailing,
  chevron = false,
  onPress,
  height = 58,
  gap = 12,
  accessibilityLabel,
}: {
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: string | null;
  trailing?: ReactNode;
  chevron?: boolean;
  onPress?: () => void;
  height?: number;
  gap?: number;
  accessibilityLabel?: string;
}) {
  const body = (
    <View style={{ flexDirection: "row", alignItems: "center", gap, minHeight: height }}>
      {leading}
      <View style={{ flex: 1, minWidth: 0 }}>
        {typeof title === "string" ? (
          <Text numberOfLines={1} style={{ fontFamily: font.bodySemi, fontSize: 14, color: color.ink }}>
            {title}
          </Text>
        ) : (
          title
        )}
        {subtitle ? (
          <Text
            numberOfLines={1}
            style={{ fontFamily: font.body, fontSize: 12, color: color.muted, marginTop: 2 }}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing}
      {chevron ? <Icon name="chevronRight" size={16} color={color.muted} strokeWidth={2} /> : null}
    </View>
  );

  if (!onPress) return body;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      {body}
    </Pressable>
  );
}

/** Right-hand amount plus a one-word status, as on every invoice row. */
export function AmountStatus({
  amount,
  status,
  statusColor,
}: {
  amount: string;
  status?: string | null;
  statusColor?: string;
}) {
  return (
    <View style={{ alignItems: "flex-end" }}>
      <Text
        style={{
          fontFamily: font.bodySemi,
          fontSize: 14,
          color: color.ink,
          fontVariant: ["tabular-nums"],
        }}
      >
        {amount}
      </Text>
      {status ? (
        <Text style={{ fontFamily: font.bodySemi, fontSize: 11, color: statusColor ?? color.muted }}>
          {status}
        </Text>
      ) : null}
    </View>
  );
}
