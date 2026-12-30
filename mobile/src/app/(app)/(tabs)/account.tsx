import { useCallback, useEffect, useState } from "react";
import { Switch, Text, View } from "react-native";
import { useFocusEffect, useRouter, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as WebBrowser from "expo-web-browser";
import { Icon, type IconName } from "@/components/icons";
import {
  Card,
  ListRow,
  Pill,
  type PillTone,
  RoundButton,
  RowGroup,
  Screen,
  SectionLabel,
  TextButton,
} from "@/components/ui";
import { strings, type Copy } from "@/constants/copy";
import { useBooksSummary } from "@/hooks/use-books-summary";
import { useBusiness } from "@/hooks/use-business";
import type { TaxAuthorityConnection } from "@/hooks/use-business";
import { useSession } from "@/hooks/use-session";
import { API_BASE } from "@/utils/api";
import {
  DEFAULT_REMINDER,
  readReminder,
  rescheduleReminder,
  setReminderEnabled,
  type ReminderSettings,
} from "@/utils/reminders";
import { color, font, radius, space, text } from "@/theme";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() ?? "").join("") || "?";
}

export default function AccountScreen() {
  const router = useRouter();
  const { session, signOut } = useSession();
  const locale = session?.user.locale ?? "he";
  const t = strings(locale);
  const { entity } = useBusiness();
  // The summary's capture strip answers "captured today" without pulling a
  // page of invoice rows to look for one.
  const { capturedToday } = useBooksSummary();
  const [reminder, setReminder] = useState<ReminderSettings>(DEFAULT_REMINDER);

  useFocusEffect(
    useCallback(() => {
      void readReminder().then(setReminder);
    }, []),
  );

  // Re-book on every visit so the nudge skips a day that already has a capture.
  useEffect(() => {
    if (!reminder.enabled) return;
    void rescheduleReminder({
      settings: reminder,
      capturedToday,
      title: t.reminderTitle,
      body: t.reminderBody,
    });
  }, [capturedToday, reminder, t.reminderBody, t.reminderTitle]);

  const name = session?.user.name || entity?.legal_name || t.appName;
  const entityLabel =
    entity?.entity_type === "OSEK_PATUR"
      ? t.exemptDealer
      : entity?.entity_type === "CHEVRA_BAAM"
        ? t.company
        : t.licensedDealer;

  return (
    <Screen gap={space.gap}>
      <StatusBar style="dark" />
      <Text style={[text.screenTitle, { height: 44, textAlignVertical: "center" }]}>
        {t.accountTitle}
      </Text>

      <Card tone="deep" radius={radius.card} padding={space.screenTight}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <View
            style={{
              width: 52,
              height: 52,
              borderRadius: 16,
              borderCurve: "continuous",
              backgroundColor: color.accent,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontFamily: font.display, fontSize: 20, color: color.deep }}>
              {initials(name)}
            </Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ fontFamily: font.bodySemi, fontSize: 16, color: color.surface }}>
              {name}
            </Text>
            <Text numberOfLines={1} style={{ fontFamily: font.body, fontSize: 13, color: color.onDeepMuted }}>
              {entity?.legal_name ? `${entity.legal_name} · ${entityLabel}` : (session?.user.email ?? "")}
            </Text>
          </View>
          <RoundButton
            icon="swap"
            tone="deepTrack"
            iconSize={18}
            accessibilityLabel={t.switchBusiness}
            onPress={() => router.push("/switch-business" as Href)}
          />
        </View>
      </Card>

      <SectionLabel style={{ marginTop: 4 }}>{t.sectionBusiness}</SectionLabel>
      <RowGroup>
        <SettingRow
          icon="building"
          label={t.businessDetails}
          onPress={() => router.push("/business-details" as Href)}
        />
        <SettingRow
          icon="template"
          label={t.invoiceTemplates}
          onPress={() => router.push("/templates" as Href)}
        />
        <SettingRow icon="bars" label={t.insightsTitle} onPress={() => router.push("/insights" as Href)} />
      </RowGroup>

      <SectionLabel style={{ marginTop: 4 }}>{t.sectionConnections}</SectionLabel>
      <RowGroup>
        <SettingRow
          icon="shieldCheck"
          label={t.taxAuthority}
          {...taxAuthorityState(entity?.tax_authority, t)}
          onPress={() => router.push("/tax-authority" as Href)}
        />
        <SettingRow
          icon="mail"
          label={t.invoiceInbox}
          value={t.forwardingOn}
          onPress={() => router.push("/invoice-inbox" as Href)}
        />
        <SettingRow
          icon="share"
          label={t.shareWithAccountant}
          onPress={() => router.push("/accountant" as Href)}
        />
      </RowGroup>

      <SectionLabel style={{ marginTop: 4 }}>{t.sectionApp}</SectionLabel>
      <RowGroup>
        <ListRow
          height={52}
          leading={<Icon name="bell" size={20} color={color.deep} />}
          title={t.dailyReminder}
          trailing={
            <Switch
              value={reminder.enabled}
              accessibilityLabel={t.dailyReminder}
              onValueChange={(next) => {
                void setReminderEnabled(next, {
                  capturedToday,
                  title: t.reminderTitle,
                  body: t.reminderBody,
                }).then(setReminder);
              }}
              trackColor={{ true: color.deep }}
              thumbColor={color.surface}
            />
          }
        />
        <SettingRow
          icon="globe"
          label={t.language}
          value="English · עברית"
          onPress={() => router.push("/language" as Href)}
        />
      </RowGroup>

      <View style={{ alignItems: "center", marginTop: 8, gap: 4 }}>
        <TextButton
          label={t.signOut}
          onPress={() => {
            void signOut().then(() => router.replace("/login"));
          }}
        />
        {/* Google Play requires a way to delete the account from inside the
            app. The site's page explains what is erased and what tax law keeps,
            and leads to the confirmation in Settings, which asks for the
            password: a token on this phone alone is not enough to erase an
            account. */}
        <TextButton
          label={t.deleteAccount}
          onPress={() => {
            void WebBrowser.openBrowserAsync(`${API_BASE}/${locale}/delete-account`);
          }}
        />
        <Text selectable style={text.captionSmall}>
          {API_BASE}
        </Text>
      </View>
    </Screen>
  );
}

