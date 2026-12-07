import { useCallback, useState } from "react";
import { ActivityIndicator, Share, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { StackHeader } from "@/components/stack-header";
import { PrimaryButton, Screen } from "@/components/ui";
import { strings } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import { ApiProblem, apiJson } from "@/utils/api";
import { color, font, text } from "@/theme";

interface Inbox {
  alias: string | null;
  address: string | null;
}

export default function InvoiceInboxScreen() {
  const { session } = useSession();
  const t = strings(session?.user.locale ?? "en");
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setInbox(await apiJson<Inbox>("/api/v1/invoice-inbox"));
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    }
  }, [t.error]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function claim() {
    setBusy(true);
    setError(null);
    try {
      setInbox(
        await apiJson<Inbox>("/api/v1/invoice-inbox", { method: "POST" }),
      );
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <StatusBar style="dark" />
      <StackHeader title={t.invoiceInbox} backLabel={t.close} />
      <Screen withTabBar={false} gap={16} style={{ paddingTop: 0 }}>
        <Text style={[text.caption, { lineHeight: 20 }]}>{t.inboxHint}</Text>
        {error ? (
          <Text selectable style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.danger }}>
            {error}
          </Text>
        ) : null}
        {inbox === null && !error ? <ActivityIndicator color={color.deep} /> : null}
        {inbox?.address ? (
          <>
            <Text
              selectable
              style={{ fontFamily: font.bodySemi, fontSize: 16, color: color.ink }}
            >
              {inbox.address}
            </Text>
            <PrimaryButton
              label={t.shareAddress}
              onPress={() => {
                void Share.share({ message: inbox.address ?? "" });
              }}
            />
          </>
        ) : null}
        {inbox && !inbox.address ? (
          <PrimaryButton label={t.inboxClaim} onPress={() => void claim()} disabled={busy} />
        ) : null}
      </Screen>
    </View>
  );
}
