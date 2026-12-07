import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, Text, View } from "react-native";
import { PrimaryButton, SecondaryButton } from "@/components/ui";
import { TextField } from "@/components/text-field";
import { strings } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import { color, font, radius, space } from "@/theme";

/** Bottom sheet that edits one extracted field. */
export function FieldSheet({
  open,
  label,
  value,
  keyboardType,
  placeholder,
  onCancel,
  onSave,
}: {
  open: boolean;
  label: string;
  value: string;
  keyboardType?: "default" | "decimal-pad" | "numbers-and-punctuation";
  placeholder?: string;
  onCancel: () => void;
  onSave: (next: string) => void;
}) {
  const { session } = useSession();
  const t = strings(session?.user.locale ?? "en");
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    if (open) setDraft(value);
  }, [open, value]);

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onCancel}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.close}
        onPress={onCancel}
        style={{ flex: 1, backgroundColor: "rgba(16, 21, 18, 0.45)" }}
      />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View
          style={{
            backgroundColor: color.bg,
            borderTopLeftRadius: radius.hero,
            borderTopRightRadius: radius.hero,
            padding: space.screen,
            paddingBottom: 36,
            gap: space.gap,
          }}
        >
          <Text style={{ fontFamily: font.bodySemi, fontSize: 16, color: color.ink }}>{label}</Text>
          <TextField
            label={label}
            value={draft}
            onChangeText={setDraft}
            keyboardType={keyboardType}
            placeholder={placeholder}
            autoFocus
          />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <SecondaryButton label={t.cancel} onPress={onCancel} height={48} style={{ flex: 1 }} />
            <PrimaryButton
              label={t.save}
              icon="check"
              onPress={() => onSave(draft.trim())}
              height={48}
              style={{ flex: 1.2 }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
