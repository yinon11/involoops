import type { ReactNode } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/icons";
import { strings } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import { color, font, radius, space } from "@/theme";

export interface Choice<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

/** Bottom sheet list of choices — customers, templates, payment terms. */
export function PickerSheet<T extends string>({
  open,
  title,
  choices,
  value,
  onClose,
  onPick,
  footer,
}: {
  open: boolean;
  title: string;
  choices: Choice<T>[];
  value: T | null;
  onClose: () => void;
  onPick: (next: T) => void;
  footer?: ReactNode;
}) {
  const { session } = useSession();
  const t = strings(session?.user.locale ?? "en");
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.close}
        onPress={onClose}
        style={{ flex: 1, backgroundColor: "rgba(16, 21, 18, 0.45)" }}
      />
      <View
        style={{
          backgroundColor: color.bg,
          borderTopLeftRadius: radius.hero,
          borderTopRightRadius: radius.hero,
          paddingTop: space.screen,
          paddingHorizontal: space.screen,
          paddingBottom: Math.max(insets.bottom, 16) + 16,
          maxHeight: "80%",
        }}
      >
        <Text style={{ fontFamily: font.bodySemi, fontSize: 16, color: color.ink, marginBottom: 12 }}>
          {title}
        </Text>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {choices.map((choice) => {
            const selected = choice.value === value;
            return (
              <Pressable
                key={choice.value}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={choice.label}
                onPress={() => onPick(choice.value)}
                style={({ pressed }) => ({
                  minHeight: 52,
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  borderRadius: radius.tileTight,
                  borderCurve: "continuous",
                  backgroundColor: selected ? color.accentSoft : color.surface,
                  borderWidth: 1,
                  borderColor: selected ? color.accent : color.border,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.ink }}>
                    {choice.label}
                  </Text>
                  {choice.hint ? (
                    <Text
                      numberOfLines={1}
                      style={{ fontFamily: font.body, fontSize: 12, color: color.muted, marginTop: 2 }}
                    >
                      {choice.hint}
                    </Text>
                  ) : null}
                </View>
                {selected ? <Icon name="check" size={18} color={color.deep} strokeWidth={2.4} /> : null}
              </Pressable>
            );
          })}
          {footer}
        </ScrollView>
      </View>
    </Modal>
  );
}
