import { useState } from "react";
import { Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Icon } from "@/components/icons";
import { StackHeader } from "@/components/stack-header";
import { ListRow, RowGroup, Screen } from "@/components/ui";
import { strings, type Locale } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import { ApiProblem, apiJson } from "@/utils/api";
import { saveSession } from "@/utils/session";
import { color, font } from "@/theme";

const CHOICES: Locale[] = ["en", "he"];

export default function LanguageScreen() {
  const { session, setSession } = useSession();
  const locale = session?.user.locale ?? "en";
  const t = strings(locale);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Locale | null>(null);

  async function choose(next: Locale) {
    if (!session || next === locale || pending) return;
    setError(null);
    setPending(next);
    try {
      await apiJson("/api/v1/me", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ locale: next }),
      });
      const updated = { ...session, user: { ...session.user, locale: next } };
      await saveSession(updated);
      setSession(updated);
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    } finally {
      setPending(null);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <StatusBar style="dark" />
      <StackHeader title={t.language} backLabel={t.close} />
      <Screen withTabBar={false} style={{ paddingTop: 0 }}>
        {error ? (
          <Text selectable style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.danger }}>
            {error}
          </Text>
        ) : null}
        <RowGroup>
          {CHOICES.map((code) => (
            <ListRow
              key={code}
              height={52}
              title={code === "en" ? t.languageEnglish : t.languageHebrew}
                trailing={
                locale === code ? <Icon name="check" size={18} color={color.deep} /> : undefined
              }
              onPress={() => void choose(code)}
            />
          ))}
        </RowGroup>
      </Screen>
    </View>
  );
}
