import { Pressable, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CustomerAvatar } from "@/components/customer-avatar";
import { Icon, type IconName } from "@/components/icons";
import { strings } from "@/constants/copy";
import {
  askPayType,
  gotPaidType,
  invoiceFormHref,
  isExemptDealer,
  recentCustomers,
  type PhoneDocType,
} from "@/documents/doc-kinds";
import { useBusiness } from "@/hooks/use-business";
import { useCustomers } from "@/hooks/use-customers";
import { useOutbound } from "@/hooks/use-outbound";
import { useSession } from "@/hooks/use-session";
import { color, font, radius, space, text } from "@/theme";

/**
 * "What happened?" — people know what happened (they got paid, they want
 * to be paid), not which tax document that is. We map the situation to the
 * document the business is allowed to issue.
 */
export default function NewDocumentSheet() {
  const router = useRouter();
  const { customer } = useLocalSearchParams<{ customer?: string }>();
  const { session } = useSession();
  const locale = session?.user.locale ?? "he";
  const t = strings(locale);
  const insets = useSafeAreaInsets();
  const { entity } = useBusiness();
  const { rows } = useOutbound(50);
  const { customers } = useCustomers();
  const entityType = entity?.entity_type ?? null;
  const exempt = isExemptDealer(entityType);
  const recents = recentCustomers(rows, customers, 4);
  const forward: IconName = locale === "he" ? "chevronLeft" : "chevronRight";

  function go(type: PhoneDocType) {
    router.replace(invoiceFormHref(type, customer) as Href);
  }

  const options: { icon: IconName; title: string; hint: string; type: PhoneDocType; main?: boolean }[] = [
    {
      icon: "check",
      title: t.optGotPaid,
      hint: exempt ? t.optGotPaidReceipt : t.optGotPaidTir,
      type: gotPaidType(entityType),
      main: true,
    },
    {
      icon: "send",
      title: t.optAskPay,
      hint: exempt ? t.optAskPayProforma : t.optAskPayInvoice,
      type: askPayType(entityType),
    },
    ...(exempt
      ? []
      : [{ icon: "invoice" as IconName, title: t.optPaidInvoice, hint: t.optPaidInvoiceHint, type: "RECEIPT" as PhoneDocType }]),
  ];

  return (
    <View style={{ flex: 1, justifyContent: "flex-end" }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.close}
        onPress={() => router.back()}
        style={{ position: "absolute", top: 0, bottom: 0, start: 0, end: 0, backgroundColor: "rgba(16, 21, 18, 0.45)" }}
      />
      <View
        style={{
          backgroundColor: color.bg,
          borderTopStartRadius: 28,
          borderTopEndRadius: 28,
          paddingTop: 10,
          paddingHorizontal: space.screen,
          paddingBottom: Math.max(insets.bottom, 16) + 12,
          maxHeight: "90%",
        }}
      >
        <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: color.skeleton, alignSelf: "center", marginBottom: 12 }} />
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" }}>
            <View style={{ flex: 1 }}>
              <Text style={[text.screenTitle, { fontSize: 24 }]}>{t.whatHappened}</Text>
              <Text style={[text.caption, { marginTop: 2 }]}>{t.whatHappenedSub}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.close}
              onPress={() => router.back()}
              style={({ pressed }) => ({
                width: 40,
                height: 40,
                borderRadius: radius.pill,
                backgroundColor: color.surface,
                borderWidth: 1,
                borderColor: color.border,
                alignItems: "center",
                justifyContent: "center",
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Icon name="close" size={18} color={color.ink} strokeWidth={2} />
            </Pressable>
          </View>

          {options.map((option) => (
            <Pressable
              key={option.title}
              accessibilityRole="button"
              accessibilityLabel={`${option.title}. ${option.hint}`}
              onPress={() => go(option.type)}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 14,
                padding: 16,
                borderRadius: 20,
                borderCurve: "continuous",
                backgroundColor: color.surface,
                borderWidth: option.main ? 2 : 1,
                borderColor: option.main ? color.deep : color.border,
                opacity: pressed ? 0.75 : 1,
              })}
            >
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: radius.tile,
                  backgroundColor: option.main ? color.deep : color.accentSoft,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name={option.icon} size={24} color={option.main ? color.accent : color.deep} strokeWidth={2.2} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <Text style={{ fontFamily: font.bodySemi, fontSize: 16.5, color: color.ink }}>{option.title}</Text>
                  {option.main ? (
                    <View style={{ backgroundColor: color.accentSoft, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
                      <Text style={{ fontFamily: font.bodySemi, fontSize: 11, color: color.deep }}>{t.mostUsed}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[text.caption, { marginTop: 3, lineHeight: 18 }]}>{option.hint}</Text>
              </View>
              <Icon name={forward} size={20} color={option.main ? color.deep : color.muted} strokeWidth={2} />
            </Pressable>
          ))}

          {!customer && recents.length > 0 ? (
            <View style={{ marginTop: 4 }}>
              <Text style={[text.captionSmall, { marginBottom: 10 }]}>{t.recentCustomers}</Text>
              <View style={{ flexDirection: "row", gap: 14 }}>
                {recents.map((row) => (
                  <Pressable
                    key={row.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${t.bill} ${row.name}`}
                    onPress={() => router.replace(invoiceFormHref(row.lastType ?? gotPaidType(entityType), row.id) as Href)}
                    style={({ pressed }) => ({ width: 64, alignItems: "center", gap: 6, opacity: pressed ? 0.7 : 1 })}
                  >
                    <CustomerAvatar name={row.name} size={48} />
                    <Text numberOfLines={1} style={{ fontFamily: font.bodySemi, fontSize: 12, color: color.ink, maxWidth: 64 }}>
                      {row.name.split(/\s+/)[0]}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>
      </View>
    </View>
  );
}
