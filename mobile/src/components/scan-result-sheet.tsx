import { ActivityIndicator, Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, type IconName } from "@/components/icons";
import { IconTile } from "@/components/ui";
import { strings } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import { color, font, radius, space, text } from "@/theme";

export type ScanAction = "invoice" | "save" | "share";

/**
 * What to do with the page that was just scanned.
 *
 * Only "Add as invoice" uploads anything. The other two stay on the device,
 * so a scan meant for WhatsApp never turns into a pending invoice in
 * somebody's books.
 */
export function ScanResultSheet({
  open,
  busy,
  notice,
  onPick,
  onDismiss,
}: {
  open: boolean;
  /** Set while a PDF is being made, saved or shared. */
  busy: boolean;
  notice: string | null;
  onPick: (action: ScanAction) => void;
  onDismiss: () => void;
}) {
  const { session } = useSession();
  const locale = session?.user.locale ?? "en";
  const t = strings(locale);
  const insets = useSafeAreaInsets();
  // The glyph does not mirror on its own: "forward" is left in Hebrew.
  const forward: IconName = locale === "he" ? "chevronLeft" : "chevronRight";

  const actions: { action: ScanAction; icon: IconName; label: string; hint: string }[] = [
    { action: "invoice", icon: "invoice", label: t.useAsInvoice, hint: t.useAsInvoiceHint },
    { action: "save", icon: "share", label: t.savePdf, hint: t.savePdfHint },
    { action: "share", icon: "send", label: t.sharePdf, hint: t.sharePdfHint },
  ];

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onDismiss}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.close}
        onPress={busy ? undefined : onDismiss}
        style={{ flex: 1, backgroundColor: "rgba(16, 21, 18, 0.55)" }}
      />
      <View
        style={{
          backgroundColor: color.bg,
          borderTopLeftRadius: radius.hero,
          borderTopRightRadius: radius.hero,
          padding: space.screen,
          paddingBottom: Math.max(insets.bottom, 16) + 16,
          gap: 10,
        }}
      >
        <Text style={[text.body, { fontSize: 16, marginBottom: 2 }]}>{t.scanDoneTitle}</Text>

        {actions.map(({ action, icon, label, hint }) => (
          <Pressable
            key={action}
            accessibilityRole="button"
            accessibilityLabel={`${label}. ${hint}`}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => onPick(action)}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              minHeight: 64,
              paddingHorizontal: 14,
              borderRadius: radius.cardTight,
              borderCurve: "continuous",
              backgroundColor: color.surface,
              borderWidth: 1,
              borderColor: action === "invoice" ? color.accent : color.border,
              opacity: busy ? 0.5 : pressed ? 0.7 : 1,
            })}
          >
            <IconTile name={icon} size={40} iconSize={20} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.ink }}>
                {label}
              </Text>
              <Text style={[text.captionSmall, { marginTop: 2 }]}>{hint}</Text>
            </View>
            <Icon name={forward} size={18} color={color.muted} strokeWidth={2} />
          </Pressable>
        ))}

        {busy ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 4 }}>
            <ActivityIndicator color={color.deep} />
            <Text style={text.caption}>{t.makingPdf}</Text>
          </View>
        ) : null}

        {notice ? (
          <Text
            selectable
            style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.danger, paddingTop: 4 }}
          >
            {notice}
          </Text>
        ) : null}

        {busy ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.scanAgain}
            onPress={onDismiss}
            style={({ pressed }) => ({
              minHeight: 44,
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.deep }}>
              {t.scanAgain}
            </Text>
          </Pressable>
        )}
      </View>
    </Modal>
  );
}
