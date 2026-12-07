import { useCallback, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { StackHeader } from "@/components/stack-header";
import { ListRow, RowGroup, Screen } from "@/components/ui";
import { strings } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import { ApiProblem, apiJson } from "@/utils/api";
import { saveSession, type SessionUser } from "@/utils/session";
import { color, font, text } from "@/theme";

interface LinkedAccount {
  id: string;
  email: string;
  name: string | null;
  direction: "managed" | "manager";
}

interface SwitchResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: SessionUser;
}

export default function SwitchBusinessScreen() {
  const router = useRouter();
  const { session, setSession } = useSession();
  const t = strings(session?.user.locale ?? "en");
  const [rows, setRows] = useState<LinkedAccount[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const page = await apiJson<{ data: LinkedAccount[] }>("/api/v1/account-links");
      setRows(page.data);
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
      setRows((current) => current ?? []);
    }
  }, [t.error]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function openAccount(row: LinkedAccount) {
    if (busyId) return;
    setBusyId(row.id);
    setError(null);
    try {
      const body = await apiJson<SwitchResponse>("/api/v1/account-links/switch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ target_user_id: row.id }),
      });
      const next = {
        accessToken: body.access_token,
        refreshToken: body.refresh_token,
        expiresAt: Date.now() + body.expires_in * 1000 - 30_000,
        user: body.user,
      };
      await saveSession(next);
      setSession(next);
      router.back();
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <StatusBar style="dark" />
      <StackHeader title={t.switchBusiness} backLabel={t.close} />
      <Screen withTabBar={false} style={{ paddingTop: 0 }}>
        {error ? (
          <Text selectable style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.danger }}>
            {error}
          </Text>
        ) : null}
        {session ? (
          <Text style={[text.caption, { lineHeight: 20 }]}>
            {t.currentAccount}: {session.user.email}
          </Text>
        ) : null}
        {rows === null ? <ActivityIndicator color={color.deep} /> : null}
        {rows?.length === 0 ? (
          <Text style={[text.caption, { lineHeight: 20 }]}>{t.noLinkedAccounts}</Text>
        ) : null}
        {rows && rows.length > 0 ? (
          <RowGroup>
            {rows.map((row) => (
              <ListRow
                key={`${row.direction}-${row.id}`}
                height={56}
                title={row.name || row.email}
                subtitle={row.direction === "manager" ? t.switchBack : row.email}
                chevron
                onPress={() => void openAccount(row)}
                trailing={
                  busyId === row.id ? <ActivityIndicator color={color.deep} /> : undefined
                }
              />
            ))}
          </RowGroup>
        ) : null}
      </Screen>
    </View>
  );
}
