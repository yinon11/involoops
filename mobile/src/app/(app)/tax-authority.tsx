import { useState } from "react";
import { Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import * as WebBrowser from "expo-web-browser";
import { StackHeader } from "@/components/stack-header";
import { Pill, PrimaryButton, Screen } from "@/components/ui";
import { strings } from "@/constants/copy";
import { useBusiness } from "@/hooks/use-business";
import { useSession } from "@/hooks/use-session";
import { ApiProblem, apiJson } from "@/utils/api";
import { color, font, text } from "@/theme";

export default function TaxAuthorityScreen() {
  const { session } = useSession();
  const t = strings(session?.user.locale ?? "en");
  const { entity, ready, reload } = useBusiness();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const connection = entity?.tax_authority;
  const connected = connection?.state === "connected" || connection?.state === "expiring_soon";

  async function connect() {
    setBusy(true);
    setError(null);
    try {
      const started = await apiJson<{ authorization_url: string }>(
        "/api/v1/business-entity/tax-authority",
        { method: "POST" },
      );
      await WebBrowser.openBrowserAsync(started.authorization_url);
      await reload();
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    } finally {
      setBusy(false);
    }
  }

  const statusLabel =
    connection?.state === "connected"
      ? t.connected
      : connection?.state === "expiring_soon"
        ? t.taxExpiringSoon
        : connection?.state === "pending"
          ? t.taxPending
          : connection?.state === "not_connected" || !connection
            ? t.notConnected
            : t.taxNeedsAttention;

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <StatusBar style="dark" />
      <StackHeader title={t.taxAuthority} backLabel={t.close} />
      <Screen withTabBar={false} gap={16} style={{ paddingTop: 0 }}>
        {ready ? <Pill label={statusLabel} tone={connected ? "success" : "warn"} /> : null}
        <Text style={[text.caption, { lineHeight: 20 }]}>{t.taxConnectHint}</Text>
        {error ? (
          <Text selectable style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.danger }}>
            {error}
          </Text>
        ) : null}
        {!entity && ready ? (
          <Text style={[text.caption, { lineHeight: 20 }]}>{t.taxNeedBusiness}</Text>
        ) : null}
        {entity ? (
          <PrimaryButton
            label={t.taxConnect}
            onPress={() => void connect()}
            disabled={busy}
          />
        ) : null}
      </Screen>
    </View>
  );
}