/**
 * What the Tax Authority row says on its right-hand side.
 *
 * `connected` earns the success pill; everything else is a muted value,
 * because reconnecting still happens at gov.il, which is not in the app yet.
 * An older server sends no `tax_authority` at all — then the row says
 * nothing rather than guessing.
 */
function taxAuthorityState(
  connection: TaxAuthorityConnection | undefined,
  t: Copy,
): { pill?: string; pillTone?: PillTone; value?: string } {
  if (!connection) return {};
  switch (connection.state) {
    case "connected":
      return { pill: t.connected, pillTone: "success" };
    case "expiring_soon":
      return { pill: t.taxExpiringSoon, pillTone: "warn" };
    case "pending":
      return { value: t.taxPending };
    case "not_connected":
      return { value: t.notConnected };
    default:
      // expired / revoked / error: issuing is blocked until the business
      // re-authorizes at gov.il, so this one is worth a pill, not grey text.
      return { pill: t.taxNeedsAttention, pillTone: "warn" };
  }
}

/** 52px row: deep stroke icon, label, then a value or a chevron. */
function SettingRow({
  icon,
  label,
  value,
  pill,
  pillTone = "success",
  onPress,
}: {
  icon: IconName;
  label: string;
  value?: string;
  pill?: string;
  pillTone?: PillTone;
  onPress?: () => void;
}) {
  return (
    <ListRow
      height={52}
      leading={<Icon name={icon} size={20} color={color.deep} />}
      title={label}
      trailing={
        pill ? (
          <Pill label={pill} tone={pillTone} height={22} fontSize={12} />
        ) : value ? (
          <Text style={{ fontFamily: font.body, fontSize: 12, color: color.muted }}>{value}</Text>
        ) : undefined
      }
      chevron={Boolean(onPress)}
      onPress={onPress}
      accessibilityLabel={pill ? `${label}, ${pill}` : label}
    />
  );
}

